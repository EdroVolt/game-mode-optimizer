import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron';
import fs from 'fs';
import path from 'path';
import type { AppSettings, AppState, DiscoveredGame, SessionSummary, StartupItem } from '../types';
import { cleanCacheCategoriesAsync, scanCacheCategoriesAsync } from '../services/cacheCleaner';
import { writeCustomArtFile } from '../services/customArt';
import { downloadOfficialPresentMon, FpsMonitor } from '../services/fpsMonitor';
import { resolveGameArtworkByTitle } from '../services/gameArtwork';
import { resolveSteamArtworkDataUrls, scanInstalledGames } from '../services/gameScanner';
import { RotatingFileLogger } from '../services/logger';
import { getRouterNetworkInfo, isPrivateLanIp, runQuickSpeedTest } from '../services/networkQos';
import {
  readPortableBundleFromFolder,
  writePortableBundleToFolder
} from '../services/portableSync';
import { closeProcessesByNames, listProcessGroups, trimWorkingSets } from '../services/processes';
import { SessionManager } from '../services/sessionManager';
import { sanitizeSettingsPatch } from '../services/settingsSanitizer';
import { listStartupItems, toggleStartupItem } from '../services/startup';
import { TelemetryService } from '../services/telemetry';
import { flushDns, relaunchAsAdmin } from '../services/tweaks';
import { ALLOWED_RELEASE_PREFIX, checkForGithubUpdate, downloadAndLaunchInstaller } from '../services/updater';

const ALLOWED_SETTING_PREFIXES = ['ms-settings:', 'windowsdefender:'];

export function sanitizeCsvCell(val: string): string {
  const safe = /^[=+\-@\t\r]/.test(val) ? `'${val}` : val;
  return `"${safe.replace(/"/g, '""')}"`;
}

export interface RegisterIpcDeps {
  getMainWindow: () => BrowserWindow | null;
  sessionManager: SessionManager;
  telemetryService: TelemetryService;
  fpsMonitor: FpsMonitor;
  fileLogger: RotatingFileLogger;
  broadcastState: (state: AppState) => void;
  applySettingsSideEffects: (prev: AppSettings, next: AppSettings, partial?: Partial<AppSettings>) => void;
  syncBackgroundMonitors: () => void;
  toggleOverlay: () => boolean;
  setOverlayUnlocked: (unlocked: boolean) => boolean;
  startBenchmark: (durationSec?: number, label?: string) => unknown;
  stopBenchmark: () => SessionSummary | null;
  launchGame: (game: {
    exeName: string;
    launchUri?: string | null;
    exePath?: string | null;
    launchArgs?: string | null;
  }) => Promise<{ ok: boolean; message: string }>;
  onGamesScanned: (games: DiscoveredGame[]) => void;
  requestQuit: () => void;
}

