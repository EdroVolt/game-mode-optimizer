import fs from 'fs';
import path from 'path';
import type {
  ActivityLogEntry,
  AdvisorInsight,
  AppSettings,
  AppState,
  AudioDeviceInfo,
  BatteryHealthInfo,
  CloseProcessResult,
  CpuBoostMode,
  GameModeRegistryState,
  GamePriority,
  GameProfilePreset,
  GpuPowerLimits,
  LogCategory,
  LogLevel,
  PowerPlanInfo,
  PowerPlanRef,
  ProcessActionResult,
  ServiceStatus,
  SessionSnapshot,
  SessionSummary,
  SessionTimelinePoint,
  ShaderCacheCleanResult,
  StandbyPurgeResult,
  SystemHealthAudit,
  TelemetrySnapshot,
  TimerResolutionMs,
  TrimRamResult
} from '../types';
import { getBatteryHealth } from './battery';
import * as networkQosService from './networkQos';
import * as processService from './processes';
import * as tweaksService from './tweaks';
import {
  getSupportedRefreshRates,
  listAudioPlaybackDevices,
  purgeStandbyList,
  resumeProcessesByNames,
  setDefaultAudioDevice,
  setDisplayRefreshRate,
  setGameProcessPriority,
  setProcessAffinity,
  suspendProcessesByNames,
  TimerResolutionController
} from './win32Helper';

const BACKGROUND_AFFINITY_TARGETS = [
  'Discord.exe',
  'chrome.exe',
  'msedge.exe',
  'Spotify.exe',
  'obs64.exe'
];

export const DEFAULT_SETTINGS: AppSettings = {
  targetPowerPlan: 'high',
  enableWindowsGameMode: true,
  disableTransparency: true,
  flushDns: true,
  trimRamOnEngage: true,
  closeTargetAppsOnEngage: true,
  backgroundAppAction: 'suspend',
  pauseServices: {
    wuauserv: true,
    bits: false,
    sysMain: false
  },
  killTargets: [
    'OneDrive.exe',
    'Teams.exe',
    'ms-teams.exe',
    'Spotify.exe',
    'YourPhone.exe',
    'PhoneExperienceHost.exe'
  ],
  safelist: [],
  autoDetectEnabled: false,
  watchedGames: [
    'VALORANT-Win64-Shipping.exe',
    'cs2.exe',
    'FortniteClient-Win64-Shipping.exe',
    'eldenring.exe',
    'r5apex.exe'
  ],
  minimizeToTray: true,
  timerResolutionMs: 0.5,
  standbyAutoCleanEnabled: true,
  standbyFreeRamThresholdMB: 4096,
  gamePriority: 'High',
  cpuBoostMode: 'default',
  maxProcessorState: 100,
  muteNotificationsOnEngage: true,
  thermalAlertTempC: 85,
  preventHighPerfOnBattery: true,
  globalHotkeyEnabled: true,
  globalHotkey: 'CommandOrControl+Shift+G',
  startWithWindows: false,
  gameProfiles: [],
  overlayEnabled: false,
  overlayCorner: 'top-right',
  overlayHotkey: 'CommandOrControl+Shift+O',
  pingHost: '1.1.1.1',
  wifiMaxPerfOnEngage: true,
  cpuAffinityEnabled: false,
  autoRefreshRateEnabled: false,
  autoLowerHzOnBattery: false,
  gamingAudioDeviceId: null,
  accentTheme: 'cyan',
  overlayLayout: 'compact',
  overlayOpacity: 88,
  overlayMetrics: {
    cpu: true,
    ram: true,
    gpu: true,
    vram: false,
    temp: true,
    watts: true,
    ping: true,
    fps: true,
    clock: false
  },
  overlayPosition: null,
  disableGameDvrOnEngage: true,
  activeCoolingPolicyOnEngage: true,
  gpuPowerLimitW: null,
  presentMonPath: null,
  autoConsoleModeOnController: false,
  globalControllerChordEnabled: true,
  customGameArt: {},
  enableWindowsDscpQos: true,
  consoleSoundEnabled: true,
  bootIntroEnabled: true,
  favoriteGames: [],
  hiddenGames: []
};

export function generateAdvisorInsights(
  history: SessionSummary[],
  settings: AppSettings
): AdvisorInsight[] {
  const insights: AdvisorInsight[] = [];
  const seenGames = new Set<string>();

  for (const s of history.slice(0, 10)) {
    const game = s.detectedGame;
    if (game) {
      const lower = game.toLowerCase();
      if (!seenGames.has(lower)) {
        seenGames.add(lower);
        const curPreset =
          settings.gameProfiles.find((p) => p.exeName.toLowerCase() === lower)?.preset || 'default';
        const throttled = (s.throttleEvents ?? 0) >= 2;
        const hot = s.peakGpuTempC !== null && s.peakGpuTempC >= settings.thermalAlertTempC;

        if ((throttled || hot) && curPreset !== 'thermal_cool') {
          insights.push({
            id: `cool-${lower}`,
            severity: 'warn',
            title: `${game} ran hot (${s.peakGpuTempC !== null ? `${Math.round(s.peakGpuTempC)}°C` : 'throttled'})`,
            detail: throttled
              ? `Detected ${s.throttleEvents} thermal throttle events. Switch to Cool & Quiet (99% thermal cap) to stabilize frame pacing.`
              : `Reached your ${settings.thermalAlertTempC}°C alert threshold. Cool & Quiet profile can lower temps noticeably.`,
            actionLabel: 'Switch to Cool & Quiet',
            actionType: 'set_profile',
            targetGame: game,
            targetPreset: 'thermal_cool'
          });
        } else if (
          s.peakGpuTempC !== null &&
          s.peakGpuTempC < 72 &&
          (s.throttleEvents ?? 0) === 0 &&
          curPreset === 'default'
        ) {
          insights.push({
            id: `boost-${lower}`,
            severity: 'info',
            title: `${game} has thermal headroom (${Math.round(s.peakGpuTempC)}°C peak)`,
            detail: 'Consider switching this game to Competitive FPS (Ultimate + 0.5 ms timer + High priority).',
            actionLabel: 'Use Competitive FPS',
            actionType: 'set_profile',
            targetGame: game,
            targetPreset: 'competitive'
          });
        }
      }
    }
  }

  if (!settings.standbyAutoCleanEnabled && history.some((s) => s.peakRamPercent >= 88)) {
    insights.push({
      id: 'enable-islc',
      severity: 'info',
      title: 'High RAM usage detected in recent sessions',
      detail: 'Enable ISLC-style Standby Auto-Clean to avoid mid-game stutters when free memory dips low.',
      actionLabel: 'Enable Standby Clean',
      actionType: 'enable_islc'
    });
  }

  return insights.slice(0, 3);
}

