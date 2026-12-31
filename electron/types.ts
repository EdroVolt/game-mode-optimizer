export type BackgroundAppAction = 'close' | 'suspend';
export type CpuBoostMode = 'default' | 'disabled' | 'efficient_aggressive' | 'aggressive';
export type GamePriority = 'Normal' | 'AboveNormal' | 'High';
export type TimerResolutionMs = 0 | 0.5 | 1;
export type GameProfilePreset = 'default' | 'competitive' | 'thermal_cool';
export type OverlayCorner = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';
export type AccentTheme = 'cyan' | 'emerald' | 'crimson' | 'amber';
export type OverlayLayout = 'compact' | 'detailed';

export interface OverlayMetricsConfig {
  cpu: boolean;
  ram: boolean;
  gpu: boolean;
  vram: boolean;
  temp: boolean;
  watts: boolean;
  ping: boolean;
  fps: boolean;
  clock: boolean;
}

export interface FpsTelemetry {
  available: boolean;
  fps: number | null;
  low1PercentFps: number | null;
  low01PercentFps?: number | null;
  frametimeMs: number | null;
  stutterCount?: number;
  processName: string | null;
}

export interface BenchmarkState {
  running: boolean;
  startedAt: string | null;
  durationSec: number;
  elapsedSec: number;
  label: string | null;
}

export interface DisplayResolution {
  width: number;
  height: number;
}

export interface DisplayModeInfo {
  width: number;
  height: number;
  maxHz: number;
}

export type HdrMode = 'keep' | 'on' | 'off';
export type ProcessPriorityLevel = 'Idle' | 'BelowNormal' | 'Normal' | 'AboveNormal' | 'High';

export interface ProcessRule {
  exeName: string;
  priority: ProcessPriorityLevel;
  affinity: 'all' | 'pcores' | 'ecores';
}

export interface CustomProfile {
  id: string;
  name: string;
  targetPowerPlan: 'high' | 'ultimate';
  timerResolutionMs: TimerResolutionMs;
  gamePriority: GamePriority;
  cpuBoostMode: CpuBoostMode;
  maxProcessorState: number;
  gpuPowerLimitW?: number | null;
  refreshRateHz?: number | null;
  hdrMode?: HdrMode;
  autoShowOverlay?: boolean;
}

export interface CacheCategoryInfo {
  id: string;
  label: string;
  description: string;
  fileCount: number;
  sizeMB: number;
}

export interface CacheCleanReport {
  filesDeleted: number;
  freedMB: number;
  cleanedCategories: string[];
}

export interface NetworkBurstResult {
  host: string;
  sent: number;
  received: number;
  packetLossPercent: number;
  minMs: number | null;
  avgMs: number | null;
  p99Ms: number | null;
  maxMs: number | null;
  jitterMs: number | null;
  grade: 'Excellent' | 'Good' | 'Fair' | 'Poor';
}

export interface StartupItem {
  id: string;
  name: string;
  command: string;
  scope: 'HKCU' | 'HKLM';
  enabled: boolean;
}

export interface GpuPowerLimits {
  currentW: number | null;
  minW: number | null;
  maxW: number | null;
  defaultW: number | null;
}

export interface GameProfile {
  exeName: string;
  preset: GameProfilePreset;
  customProfileId?: string | null;
  gpuPowerLimitW?: number | null;
  refreshRateHz?: number | null;
  resolution?: DisplayResolution | null;
  hdrMode?: HdrMode;
  audioDeviceId?: string | null;
  timerResolutionMs?: TimerResolutionMs | null;
  autoShowOverlay?: boolean;
  launchArgs?: string;
  extraSuspendApps?: string[];
}

export interface UpdateCheckResult {
  currentVersion: string;
  latestVersion: string | null;
  updateAvailable: boolean;
  releaseUrl: string | null;
  downloadUrl: string | null;
  assetName: string | null;
  checksumUrl?: string | null;
  releaseNotes: string | null;
  checkedAt: string;
  error?: string;
}