export function registerIpcHandlers(deps: RegisterIpcDeps): void {
  const {
    getMainWindow,
    sessionManager,
    telemetryService,
    fpsMonitor,
    fileLogger,
    broadcastState,
    applySettingsSideEffects,
    syncBackgroundMonitors,
    toggleOverlay,
    setOverlayUnlocked,
    startBenchmark,
    stopBenchmark,
    launchGame,
    onGamesScanned,
    requestQuit
  } = deps;

  const userDataDir = app.getPath('userData');
  const getWin = () => getMainWindow();

  ipcMain.handle('gm:getState', () => sessionManager.getState());

  ipcMain.handle('gm:updateSettings', (_event, rawPartial: Partial<AppSettings>) => {
    const prev = sessionManager.getSettings();
    const sanitized = sanitizeSettingsPatch(rawPartial, {
      allowMachineLocal: false,
      allowNullMachineLocal: true
    });
    if (sanitized.overlayCorner !== undefined) {
      sanitized.overlayPosition = null;
    }
    const nextState = sessionManager.updateSettings(sanitized);
    applySettingsSideEffects(prev, nextState.settings, sanitized);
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
  ipcMain.handle('gm:scanGames', async () => {
    const games = await scanInstalledGames();
    onGamesScanned(games);
    return games;
  });
  ipcMain.handle('gm:cleanShaderCache', () => sessionManager.cleanShaderCachesNow());
  ipcMain.handle('gm:setRefreshRate', (_event, hz: number) =>
    sessionManager.setRefreshRateManual(hz)
  );
  ipcMain.handle('gm:setDisplayMode', (_event, width: number, height: number, hz?: number | null) =>
    sessionManager.setDisplayModeManual(width, height, hz)
  );
  ipcMain.handle('gm:setHdr', (_event, enabled: boolean) =>
    sessionManager.setHdrManual(Boolean(enabled))
  );
  ipcMain.handle('gm:startBenchmark', (_event, durationSec?: number, label?: string) =>
    startBenchmark(durationSec ?? 60, label)
  );
  ipcMain.handle('gm:stopBenchmark', () => stopBenchmark());
  ipcMain.handle('gm:scanCaches', () => scanCacheCategoriesAsync());
  ipcMain.handle('gm:cleanCaches', async (_event, categoryIds: string[]) => {
    const report = await cleanCacheCategoriesAsync(Array.isArray(categoryIds) ? categoryIds : []);
    sessionManager.updateSettings({ lastCacheCleanAt: new Date().toISOString() });
    sessionManager.addLog(
      'success',
      'tweaks',
      `Cleaned ${report.filesDeleted} cache files (~${report.freedMB} MB freed).`
    );
    broadcastState(sessionManager.getState());
    return report;
  });
  ipcMain.handle('gm:pickSyncFolder', async () => {
    const opts: Electron.OpenDialogOptions = {
      title: 'Select Portable Sync Folder (e.g. OneDrive, Dropbox, Google Drive)',
      properties: ['openDirectory', 'createDirectory']
    };
    const mainWindow = getWin();
    const res = mainWindow
      ? await dialog.showOpenDialog(mainWindow, opts)
      : await dialog.showOpenDialog(opts);
    if (res.canceled || res.filePaths.length === 0) return { ok: false };
    const folder = res.filePaths[0];
    sessionManager.updateSettings({ syncFolderPath: folder });
    return { ok: true, path: folder };
  });
  ipcMain.handle('gm:syncPush', () => {
    const s = sessionManager.getSettings();
    if (!s.syncFolderPath) return { ok: false, message: 'Choose a sync folder first.' };
    const res = writePortableBundleToFolder(s.syncFolderPath, s, app.getVersion());
    sessionManager.addLog(res.ok ? 'success' : 'warn', 'session', res.message);
    broadcastState(sessionManager.getState());
    return res;
  });
  ipcMain.handle('gm:syncPull', () => {
    const prev = sessionManager.getSettings();
    if (!prev.syncFolderPath) return { ok: false, message: 'Choose a sync folder first.' };
    const res = readPortableBundleFromFolder(prev.syncFolderPath, prev);
    if (res.ok && res.patch) {
      const next = sessionManager.updateSettings(res.patch);
      applySettingsSideEffects(prev, next.settings);
      sessionManager.addLog('success', 'session', res.message);
      broadcastState(sessionManager.getState());
      return { ok: true, message: res.message, state: sessionManager.getState() };
    }
    return { ok: false, message: res.message };
  });

  ipcMain.handle(
    'gm:launchGame',
    (
      _event,
      game: { exeName: string; launchUri?: string | null; exePath?: string | null; launchArgs?: string | null }
    ) => launchGame(game)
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
    const mainWindow = getWin();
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
    const mainWindow = getWin();
    const res = mainWindow
      ? await dialog.showOpenDialog(mainWindow, opts)
      : await dialog.showOpenDialog(opts);
    if (res.canceled || res.filePaths.length === 0) return { ok: false };
    try {
      const prev = sessionManager.getSettings();
      const rawParsed = JSON.parse(fs.readFileSync(res.filePaths[0], 'utf8'));
      const sanitized = sanitizeSettingsPatch(rawParsed, { allowMachineLocal: false });
      const next = sessionManager.updateSettings(sanitized);
      applySettingsSideEffects(prev, next.settings);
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
    const mainWindow = getWin();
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
          sanitizeCsvCell(s.startedAt),
          sanitizeCsvCell(s.endedAt),
          s.durationSec,
          sanitizeCsvCell(s.trigger),
          sanitizeCsvCell(s.detectedGame || 'Manual'),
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
    const mainWindow = getWin();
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
    const mainWindow = getWin();
    const res = mainWindow
      ? await dialog.showOpenDialog(mainWindow, opts)
      : await dialog.showOpenDialog(opts);
    if (res.canceled || res.filePaths.length === 0) return { ok: false };
    const file = res.filePaths[0];
    const stat = fs.statSync(file);
    if (stat.size > 4 * 1024 * 1024) {
      return { ok: false, message: 'Image must be smaller than 4 MB.' };
    }
    const rawExt = path.extname(file).toLowerCase().replace('.', '');
    const ext: 'png' | 'jpeg' | 'webp' =
      rawExt === 'png' ? 'png' : rawExt === 'webp' ? 'webp' : 'jpeg';
    const dataUrl = writeCustomArtFile(userDataDir, fs.readFileSync(file), ext);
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
  ipcMain.handle('gm:refreshGameArt', (_event, title: string, appId?: string | null) =>
    resolveGameArtworkByTitle(userDataDir, title, appId, true)
  );
  ipcMain.handle('gm:resumeSuspendedProcess', (_event, exeName: string) =>
    sessionManager.resumeSuspendedProcess(exeName)
  );
  ipcMain.handle('gm:checkForUpdates', () => checkForGithubUpdate(app.getVersion()));
  ipcMain.handle(
    'gm:installUpdate',
    async (_event, downloadUrl: string, assetName: string, checksumUrl?: string | null) => {
      const res = await downloadAndLaunchInstaller(downloadUrl, assetName, checksumUrl, userDataDir);
      sessionManager.addLog(res.ok ? 'success' : 'warn', 'session', res.message);
      fileLogger?.write(res.ok ? 'INFO' : 'WARN', `Updater: ${res.message}`);
      broadcastState(sessionManager.getState());
      return res;
    }
  );
  ipcMain.handle('gm:openLogsFolder', async () => {
    const dir = fileLogger.getLogsDir();
    await shell.openPath(dir);
    return { ok: true, path: dir };
  });
  ipcMain.handle('gm:openExternalUrl', async (_event, url: string) => {
    if (typeof url === 'string' && url.startsWith(ALLOWED_RELEASE_PREFIX)) {
      await shell.openExternal(url);
      return { ok: true };
    }
    return { ok: false, message: 'Blocked: URL not allowed.' };
  });
  ipcMain.on('gm:winSetFullScreen', (_event, fullScreen: boolean) => {
    const mainWindow = getWin();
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
    const mainWindow = getWin();
    const result = mainWindow
      ? await dialog.showOpenDialog(mainWindow, opts)
      : await dialog.showOpenDialog(opts);
    if (result.canceled || result.filePaths.length === 0) return null;
    return path.basename(result.filePaths[0]);
  });

  ipcMain.handle('gm:relaunchAsAdmin', async () => {
    const args = process.argv.slice(1);
    app.releaseSingleInstanceLock();
    const res = await relaunchAsAdmin(process.execPath, args);
    if (res.ok) {
      requestQuit();
    } else {
      app.requestSingleInstanceLock();
    }
    return res;
  });

  ipcMain.on('gm:logRendererError', (_event, payload: unknown) => {
    if (!payload || typeof payload !== 'object') return;
    const raw = payload as { message?: unknown; stack?: unknown; componentStack?: unknown };
    const message = String(raw.message || 'Unknown renderer error').slice(0, 500);
    const stack = typeof raw.stack === 'string' ? raw.stack.slice(0, 2000) : '';
    const componentStack =
      typeof raw.componentStack === 'string' ? raw.componentStack.slice(0, 1000) : '';
    fileLogger.error(`Renderer error: ${message}${stack ? `\n${stack}` : ''}${componentStack ? `\n${componentStack}` : ''}`);
  });

  ipcMain.on('gm:winMinimize', () => getWin()?.minimize());
  ipcMain.on('gm:winMaximize', () => {
    const mainWindow = getWin();
    if (!mainWindow) return;
    if (mainWindow.isMaximized()) mainWindow.unmaximize();
    else mainWindow.maximize();
  });
  ipcMain.on('gm:winClose', () => getWin()?.close());
  ipcMain.on('gm:quitApp', () => requestQuit());
}