export interface SystemAdapter {
  checkIsAdmin: () => Promise<boolean>;
  getActivePowerPlan: () => Promise<PowerPlanRef | null>;
  listPowerPlans: () => Promise<PowerPlanInfo[]>;
  setPowerPlan: (guid: string) => Promise<boolean>;
  activateGamingPowerPlan: (
    preferred: 'high' | 'ultimate'
  ) => Promise<{ ok: boolean; appliedGuid: string | null; appliedName: string | null }>;
  getGameModeSettings: () => Promise<GameModeRegistryState>;
  setGameModeSettings: (allow: number | null, enabled: number | null) => Promise<boolean>;
  getTransparencySetting: () => Promise<number | null>;
  setTransparencySetting: (value: number | null) => Promise<boolean>;
  getToastsEnabled: () => Promise<number | null>;
  setToastsEnabled: (value: number | null) => Promise<boolean>;
  getCpuPowerValues: (
    planGuid: string
  ) => Promise<{ boostMode: number | null; maxProcessorState: number | null }>;
  setCpuBoostMode: (planGuid: string, mode: CpuBoostMode) => Promise<boolean>;
  setCpuBoostModeRaw: (planGuid: string, value: number) => Promise<boolean>;
  setMaxProcessorState: (planGuid: string, percent: number) => Promise<boolean>;
  getWifiPowerMode: (planGuid: string) => Promise<number | null>;
  setWifiPowerMode: (planGuid: string, value: number) => Promise<boolean>;
  getGameDvrEnabled: () => Promise<number | null>;
  setGameDvrEnabled: (value: number | null) => Promise<boolean>;
  getCoolingPolicy: (planGuid: string) => Promise<number | null>;
  setCoolingPolicy: (planGuid: string, policy: number) => Promise<boolean>;
  getGpuPowerLimits: () => Promise<GpuPowerLimits | null>;
  setGpuPowerLimit: (watts: number) => Promise<{ ok: boolean; message: string }>;
  flushDns: () => Promise<{ ok: boolean; message: string }>;
  getServicesStatus: () => Promise<ServiceStatus[]>;
  stopService: (name: string) => Promise<{ ok: boolean; reason?: string }>;
  startService: (name: string) => Promise<{ ok: boolean; reason?: string }>;
  closeProcessesByNames: (names: string[], safelist: string[]) => Promise<CloseProcessResult>;
  suspendProcessesByNames: (names: string[], safelist: string[]) => Promise<ProcessActionResult>;
  resumeProcessesByNames: (names: string[]) => Promise<ProcessActionResult>;
  trimWorkingSets: (excludeNames?: string[]) => Promise<TrimRamResult>;
  purgeStandbyList: () => Promise<StandbyPurgeResult>;
  startTimerResolution: (ms: 0.5 | 1) => Promise<boolean>;
  stopTimerResolution: () => void;
  setGameProcessPriority: (exeName: string, priority: GamePriority) => Promise<boolean>;
  setProcessAffinity: (exeName: string, mode: 'all' | 'pcores' | 'ecores') => Promise<boolean>;
  getSupportedRefreshRates: () => Promise<number[]>;
  setDisplayRefreshRate: (hz: number) => Promise<boolean>;
  listAudioPlaybackDevices: () => Promise<AudioDeviceInfo[]>;
  setDefaultAudioDevice: (deviceId: string) => Promise<boolean>;
  cleanShaderCaches: () => Promise<ShaderCacheCleanResult>;
  getSystemHealthAudit: (displayRefreshHz: number | null) => Promise<SystemHealthAudit>;
  applyGameDscpPolicies: (exeNames: string[]) => Promise<string[]>;
  removeGameDscpPolicies: () => Promise<boolean>;
  isOnBattery: () => boolean;
}

const timerController = new TimerResolutionController();

const defaultAdapter: SystemAdapter = {
  checkIsAdmin: tweaksService.checkIsAdmin,
  getActivePowerPlan: tweaksService.getActivePowerPlan,
  listPowerPlans: tweaksService.listPowerPlans,
  setPowerPlan: tweaksService.setPowerPlan,
  activateGamingPowerPlan: tweaksService.activateGamingPowerPlan,
  getGameModeSettings: tweaksService.getGameModeSettings,
  setGameModeSettings: tweaksService.setGameModeSettings,
  getTransparencySetting: tweaksService.getTransparencySetting,
  setTransparencySetting: tweaksService.setTransparencySetting,
  getToastsEnabled: tweaksService.getToastsEnabled,
  setToastsEnabled: tweaksService.setToastsEnabled,
  getCpuPowerValues: tweaksService.getCpuPowerValues,
  setCpuBoostMode: tweaksService.setCpuBoostMode,
  setCpuBoostModeRaw: tweaksService.setCpuBoostModeRaw,
  setMaxProcessorState: tweaksService.setMaxProcessorState,
  getWifiPowerMode: tweaksService.getWifiPowerMode,
  setWifiPowerMode: tweaksService.setWifiPowerMode,
  getGameDvrEnabled: tweaksService.getGameDvrEnabled,
  setGameDvrEnabled: tweaksService.setGameDvrEnabled,
  getCoolingPolicy: tweaksService.getCoolingPolicy,
  setCoolingPolicy: tweaksService.setCoolingPolicy,
  getGpuPowerLimits: tweaksService.getGpuPowerLimits,
  setGpuPowerLimit: tweaksService.setGpuPowerLimit,
  flushDns: tweaksService.flushDns,
  getServicesStatus: tweaksService.getServicesStatus,
  stopService: tweaksService.stopService,
  startService: tweaksService.startService,
  closeProcessesByNames: processService.closeProcessesByNames,
  suspendProcessesByNames,
  resumeProcessesByNames,
  trimWorkingSets: processService.trimWorkingSets,
  purgeStandbyList,
  startTimerResolution: (ms) => timerController.start(ms),
  stopTimerResolution: () => timerController.stop(),
  setGameProcessPriority,
  setProcessAffinity,
  getSupportedRefreshRates,
  setDisplayRefreshRate,
  listAudioPlaybackDevices,
  setDefaultAudioDevice,
  cleanShaderCaches: tweaksService.cleanShaderCaches,
  getSystemHealthAudit: tweaksService.getSystemHealthAudit,
  applyGameDscpPolicies: networkQosService.applyGameDscpPolicies,
  removeGameDscpPolicies: networkQosService.removeGameDscpPolicies,
  isOnBattery: () => false
};

interface EffectiveProfileConfig {
  preset: GameProfilePreset;
  targetPowerPlan: 'high' | 'ultimate';
  timerResolutionMs: TimerResolutionMs;
  gamePriority: GamePriority;
  cpuBoostMode: CpuBoostMode;
  maxProcessorState: number;
  gpuPowerLimitW: number | null;
  refreshRateHz: number | null;
  audioDeviceId: string | null;
  autoShowOverlay: boolean;
  extraSuspendApps: string[];
}

interface SessionMetricsAccumulator {
  startedAtMs: number;
  cpuSum: number;
  cpuSamples: number;
  peakCpuPercent: number;
  peakRamPercent: number;
  peakGpuTempC: number | null;
  fpsSum: number;
  fpsSamples: number;
  low1Sum: number;
  low1Samples: number;
  throttleEvents: number;
  timeline: SessionTimelinePoint[];
  lastTimelineAtMs: number;
  standbyPurges: number;
  ramFreedMB: number;
}

function mergeSettings(raw: Partial<AppSettings> | null): AppSettings {
  if (!raw) {
    return {
      ...DEFAULT_SETTINGS,
      pauseServices: { ...DEFAULT_SETTINGS.pauseServices },
      overlayMetrics: { ...DEFAULT_SETTINGS.overlayMetrics },
      killTargets: [...DEFAULT_SETTINGS.killTargets],
      safelist: [...DEFAULT_SETTINGS.safelist],
      watchedGames: [...DEFAULT_SETTINGS.watchedGames],
      gameProfiles: [],
      customGameArt: {},
      favoriteGames: [],
      hiddenGames: []
    };
  }
  return {
    ...DEFAULT_SETTINGS,
    ...raw,
    pauseServices: {
      ...DEFAULT_SETTINGS.pauseServices,
      ...(raw.pauseServices || {})
    },
    overlayMetrics: {
      ...DEFAULT_SETTINGS.overlayMetrics,
      ...(raw.overlayMetrics || {})
    },
    killTargets: Array.isArray(raw.killTargets) ? raw.killTargets : [...DEFAULT_SETTINGS.killTargets],
    safelist: Array.isArray(raw.safelist) ? raw.safelist : [...DEFAULT_SETTINGS.safelist],
    watchedGames: Array.isArray(raw.watchedGames) ? raw.watchedGames : [...DEFAULT_SETTINGS.watchedGames],
    gameProfiles: Array.isArray(raw.gameProfiles) ? raw.gameProfiles : [],
    customGameArt: raw.customGameArt && typeof raw.customGameArt === 'object' ? { ...raw.customGameArt } : {},
    favoriteGames: Array.isArray(raw.favoriteGames) ? raw.favoriteGames : [],
    hiddenGames: Array.isArray(raw.hiddenGames) ? raw.hiddenGames : []
  };
}

