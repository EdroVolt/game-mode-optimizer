import {
  app,
  BrowserWindow,
  globalShortcut,
  Menu,
  nativeImage,
  Notification,
  powerMonitor,
  protocol,
  screen,
  session,
  shell,
  Tray
} from 'electron';
import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import type {
  AppSettings,
  AppState,
  DiscoveredGame,
  OverlayCorner,
  TelemetrySnapshot
} from './types';
import { registerIpcHandlers } from './ipc/registerIpc';
import {
  cleanCacheCategoriesAsync,
  getDefaultCacheCategories,
  shouldRunScheduledCleanup
} from './services/cacheCleaner';
import {
  migrateLegacyCustomGameArt,
  pruneOrphanedCustomArtAsync,
  pruneStaleUpdateDirsAsync,
  registerCustomArtProtocol
} from './services/customArt';
import { FpsMonitor } from './services/fpsMonitor';
import { scanInstalledGames } from './services/gameScanner';
import { GameWatcher } from './services/gameWatcher';
import { RotatingFileLogger } from './services/logger';
import { writePortableBundleToFolder } from './services/portableSync';
import { SessionManager } from './services/sessionManager';
import { TelemetryService } from './services/telemetry';
import { stopWin32Worker } from './services/win32Worker';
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

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'gm-art',
    privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true }
  }
]);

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

const ALLOWED_GAME_URI_PREFIXES = ['steam://', 'com.epicgames.launcher://'];

let mainWindow: BrowserWindow | null = null;
let overlayWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let isQuitting = false;
let restoreInProgressOnQuit = false;
let latestState: AppState | null = null;
let registeredToggleHotkey: string | null = null;
let registeredOverlayHotkey: string | null = null;
let cachedDiscoveredGames: DiscoveredGame[] = [];
let benchmarkTimer: NodeJS.Timeout | null = null;
let overlaySaveTimer: NodeJS.Timeout | null = null;

let sessionManager: SessionManager;
let telemetryService: TelemetryService;
let fpsMonitor: FpsMonitor;
let gameWatcher: GameWatcher;
let xinputListener: XInputChordListener;
let fileLogger: RotatingFileLogger;

function hardenWindowNavigation(win: BrowserWindow): void {
  const devUrl = process.env.VITE_DEV_SERVER_URL;
  const allowedProdFile = path.resolve(path.join(__dirname, '..', 'dist', 'index.html'));
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (event, targetUrl) => {
    let allowed = false;
    try {
      const target = new URL(targetUrl);
      if (devUrl) {
        allowed = target.origin === new URL(devUrl).origin;
      } else if (target.protocol === 'file:') {
        allowed = path.resolve(fileURLToPath(targetUrl)) === allowedProdFile;
      }
    } catch {
      allowed = false;
    }
    if (!allowed) {
      event.preventDefault();
      fileLogger?.warn(`Blocked unexpected navigation to: ${targetUrl}`);
    }
  });
}

function configureContentSecurityPolicy(): void {
  const devUrl = process.env.VITE_DEV_SERVER_URL;
  const csp = devUrl
    ? "default-src 'self' 'unsafe-inline' 'unsafe-eval' http://localhost:5173 ws://localhost:5173; img-src 'self' data: blob: gm-art: https: http://localhost:5173; style-src 'self' 'unsafe-inline'; font-src 'self' data:; connect-src 'self' http://localhost:5173 ws://localhost:5173 https:;"
    : "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data: blob: gm-art: https:; connect-src 'self' https:;";

  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': [csp]
      }
    });
  });
}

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
    const { x, y } = settings.overlayPosition;
    const displays = screen.getAllDisplays();
    const visibleOnAny = displays.some((d) => {
      const wa = d.workArea;
      return x >= wa.x - 40 && x < wa.x + wa.width - 40 && y >= wa.y - 20 && y < wa.y + wa.height - 20;
    });
    if (visibleOnAny) {
      return { x, y, width, height };
    }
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
  const benchRunning = Boolean(sessionManager?.getState().benchmark.running);

  telemetryService.setPaused(!mainVisible && !overlayAlive && !sessionActive && !benchRunning);
  telemetryService.setLowOverheadMode((sessionActive || overlayAlive) && !mainVisible);

  if (fpsMonitor) {
    if ((sessionActive || overlayAlive || benchRunning) && fpsMonitor.isAvailable()) {
      fpsMonitor.start();
    } else {
      fpsMonitor.stop();
    }
  }
}