export interface SessionTimelinePoint {
  tSec: number;
  cpu: number;
  gpuTemp: number | null;
  watts: number | null;
  fps: number | null;
}

export interface AdvisorInsight {
  id: string;
  severity: 'info' | 'warn';
  title: string;
  detail: string;
  actionLabel?: string;
  actionType?: 'set_profile' | 'enable_islc';
  targetGame?: string;
  targetPreset?: GameProfilePreset;
}

export interface BatteryHealthInfo {
  present: boolean;
  chargePercent: number | null;
  isCharging: boolean;
  isDischargingOnAc: boolean;
  designCapacityMWh: number | null;
  fullChargeCapacityMWh: number | null;
  healthPercent: number | null;
}

export interface DiscoveredGame {
  title: string;
  exeName: string;
  launcher: 'Steam' | 'Epic' | 'Riot' | 'EA' | 'Ubisoft' | 'Xbox' | 'GOG' | 'Battle.net' | 'Custom';
  installDir: string;
  launchUri: string | null;
  exePath: string | null;
  appId?: string | null;
}

export interface GameArtworkAssets {
  heroUrl: string | null;
  coverUrl: string | null;
  logoUrl: string | null;
}

export interface ShaderCacheCleanResult {
  filesDeleted: number;
  freedMB: number;
}

export interface AudioDeviceInfo {
  id: string;
  name: string;
  isDefault: boolean;
}

export interface NetworkTelemetry {
  host: string;
  pingMs: number | null;
  jitterMs: number | null;
  packetLossPercent: number;
}

export type RouterBrandHint = 'TP-Link' | 'Huawei' | 'ZTE' | 'ASUS' | 'Netgear' | 'Generic';

export interface RouterNetworkInfo {
  adapterName: string | null;
  localIp: string | null;
  macAddress: string | null;
  gatewayIp: string | null;
  routerBrandHint: RouterBrandHint;
  routerTitle: string | null;
}

export interface SpeedTestResult {
  downloadMbps: number | null;
  uploadMbps: number | null;
  halfDownloadMbps: number | null;
  halfUploadMbps: number | null;
  halfDownloadKbps: number | null;
  halfUploadKbps: number | null;
  testedAt: string;
}

export interface SystemHealthAudit {
  hagsEnabled: boolean | null;
  windowedOptEnabled: boolean | null;
  vbsEnabled: boolean | null;
  displayRefreshHz: number | null;
  recommendedFpsCap: number | null;
}

export interface SessionSummary {
  id: string;
  startedAt: string;
  endedAt: string;
  durationSec: number;
  trigger: 'manual' | 'auto';
  detectedGame: string | null;
  peakGpuTempC: number | null;
  peakCpuPercent: number;
  avgCpuPercent: number;
  peakRamPercent: number;
  ramFreedMB: number;
  standbyPurges: number;
  avgFps: number | null;
  low1PercentFps: number | null;
  low01PercentFps?: number | null;
  stutterCount?: number;
  isBenchmark?: boolean;
  throttleEvents?: number;
  appliedProfilePreset?: GameProfilePreset | null;
  timeline?: SessionTimelinePoint[];
}

export interface GpuInfo {
  available: boolean;
  name: string;
  source?: 'nvidia-smi' | 'windows-perf' | 'unavailable';
  usagePercent: number | null;
  vramUsedMB: number | null;
  vramTotalMB: number | null;
  tempC: number | null;
  powerDrawW: number | null;
  clockMHz: number | null;
  thermalThrottling: boolean;
  powerThrottling: boolean;
}

export interface PowerPlanRef {
  guid: string;
  name: string;
}

export interface TelemetrySnapshot {
  timestamp: number;
  cpuUsagePercent: number;
  cpuModel: string;
  cpuCores: number;
  cpuTempC?: number | null;
  ramUsedMB: number;
  ramTotalMB: number;
  ramPercent: number;
  gpu: GpuInfo | null;
  network: NetworkTelemetry | null;
  fps: FpsTelemetry | null;
  activePowerPlan: PowerPlanRef | null;
}