export class SessionManager {
  private readonly settingsPath: string;
  private readonly snapshotPath: string;
  private readonly historyPath: string;
  private readonly adapter: SystemAdapter;
  private readonly onChange: (state: AppState) => void;
  private readonly onPowerPlanChanged?: () => void;
  private readonly onNotify?: (title: string, body: string) => void;
  private readonly getDisplayRefreshHz: () => number | null;
  private readonly isPresentMonAvailableFn: () => boolean;
  private readonly onAutoShowOverlay?: () => void;

  private isAdmin = false;
  private onBattery = false;
  private timerResolutionActiveMs: TimerResolutionMs = 0;
  private overlayVisible = false;
  private overlayUnlocked = false;
  private gpuPowerLimits: GpuPowerLimits | null = null;
  private settings: AppSettings = mergeSettings(null);
  private snapshot: SessionSnapshot | null = null;
  private staleSnapshotDetected = false;
  private powerPlans: PowerPlanInfo[] = [];
  private services: ServiceStatus[] = [];
  private activeDetectedGames: string[] = [];
  private supportedRefreshRates: number[] = [];
  private audioDevices: AudioDeviceInfo[] = [];
  private healthAudit: SystemHealthAudit | null = null;
  private batteryHealth: BatteryHealthInfo | null = null;
  private sessionHistory: SessionSummary[] = [];
  private logs: ActivityLogEntry[] = [];
  private busy = false;
  private lastDrainAlertAt = 0;

  private metrics: SessionMetricsAccumulator | null = null;
  private lastStandbyPurgeAt = 0;
  private lastThermalAlertAt = 0;
  private standbyPurgeInFlight = false;

  constructor(
    dataDir: string,
    options?: {
      adapter?: SystemAdapter;
      onChange?: (state: AppState) => void;
      onPowerPlanChanged?: () => void;
      onNotify?: (title: string, body: string) => void;
      getDisplayRefreshHz?: () => number | null;
      isPresentMonAvailable?: () => boolean;
      onAutoShowOverlay?: () => void;
    }
  ) {
    fs.mkdirSync(dataDir, { recursive: true });
    this.settingsPath = path.join(dataDir, 'settings.json');
    this.snapshotPath = path.join(dataDir, 'session-snapshot.json');
    this.historyPath = path.join(dataDir, 'session-history.json');
    this.adapter = options?.adapter || defaultAdapter;
    this.onChange = options?.onChange || (() => {});
    this.onPowerPlanChanged = options?.onPowerPlanChanged;
    this.onNotify = options?.onNotify;
    this.getDisplayRefreshHz = options?.getDisplayRefreshHz || (() => null);
    this.isPresentMonAvailableFn = options?.isPresentMonAvailable || (() => false);
    this.onAutoShowOverlay = options?.onAutoShowOverlay;
  }

  public async init(): Promise<AppState> {
    this.loadSettings();
    this.loadSessionHistory();
    this.loadExistingSnapshot();
    this.onBattery = this.adapter.isOnBattery();
    await this.refreshSystemInfo();
    void this.refreshHardwareOptions();
    void this.refreshHealthAudit();
    void this.refreshBatteryHealth();

    this.addLog(
      'info',
      'session',
      this.isAdmin
        ? 'Initialized with Administrator privileges.'
        : 'Initialized as Standard User (service pausing & standby purge require Admin).'
    );
    if (this.staleSnapshotDetected) {
      this.addLog(
        'warn',
        'session',
        'Recovered an un-restored Gaming Mode snapshot from a previous session.'
      );
    }
    this.emitChange();
    return this.getState();
  }

  public getState(): AppState {
    return {
      isAdmin: this.isAdmin,
      onBattery: this.onBattery,
      timerResolutionActiveMs: this.timerResolutionActiveMs,
      overlayVisible: this.overlayVisible,
      overlayUnlocked: this.overlayUnlocked,
      presentMonAvailable: this.isPresentMonAvailableFn(),
      gpuPowerLimits: this.gpuPowerLimits ? { ...this.gpuPowerLimits } : null,
      gamingModeActive: Boolean(this.snapshot?.active && !this.staleSnapshotDetected),
      snapshot: this.snapshot ? { ...this.snapshot } : null,
      staleSnapshotDetected: this.staleSnapshotDetected,
      settings: mergeSettings(this.settings),
      powerPlans: this.powerPlans.map((p) => ({ ...p })),
      services: this.services.map((s) => ({ ...s })),
      activeDetectedGames: [...this.activeDetectedGames],
      supportedRefreshRates: [...this.supportedRefreshRates],
      audioDevices: this.audioDevices.map((d) => ({ ...d })),
      healthAudit: this.healthAudit ? { ...this.healthAudit } : null,
      batteryHealth: this.batteryHealth ? { ...this.batteryHealth } : null,
      advisorInsights: generateAdvisorInsights(this.sessionHistory, this.settings),
      sessionHistory: this.sessionHistory.map((h) => ({ ...h })),
      logs: [...this.logs]
    };
  }

  public getSettings(): AppSettings {
    return mergeSettings(this.settings);
  }

  public isGamingModeActive(): boolean {
    return Boolean(this.snapshot?.active && !this.staleSnapshotDetected);
  }

  public getActivatedBy(): 'manual' | 'auto' | null {
    return this.isGamingModeActive() ? this.snapshot?.activatedBy || null : null;
  }

  public setOverlayVisible(visible: boolean): void {
    if (this.overlayVisible === visible) return;
    this.overlayVisible = visible;
    if (!visible) this.overlayUnlocked = false;
    this.emitChange();
  }

  public setOverlayUnlocked(unlocked: boolean): void {
    if (this.overlayUnlocked === unlocked) return;
    this.overlayUnlocked = unlocked;
    this.emitChange();
  }

  public notifyStateChanged(): void {
    this.emitChange();
  }

  public setOnBattery(onBattery: boolean): void {
    if (this.onBattery === onBattery) return;
    this.onBattery = onBattery;
    this.addLog(
      onBattery ? 'warn' : 'info',
      'power',
      onBattery ? 'Laptop unplugged — running on battery power.' : 'AC power connected.'
    );

    if (this.settings.autoLowerHzOnBattery && this.supportedRefreshRates.length > 0) {
      if (onBattery && this.supportedRefreshRates.includes(60)) {
        void this.setRefreshRateManual(60);
      } else if (!onBattery) {
        const maxHz = Math.max(...this.supportedRefreshRates);
        void this.setRefreshRateManual(maxHz);
      }
    }

    this.emitChange();
  }

  public setActiveDetectedGames(games: string[]): void {
    const next = [...games].sort();
    const prev = [...this.activeDetectedGames].sort();
    if (next.length === prev.length && next.every((v, i) => v === prev[i])) return;
    this.activeDetectedGames = next;
    this.emitChange();
  }

