import {
  app,
  BrowserWindow,
  dialog,
  globalShortcut,
  ipcMain,
  Menu,
  nativeImage,
  Notification,
  powerMonitor,
  screen,
  shell,
  Tray
} from 'electron';
import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import type {
  AppSettings,
  AppState,
  OverlayCorner,
  StartupItem,
  TelemetrySnapshot
} from './types';
import { downloadOfficialPresentMon, FpsMonitor } from './services/fpsMonitor';
import { resolveGameArtworkByTitle } from './services/gameArtwork';
import { resolveSteamArtworkDataUrls, scanInstalledGames } from './services/gameScanner';
import { GameWatcher } from './services/gameWatcher';
import { getRouterNetworkInfo, isPrivateLanIp, runQuickSpeedTest } from './services/networkQos';
import { closeProcessesByNames, listProcessGroups, trimWorkingSets } from './services/processes';
import { SessionManager } from './services/sessionManager';
import { listStartupItems, toggleStartupItem } from './services/startup';
import { TelemetryService } from './services/telemetry';
import { flushDns, relaunchAsAdmin } from './services/tweaks';
import {
  ALLOWED_RELEASE_PREFIX,
  checkForGithubUpdate,
  downloadAndLaunchInstaller
} from './services/updater';
import { XInputChordListener } from './services/xinputListener';

function parseLaunchArgs(raw: string): string[] {
  const args: string[] = [];
  const regex = /"([^"]*)"|(\S+)/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(raw)) !== null) {
    args.push(match[1] ?? match[2]);
  }
  return args;
}

// Reduce baseline Chromium RAM/CPU overhead for a background gaming utility
app.commandLine.appendSwitch('disable-background-networking');
app.commandLine.appendSwitch('disable-component-update');
app.commandLine.appendSwitch('disable-domain-reliability');
app.commandLine.appendSwitch('disable-sync');
app.commandLine.appendSwitch('metrics-recording-only');

function createTrayIcon(active: boolean): Electron.NativeImage {
  const size = 16;
  const buf = Buffer.alloc(size * size * 4);
  const cx = 7.5;
  const cy = 7.5;

  const r = active ? 16 : 6;
  const g = active ? 185 : 182;
  const b = active ? 129 : 212;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const dist = Math.hypot(x - cx, y - cy);
      if (dist <= 6.2) {
        if (dist > 4.2 || dist <= 2.3) {
          buf[idx] = b;
          buf[idx + 1] = g;
          buf[idx + 2] = r;
          buf[idx + 3] = 255;
        } else {
          buf[idx] = 22;
          buf[idx + 1] = 13;
          buf[idx + 2] = 9;
          buf[idx + 3] = 255;
        }
      } else {
        buf[idx + 3] = 0;
      }
    }
  }

  return nativeImage.createFromBitmap(buf, { width: size, height: size });
}

const ALLOWED_SETTING_PREFIXES = ['ms-settings:', 'windowsdefender:'];
const ALLOWED_GAME_URI_PREFIXES = ['steam://', 'com.epicgames.launcher://'];

let mainWindow: BrowserWindow | null = null;
let overlayWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let isQuitting = false;
let restoreInProgressOnQuit = false;
let latestState: AppState | null = null;
let registeredToggleHotkey: string | null = null;
let registeredOverlayHotkey: string | null = null;

let sessionManager: SessionManager;
let telemetryService: TelemetryService;
let fpsMonitor: FpsMonitor;
let gameWatcher: GameWatcher;
let xinputListener: XInputChordListener;

function sendNotification(title: string, body: string): void {
  if (Notification.isSupported()) {
    new Notification({ title, body, silent: true }).show();
  }
}

function getPrimaryRefreshHz(): number | null {
  try {
    const hz = screen.getPrimaryDisplay().displayFrequency;
    return hz && hz > 0 ? hz : null;
  } catch {
    return null;
  }
}