async function launchGameInternal(game: {
  exeName: string;
  launchUri?: string | null;
  exePath?: string | null;
  launchArgs?: string | null;
}): Promise<{ ok: boolean; message: string }> {
  const settings = sessionManager.getSettings();
  const discoveredMatch = cachedDiscoveredGames.find(
    (g) => g.exeName.toLowerCase() === game.exeName.toLowerCase()
  );
  const trustedLaunchUri = discoveredMatch
    ? discoveredMatch.launchUri
    : game.launchUri &&
        (/^steam:\/\/rungameid\/\d+$/i.test(game.launchUri) ||
          game.launchUri.toLowerCase().startsWith('com.epicgames.launcher://apps/'))
      ? game.launchUri
      : null;
  const trustedExePath = discoveredMatch ? discoveredMatch.exePath : null;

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
    trustedLaunchUri &&
    ALLOWED_GAME_URI_PREFIXES.some((prefix) => trustedLaunchUri.toLowerCase().startsWith(prefix))
  ) {
    let uri = trustedLaunchUri;
    if (launchArgs && uri.toLowerCase().startsWith('steam://run/')) {
      uri = `${uri.replace(/\/+$/, '')}//${encodeURIComponent(launchArgs)}/`;
    }
    await shell.openExternal(uri);
    return { ok: true, message: `Gaming Mode engaged — launching ${game.exeName}...` };
  }

  if (trustedExePath && trustedExePath.toLowerCase().endsWith('.exe') && fs.existsSync(trustedExePath)) {
    if (launchArgs) {
      try {
        const parsedArgs = parseLaunchArgs(launchArgs);
        const child = spawn(trustedExePath, parsedArgs, {
          cwd: path.dirname(trustedExePath),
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
    const err = await shell.openPath(trustedExePath);
    return err
      ? { ok: false, message: err }
      : { ok: true, message: `Gaming Mode engaged — launched ${game.exeName}.` };
  }

  return { ok: false, message: 'No launcher URI or executable path available.' };
}

function stopBenchmarkInternal() {
  if (benchmarkTimer) {
    clearInterval(benchmarkTimer);
    benchmarkTimer = null;
  }
  const frames = fpsMonitor ? fpsMonitor.stopBenchmarkCapture() : [];
  const summary = sessionManager.finishBenchmark(frames);
  syncBackgroundMonitors();
  if (summary) {
    sendNotification(
      'Benchmark Complete',
      `${summary.detectedGame}: ${summary.avgFps ?? '—'} FPS avg · ${summary.low1PercentFps ?? '—'} 1% low · ${summary.stutterCount ?? 0} stutters`
    );
  }
  return summary;
}

function startBenchmarkInternal(durationSec = 60, label?: string) {
  if (benchmarkTimer) {
    clearInterval(benchmarkTimer);
    benchmarkTimer = null;
  }
  const state = sessionManager.startBenchmark(durationSec, label);
  if (fpsMonitor?.isAvailable()) {
    fpsMonitor.start();
    fpsMonitor.startBenchmarkCapture();
  }
  syncBackgroundMonitors();
  benchmarkTimer = setInterval(() => {
    const done = sessionManager.tickBenchmarkElapsed();
    if (done) {
      stopBenchmarkInternal();
    }
  }, 1000);
  return state;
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
      sandbox: true
    }
  });

  hardenWindowNavigation(overlayWindow);

  overlayWindow.setAlwaysOnTop(true, 'screen-saver');
  overlayWindow.setIgnoreMouseEvents(true);
  overlayWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });

  overlayWindow.on('moved', () => {
    if (!overlayWindow || overlayWindow.isDestroyed()) return;
    if (overlaySaveTimer) clearTimeout(overlaySaveTimer);
    overlaySaveTimer = setTimeout(() => {
      overlaySaveTimer = null;
      if (!overlayWindow || overlayWindow.isDestroyed()) return;
      const [x, y] = overlayWindow.getPosition();
      sessionManager.updateSettings({ overlayPosition: { x, y } });
    }, 300);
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

function applySettingsSideEffects(
  prev: AppSettings,
  next: AppSettings,
  partial?: Partial<AppSettings>
): void {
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
  if (partial?.overlayCorner !== undefined || prev.overlayCorner !== next.overlayCorner) {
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
  if (partial?.overlayEnabled !== undefined || prev.overlayEnabled !== next.overlayEnabled) {
    if (next.overlayEnabled) createOverlayWindow();
    else destroyOverlayWindow();
  }
  if (partial && next.autoSyncOnChange && next.syncFolderPath) {
    writePortableBundleToFolder(next.syncFolderPath, next, app.getVersion());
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

  const favs = latestState.settings.favoriteGames || [];
  const favMenuItems: Electron.MenuItemConstructorOptions[] =
    favs.length === 0
      ? [{ label: '(No favorites pinned)', enabled: false }]
      : favs.slice(0, 10).map((exe) => {
          const match = cachedDiscoveredGames.find(
            (g) => g.exeName.toLowerCase() === exe.toLowerCase()
          );
          return {
            label: match ? match.title : exe.replace(/\.exe$/i, ''),
            click: () => {
              void launchGameInternal({
                exeName: match?.exeName || exe,
                launchUri: match?.launchUri,
                exePath: match?.exePath
              }).then((res) => sendNotification('Quick Launch', res.message));
            }
          };
        });

  const customProfiles = latestState.settings.customProfiles || [];
  const activeProfileId = latestState.settings.activeCustomProfileId;
  const profileItems: Electron.MenuItemConstructorOptions[] = [
    {
      label: 'Global Default',
      type: 'radio',
      checked: !activeProfileId,
      click: () => {
        sessionManager.updateSettings({ activeCustomProfileId: null });
      }
    },
    ...customProfiles.slice(0, 10).map((p) => ({
      label: p.name,
      type: 'radio' as const,
      checked: activeProfileId === p.id,
      click: () => {
        sessionManager.updateSettings({ activeCustomProfileId: p.id });
      }
    }))
  ];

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
    { label: 'Quick Launch Favorites', submenu: favMenuItems },
    { label: 'Active Profile', submenu: profileItems },
    {
      label: latestState.benchmark?.running
        ? `Stop Benchmark (${latestState.benchmark.elapsedSec}s/${latestState.benchmark.durationSec}s)`
        : 'Start 60s Benchmark',
      click: () => {
        if (latestState?.benchmark?.running) stopBenchmarkInternal();
        else startBenchmarkInternal(60);
      }
    },
    {
      label: latestState.overlayVisible ? 'Hide In-Game HUD' : 'Show In-Game HUD',
      click: () => toggleOverlay()
    },
    {
      label: 'Purge Standby Cache',
      click: () => {
        void sessionManager.purgeStandbyListNow().then((res) => {
          sendNotification('Standby List Cleaner', res.message);
        });
      }
    },
    { label: 'Open Console Mode', click: () => openConsoleModeWindow() },
    { label: 'Show Dashboard', click: () => showWindow() },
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

function openConsoleModeWindow(): void {
  const wasCreated = !mainWindow || mainWindow.isDestroyed();
  showWindow();
  const win = mainWindow;
  if (!win || win.isDestroyed()) return;
  if (wasCreated || win.webContents.isLoading()) {
    win.webContents.once('did-finish-load', () => {
      if (!win.isDestroyed()) {
        win.webContents.send('gm:enterConsoleMode');
      }
    });
  } else {
    win.webContents.send('gm:enterConsoleMode');
  }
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
      sandbox: true
    }
  });

  hardenWindowNavigation(mainWindow);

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

    const userDataDir = app.getPath('userData');
    fileLogger = new RotatingFileLogger(userDataDir);
    fileLogger.info(`GameMode Optimizer v${app.getVersion()} starting.`);
    process.on('uncaughtException', (err) => {
      fileLogger.error('Uncaught exception in main process', err);
    });
    process.on('unhandledRejection', (reason) => {
      fileLogger.error('Unhandled promise rejection in main process', reason);
    });
    configureContentSecurityPolicy();
    registerCustomArtProtocol(userDataDir);

    fpsMonitor = new FpsMonitor(userDataDir);
    telemetryService = new TelemetryService(
      (snap) => handleTelemetry(snap),
      () => fpsMonitor.getLatest()
    );

    sessionManager = new SessionManager(userDataDir, {
      onChange: (state) => broadcastState(state),
      onPowerPlanChanged: () => telemetryService.invalidatePowerPlanCache(),
      onNotify: sendNotification,
      getDisplayRefreshHz: getPrimaryRefreshHz,
      isPresentMonAvailable: () => fpsMonitor.isAvailable(),
      onAutoShowOverlay: () => createOverlayWindow(),
      appVersion: app.getVersion()
    });

    latestState = await sessionManager.init();
    const artMigration = migrateLegacyCustomGameArt(userDataDir, latestState.settings.customGameArt || {});
    if (artMigration.changed) {
      sessionManager.updateSettings({ customGameArt: artMigration.nextArt });
      fileLogger.info('Migrated legacy Base64 custom cover art to disk files.');
    }
    fpsMonitor.setCustomPath(latestState.settings.presentMonPath);
    telemetryService.setPingHost(latestState.settings.pingHost);
    sessionManager.setOnBattery(powerMonitor.isOnBatteryPower());

    powerMonitor.on('on-battery', () => sessionManager.setOnBattery(true));
    powerMonitor.on('on-ac', () => sessionManager.setOnBattery(false));

    applyGlobalHotkeys(latestState.settings);
    applyLoginItemSettings(latestState.settings);

    registerIpcHandlers({
      getMainWindow: () => mainWindow,
      sessionManager,
      telemetryService,
      fpsMonitor,
      fileLogger,
      broadcastState,
      applySettingsSideEffects,
      syncBackgroundMonitors,
      toggleOverlay,
      setOverlayUnlocked,
      startBenchmark: startBenchmarkInternal,
      stopBenchmark: stopBenchmarkInternal,
      launchGame: launchGameInternal,
      onGamesScanned: (games) => {
        cachedDiscoveredGames = games;
        updateTrayMenu();
      },
      requestQuit: () => {
        isQuitting = true;
        app.quit();
      }
    });
    createTray();

    void scanInstalledGames()
      .then((games) => {
        cachedDiscoveredGames = games;
        updateTrayMenu();
      })
      .catch(() => {});

    const startMinimized = process.argv.includes('--minimized');
    if (!startMinimized) {
      createWindow();
    }
    if (latestState.settings.overlayEnabled) {
      createOverlayWindow();
    }

    // Non-blocking startup maintenance
    void pruneOrphanedCustomArtAsync(userDataDir, sessionManager.getSettings().customGameArt || {});
    void pruneStaleUpdateDirsAsync(userDataDir);

    if (
      shouldRunScheduledCleanup(
        latestState.settings.cacheAutoCleanDays,
        latestState.settings.lastCacheCleanAt
      )
    ) {
      const ids = getDefaultCacheCategories().map((c) => c.id);
      void cleanCacheCategoriesAsync(ids).then((report) => {
        sessionManager.updateSettings({ lastCacheCleanAt: new Date().toISOString() });
        sessionManager.addLog(
          'info',
          'tweaks',
          `Scheduled cache cleanup removed ${report.filesDeleted} files (~${report.freedMB} MB freed).`
        );
      });
    }

    telemetryService.start(1500);
    syncBackgroundMonitors();

    gameWatcher = new GameWatcher(sessionManager, sendNotification);
    gameWatcher.start();

    xinputListener = new XInputChordListener(() => {
      openConsoleModeWindow();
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
    if (benchmarkTimer) {
      clearInterval(benchmarkTimer);
      benchmarkTimer = null;
    }
    if (overlaySaveTimer) {
      clearTimeout(overlaySaveTimer);
      overlaySaveTimer = null;
    }
    telemetryService?.stop();
    fpsMonitor?.stop();
    gameWatcher?.stop();
    xinputListener?.stop();
    stopWin32Worker();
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