export interface ProcessGroup {
  name: string;
  pids: number[];
  memoryMB: number;
  isProtected: boolean;
  isKillTarget: boolean;
  isWatchedGame: boolean;
}

export interface PowerPlanInfo {
  guid: string;
  name: string;
  isActive: boolean;
}

export type ServiceState = 'RUNNING' | 'STOPPED' | 'UNKNOWN';

export interface ServiceStatus {
  name: string;
  displayName: string;
  state: ServiceState;
}

export interface AppSettings {
  targetPowerPlan: 'high' | 'ultimate';
  enableWindowsGameMode: boolean;
  disableTransparency: boolean;
  flushDns: boolean;
  trimRamOnEngage: boolean;
  closeTargetAppsOnEngage: boolean;
  backgroundAppAction: BackgroundAppAction;
  pauseServices: {
    wuauserv: boolean;
    bits: boolean;
    sysMain: boolean;
  };
  killTargets: string[];
  safelist: string[];
  autoDetectEnabled: boolean;
  watchedGames: string[];
  minimizeToTray: boolean;
  timerResolutionMs: TimerResolutionMs;
  standbyAutoCleanEnabled: boolean;
  standbyFreeRamThresholdMB: number;
  gamePriority: GamePriority;
  cpuBoostMode: CpuBoostMode;
  maxProcessorState: number;
  muteNotificationsOnEngage: boolean;
  thermalAlertTempC: number;
  preventHighPerfOnBattery: boolean;
  globalHotkeyEnabled: boolean;
  globalHotkey: string;
  startWithWindows: boolean;
  gameProfiles: GameProfile[];
  // v3.0
  overlayEnabled: boolean;
  overlayCorner: OverlayCorner;
  overlayHotkey: string;
  pingHost: string;
  wifiMaxPerfOnEngage: boolean;
  cpuAffinityEnabled: boolean;
  autoRefreshRateEnabled: boolean;
  autoLowerHzOnBattery: boolean;
  gamingAudioDeviceId: string | null;
  // v4.0
  accentTheme: AccentTheme;
  overlayLayout: OverlayLayout;
  overlayOpacity: number;
  overlayMetrics: OverlayMetricsConfig;
  overlayPosition: { x: number; y: number } | null;
  disableGameDvrOnEngage: boolean;
  activeCoolingPolicyOnEngage: boolean;
  gpuPowerLimitW: number | null;
  presentMonPath: string | null;
  autoConsoleModeOnController: boolean;
  globalControllerChordEnabled: boolean;
  customGameArt: Record<string, string>;
  // v5.1
  enableWindowsDscpQos: boolean;
  // v5.2
  consoleSoundEnabled: boolean;
  // v7.0
  bootIntroEnabled: boolean;
  favoriteGames: string[];
  hiddenGames: string[];
  // v8.0
  hdrModeOnEngage: HdrMode;
  customProfiles: CustomProfile[];
  activeCustomProfileId: string | null;
  processRules: ProcessRule[];
  cacheAutoCleanDays: 0 | 7 | 14 | 30;
  lastCacheCleanAt: string | null;
  syncFolderPath: string | null;
  autoSyncOnChange: boolean;
  // v8.1
  autoThermalStepDown: boolean;
  autoRestoreOnBatteryUnplug: boolean;
}

export interface GameModeRegistryState {
  allowAutoGameMode: number | null;
  autoGameModeEnabled: number | null;
}