function computeOverlayBounds(settings: AppSettings): Electron.Rectangle {
  const isDetailed = settings.overlayLayout === 'detailed';
  const width = isDetailed ? 560 : 490;
  const height = isDetailed ? 86 : 56;

  if (settings.overlayPosition) {
    return {
      x: settings.overlayPosition.x,
      y: settings.overlayPosition.y,
      width,
      height
    };
  }

  const corner: OverlayCorner = settings.overlayCorner;
  const margin = 16;
  const wa = screen.getPrimaryDisplay().workArea;

  const x =
    corner === 'top-left' || corner === 'bottom-left'
      ? wa.x + margin
      : wa.x + wa.width - width - margin;
  const y =
    corner === 'top-left' || corner === 'top-right'
      ? wa.y + margin
      : wa.y + wa.height - height - margin;

  return { x, y, width, height };
}

function syncBackgroundMonitors(): void {
  if (!telemetryService) return;
  const mainVisible = Boolean(
    mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible() && !mainWindow.isMinimized()
  );
  const overlayAlive = Boolean(overlayWindow && !overlayWindow.isDestroyed());
  const sessionActive = Boolean(sessionManager?.isGamingModeActive());

  telemetryService.setPaused(!mainVisible && !overlayAlive && !sessionActive);

  if (fpsMonitor) {
    if ((sessionActive || overlayAlive) && fpsMonitor.isAvailable()) {
      fpsMonitor.start();
    } else {
      fpsMonitor.stop();
    }
  }
}

function createOverlayWindow(): void {
  const settings = sessionManager.getSettings();
  const bounds = computeOverlayBounds(settings);

  if (overlayWindow && !overlayWindow.isDestroyed()) {
    overlayWindow.setBounds(bounds);
    overlayWindow.showInactive();
    sessionManager.setOverlayVisible(true);
    syncBackgroundMonitors();
    return;
  }

  overlayWindow = new BrowserWindow({
    ...bounds,
    transparent: true,
    frame: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    focusable: false,
    resizable: false,
    movable: false,
    hasShadow: false,
    backgroundColor: '#00000000',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
      sandbox: false
    }
  });

  overlayWindow.setAlwaysOnTop(true, 'screen-saver');
  overlayWindow.setIgnoreMouseEvents(true);
  overlayWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });

  overlayWindow.on('moved', () => {
    if (!overlayWindow || overlayWindow.isDestroyed()) return;
    const [x, y] = overlayWindow.getPosition();
    sessionManager.updateSettings({ overlayPosition: { x, y } });
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    void overlayWindow.loadURL(`${devUrl}#/overlay`);
  } else {
    void overlayWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'), {
      hash: '/overlay'
    });
  }

  overlayWindow.on('closed', () => {
    overlayWindow = null;
    sessionManager?.setOverlayVisible(false);
    syncBackgroundMonitors();
  });

  sessionManager.setOverlayVisible(true);
  syncBackgroundMonitors();
}

function destroyOverlayWindow(): void {
  if (overlayWindow && !overlayWindow.isDestroyed()) {
    overlayWindow.destroy();
  }
  overlayWindow = null;
  sessionManager?.setOverlayVisible(false);
  syncBackgroundMonitors();
}

function toggleOverlay(): boolean {
  if (overlayWindow && !overlayWindow.isDestroyed()) {
    destroyOverlayWindow();
    return false;
  }
  createOverlayWindow();
  return true;
}

function setOverlayUnlocked(unlocked: boolean): boolean {
  if (!overlayWindow || overlayWindow.isDestroyed()) {
    if (unlocked) createOverlayWindow();
    else {
      sessionManager.setOverlayUnlocked(false);
      return false;
    }
  }
  if (!overlayWindow || overlayWindow.isDestroyed()) return false;

  overlayWindow.setIgnoreMouseEvents(!unlocked);
  overlayWindow.setFocusable(unlocked);
  overlayWindow.setMovable(unlocked);
  if (unlocked) {
    overlayWindow.show();
  }
  sessionManager.setOverlayUnlocked(unlocked);
  return unlocked;
}

