import fs from 'fs';
import path from 'path';
import type { AppSettings, SessionSnapshot, SessionSummary } from '../types';
import { writeFileAtomicSync } from './atomicFs';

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
  hiddenGames: [],
  hdrModeOnEngage: 'keep',
  customProfiles: [],
  activeCustomProfileId: null,
  processRules: [],
  cacheAutoCleanDays: 0,
  lastCacheCleanAt: null,
  syncFolderPath: null,
  autoSyncOnChange: false,
  autoThermalStepDown: false,
  autoRestoreOnBatteryUnplug: false
};

export function mergeSettings(raw: Partial<AppSettings> | null): AppSettings {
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
      hiddenGames: [],
      customProfiles: [],
      processRules: []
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
    customGameArt:
      raw.customGameArt && typeof raw.customGameArt === 'object' ? { ...raw.customGameArt } : {},
    favoriteGames: Array.isArray(raw.favoriteGames) ? raw.favoriteGames : [],
    hiddenGames: Array.isArray(raw.hiddenGames) ? raw.hiddenGames : [],
    customProfiles: Array.isArray(raw.customProfiles) ? raw.customProfiles : [],
    processRules: Array.isArray(raw.processRules) ? raw.processRules : []
  };
}

export class SessionStore {
  private readonly settingsPath: string;
  private readonly snapshotPath: string;
  private readonly historyPath: string;

  constructor(dataDir: string) {
    fs.mkdirSync(dataDir, { recursive: true });
    this.settingsPath = path.join(dataDir, 'settings.json');
    this.snapshotPath = path.join(dataDir, 'session-snapshot.json');
    this.historyPath = path.join(dataDir, 'session-history.json');
  }

  public loadSettings(): AppSettings {
    try {
      if (fs.existsSync(this.settingsPath)) {
        const raw = JSON.parse(fs.readFileSync(this.settingsPath, 'utf8')) as Partial<AppSettings>;
        return mergeSettings(raw);
      }
    } catch {
      // Fallback to defaults
    }
    return mergeSettings(null);
  }

  public saveSettings(settings: AppSettings): void {
    try {
      writeFileAtomicSync(this.settingsPath, JSON.stringify(settings, null, 2));
    } catch {
      // Ignore write failures
    }
  }

  public loadSessionHistory(): SessionSummary[] {
    try {
      if (fs.existsSync(this.historyPath)) {
        const raw = JSON.parse(fs.readFileSync(this.historyPath, 'utf8')) as SessionSummary[];
        if (Array.isArray(raw)) return raw.slice(0, 20);
      }
    } catch {
      // Fallback to empty
    }
    return [];
  }

  public saveSessionHistory(history: SessionSummary[]): void {
    try {
      writeFileAtomicSync(this.historyPath, JSON.stringify(history, null, 2));
    } catch {
      // Ignore write failures
    }
  }

  public loadSnapshot(): SessionSnapshot | null {
    try {
      if (fs.existsSync(this.snapshotPath)) {
        const parsed = JSON.parse(fs.readFileSync(this.snapshotPath, 'utf8')) as SessionSnapshot;
        if (parsed && parsed.active) {
          return {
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
        }
      }
    } catch {
      // Ignore corrupt snapshot
    }
    return null;
  }

  public saveSnapshot(snapshot: SessionSnapshot): void {
    try {
      writeFileAtomicSync(this.snapshotPath, JSON.stringify(snapshot, null, 2));
    } catch {
      // Non-fatal
    }
  }

  public clearSnapshot(): void {
    try {
      if (fs.existsSync(this.snapshotPath)) {
        fs.unlinkSync(this.snapshotPath);
      }
    } catch {
      // Non-fatal
    }
  }
}