export interface SessionSnapshot {
  active: boolean;
  activatedAt: string | null;
  activatedBy: 'manual' | 'auto' | null;
  detectedGame: string | null;
  originalPowerPlanGuid: string | null;
  originalPowerPlanName: string | null;
  appliedPowerPlanGuid?: string | null;
  appliedPlanOriginalCpuBoostMode?: number | null;
  appliedPlanOriginalMaxProcessorState?: number | null;
  appliedPlanOriginalWifiPowerMode?: number | null;
  appliedPlanOriginalCoolingPolicy?: number | null;
  originalGameMode: GameModeRegistryState | null;
  originalTransparency: number | null;
  originalToastsEnabled: number | null;
  touchedTransparency?: boolean;
  touchedToasts?: boolean;
  touchedGameDvr?: boolean;
  attemptedDscpQos?: boolean;
  originalCpuBoostMode: number | null;
  originalMaxProcessorState: number | null;
  originalWifiPowerMode: number | null;
  originalRefreshHz: number | null;
  originalResolution?: DisplayResolution | null;
  originalHdrEnabled?: boolean | null;
  originalAudioDeviceId: string | null;
  originalGameDvr: number | null;
  originalCoolingPolicy: number | null;
  originalGpuPowerLimitW: number | null;
  stoppedServices: string[];
  closedProcesses: string[];
  suspendedProcesses: string[];
  affinityAdjustedProcesses: string[];
  priorityAdjustedProcesses?: string[];
  appliedDscpPolicies: string[];
  ramFreedMB: number;
  timerResolutionActiveMs: TimerResolutionMs;
  appliedProfilePreset: GameProfilePreset | null;
}

export type LogLevel = 'info' | 'success' | 'warn' | 'error';
export type LogCategory = 'session' | 'power' | 'ram' | 'process' | 'tweaks' | 'watcher';

export interface ActivityLogEntry {
  id: string;
  timestamp: string;
  level: LogLevel;
  category: LogCategory;
  message: string;
}

export interface AppState {
  appVersion?: string;
  isAdmin: boolean;
  onBattery: boolean;
  timerResolutionActiveMs: TimerResolutionMs;
  overlayVisible: boolean;
  overlayUnlocked: boolean;
  presentMonAvailable: boolean;
  gpuPowerLimits: GpuPowerLimits | null;
  gamingModeActive: boolean;
  snapshot: SessionSnapshot | null;
  staleSnapshotDetected: boolean;
  settings: AppSettings;
  powerPlans: PowerPlanInfo[];
  services: ServiceStatus[];
  activeDetectedGames: string[];
  supportedRefreshRates: number[];
  supportedDisplayModes: DisplayModeInfo[];
  hdrEnabled: boolean | null;
  benchmark: BenchmarkState;
  audioDevices: AudioDeviceInfo[];
  healthAudit: SystemHealthAudit | null;
  batteryHealth: BatteryHealthInfo | null;
  advisorInsights: AdvisorInsight[];
  sessionHistory: SessionSummary[];
  logs: ActivityLogEntry[];
}

export interface TrimRamResult {
  trimmedCount: number;
  freedMB: number;
}

export interface StandbyPurgeResult {
  ok: boolean;
  freedMB: number;
  message: string;
}

export interface CloseProcessResult {
  closed: string[];
  failed: { name: string; reason: string }[];
}

export interface ProcessActionResult {
  affected: string[];
  failed: { name: string; reason: string }[];
}