function applyGlobalHotkeys(settings: AppSettings): void {
  if (registeredToggleHotkey) {
    globalShortcut.unregister(registeredToggleHotkey);
    registeredToggleHotkey = null;
  }
  if (registeredOverlayHotkey) {
    globalShortcut.unregister(registeredOverlayHotkey);
    registeredOverlayHotkey = null;
  }

  if (settings.globalHotkeyEnabled && settings.globalHotkey.trim()) {
    const accel = settings.globalHotkey.trim();
    try {
      const ok = globalShortcut.register(accel, () => {
        if (sessionManager.isGamingModeActive()) {
          void sessionManager.restoreSession('manual').then(() => {
            sendNotification('Gaming Mode Restored', 'Original system settings restored via hotkey.');
          });
        } else {
          void sessionManager.engageGamingMode('manual').then(() => {
            sendNotification('Gaming Mode Engaged', 'Laptop resources optimized via hotkey.');
          });
        }
      });
      if (ok) registeredToggleHotkey = accel;
    } catch {
      registeredToggleHotkey = null;
    }
  }

  if (settings.overlayHotkey.trim()) {
    const overlayAccel = settings.overlayHotkey.trim();
    if (overlayAccel.toLowerCase() !== (registeredToggleHotkey || '').toLowerCase()) {
      try {
        const ok = globalShortcut.register(overlayAccel, () => {
          toggleOverlay();
        });
        if (ok) registeredOverlayHotkey = overlayAccel;
      } catch {
        registeredOverlayHotkey = null;
      }
    }
  }
}

function applyLoginItemSettings(settings: AppSettings): void {
  if (!app.isPackaged) return;
  try {
    app.setLoginItemSettings({
      openAtLogin: settings.startWithWindows,
      args: ['--minimized']
    });
  } catch {
    // Non-fatal
  }
}

function updateTrayMenu(): void {
  if (!tray || !latestState) return;

  const active = latestState.gamingModeActive;
  tray.setImage(createTrayIcon(active));
  tray.setToolTip(
    active
      ? `GameMode Optimizer — ACTIVE${latestState.snapshot?.detectedGame ? ` (${latestState.snapshot.detectedGame})` : ''}`
      : 'GameMode Optimizer — Idle'
  );

  const menu = Menu.buildFromTemplate([
    {
      label: active
        ? `Status: ACTIVE${latestState.timerResolutionActiveMs ? ` · ${latestState.timerResolutionActiveMs}ms` : ''}`
        : `Status: Idle${latestState.onBattery ? ' · Battery' : ''}`,
      enabled: false
    },
    { type: 'separator' },
    {
      label: active ? 'Restore Original System' : 'Engage Gaming Mode',
      click: () => {
        if (active) void sessionManager.restoreSession('manual');
        else void sessionManager.engageGamingMode('manual');
      }
    },
    {
      label: latestState.overlayVisible ? 'Hide In-Game HUD' : 'Show In-Game HUD',
      click: () => {
        toggleOverlay();
      }
    },
    {
      label: 'Purge Standby Cache',
      click: () => {
        void sessionManager.purgeStandbyListNow().then((res) => {
          sendNotification('Standby List Cleaner', res.message);
        });
      }
    },
    {
      label: 'Show Dashboard',
      click: () => showWindow()
    },
    { type: 'separator' },
    {
      label: active ? 'Restore & Quit' : 'Quit',
      click: () => {
        isQuitting = true;
        app.quit();
      }
    }
  ]);

  tray.setContextMenu(menu);
}

function showWindow(): void {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createWindow();
    return;
  }
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
  syncBackgroundMonitors();
}

function broadcastState(state: AppState): void {
  latestState = state;
  updateTrayMenu();
  syncBackgroundMonitors();
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('gm:stateChanged', state);
  }
  if (overlayWindow && !overlayWindow.isDestroyed()) {
    overlayWindow.webContents.send('gm:stateChanged', state);
  }
}

function handleTelemetry(snapshot: TelemetrySnapshot): void {
  sessionManager?.recordTelemetrySample(snapshot);
  if (mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible()) {
    mainWindow.webContents.send('gm:telemetry', snapshot);
  }
  if (overlayWindow && !overlayWindow.isDestroyed()) {
    overlayWindow.webContents.send('gm:telemetry', snapshot);
  }
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1260,
    height: 830,
    minWidth: 960,
    minHeight: 640,
    frame: false,
    icon: path.join(__dirname, '..', 'build', 'icon.ico'),
    backgroundColor: '#09090b',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: true,
      sandbox: false
    }
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    void mainWindow.loadURL(devUrl);
  } else {
    void mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
    syncBackgroundMonitors();
  });

  mainWindow.on('close', (event) => {
    const minimizeToTray = sessionManager?.getSettings().minimizeToTray ?? true;
    if (!isQuitting && minimizeToTray) {
      event.preventDefault();
      const win = mainWindow;
      mainWindow = null;
      win?.destroy();
      syncBackgroundMonitors();
    }
  });

  mainWindow.on('show', () => syncBackgroundMonitors());
  mainWindow.on('minimize', () => syncBackgroundMonitors());
  mainWindow.on('restore', () => syncBackgroundMonitors());
  mainWindow.on('closed', () => {
    mainWindow = null;
    syncBackgroundMonitors();
  });
}