  public addLog(level: LogLevel, category: LogCategory, message: string): void {
    const entry: ActivityLogEntry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      timestamp: new Date().toISOString(),
      level,
      category,
      message
    };
    this.logs.unshift(entry);
    if (this.logs.length > 200) {
      this.logs.length = 200;
    }
  }

  public clearLogs(): AppState {
    this.logs = [];
    this.emitChange();
    return this.getState();
  }

  public clearSessionHistory(): AppState {
    this.sessionHistory = [];
    this.saveSessionHistory();
    this.emitChange();
    return this.getState();
  }

  public async refreshSystemInfo(): Promise<void> {
    const [isAdmin, powerPlans, services] = await Promise.all([
      this.adapter.checkIsAdmin(),
      this.adapter.listPowerPlans(),
      this.adapter.getServicesStatus()
    ]);
    this.isAdmin = isAdmin;
    this.powerPlans = powerPlans;
    this.services = services;
  }

  public async refreshHardwareOptions(): Promise<AppState> {
    const [rates, devices, limits] = await Promise.all([
      this.adapter.getSupportedRefreshRates(),
      this.adapter.listAudioPlaybackDevices(),
      this.adapter.getGpuPowerLimits()
    ]);
    this.supportedRefreshRates = rates;
    this.audioDevices = devices;
    this.gpuPowerLimits = limits;
    this.emitChange();
    return this.getState();
  }

  public async refreshHealthAudit(): Promise<SystemHealthAudit> {
    const audit = await this.adapter.getSystemHealthAudit(this.getDisplayRefreshHz());
    this.healthAudit = audit;
    this.emitChange();
    return audit;
  }

  public async refreshBatteryHealth(): Promise<BatteryHealthInfo | null> {
    const info = await getBatteryHealth(!this.onBattery);
    this.batteryHealth = info;
    if (
      info?.isDischargingOnAc &&
      Date.now() - this.lastDrainAlertAt > 300_000
    ) {
      this.lastDrainAlertAt = Date.now();
      const msg = 'Battery is draining while plugged into AC power (possible under-wattage charger under load).';
      this.addLog('warn', 'power', msg);
      this.onNotify?.('Battery Drain Warning', msg);
    }
    this.emitChange();
    return info;
  }

  public updateSettings(partial: Partial<AppSettings>): AppState {
    this.settings = mergeSettings({
      ...this.settings,
      ...partial,
      pauseServices: {
        ...this.settings.pauseServices,
        ...(partial.pauseServices || {})
      }
    });
    this.saveSettings();
    this.emitChange();
    return this.getState();
  }

  public async setPowerPlanManual(guid: string): Promise<AppState> {
    const ok = await this.adapter.setPowerPlan(guid);
    this.powerPlans = await this.adapter.listPowerPlans();
    const active = this.powerPlans.find((p) => p.isActive);
    this.addLog(
      ok ? 'success' : 'error',
      'power',
      ok
        ? `Switched power plan to ${active?.name || guid}.`
        : `Failed to switch power plan (${guid}).`
    );
    this.onPowerPlanChanged?.();
    this.emitChange();
    return this.getState();
  }

  public async setRefreshRateManual(hz: number): Promise<boolean> {
    const ok = await this.adapter.setDisplayRefreshRate(hz);
    this.addLog(
      ok ? 'success' : 'warn',
      'tweaks',
      ok ? `Switched display refresh rate to ${hz} Hz.` : `Failed to switch refresh rate to ${hz} Hz.`
    );
    if (ok) void this.refreshHealthAudit();
    this.emitChange();
    return ok;
  }

  public async cleanShaderCachesNow(): Promise<ShaderCacheCleanResult> {
    const res = await this.adapter.cleanShaderCaches();
    this.addLog(
      'success',
      'tweaks',
      `Cleaned shader caches (${res.filesDeleted} files, ~${res.freedMB} MB freed).`
    );
    this.emitChange();
    return res;
  }

  public async purgeStandbyListNow(): Promise<StandbyPurgeResult> {
    const res = await this.adapter.purgeStandbyList();
    this.addLog(res.ok ? 'success' : 'warn', 'ram', res.message);
    if (res.ok && this.metrics) {
      this.metrics.standbyPurges++;
      this.metrics.ramFreedMB += res.freedMB;
    }
    this.emitChange();
    return res;
  }

  public async applyPriorityToGame(exeName: string): Promise<void> {
    const cfg = this.resolveEffectiveConfig(exeName);
    const ok = await this.adapter.setGameProcessPriority(exeName, cfg.gamePriority);
    if (ok) {
      this.addLog('success', 'process', `Set priority of ${exeName} to ${cfg.gamePriority}.`);
    }
    if (this.settings.cpuAffinityEnabled) {
      const affOk = await this.adapter.setProcessAffinity(exeName, 'pcores');
      if (affOk && this.snapshot) {
        if (!this.snapshot.affinityAdjustedProcesses.includes(exeName)) {
          this.snapshot.affinityAdjustedProcesses.push(exeName);
          this.saveSnapshot(this.snapshot);
        }
        this.addLog('success', 'process', `Pinned ${exeName} to P-cores.`);
      }
    }
    this.emitChange();
  }

  public resolveEffectiveConfig(detectedGame?: string): EffectiveProfileConfig {
    const profile = detectedGame
      ? this.settings.gameProfiles.find(
          (p) => p.exeName.toLowerCase() === detectedGame.toLowerCase()
        )
      : undefined;
    const preset: GameProfilePreset = profile?.preset || 'default';

    let base: {
      targetPowerPlan: 'high' | 'ultimate';
      timerResolutionMs: TimerResolutionMs;
      gamePriority: GamePriority;
      cpuBoostMode: CpuBoostMode;
      maxProcessorState: number;
    };

    if (preset === 'competitive') {
      base = {
        targetPowerPlan: 'ultimate',
        timerResolutionMs: 0.5,
        gamePriority: 'High',
        cpuBoostMode: 'aggressive',
        maxProcessorState: 100
      };
    } else if (preset === 'thermal_cool') {
      base = {
        targetPowerPlan: 'high',
        timerResolutionMs: 1,
        gamePriority: 'AboveNormal',
        cpuBoostMode: 'efficient_aggressive',
        maxProcessorState: 99
      };
    } else {
      base = {
        targetPowerPlan: this.settings.targetPowerPlan,
        timerResolutionMs: this.settings.timerResolutionMs,
        gamePriority: this.settings.gamePriority,
        cpuBoostMode: this.settings.cpuBoostMode,
        maxProcessorState: this.settings.maxProcessorState
      };
    }

    return {
      preset,
      ...base,
      timerResolutionMs:
        profile?.timerResolutionMs !== undefined && profile.timerResolutionMs !== null
          ? profile.timerResolutionMs
          : base.timerResolutionMs,
      gpuPowerLimitW:
        profile?.gpuPowerLimitW !== undefined
          ? profile.gpuPowerLimitW
          : this.settings.gpuPowerLimitW,
      refreshRateHz:
        profile?.refreshRateHz && profile.refreshRateHz > 0 ? profile.refreshRateHz : null,
      audioDeviceId:
        profile?.audioDeviceId !== undefined
          ? profile.audioDeviceId
          : this.settings.gamingAudioDeviceId,
      autoShowOverlay: Boolean(profile?.autoShowOverlay),
      extraSuspendApps: Array.isArray(profile?.extraSuspendApps)
        ? profile.extraSuspendApps.filter((x) => typeof x === 'string' && x.trim().length > 0).map((x) => x.trim())
        : []
    };
  }

  public recordTelemetrySample(sample: TelemetrySnapshot): void {
    const now = Date.now();

    if (this.isGamingModeActive() && this.metrics) {
      this.metrics.cpuSum += sample.cpuUsagePercent;
      this.metrics.cpuSamples++;
      if (sample.cpuUsagePercent > this.metrics.peakCpuPercent) {
        this.metrics.peakCpuPercent = sample.cpuUsagePercent;
      }
      if (sample.ramPercent > this.metrics.peakRamPercent) {
        this.metrics.peakRamPercent = sample.ramPercent;
      }
      if (sample.gpu?.available && sample.gpu.tempC !== null) {
        if (
          this.metrics.peakGpuTempC === null ||
          sample.gpu.tempC > this.metrics.peakGpuTempC
        ) {
          this.metrics.peakGpuTempC = sample.gpu.tempC;
        }
      }
      if (sample.gpu?.available && sample.gpu.thermalThrottling) {
        this.metrics.throttleEvents++;
      }
      if (sample.fps?.available && sample.fps.fps !== null) {
        this.metrics.fpsSum += sample.fps.fps;
        this.metrics.fpsSamples++;
        if (sample.fps.low1PercentFps !== null) {
          this.metrics.low1Sum += sample.fps.low1PercentFps;
          this.metrics.low1Samples++;
        }
      }
      if (
        this.metrics.timeline.length < 40 &&
        (this.metrics.timeline.length === 0 || now - this.metrics.lastTimelineAtMs >= 15_000)
      ) {
        this.metrics.lastTimelineAtMs = now;
        this.metrics.timeline.push({
          tSec: Math.round((now - this.metrics.startedAtMs) / 1000),
          cpu: Math.round(sample.cpuUsagePercent),
          gpuTemp: sample.gpu?.available && sample.gpu.tempC !== null ? Math.round(sample.gpu.tempC) : null,
          watts: sample.gpu?.available && sample.gpu.powerDrawW !== null ? Math.round(sample.gpu.powerDrawW) : null,
          fps: sample.fps?.available && sample.fps.fps !== null ? Math.round(sample.fps.fps) : null
        });
      }
    }

    if (
      sample.gpu?.available &&
      sample.gpu.tempC !== null &&
      this.settings.thermalAlertTempC > 0 &&
      sample.gpu.tempC >= this.settings.thermalAlertTempC &&
      now - this.lastThermalAlertAt > 180_000
    ) {
      this.lastThermalAlertAt = now;
      const msg = `GPU reached ${sample.gpu.tempC}°C (threshold: ${this.settings.thermalAlertTempC}°C).`;
      this.addLog('warn', 'power', msg);
      this.onNotify?.('High GPU Temperature Alert', msg);
      this.emitChange();
    }

    const freeRamMB = Math.max(0, sample.ramTotalMB - sample.ramUsedMB);
    if (
      this.isGamingModeActive() &&
      this.settings.standbyAutoCleanEnabled &&
      this.isAdmin &&
      !this.standbyPurgeInFlight &&
      freeRamMB < this.settings.standbyFreeRamThresholdMB &&
      now - this.lastStandbyPurgeAt > 30_000
    ) {
      this.lastStandbyPurgeAt = now;
      this.standbyPurgeInFlight = true;
      void this.adapter
        .purgeStandbyList()
        .then((res) => {
          if (res.ok) {
            if (this.metrics) {
              this.metrics.standbyPurges++;
              this.metrics.ramFreedMB += res.freedMB;
            }
            this.addLog(
              'info',
              'ram',
              `Auto-purged standby list (free RAM dipped to ${freeRamMB} MB, freed ~${res.freedMB} MB).`
            );
            this.emitChange();
          }
        })
        .finally(() => {
          this.standbyPurgeInFlight = false;
        });
    }
  }

  public dismissStaleSnapshot(): AppState {
    this.staleSnapshotDetected = false;
    this.snapshot = null;
    this.clearSnapshotFile();
    this.addLog('info', 'session', 'Dismissed previous session recovery banner.');
    this.emitChange();
    return this.getState();
  }

  public async engageGamingMode(
    trigger: 'manual' | 'auto',
    detectedGame?: string
  ): Promise<AppState> {
    if (this.busy || this.isGamingModeActive()) {
      return this.getState();
    }
    this.busy = true;

    try {
      const effective = this.resolveEffectiveConfig(detectedGame);
      const skipPowerBoost = this.onBattery && this.settings.preventHighPerfOnBattery;

      // 1. Capture pre-gaming snapshot
      const [activePlan, gameMode, transparency, toastsEnabled, gameDvrEnabled, servicesStatus] =
        await Promise.all([
          this.adapter.getActivePowerPlan(),
          this.adapter.getGameModeSettings(),
          this.adapter.getTransparencySetting(),
          this.adapter.getToastsEnabled(),
          this.adapter.getGameDvrEnabled(),
          this.adapter.getServicesStatus()
        ]);

      let cpuPowerValues: { boostMode: number | null; maxProcessorState: number | null } = {
        boostMode: null,
        maxProcessorState: null
      };
      let wifiPowerMode: number | null = null;
      let coolingPolicy: number | null = null;
      if (!skipPowerBoost && activePlan?.guid) {
        [cpuPowerValues, wifiPowerMode, coolingPolicy] = await Promise.all([
          this.adapter.getCpuPowerValues(activePlan.guid),
          this.settings.wifiMaxPerfOnEngage
            ? this.adapter.getWifiPowerMode(activePlan.guid)
            : Promise.resolve(null),
          this.settings.activeCoolingPolicyOnEngage
            ? this.adapter.getCoolingPolicy(activePlan.guid)
            : Promise.resolve(null)
        ]);
      }

      const defaultAudio = this.audioDevices.find((d) => d.isDefault);
      const currentHz = this.getDisplayRefreshHz();

      const snapshot: SessionSnapshot = {
        active: true,
        activatedAt: new Date().toISOString(),
        activatedBy: trigger,
        detectedGame: detectedGame || null,
        originalPowerPlanGuid: activePlan?.guid || null,
        originalPowerPlanName: activePlan?.name || null,
        originalGameMode: this.settings.enableWindowsGameMode ? gameMode : null,
        originalTransparency: this.settings.disableTransparency ? transparency : null,
        originalToastsEnabled: this.settings.muteNotificationsOnEngage ? toastsEnabled : null,
        originalCpuBoostMode:
          !skipPowerBoost && effective.cpuBoostMode !== 'default'
            ? cpuPowerValues.boostMode
            : null,
        originalMaxProcessorState:
          !skipPowerBoost && effective.maxProcessorState < 100
            ? cpuPowerValues.maxProcessorState
            : null,
        originalWifiPowerMode:
          !skipPowerBoost && this.settings.wifiMaxPerfOnEngage ? wifiPowerMode : null,
        originalRefreshHz:
          !this.onBattery &&
          (effective.refreshRateHz !== null || this.settings.autoRefreshRateEnabled) &&
          currentHz
            ? currentHz
            : null,
        originalAudioDeviceId:
          effective.audioDeviceId && defaultAudio
            ? defaultAudio.id
            : null,
        originalGameDvr: this.settings.disableGameDvrOnEngage ? gameDvrEnabled : null,
        originalCoolingPolicy:
          !skipPowerBoost && this.settings.activeCoolingPolicyOnEngage ? coolingPolicy : null,
        originalGpuPowerLimitW:
          !this.onBattery && effective.gpuPowerLimitW !== null
            ? this.gpuPowerLimits?.currentW ?? this.gpuPowerLimits?.defaultW ?? null
            : null,
        stoppedServices: [],
        closedProcesses: [],
        suspendedProcesses: [],
        affinityAdjustedProcesses: [],
        appliedDscpPolicies: [],
        ramFreedMB: 0,
        timerResolutionActiveMs: 0,
        appliedProfilePreset: effective.preset
      };

      this.snapshot = snapshot;
      this.staleSnapshotDetected = false;
      this.saveSnapshot(snapshot);

      this.metrics = {
        startedAtMs: Date.now(),
        cpuSum: 0,
        cpuSamples: 0,
        peakCpuPercent: 0,
        peakRamPercent: 0,
        peakGpuTempC: null,
        fpsSum: 0,
        fpsSamples: 0,
        low1Sum: 0,
        low1Samples: 0,
        throttleEvents: 0,
        timeline: [],
        lastTimelineAtMs: 0,
        standbyPurges: 0,
        ramFreedMB: 0
      };

      this.addLog(
        'info',
        'session',
        trigger === 'auto' && detectedGame
          ? `Auto-engaging Gaming Mode for ${detectedGame} (profile: ${effective.preset}). Snapshot saved.`
          : 'Engaging Gaming Mode. Original system snapshot saved.'
      );

      // 2. Power plan + CPU Boost / Thermal Cap / Wi-Fi Max Performance
      if (skipPowerBoost) {
        this.addLog(
          'warn',
          'power',
          'Running on battery — skipped High/Ultimate Performance power plan, CPU boost, and Wi-Fi max-power tweaks.'
        );
      } else {
        const planResult = await this.adapter.activateGamingPowerPlan(effective.targetPowerPlan);
        if (planResult.ok) {
          this.addLog('success', 'power', `Activated power plan: ${planResult.appliedName}.`);
          this.onPowerPlanChanged?.();

          if (planResult.appliedGuid && effective.cpuBoostMode !== 'default') {
            const ok = await this.adapter.setCpuBoostMode(
              planResult.appliedGuid,
              effective.cpuBoostMode
            );
            this.addLog(
              ok ? 'success' : 'warn',
              'power',
              ok
                ? `Set CPU boost mode to ${effective.cpuBoostMode}.`
                : 'Could not update CPU boost mode.'
            );
          }

          if (planResult.appliedGuid && effective.maxProcessorState < 100) {
            const ok = await this.adapter.setMaxProcessorState(
              planResult.appliedGuid,
              effective.maxProcessorState
            );
            this.addLog(
              ok ? 'success' : 'warn',
              'power',
              ok
                ? `Capped max processor state to ${effective.maxProcessorState}% (thermal guard).`
                : 'Could not update max processor state.'
            );
          }

          if (planResult.appliedGuid && this.settings.wifiMaxPerfOnEngage) {
            const ok = await this.adapter.setWifiPowerMode(planResult.appliedGuid, 0);
            this.addLog(
              ok ? 'success' : 'warn',
              'tweaks',
              ok
                ? 'Set Wi-Fi adapter to Maximum Performance (anti-spike).'
                : 'Could not update Wi-Fi power saving mode.'
            );
          }

          if (planResult.appliedGuid && this.settings.activeCoolingPolicyOnEngage) {
            const ok = await this.adapter.setCoolingPolicy(planResult.appliedGuid, 1);
            this.addLog(
              ok ? 'success' : 'warn',
              'power',
              ok ? 'Enabled Active Cooling Policy (fan-first).' : 'Could not update cooling policy.'
            );
          }
        } else {
          this.addLog('warn', 'power', 'Could not switch to High/Ultimate Performance power plan.');
        }

        if (effective.gpuPowerLimitW !== null) {
          const plRes = await this.adapter.setGpuPowerLimit(effective.gpuPowerLimitW);
          this.addLog(plRes.ok ? 'success' : 'warn', 'power', plRes.message);
        }
      }

      // 2b. Disable Xbox Game Bar background DVR
      if (this.settings.disableGameDvrOnEngage) {
        const ok = await this.adapter.setGameDvrEnabled(0);
        this.addLog(
          ok ? 'success' : 'warn',
          'tweaks',
          ok ? 'Disabled Xbox Game Bar background recording.' : 'Could not update Game DVR setting.'
        );
      }

      // 3. Display Refresh Rate (per-game override or auto-max)
      if (!this.onBattery) {
        if (effective.refreshRateHz !== null) {
          if (!currentHz || Math.round(currentHz) !== effective.refreshRateHz) {
            const ok = await this.adapter.setDisplayRefreshRate(effective.refreshRateHz);
            this.addLog(
              ok ? 'success' : 'warn',
              'tweaks',
              ok
                ? `Switched display to ${effective.refreshRateHz} Hz (game profile).`
                : `Could not switch display to ${effective.refreshRateHz} Hz.`
            );
          }
        } else if (
          this.settings.autoRefreshRateEnabled &&
          this.supportedRefreshRates.length > 0
        ) {
          const maxHz = Math.max(...this.supportedRefreshRates);
          if (!currentHz || Math.round(currentHz) < maxHz) {
            const ok = await this.adapter.setDisplayRefreshRate(maxHz);
            this.addLog(
              ok ? 'success' : 'warn',
              'tweaks',
              ok ? `Switched display to ${maxHz} Hz.` : `Could not switch display to ${maxHz} Hz.`
            );
          }
        }
      }

      // 4. Audio Device Switch
      if (
        effective.audioDeviceId &&
        effective.audioDeviceId !== defaultAudio?.id
      ) {
        const target = this.audioDevices.find((d) => d.id === effective.audioDeviceId);
        const ok = await this.adapter.setDefaultAudioDevice(effective.audioDeviceId);
        this.addLog(
          ok ? 'success' : 'warn',
          'tweaks',
          ok
            ? `Switched audio output to ${target?.name || 'selected device'}.`
            : 'Could not switch default audio device.'
        );
      }

      // 5. Windows Game Mode
      if (this.settings.enableWindowsGameMode) {
        const ok = await this.adapter.setGameModeSettings(1, 1);
        this.addLog(
          ok ? 'success' : 'warn',
          'tweaks',
          ok ? 'Enabled Windows Game Mode.' : 'Failed to update Windows Game Mode registry setting.'
        );
      }

      // 6. Disable Transparency effects
      if (this.settings.disableTransparency) {
        const ok = await this.adapter.setTransparencySetting(0);
        this.addLog(
          ok ? 'success' : 'warn',
          'tweaks',
          ok ? 'Disabled Windows transparency effects.' : 'Failed to disable transparency effects.'
        );
      }

      // 7. Mute Windows Toast Notifications
      if (this.settings.muteNotificationsOnEngage) {
        const ok = await this.adapter.setToastsEnabled(0);
        this.addLog(
          ok ? 'success' : 'warn',
          'tweaks',
          ok ? 'Muted Windows toast notifications.' : 'Failed to mute toast notifications.'
        );
      }

      // 8. Flush DNS
      if (this.settings.flushDns) {
        const dns = await this.adapter.flushDns();
        this.addLog(dns.ok ? 'success' : 'warn', 'tweaks', dns.message);
      }

      // 9. Pause selected running services
      const serviceTargets = tweaksService.TRACKED_SERVICES.filter(
        (svc) => this.settings.pauseServices[svc.key]
      );
      if (serviceTargets.length > 0 && !this.isAdmin) {
        this.addLog(
          'warn',
          'tweaks',
          'Skipped pausing background services (restart app as Administrator to enable).'
        );
      } else {
        for (const svc of serviceTargets) {
          const current = servicesStatus.find((s) => s.name.toLowerCase() === svc.name.toLowerCase());
          if (current?.state === 'RUNNING') {
            const stopRes = await this.adapter.stopService(svc.name);
            if (stopRes.ok) {
              snapshot.stoppedServices.push(svc.name);
              this.addLog('success', 'tweaks', `Paused service: ${svc.displayName} (${svc.name}).`);
            } else {
              this.addLog('warn', 'tweaks', `Could not pause ${svc.displayName}: ${stopRes.reason}`);
            }
          }
        }
      }

      // 10. Suspend OR Close background target apps (global + per-game extras)
      const combinedTargetsMap = new Map<string, string>();
      if (this.settings.closeTargetAppsOnEngage) {
        for (const t of this.settings.killTargets) {
          const clean = t.trim();
          if (clean) combinedTargetsMap.set(clean.toLowerCase(), clean);
        }
      }
      for (const t of effective.extraSuspendApps) {
        const clean = t.trim();
        if (clean) combinedTargetsMap.set(clean.toLowerCase(), clean);
      }
      const combinedTargets = Array.from(combinedTargetsMap.values());

      if (combinedTargets.length > 0) {
        if (this.settings.backgroundAppAction === 'suspend') {
          const suspendRes = await this.adapter.suspendProcessesByNames(
            combinedTargets,
            this.settings.safelist
          );
          snapshot.suspendedProcesses = suspendRes.affected;
          if (suspendRes.affected.length > 0) {
            this.addLog(
              'success',
              'process',
              `Suspended background apps (0% CPU, keeps tabs): ${suspendRes.affected.join(', ')}.`
            );
          }
          for (const fail of suspendRes.failed) {
            this.addLog('warn', 'process', `Skipped ${fail.name}: ${fail.reason}`);
          }
        } else {
          const closeRes = await this.adapter.closeProcessesByNames(
            combinedTargets,
            this.settings.safelist
          );
          snapshot.closedProcesses = closeRes.closed;
          if (closeRes.closed.length > 0) {
            this.addLog(
              'success',
              'process',
              `Closed background apps: ${closeRes.closed.join(', ')}.`
            );
          }
          for (const fail of closeRes.failed) {
            this.addLog('warn', 'process', `Skipped ${fail.name}: ${fail.reason}`);
          }
        }
      }

      // 11. Trim RAM working sets (excluding watched & active games!)
      if (this.settings.trimRamOnEngage) {
        const excludeGames = Array.from(
          new Set([
            ...this.settings.watchedGames,
            ...this.activeDetectedGames,
            ...(detectedGame ? [detectedGame] : [])
          ])
        );
        const trimRes = await this.adapter.trimWorkingSets(excludeGames);
        snapshot.ramFreedMB = trimRes.freedMB;
        if (this.metrics) this.metrics.ramFreedMB += trimRes.freedMB;
        this.addLog(
          'success',
          'ram',
          `Trimmed ${trimRes.trimmedCount} process working sets (~${trimRes.freedMB} MB freed; active games excluded).`
        );
      }

      // 12. Timer resolution lock
      if (effective.timerResolutionMs === 0.5 || effective.timerResolutionMs === 1) {
        const ok = await this.adapter.startTimerResolution(effective.timerResolutionMs);
        if (ok) {
          this.timerResolutionActiveMs = effective.timerResolutionMs;
          snapshot.timerResolutionActiveMs = effective.timerResolutionMs;
          this.addLog(
            'success',
            'tweaks',
            `Locked Windows timer resolution to ${effective.timerResolutionMs} ms.`
          );
        } else {
          this.addLog('warn', 'tweaks', 'Could not lock Windows timer resolution.');
        }
      }

      // 13. Elevate detected game priority & P-core/E-core affinity
      if (detectedGame) {
        const ok = await this.adapter.setGameProcessPriority(detectedGame, effective.gamePriority);
        if (ok) {
          this.addLog(
            'success',
            'process',
            `Elevated ${detectedGame} priority to ${effective.gamePriority}.`
          );
        }
      }

      if (this.settings.cpuAffinityEnabled) {
        if (detectedGame) {
          const ok = await this.adapter.setProcessAffinity(detectedGame, 'pcores');
          if (ok) {
            snapshot.affinityAdjustedProcesses.push(detectedGame);
            this.addLog('success', 'process', `Pinned ${detectedGame} to P-cores.`);
          }
        }
        for (const bg of BACKGROUND_AFFINITY_TARGETS) {
          const ok = await this.adapter.setProcessAffinity(bg, 'ecores');
          if (ok) {
            snapshot.affinityAdjustedProcesses.push(bg);
          }
        }
      }

      // 14. Apply Windows DSCP 46 game packet priority policies (Admin required)
      if (this.settings.enableWindowsDscpQos && this.isAdmin) {
        const exeList = Array.from(
          new Set([
            ...(detectedGame ? [detectedGame] : []),
            ...this.settings.watchedGames
          ])
        ).slice(0, 10);
        if (exeList.length > 0) {
          const applied = await this.adapter.applyGameDscpPolicies(exeList);
          snapshot.appliedDscpPolicies = applied;
          if (applied.length > 0) {
            this.addLog(
              'success',
              'tweaks',
              `Applied DSCP 46 QoS priority for ${applied.length} game executable(s).`
            );
          }
        }
      }

      // 15. Auto-show HUD overlay if requested by game profile
      if (effective.autoShowOverlay && this.onAutoShowOverlay) {
        this.onAutoShowOverlay();
        this.addLog('info', 'tweaks', `Opened in-game overlay HUD for ${detectedGame || 'session'}.`);
      }

      this.snapshot = snapshot;
      this.saveSnapshot(snapshot);
      await this.refreshSystemInfo();
      this.emitChange();
      return this.getState();
    } finally {
      this.busy = false;
    }
  }

  public async restoreSession(
    reason: 'manual' | 'auto' | 'app-exit' | 'crash-recovery'
  ): Promise<AppState> {
    if (this.busy) return this.getState();

    const snap = this.snapshot;
    if (!snap || !snap.active) {
      this.staleSnapshotDetected = false;
      this.clearSnapshotFile();
      this.adapter.stopTimerResolution();
      this.timerResolutionActiveMs = 0;
      this.emitChange();
      return this.getState();
    }

    this.busy = true;
    try {
      this.addLog('info', 'session', `Restoring original system state (${reason})...`);

      // 1. Stop timer resolution lock
      if (this.timerResolutionActiveMs > 0 || snap.timerResolutionActiveMs > 0) {
        this.adapter.stopTimerResolution();
        this.timerResolutionActiveMs = 0;
        this.addLog('success', 'tweaks', 'Released custom timer resolution lock.');
      }

      // 2. Resume suspended processes
      if (Array.isArray(snap.suspendedProcesses) && snap.suspendedProcesses.length > 0) {
        const res = await this.adapter.resumeProcessesByNames(snap.suspendedProcesses);
        this.addLog(
          'success',
          'process',
          res.affected.length > 0
            ? `Resumed suspended apps: ${res.affected.join(', ')}.`
            : `Attempted resume for: ${snap.suspendedProcesses.join(', ')}.`
        );
      }

      // 3. Reset CPU affinity
      if (Array.isArray(snap.affinityAdjustedProcesses)) {
        for (const exe of snap.affinityAdjustedProcesses) {
          await this.adapter.setProcessAffinity(exe, 'all');
        }
      }

      // 3b. Remove Windows DSCP 46 QoS policies
      if (Array.isArray(snap.appliedDscpPolicies) && snap.appliedDscpPolicies.length > 0) {
        const ok = await this.adapter.removeGameDscpPolicies();
        this.addLog(
          ok ? 'success' : 'warn',
          'tweaks',
          ok
            ? `Removed ${snap.appliedDscpPolicies.length} DSCP game QoS policy rule(s).`
            : 'Could not remove DSCP game QoS policy rules.'
        );
      }

      // 4. Restore CPU boost / max processor state / Wi-Fi power mode / Power Plan
      if (snap.originalPowerPlanGuid) {
        if (snap.originalCpuBoostMode !== null && snap.originalCpuBoostMode !== undefined) {
          await this.adapter.setCpuBoostModeRaw(
            snap.originalPowerPlanGuid,
            snap.originalCpuBoostMode
          );
        }
        if (
          snap.originalMaxProcessorState !== null &&
          snap.originalMaxProcessorState !== undefined
        ) {
          await this.adapter.setMaxProcessorState(
            snap.originalPowerPlanGuid,
            snap.originalMaxProcessorState
          );
        }
        if (snap.originalWifiPowerMode !== null && snap.originalWifiPowerMode !== undefined) {
          await this.adapter.setWifiPowerMode(
            snap.originalPowerPlanGuid,
            snap.originalWifiPowerMode
          );
        }
        if (snap.originalCoolingPolicy !== null && snap.originalCoolingPolicy !== undefined) {
          await this.adapter.setCoolingPolicy(
            snap.originalPowerPlanGuid,
            snap.originalCoolingPolicy
          );
        }

        const ok = await this.adapter.setPowerPlan(snap.originalPowerPlanGuid);
        this.addLog(
          ok ? 'success' : 'warn',
          'power',
          ok
            ? `Restored power plan: ${snap.originalPowerPlanName || snap.originalPowerPlanGuid}.`
            : `Failed to restore power plan: ${snap.originalPowerPlanName || snap.originalPowerPlanGuid}.`
        );
        this.onPowerPlanChanged?.();
      }

      // 4b. Restore GPU Power Limit & Game DVR
      if (snap.originalGpuPowerLimitW !== null && snap.originalGpuPowerLimitW !== undefined) {
        const plRes = await this.adapter.setGpuPowerLimit(snap.originalGpuPowerLimitW);
        this.addLog(plRes.ok ? 'success' : 'warn', 'power', plRes.message);
      }
      if (snap.originalGameDvr !== null && snap.originalGameDvr !== undefined) {
        await this.adapter.setGameDvrEnabled(snap.originalGameDvr);
      }

      // 5. Restore display refresh rate
      if (snap.originalRefreshHz && snap.originalRefreshHz > 0) {
        const ok = await this.adapter.setDisplayRefreshRate(snap.originalRefreshHz);
        this.addLog(
          ok ? 'success' : 'warn',
          'tweaks',
          ok
            ? `Restored display refresh rate to ${snap.originalRefreshHz} Hz.`
            : `Could not restore refresh rate (${snap.originalRefreshHz} Hz).`
        );
      }

      // 6. Restore default audio device
      if (snap.originalAudioDeviceId) {
        const ok = await this.adapter.setDefaultAudioDevice(snap.originalAudioDeviceId);
        this.addLog(
          ok ? 'success' : 'warn',
          'tweaks',
          ok ? 'Restored original audio output device.' : 'Could not restore audio output device.'
        );
      }

      // 7. Restore Windows Game Mode registry
      if (snap.originalGameMode !== null) {
        const ok = await this.adapter.setGameModeSettings(
          snap.originalGameMode.allowAutoGameMode,
          snap.originalGameMode.autoGameModeEnabled
        );
        this.addLog(
          ok ? 'success' : 'warn',
          'tweaks',
          ok ? 'Restored Windows Game Mode setting.' : 'Failed to restore Windows Game Mode setting.'
        );
      }

      // 8. Restore Transparency setting
      if (snap.originalTransparency !== undefined && snap.originalTransparency !== null) {
        const ok = await this.adapter.setTransparencySetting(snap.originalTransparency);
        this.addLog(
          ok ? 'success' : 'warn',
          'tweaks',
          ok ? 'Restored Windows transparency setting.' : 'Failed to restore transparency setting.'
        );
      }

      // 9. Restore Toast Notifications
      if (snap.originalToastsEnabled !== undefined && snap.originalToastsEnabled !== null) {
        const ok = await this.adapter.setToastsEnabled(snap.originalToastsEnabled);
        this.addLog(
          ok ? 'success' : 'warn',
          'tweaks',
          ok ? 'Restored Windows notifications.' : 'Failed to restore Windows notifications.'
        );
      }

      // 10. Restart services that WE stopped
      for (const svcName of snap.stoppedServices) {
        const startRes = await this.adapter.startService(svcName);
        this.addLog(
          startRes.ok ? 'success' : 'warn',
          'tweaks',
          startRes.ok
            ? `Restarted service: ${svcName}.`
            : `Could not restart ${svcName}: ${startRes.reason}`
        );
      }

      // 11. Record post-session summary
      if (reason !== 'crash-recovery' && this.metrics) {
        const endedAtMs = Date.now();
        const durationSec = Math.max(1, Math.round((endedAtMs - this.metrics.startedAtMs) / 1000));
        const avgCpuPercent =
          this.metrics.cpuSamples > 0
            ? Math.round((this.metrics.cpuSum / this.metrics.cpuSamples) * 10) / 10
            : 0;
        const avgFps =
          this.metrics.fpsSamples > 0
            ? Math.round((this.metrics.fpsSum / this.metrics.fpsSamples) * 10) / 10
            : null;
        const low1PercentFps =
          this.metrics.low1Samples > 0
            ? Math.round((this.metrics.low1Sum / this.metrics.low1Samples) * 10) / 10
            : null;
        const summary: SessionSummary = {
          id: `${endedAtMs}-${Math.random().toString(36).slice(2, 6)}`,
          startedAt: snap.activatedAt || new Date(this.metrics.startedAtMs).toISOString(),
          endedAt: new Date(endedAtMs).toISOString(),
          durationSec,
          trigger: snap.activatedBy || 'manual',
          detectedGame: snap.detectedGame,
          peakGpuTempC: this.metrics.peakGpuTempC,
          peakCpuPercent: Math.round(this.metrics.peakCpuPercent * 10) / 10,
          avgCpuPercent,
          peakRamPercent: Math.round(this.metrics.peakRamPercent * 10) / 10,
          ramFreedMB: this.metrics.ramFreedMB,
          standbyPurges: this.metrics.standbyPurges,
          avgFps,
          low1PercentFps,
          throttleEvents: this.metrics.throttleEvents,
          appliedProfilePreset: snap.appliedProfilePreset ?? null,
          timeline: this.metrics.timeline.slice(0, 40)
        };
        this.sessionHistory.unshift(summary);
        if (this.sessionHistory.length > 20) this.sessionHistory.length = 20;
        this.saveSessionHistory();
      }
      this.metrics = null;

      this.snapshot = null;
      this.staleSnapshotDetected = false;
      this.clearSnapshotFile();
      await this.refreshSystemInfo();
      this.addLog('success', 'session', 'System fully restored to pre-gaming state.');
      this.emitChange();
      return this.getState();
    } finally {
      this.busy = false;
    }
  }

  private emitChange(): void {
    this.onChange(this.getState());
  }

  private loadSettings(): void {
    try {
      if (fs.existsSync(this.settingsPath)) {
        const raw = JSON.parse(fs.readFileSync(this.settingsPath, 'utf8')) as Partial<AppSettings>;
        this.settings = mergeSettings(raw);
      }
    } catch {
      this.settings = mergeSettings(null);
    }
  }

  private saveSettings(): void {
    try {
      fs.writeFileSync(this.settingsPath, JSON.stringify(this.settings, null, 2), 'utf8');
    } catch {
      // Ignore write failures
    }
  }

  private loadSessionHistory(): void {
    try {
      if (fs.existsSync(this.historyPath)) {
        const raw = JSON.parse(fs.readFileSync(this.historyPath, 'utf8')) as SessionSummary[];
        if (Array.isArray(raw)) this.sessionHistory = raw.slice(0, 20);
      }
    } catch {
      this.sessionHistory = [];
    }
  }

  private saveSessionHistory(): void {
    try {
      fs.writeFileSync(this.historyPath, JSON.stringify(this.sessionHistory, null, 2), 'utf8');
    } catch {
      // Ignore
    }
  }

  private loadExistingSnapshot(): void {
    try {
      if (fs.existsSync(this.snapshotPath)) {
        const parsed = JSON.parse(fs.readFileSync(this.snapshotPath, 'utf8')) as SessionSnapshot;
        if (parsed && parsed.active) {
          this.snapshot = {
            ...parsed,
            suspendedProcesses: Array.isArray(parsed.suspendedProcesses)
              ? parsed.suspendedProcesses
              : [],
            affinityAdjustedProcesses: Array.isArray(parsed.affinityAdjustedProcesses)
              ? parsed.affinityAdjustedProcesses
              : [],
            appliedDscpPolicies: Array.isArray(parsed.appliedDscpPolicies)
              ? parsed.appliedDscpPolicies
              : [],
            originalToastsEnabled: parsed.originalToastsEnabled ?? null,
            originalCpuBoostMode: parsed.originalCpuBoostMode ?? null,
            originalMaxProcessorState: parsed.originalMaxProcessorState ?? null,
            originalWifiPowerMode: parsed.originalWifiPowerMode ?? null,
            originalRefreshHz: parsed.originalRefreshHz ?? null,
            originalAudioDeviceId: parsed.originalAudioDeviceId ?? null,
            originalGameDvr: parsed.originalGameDvr ?? null,
            originalCoolingPolicy: parsed.originalCoolingPolicy ?? null,
            originalGpuPowerLimitW: parsed.originalGpuPowerLimitW ?? null,
            timerResolutionActiveMs: parsed.timerResolutionActiveMs ?? 0,
            appliedProfilePreset: parsed.appliedProfilePreset ?? null
          };
          this.staleSnapshotDetected = true;
        }
      }
    } catch {
      this.snapshot = null;
      this.staleSnapshotDetected = false;
    }
  }

  private saveSnapshot(snapshot: SessionSnapshot): void {
    try {
      fs.writeFileSync(this.snapshotPath, JSON.stringify(snapshot, null, 2), 'utf8');
    } catch {
      // Non-fatal
    }
  }

  private clearSnapshotFile(): void {
    try {
      if (fs.existsSync(this.snapshotPath)) {
        fs.unlinkSync(this.snapshotPath);
      }
    } catch {
      // Non-fatal
    }
  }
}