export interface GameModeApi {
  getState: () => Promise<AppState>;
  updateSettings: (partial: Partial<AppSettings>) => Promise<AppState>;
  engageGamingMode: () => Promise<AppState>;
  restoreSession: () => Promise<AppState>;
  dismissStaleSnapshot: () => Promise<AppState>;
  listProcesses: () => Promise<ProcessGroup[]>;
  closeProcess: (name: string) => Promise<CloseProcessResult>;
  trimRam: () => Promise<TrimRamResult>;
  purgeStandbyList: () => Promise<StandbyPurgeResult>;
  flushDns: () => Promise<{ ok: boolean; message: string }>;
  setPowerPlan: (guid: string) => Promise<AppState>;
  refreshTelemetry: () => Promise<TelemetrySnapshot>;
  refreshHealthAudit: () => Promise<SystemHealthAudit>;
  openWindowsSetting: (uri: string) => Promise<void>;
  clearLogs: () => Promise<AppState>;
  clearSessionHistory: () => Promise<AppState>;
  pickGameExecutable: () => Promise<string | null>;
  relaunchAsAdmin: () => Promise<{ ok: boolean; message?: string }>;
  // v3.0
  toggleOverlay: () => Promise<boolean>;
  scanInstalledGames: () => Promise<DiscoveredGame[]>;
  cleanShaderCaches: () => Promise<ShaderCacheCleanResult>;
  setRefreshRate: (hz: number) => Promise<boolean>;
  refreshHardwareOptions: () => Promise<AppState>;
  // v4.0
  setOverlayUnlocked: (unlocked: boolean) => Promise<boolean>;
  launchGameOptimized: (game: {
    exeName: string;
    launchUri?: string | null;
    exePath?: string | null;
    launchArgs?: string | null;
  }) => Promise<{ ok: boolean; message: string }>;
  runNetworkBurstTest: (host?: string) => Promise<NetworkBurstResult>;
  listStartupItems: () => Promise<StartupItem[]>;
  toggleStartupItem: (
    item: StartupItem,
    enabled: boolean
  ) => Promise<{ ok: boolean; message: string }>;
  exportConfig: () => Promise<{ ok: boolean; path?: string }>;
  importConfig: () => Promise<{ ok: boolean; state?: AppState; message?: string }>;
  exportSessionHistory: (format: 'csv' | 'json') => Promise<{ ok: boolean; path?: string }>;
  pickPresentMonExe: () => Promise<{ ok: boolean; path?: string }>;
  downloadPresentMon: () => Promise<{ ok: boolean; path?: string; version?: string; message: string }>;
  pickGameCoverArt: (exeName: string) => Promise<{ ok: boolean; dataUrl?: string; message?: string }>;
  refreshBatteryHealth: () => Promise<BatteryHealthInfo | null>;
  // v5.1
  getRouterNetworkInfo: () => Promise<RouterNetworkInfo>;
  runSpeedTest: () => Promise<SpeedTestResult>;
  openRouterAdmin: (gatewayIp: string) => Promise<{ ok: boolean; message?: string }>;
  // v5.2
  getGameArtwork: (appId: string) => Promise<GameArtworkAssets>;
  // v6.0.1
  resolveGameArtwork: (title: string, appId?: string | null) => Promise<GameArtworkAssets>;
  refreshGameArtwork: (title: string, appId?: string | null) => Promise<GameArtworkAssets>;
  resumeSuspendedProcess: (exeName: string) => Promise<AppState>;
  // v7.0
  checkForUpdates: () => Promise<UpdateCheckResult>;
  downloadAndInstallUpdate: (
    downloadUrl: string,
    assetName: string,
    checksumUrl?: string | null
  ) => Promise<{ ok: boolean; message: string; path?: string }>;
  openExternalUrl: (url: string) => Promise<{ ok: boolean; message?: string }>;
  openLogsFolder: () => Promise<{ ok: boolean; path?: string }>;
  // v8.0
  startBenchmark: (durationSec?: number, label?: string) => Promise<BenchmarkState>;
  stopBenchmark: () => Promise<SessionSummary | null>;
  setDisplayMode: (
    width: number,
    height: number,
    refreshHz?: number | null
  ) => Promise<boolean>;
  setHdrEnabled: (enabled: boolean) => Promise<boolean>;
  scanCacheCategories: () => Promise<CacheCategoryInfo[]>;
  cleanCacheCategories: (categoryIds: string[]) => Promise<CacheCleanReport>;
  pickSyncFolder: () => Promise<{ ok: boolean; path?: string }>;
  syncPushProfile: () => Promise<{ ok: boolean; message: string; path?: string }>;
  syncPullProfile: () => Promise<{ ok: boolean; message: string; state?: AppState }>;
  windowSetFullScreen: (fullScreen: boolean) => void;
  windowMinimize: () => void;
  windowMaximize: () => void;
  windowClose: () => void;
  quitApp: () => void;
  logRendererError: (payload: {
    message: string;
    stack?: string;
    componentStack?: string;
  }) => void;
  onStateChange: (cb: (state: AppState) => void) => () => void;
  onTelemetry: (cb: (snapshot: TelemetrySnapshot) => void) => () => void;
  onEnterConsoleMode: (cb: () => void) => () => void;
}