function createTray(): void {
  tray = new Tray(createTrayIcon(false));
  tray.on('double-click', () => showWindow());
  updateTrayMenu();
}

function registerIpcHandlers(): void {
  const userDataDir = app.getPath('userData');

  ipcMain.handle('gm:getState', () => sessionManager.getState());

  ipcMain.handle('gm:updateSettings', (_event, partial: Partial<AppSettings>) => {
    const prev = sessionManager.getSettings();
    const nextState = sessionManager.updateSettings(partial);
    const next = nextState.settings;
    if (
      prev.globalHotkeyEnabled !== next.globalHotkeyEnabled ||
      prev.globalHotkey !== next.globalHotkey ||
      prev.overlayHotkey !== next.overlayHotkey
    ) {
      applyGlobalHotkeys(next);
    }
    if (prev.startWithWindows !== next.startWithWindows) {
      applyLoginItemSettings(next);
    }
    if (prev.pingHost !== next.pingHost) {
      telemetryService.setPingHost(next.pingHost);
    }
    if (prev.presentMonPath !== next.presentMonPath) {
      fpsMonitor.setCustomPath(next.presentMonPath);
    }
    if (prev.globalControllerChordEnabled !== next.globalControllerChordEnabled) {
      if (next.globalControllerChordEnabled) xinputListener.start();
      else xinputListener.stop();
    }
    if (partial.overlayCorner !== undefined) {
      sessionManager.updateSettings({ overlayPosition: null });
      if (overlayWindow && !overlayWindow.isDestroyed()) {
        overlayWindow.setBounds(computeOverlayBounds({ ...next, overlayPosition: null }));
      }
    } else if (
      prev.overlayLayout !== next.overlayLayout &&
      overlayWindow &&
      !overlayWindow.isDestroyed()
    ) {
      overlayWindow.setBounds(computeOverlayBounds(next));
    }
    if (partial.overlayEnabled !== undefined) {
      if (partial.overlayEnabled) createOverlayWindow();
      else destroyOverlayWindow();
    }
    return nextState;
  });

  ipcMain.handle('gm:engage', () => sessionManager.engageGamingMode('manual'));
  ipcMain.handle('gm:restore', () => sessionManager.restoreSession('manual'));
  ipcMain.handle('gm:dismissStale', () => sessionManager.dismissStaleSnapshot());

  ipcMain.handle('gm:listProcesses', () => {
    const settings = sessionManager.getSettings();
    return listProcessGroups(settings.killTargets, settings.safelist, settings.watchedGames);
  });

  ipcMain.handle('gm:closeProcess', async (_event, name: string) => {
    const settings = sessionManager.getSettings();
    const res = await closeProcessesByNames([name], settings.safelist);
    if (res.closed.length > 0) {
      sessionManager.addLog('success', 'process', `Closed ${res.closed.join(', ')}.`);
    } else if (res.failed.length > 0) {
      sessionManager.addLog('warn', 'process', `Could not close ${name}: ${res.failed[0].reason}`);
    }
    broadcastState(sessionManager.getState());
    return res;
  });

  ipcMain.handle('gm:trimRam', async () => {
    const state = sessionManager.getState();
    const excludeGames = Array.from(
      new Set([...state.settings.watchedGames, ...state.activeDetectedGames])
    );
    const res = await trimWorkingSets(excludeGames);
    sessionManager.addLog(
      'success',
      'ram',
      `Trimmed ${res.trimmedCount} process working sets (~${res.freedMB} MB freed; active games excluded).`
    );
    broadcastState(sessionManager.getState());
    return res;
  });

  ipcMain.handle('gm:purgeStandby', () => sessionManager.purgeStandbyListNow());

  ipcMain.handle('gm:flushDns', async () => {
    const res = await flushDns();
    sessionManager.addLog(res.ok ? 'success' : 'error', 'tweaks', res.message);
    broadcastState(sessionManager.getState());
    return res;
  });

  ipcMain.handle('gm:setPowerPlan', (_event, guid: string) =>
    sessionManager.setPowerPlanManual(guid)
  );

  ipcMain.handle('gm:refreshTelemetry', () => telemetryService.collect(true));
  ipcMain.handle('gm:refreshHealthAudit', () => sessionManager.refreshHealthAudit());
  ipcMain.handle('gm:refreshHardware', () => sessionManager.refreshHardwareOptions());

  ipcMain.handle('gm:openWindowsSetting', async (_event, uri: string) => {
    if (
      typeof uri === 'string' &&
      ALLOWED_SETTING_PREFIXES.some((prefix) => uri.toLowerCase().startsWith(prefix))
    ) {
      await shell.openExternal(uri);
    }
  });

  ipcMain.handle('gm:clearLogs', () => sessionManager.clearLogs());
  ipcMain.handle('gm:clearHistory', () => sessionManager.clearSessionHistory());

  ipcMain.handle('gm:toggleOverlay', () => toggleOverlay());
  ipcMain.handle('gm:setOverlayUnlocked', (_event, unlocked: boolean) =>
    setOverlayUnlocked(unlocked)
  );
  ipcMain.handle('gm:scanGames', () => scanInstalledGames());
  ipcMain.handle('gm:cleanShaderCache', () => sessionManager.cleanShaderCachesNow());
  ipcMain.handle('gm:setRefreshRate', (_event, hz: number) =>
    sessionManager.setRefreshRateManual(hz)
  );

  ipcMain.handle(
    'gm:launchGame',
    async (
      _event,
      game: { exeName: string; launchUri?: string | null; exePath?: string | null; launchArgs?: string | null }
    ) => {
      // Ensure game is watched so auto-restore triggers on exit
      const settings = sessionManager.getSettings();
      if (!settings.watchedGames.some((g) => g.toLowerCase() === game.exeName.toLowerCase())) {
        sessionManager.updateSettings({
          watchedGames: [...settings.watchedGames, game.exeName]
        });
      }

      const profile = settings.gameProfiles.find(
        (p) => p.exeName.toLowerCase() === game.exeName.toLowerCase()
      );
      const launchArgs = (game.launchArgs ?? profile?.launchArgs ?? '').trim();

      if (!sessionManager.isGamingModeActive()) {
        await sessionManager.engageGamingMode('auto', game.exeName);
      }

      if (
        game.launchUri &&
        ALLOWED_GAME_URI_PREFIXES.some((prefix) => game.launchUri!.toLowerCase().startsWith(prefix))
      ) {
        let uri = game.launchUri;
        if (launchArgs && uri.toLowerCase().startsWith('steam://run/')) {
          uri = `${uri.replace(/\/+$/, '')}//${encodeURIComponent(launchArgs)}/`;
        }
        await shell.openExternal(uri);
        return { ok: true, message: `Gaming Mode engaged — launching ${game.exeName}...` };
      }

      if (game.exePath && game.exePath.toLowerCase().endsWith('.exe') && fs.existsSync(game.exePath)) {
        if (launchArgs) {
          try {
            const parsedArgs = parseLaunchArgs(launchArgs);
            const child = spawn(game.exePath, parsedArgs, {
              cwd: path.dirname(game.exePath),
              detached: true,
              stdio: 'ignore'
            });
            child.unref();
            return { ok: true, message: `Gaming Mode engaged — launched ${game.exeName}.` };
          } catch (err) {
            return {
              ok: false,
              message: err instanceof Error ? err.message : `Failed to launch ${game.exeName}.`
            };
          }
        }
        const err = await shell.openPath(game.exePath);
        return err
          ? { ok: false, message: err }
          : { ok: true, message: `Gaming Mode engaged — launched ${game.exeName}.` };
      }

      return { ok: false, message: 'No launcher URI or executable path available.' };
    }
  );

  ipcMain.handle('gm:runNetworkTest', (_event, host?: string) => {
    const target = host || sessionManager.getSettings().pingHost || '1.1.1.1';
    return telemetryService.getNetworkMonitor().runBurstTest(target, 20);
  });

  ipcMain.handle('gm:listStartup', () => listStartupItems(userDataDir));
  ipcMain.handle('gm:toggleStartup', async (_event, item: StartupItem, enabled: boolean) => {
    const res = await toggleStartupItem(userDataDir, item, enabled);
    sessionManager.addLog(res.ok ? 'success' : 'warn', 'tweaks', res.message);
    broadcastState(sessionManager.getState());
    return res;
  });

  ipcMain.handle('gm:exportConfig', async () => {
    const opts: Electron.SaveDialogOptions = {
      title: 'Export GameMode Optimizer Config',
      defaultPath: 'gamemode-optimizer-config.json',
      filters: [{ name: 'JSON Files', extensions: ['json'] }]
    };
    const res = mainWindow
      ? await dialog.showSaveDialog(mainWindow, opts)
      : await dialog.showSaveDialog(opts);
    if (res.canceled || !res.filePath) return { ok: false };
    fs.writeFileSync(res.filePath, JSON.stringify(sessionManager.getSettings(), null, 2), 'utf8');
    sessionManager.addLog('success', 'session', `Exported config to ${path.basename(res.filePath)}.`);
    broadcastState(sessionManager.getState());
    return { ok: true, path: res.filePath };
  });

  ipcMain.handle('gm:importConfig', async () => {
    const opts: Electron.OpenDialogOptions = {
      title: 'Import GameMode Optimizer Config',
      filters: [{ name: 'JSON Files', extensions: ['json'] }],
      properties: ['openFile']
    };
    const res = mainWindow
      ? await dialog.showOpenDialog(mainWindow, opts)
      : await dialog.showOpenDialog(opts);
    if (res.canceled || res.filePaths.length === 0) return { ok: false };
    try {
      const parsed = JSON.parse(fs.readFileSync(res.filePaths[0], 'utf8')) as Partial<AppSettings>;
      const next = sessionManager.updateSettings(parsed);
      applyGlobalHotkeys(next.settings);
      applyLoginItemSettings(next.settings);
      telemetryService.setPingHost(next.settings.pingHost);
      fpsMonitor.setCustomPath(next.settings.presentMonPath);
      sessionManager.addLog('success', 'session', `Imported config from ${path.basename(res.filePaths[0])}.`);
      broadcastState(sessionManager.getState());
      return { ok: true, state: sessionManager.getState() };
    } catch (err) {
      return { ok: false, message: err instanceof Error ? err.message : 'Invalid JSON config file.' };
    }
  });

  ipcMain.handle('gm:exportHistory', async (_event, format: 'csv' | 'json') => {
    const history = sessionManager.getState().sessionHistory;
    const ext = format === 'csv' ? 'csv' : 'json';
    const opts: Electron.SaveDialogOptions = {
      title: `Export Session History (${ext.toUpperCase()})`,
      defaultPath: `gamemode-sessions.${ext}`,
      filters: [{ name: ext.toUpperCase(), extensions: [ext] }]
    };
    const res = mainWindow
      ? await dialog.showSaveDialog(mainWindow, opts)
      : await dialog.showSaveDialog(opts);
    if (res.canceled || !res.filePath) return { ok: false };

    if (format === 'json') {
      fs.writeFileSync(res.filePath, JSON.stringify(history, null, 2), 'utf8');
    } else {
      const header =
        'StartedAt,EndedAt,DurationSec,Trigger,Game,AvgFps,Low1PercentFps,AvgCpuPercent,PeakCpuPercent,PeakRamPercent,PeakGpuTempC,RamFreedMB,StandbyPurges';
      const rows = history.map((s) =>
        [
          s.startedAt,
          s.endedAt,
          s.durationSec,
          s.trigger,
          `"${(s.detectedGame || 'Manual').replace(/"/g, '""')}"`,
          s.avgFps ?? '',
          s.low1PercentFps ?? '',
          s.avgCpuPercent,
          s.peakCpuPercent,
          s.peakRamPercent,
          s.peakGpuTempC ?? '',
          s.ramFreedMB,
          s.standbyPurges
        ].join(',')
      );
      fs.writeFileSync(res.filePath, [header, ...rows].join('\r\n'), 'utf8');
    }
    return { ok: true, path: res.filePath };
  });

  ipcMain.handle('gm:pickPresentMon', async () => {
    const opts: Electron.OpenDialogOptions = {
      title: 'Select PresentMon.exe',
      filters: [{ name: 'PresentMon Executable', extensions: ['exe'] }],
      properties: ['openFile']
    };
    const res = mainWindow
      ? await dialog.showOpenDialog(mainWindow, opts)
      : await dialog.showOpenDialog(opts);
    if (res.canceled || res.filePaths.length === 0) return { ok: false };
    const chosen = res.filePaths[0];
    fpsMonitor.setCustomPath(chosen);
    sessionManager.updateSettings({ presentMonPath: chosen });
    syncBackgroundMonitors();
    sessionManager.notifyStateChanged();
    return { ok: true, path: chosen };
  });

  ipcMain.handle('gm:downloadPresentMon', async () => {
    const res = await downloadOfficialPresentMon(userDataDir);
    if (res.ok && res.path) {
      fpsMonitor.setCustomPath(res.path);
      sessionManager.updateSettings({ presentMonPath: res.path });
      sessionManager.addLog('success', 'tweaks', res.message);
      syncBackgroundMonitors();
      broadcastState(sessionManager.getState());
    }
    return res;
  });

  ipcMain.handle('gm:pickGameCoverArt', async (_event, exeName: string) => {
    const opts: Electron.OpenDialogOptions = {
      title: `Select Cover Art for ${exeName}`,
      filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp'] }],
      properties: ['openFile']
    };
    const res = mainWindow
      ? await dialog.showOpenDialog(mainWindow, opts)
      : await dialog.showOpenDialog(opts);
    if (res.canceled || res.filePaths.length === 0) return { ok: false };
    const file = res.filePaths[0];
    const stat = fs.statSync(file);
    if (stat.size > 4 * 1024 * 1024) {
      return { ok: false, message: 'Image must be smaller than 4 MB.' };
    }
    const ext = path.extname(file).toLowerCase().replace('.', '');
    const mime = ext === 'jpg' ? 'image/jpeg' : `image/${ext}`;
    const dataUrl = `data:${mime};base64,${fs.readFileSync(file).toString('base64')}`;
    const currentArt = sessionManager.getSettings().customGameArt || {};
    sessionManager.updateSettings({
      customGameArt: { ...currentArt, [exeName.toLowerCase()]: dataUrl }
    });
    return { ok: true, dataUrl };
  });

  ipcMain.handle('gm:refreshBatteryHealth', () => sessionManager.refreshBatteryHealth());

  ipcMain.handle('gm:getRouterInfo', () => getRouterNetworkInfo());
  ipcMain.handle('gm:runSpeedTest', () => runQuickSpeedTest());
  ipcMain.handle('gm:openRouterAdmin', async (_event, gatewayIp: string) => {
    if (!isPrivateLanIp(gatewayIp)) {
      return { ok: false, message: 'Blocked: invalid or non-LAN gateway address.' };
    }
    await shell.openExternal(`http://${gatewayIp.trim()}`);
    return { ok: true };
  });

  ipcMain.handle('gm:getGameArt', (_event, appId: string) => resolveSteamArtworkDataUrls(appId));
  ipcMain.handle('gm:resolveGameArt', (_event, title: string, appId?: string | null) =>
    resolveGameArtworkByTitle(userDataDir, title, appId)
  );
  ipcMain.handle('gm:checkForUpdates', () => checkForGithubUpdate(app.getVersion()));
  ipcMain.handle('gm:installUpdate', async (_event, downloadUrl: string, assetName: string) => {
    const res = await downloadAndLaunchInstaller(downloadUrl, assetName);
    sessionManager.addLog(res.ok ? 'success' : 'warn', 'session', res.message);
    broadcastState(sessionManager.getState());
    return res;
  });
  ipcMain.handle('gm:openExternalUrl', async (_event, url: string) => {
    if (typeof url === 'string' && url.startsWith(ALLOWED_RELEASE_PREFIX)) {
      await shell.openExternal(url);
      return { ok: true };
    }
    return { ok: false, message: 'Blocked: URL not allowed.' };
  });
  ipcMain.on('gm:winSetFullScreen', (_event, fullScreen: boolean) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.setFullScreen(Boolean(fullScreen));
    }
  });

  ipcMain.handle('gm:pickGameExe', async () => {
    const opts: Electron.OpenDialogOptions = {
      title: 'Select Game Executable',
      filters: [{ name: 'Windows Executables', extensions: ['exe'] }],
      properties: ['openFile']
    };
    const result = mainWindow
      ? await dialog.showOpenDialog(mainWindow, opts)
      : await dialog.showOpenDialog(opts);
    if (result.canceled || result.filePaths.length === 0) return null;
    return path.basename(result.filePaths[0]);
  });

  ipcMain.handle('gm:relaunchAsAdmin', async () => {
    const args = process.argv.slice(1);
    const res = await relaunchAsAdmin(process.execPath, args);
    if (res.ok) {
      isQuitting = true;
      app.quit();
    }
    return res;
  });

  ipcMain.on('gm:winMinimize', () => mainWindow?.minimize());
  ipcMain.on('gm:winMaximize', () => {
    if (!mainWindow) return;
    if (mainWindow.isMaximized()) mainWindow.unmaximize();
    else mainWindow.maximize();
  });
  ipcMain.on('gm:winClose', () => mainWindow?.close());
  ipcMain.on('gm:quitApp', () => {
    isQuitting = true;
    app.quit();
  });
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    showWindow();
  });

  app.whenReady().then(async () => {
    if (process.platform === 'win32') {
      app.setAppUserModelId('com.gamemode.optimizer');
    }

    fpsMonitor = new FpsMonitor(app.getPath('userData'));
    telemetryService = new TelemetryService(
      (snap) => handleTelemetry(snap),
      () => fpsMonitor.getLatest()
    );

    sessionManager = new SessionManager(app.getPath('userData'), {
      onChange: (state) => broadcastState(state),
      onPowerPlanChanged: () => telemetryService.invalidatePowerPlanCache(),
      onNotify: sendNotification,
      getDisplayRefreshHz: getPrimaryRefreshHz,
      isPresentMonAvailable: () => fpsMonitor.isAvailable(),
      onAutoShowOverlay: () => createOverlayWindow()
    });

    latestState = await sessionManager.init();
    fpsMonitor.setCustomPath(latestState.settings.presentMonPath);
    telemetryService.setPingHost(latestState.settings.pingHost);
    sessionManager.setOnBattery(powerMonitor.isOnBatteryPower());

    powerMonitor.on('on-battery', () => sessionManager.setOnBattery(true));
    powerMonitor.on('on-ac', () => sessionManager.setOnBattery(false));

    applyGlobalHotkeys(latestState.settings);
    applyLoginItemSettings(latestState.settings);

    registerIpcHandlers();
    createTray();

    const startMinimized = process.argv.includes('--minimized');
    if (!startMinimized) {
      createWindow();
    }
    if (latestState.settings.overlayEnabled) {
      createOverlayWindow();
    }

    telemetryService.start(1500);
    syncBackgroundMonitors();

    gameWatcher = new GameWatcher(sessionManager, sendNotification);
    gameWatcher.start();

    xinputListener = new XInputChordListener(() => {
      showWindow();
      setTimeout(() => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('gm:enterConsoleMode');
        }
      }, 250);
    });
    if (latestState.settings.globalControllerChordEnabled) {
      xinputListener.start();
    }
  });

  app.on('will-quit', () => {
    globalShortcut.unregisterAll();
  });

  app.on('before-quit', (event) => {
    isQuitting = true;
    telemetryService?.stop();
    fpsMonitor?.stop();
    gameWatcher?.stop();
    xinputListener?.stop();
    destroyOverlayWindow();

    if (sessionManager?.isGamingModeActive() && !restoreInProgressOnQuit) {
      event.preventDefault();
      restoreInProgressOnQuit = true;
      void sessionManager.restoreSession('app-exit').finally(() => {
        app.quit();
      });
    }
  });

  app.on('window-all-closed', () => {
    const minimizeToTray = sessionManager?.getSettings().minimizeToTray ?? true;
    if (!minimizeToTray || isQuitting) {
      app.quit();
    }
  });
}
