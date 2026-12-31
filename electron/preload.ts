import { contextBridge, ipcRenderer } from 'electron';
import type { AppSettings, AppState, GameModeApi, StartupItem, TelemetrySnapshot } from './types';

const api: GameModeApi = {
  getState: () => ipcRenderer.invoke('gm:getState'),
  updateSettings: (partial: Partial<AppSettings>) => ipcRenderer.invoke('gm:updateSettings', partial),
  engageGamingMode: () => ipcRenderer.invoke('gm:engage'),
  restoreSession: () => ipcRenderer.invoke('gm:restore'),
  dismissStaleSnapshot: () => ipcRenderer.invoke('gm:dismissStale'),
  listProcesses: () => ipcRenderer.invoke('gm:listProcesses'),
  closeProcess: (name: string) => ipcRenderer.invoke('gm:closeProcess', name),
  trimRam: () => ipcRenderer.invoke('gm:trimRam'),
  purgeStandbyList: () => ipcRenderer.invoke('gm:purgeStandby'),
  flushDns: () => ipcRenderer.invoke('gm:flushDns'),
  setPowerPlan: (guid: string) => ipcRenderer.invoke('gm:setPowerPlan', guid),
  refreshTelemetry: () => ipcRenderer.invoke('gm:refreshTelemetry'),
  refreshHealthAudit: () => ipcRenderer.invoke('gm:refreshHealthAudit'),
  openWindowsSetting: (uri: string) => ipcRenderer.invoke('gm:openWindowsSetting', uri),
  clearLogs: () => ipcRenderer.invoke('gm:clearLogs'),
  clearSessionHistory: () => ipcRenderer.invoke('gm:clearHistory'),
  pickGameExecutable: () => ipcRenderer.invoke('gm:pickGameExe'),
  relaunchAsAdmin: () => ipcRenderer.invoke('gm:relaunchAsAdmin'),
  toggleOverlay: () => ipcRenderer.invoke('gm:toggleOverlay'),
  scanInstalledGames: () => ipcRenderer.invoke('gm:scanGames'),
  cleanShaderCaches: () => ipcRenderer.invoke('gm:cleanShaderCache'),
  setRefreshRate: (hz: number) => ipcRenderer.invoke('gm:setRefreshRate', hz),
  refreshHardwareOptions: () => ipcRenderer.invoke('gm:refreshHardware'),
  setOverlayUnlocked: (unlocked: boolean) => ipcRenderer.invoke('gm:setOverlayUnlocked', unlocked),
  launchGameOptimized: (game) => ipcRenderer.invoke('gm:launchGame', game),
  runNetworkBurstTest: (host?: string) => ipcRenderer.invoke('gm:runNetworkTest', host),
  listStartupItems: () => ipcRenderer.invoke('gm:listStartup'),
  toggleStartupItem: (item: StartupItem, enabled: boolean) =>
    ipcRenderer.invoke('gm:toggleStartup', item, enabled),
  exportConfig: () => ipcRenderer.invoke('gm:exportConfig'),
  importConfig: () => ipcRenderer.invoke('gm:importConfig'),
  exportSessionHistory: (format: 'csv' | 'json') => ipcRenderer.invoke('gm:exportHistory', format),
  pickPresentMonExe: () => ipcRenderer.invoke('gm:pickPresentMon'),
  downloadPresentMon: () => ipcRenderer.invoke('gm:downloadPresentMon'),
  pickGameCoverArt: (exeName: string) => ipcRenderer.invoke('gm:pickGameCoverArt', exeName),
  refreshBatteryHealth: () => ipcRenderer.invoke('gm:refreshBatteryHealth'),
  getRouterNetworkInfo: () => ipcRenderer.invoke('gm:getRouterInfo'),
  runSpeedTest: () => ipcRenderer.invoke('gm:runSpeedTest'),
  openRouterAdmin: (gatewayIp: string) => ipcRenderer.invoke('gm:openRouterAdmin', gatewayIp),
  getGameArtwork: (appId: string) => ipcRenderer.invoke('gm:getGameArt', appId),
  resolveGameArtwork: (title: string, appId?: string | null) =>
    ipcRenderer.invoke('gm:resolveGameArt', title, appId),
  refreshGameArtwork: (title: string, appId?: string | null) =>
    ipcRenderer.invoke('gm:refreshGameArt', title, appId),
  resumeSuspendedProcess: (exeName: string) =>
    ipcRenderer.invoke('gm:resumeSuspendedProcess', exeName),
  checkForUpdates: () => ipcRenderer.invoke('gm:checkForUpdates'),
  downloadAndInstallUpdate: (
    downloadUrl: string,
    assetName: string,
    checksumUrl?: string | null
  ) => ipcRenderer.invoke('gm:installUpdate', downloadUrl, assetName, checksumUrl),
  openExternalUrl: (url: string) => ipcRenderer.invoke('gm:openExternalUrl', url),
  openLogsFolder: () => ipcRenderer.invoke('gm:openLogsFolder'),
  startBenchmark: (durationSec?: number, label?: string) =>
    ipcRenderer.invoke('gm:startBenchmark', durationSec, label),
  stopBenchmark: () => ipcRenderer.invoke('gm:stopBenchmark'),
  setDisplayMode: (width: number, height: number, refreshHz?: number | null) =>
    ipcRenderer.invoke('gm:setDisplayMode', width, height, refreshHz),
  setHdrEnabled: (enabled: boolean) => ipcRenderer.invoke('gm:setHdr', enabled),
  scanCacheCategories: () => ipcRenderer.invoke('gm:scanCaches'),
  cleanCacheCategories: (categoryIds: string[]) => ipcRenderer.invoke('gm:cleanCaches', categoryIds),
  pickSyncFolder: () => ipcRenderer.invoke('gm:pickSyncFolder'),
  syncPushProfile: () => ipcRenderer.invoke('gm:syncPush'),
  syncPullProfile: () => ipcRenderer.invoke('gm:syncPull'),
  windowSetFullScreen: (fullScreen: boolean) => ipcRenderer.send('gm:winSetFullScreen', fullScreen),
  windowMinimize: () => ipcRenderer.send('gm:winMinimize'),
  windowMaximize: () => ipcRenderer.send('gm:winMaximize'),
  windowClose: () => ipcRenderer.send('gm:winClose'),
  quitApp: () => ipcRenderer.send('gm:quitApp'),
  logRendererError: (payload) => ipcRenderer.send('gm:logRendererError', payload),
  onStateChange: (cb: (state: AppState) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, state: AppState) => cb(state);
    ipcRenderer.on('gm:stateChanged', listener);
    return () => ipcRenderer.removeListener('gm:stateChanged', listener);
  },
  onTelemetry: (cb: (snapshot: TelemetrySnapshot) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, snapshot: TelemetrySnapshot) => cb(snapshot);
    ipcRenderer.on('gm:telemetry', listener);
    return () => ipcRenderer.removeListener('gm:telemetry', listener);
  },
  onEnterConsoleMode: (cb: () => void) => {
    const listener = () => cb();
    ipcRenderer.on('gm:enterConsoleMode', listener);
    return () => ipcRenderer.removeListener('gm:enterConsoleMode', listener);
  }
};

contextBridge.exposeInMainWorld('gameModeApi', api);
