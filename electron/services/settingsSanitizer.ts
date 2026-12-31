import type {
  AccentTheme,
  AppSettings,
  BackgroundAppAction,
  CpuBoostMode,
  CustomProfile,
  GamePriority,
  GameProfile,
  GameProfilePreset,
  HdrMode,
  OverlayCorner,
  OverlayLayout,
  OverlayMetricsConfig,
  ProcessPriorityLevel,
  ProcessRule,
  TimerResolutionMs
} from '../types';

export const VALID_PRIORITIES = new Set<ProcessPriorityLevel>([
  'Idle',
  'BelowNormal',
  'Normal',
  'AboveNormal',
  'High'
]);

export const VALID_GAME_PRIORITIES = new Set<GamePriority>(['Normal', 'AboveNormal', 'High']);
export const VALID_AFFINITIES = new Set<ProcessRule['affinity']>(['all', 'pcores', 'ecores']);
export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const HOSTNAME_RE = /^[a-zA-Z0-9.-]{1,253}$/;

const VALID_POWER_PLANS = new Set<AppSettings['targetPowerPlan']>(['high', 'ultimate']);
const VALID_BG_ACTIONS = new Set<BackgroundAppAction>(['close', 'suspend']);
const VALID_TIMER_MS = new Set<TimerResolutionMs>([0, 0.5, 1]);
const VALID_BOOST_MODES = new Set<CpuBoostMode>([
  'default',
  'disabled',
  'efficient_aggressive',
  'aggressive'
]);
const VALID_PRESETS = new Set<GameProfilePreset>(['default', 'competitive', 'thermal_cool']);
const VALID_OVERLAY_CORNERS = new Set<OverlayCorner>([
  'top-left',
  'top-right',
  'bottom-left',
  'bottom-right'
]);
const VALID_OVERLAY_LAYOUTS = new Set<OverlayLayout>(['compact', 'detailed']);
const VALID_ACCENT_THEMES = new Set<AccentTheme>(['cyan', 'emerald', 'crimson', 'amber']);
const VALID_HDR_MODES = new Set<HdrMode>(['keep', 'on', 'off']);
const VALID_CACHE_DAYS = new Set<AppSettings['cacheAutoCleanDays']>([0, 7, 14, 30]);

const CUSTOM_ART_VALUE_RE =
  /^(gm-art:\/\/custom\/[a-zA-Z0-9._-]+|data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+)$/;

function clampNumber(val: unknown, min: number, max: number): number | undefined {
  if (typeof val !== 'number' || !Number.isFinite(val)) return undefined;
  return Math.min(max, Math.max(min, val));
}

function sanitizeStringArray(val: unknown, maxLen = 200): string[] | undefined {
  if (!Array.isArray(val)) return undefined;
  const out: string[] = [];
  for (const item of val) {
    if (typeof item === 'string') {
      const trimmed = item.trim();
      if (trimmed.length > 0 && trimmed.length <= 260) {
        out.push(trimmed);
      }
    }
    if (out.length >= maxLen) break;
  }
  return out;
}

function sanitizeProcessRules(val: unknown): ProcessRule[] | undefined {
  if (!Array.isArray(val)) return undefined;
  const out: ProcessRule[] = [];
  for (const item of val) {
    if (!item || typeof item !== 'object') continue;
    const raw = item as Record<string, unknown>;
    const exeName = typeof raw.exeName === 'string' ? raw.exeName.trim() : '';
    const priority = raw.priority as ProcessPriorityLevel;
    const affinity = raw.affinity as ProcessRule['affinity'];
    if (!exeName || exeName.length > 260) continue;
    if (!VALID_PRIORITIES.has(priority)) continue;
    if (!VALID_AFFINITIES.has(affinity)) continue;
    out.push({ exeName, priority, affinity });
    if (out.length >= 100) break;
  }
  return out;
}

function sanitizeCustomProfiles(val: unknown): CustomProfile[] | undefined {
  if (!Array.isArray(val)) return undefined;
  const out: CustomProfile[] = [];
  for (const item of val) {
    if (!item || typeof item !== 'object') continue;
    const raw = item as Record<string, unknown>;
    const id = typeof raw.id === 'string' ? raw.id.trim() : '';
    const name = typeof raw.name === 'string' ? raw.name.trim().slice(0, 80) : '';
    if (!id || !name) continue;
    const targetPowerPlan = VALID_POWER_PLANS.has(raw.targetPowerPlan as AppSettings['targetPowerPlan'])
      ? (raw.targetPowerPlan as AppSettings['targetPowerPlan'])
      : 'high';
    const timerResolutionMs = VALID_TIMER_MS.has(raw.timerResolutionMs as TimerResolutionMs)
      ? (raw.timerResolutionMs as TimerResolutionMs)
      : 0.5;
    const gamePriority = VALID_GAME_PRIORITIES.has(raw.gamePriority as GamePriority)
      ? (raw.gamePriority as GamePriority)
      : 'High';
    const cpuBoostMode = VALID_BOOST_MODES.has(raw.cpuBoostMode as CpuBoostMode)
      ? (raw.cpuBoostMode as CpuBoostMode)
      : 'default';
    const maxProcessorState = clampNumber(raw.maxProcessorState, 50, 100) ?? 100;
    const gpuPowerLimitW =
      raw.gpuPowerLimitW === null || raw.gpuPowerLimitW === undefined
        ? null
        : clampNumber(raw.gpuPowerLimitW, 10, 1000) ?? null;
    const refreshRateHz =
      raw.refreshRateHz === null || raw.refreshRateHz === undefined
        ? null
        : clampNumber(raw.refreshRateHz, 30, 540) ?? null;
    const hdrMode = VALID_HDR_MODES.has(raw.hdrMode as HdrMode)
      ? (raw.hdrMode as HdrMode)
      : undefined;
    out.push({
      id,
      name,
      targetPowerPlan,
      timerResolutionMs,
      gamePriority,
      cpuBoostMode,
      maxProcessorState: Math.round(maxProcessorState),
      gpuPowerLimitW: gpuPowerLimitW !== null ? Math.round(gpuPowerLimitW) : null,
      refreshRateHz: refreshRateHz !== null ? Math.round(refreshRateHz) : null,
      ...(hdrMode ? { hdrMode } : {}),
      ...(typeof raw.autoShowOverlay === 'boolean' ? { autoShowOverlay: raw.autoShowOverlay } : {})
    });
    if (out.length >= 50) break;
  }
  return out;
}

function sanitizeGameProfiles(val: unknown): GameProfile[] | undefined {
  if (!Array.isArray(val)) return undefined;
  const out: GameProfile[] = [];
  for (const item of val) {
    if (!item || typeof item !== 'object') continue;
    const raw = item as Record<string, unknown>;
    const exeName = typeof raw.exeName === 'string' ? raw.exeName.trim() : '';
    if (!exeName || exeName.length > 260) continue;
    const preset = VALID_PRESETS.has(raw.preset as GameProfilePreset)
      ? (raw.preset as GameProfilePreset)
      : 'default';
    const profile: GameProfile = { exeName, preset };
    if (raw.customProfileId === null || typeof raw.customProfileId === 'string') {
      profile.customProfileId = raw.customProfileId;
    }
    if (raw.gpuPowerLimitW === null) {
      profile.gpuPowerLimitW = null;
    } else if (typeof raw.gpuPowerLimitW === 'number') {
      const clamped = clampNumber(raw.gpuPowerLimitW, 10, 1000);
      if (clamped !== undefined) profile.gpuPowerLimitW = Math.round(clamped);
    }
    if (raw.refreshRateHz === null) {
      profile.refreshRateHz = null;
    } else if (typeof raw.refreshRateHz === 'number') {
      const clamped = clampNumber(raw.refreshRateHz, 30, 540);
      if (clamped !== undefined) profile.refreshRateHz = Math.round(clamped);
    }
    if (raw.resolution === null) {
      profile.resolution = null;
    } else if (raw.resolution && typeof raw.resolution === 'object') {
      const res = raw.resolution as Record<string, unknown>;
      const w = clampNumber(res.width, 640, 7680);
      const h = clampNumber(res.height, 480, 4320);
      if (w !== undefined && h !== undefined) {
        profile.resolution = { width: Math.round(w), height: Math.round(h) };
      }
    }
    if (VALID_HDR_MODES.has(raw.hdrMode as HdrMode)) {
      profile.hdrMode = raw.hdrMode as HdrMode;
    }
    if (raw.audioDeviceId === null || typeof raw.audioDeviceId === 'string') {
      profile.audioDeviceId = raw.audioDeviceId;
    }
    if (raw.timerResolutionMs === null) {
      profile.timerResolutionMs = null;
    } else if (VALID_TIMER_MS.has(raw.timerResolutionMs as TimerResolutionMs)) {
      profile.timerResolutionMs = raw.timerResolutionMs as TimerResolutionMs;
    }
    if (typeof raw.autoShowOverlay === 'boolean') {
      profile.autoShowOverlay = raw.autoShowOverlay;
    }
    if (typeof raw.launchArgs === 'string') {
      profile.launchArgs = raw.launchArgs.slice(0, 512);
    }
    const extraSuspendApps = sanitizeStringArray(raw.extraSuspendApps, 50);
    if (extraSuspendApps) {
      profile.extraSuspendApps = extraSuspendApps;
    }
    out.push(profile);
    if (out.length >= 200) break;
  }
  return out;
}

function sanitizeCustomGameArt(val: unknown): Record<string, string> | undefined {
  if (!val || typeof val !== 'object' || Array.isArray(val)) return undefined;
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
    const key = k.trim().toLowerCase();
    if (!key || key.length > 260) continue;
    if (typeof v === 'string' && CUSTOM_ART_VALUE_RE.test(v)) {
      out[key] = v;
    }
  }
  return out;
}

export function sanitizeSettingsPatch(
  raw: unknown,
  options: { allowMachineLocal: boolean; allowNullMachineLocal?: boolean }
): Partial<AppSettings> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {};
  }
  const input = raw as Record<string, unknown>;
  const patch: Partial<AppSettings> = {};

  if (VALID_POWER_PLANS.has(input.targetPowerPlan as AppSettings['targetPowerPlan'])) {
    patch.targetPowerPlan = input.targetPowerPlan as AppSettings['targetPowerPlan'];
  }
  if (VALID_BG_ACTIONS.has(input.backgroundAppAction as BackgroundAppAction)) {
    patch.backgroundAppAction = input.backgroundAppAction as BackgroundAppAction;
  }
  if (VALID_TIMER_MS.has(input.timerResolutionMs as TimerResolutionMs)) {
    patch.timerResolutionMs = input.timerResolutionMs as TimerResolutionMs;
  }
  if (VALID_GAME_PRIORITIES.has(input.gamePriority as GamePriority)) {
    patch.gamePriority = input.gamePriority as GamePriority;
  }
  if (VALID_BOOST_MODES.has(input.cpuBoostMode as CpuBoostMode)) {
    patch.cpuBoostMode = input.cpuBoostMode as CpuBoostMode;
  }
  if (VALID_ACCENT_THEMES.has(input.accentTheme as AccentTheme)) {
    patch.accentTheme = input.accentTheme as AccentTheme;
  }
  if (VALID_OVERLAY_LAYOUTS.has(input.overlayLayout as OverlayLayout)) {
    patch.overlayLayout = input.overlayLayout as OverlayLayout;
  }
  if (VALID_OVERLAY_CORNERS.has(input.overlayCorner as OverlayCorner)) {
    patch.overlayCorner = input.overlayCorner as OverlayCorner;
  }
  if (VALID_HDR_MODES.has(input.hdrModeOnEngage as HdrMode)) {
    patch.hdrModeOnEngage = input.hdrModeOnEngage as HdrMode;
  }
  if (VALID_CACHE_DAYS.has(input.cacheAutoCleanDays as AppSettings['cacheAutoCleanDays'])) {
    patch.cacheAutoCleanDays = input.cacheAutoCleanDays as AppSettings['cacheAutoCleanDays'];
  }

  const boolKeys: (keyof AppSettings)[] = [
    'enableWindowsGameMode',
    'disableTransparency',
    'flushDns',
    'trimRamOnEngage',
    'closeTargetAppsOnEngage',
    'autoDetectEnabled',
    'minimizeToTray',
    'standbyAutoCleanEnabled',
    'muteNotificationsOnEngage',
    'preventHighPerfOnBattery',
    'globalHotkeyEnabled',
    'startWithWindows',
    'overlayEnabled',
    'wifiMaxPerfOnEngage',
    'cpuAffinityEnabled',
    'autoRefreshRateEnabled',
    'autoLowerHzOnBattery',
    'disableGameDvrOnEngage',
    'activeCoolingPolicyOnEngage',
    'autoConsoleModeOnController',
    'globalControllerChordEnabled',
    'enableWindowsDscpQos',
    'consoleSoundEnabled',
    'bootIntroEnabled',
    'autoSyncOnChange',
    'autoThermalStepDown',
    'autoRestoreOnBatteryUnplug'
  ];
  for (const key of boolKeys) {
    if (typeof input[key] === 'boolean') {
      (patch as Record<string, unknown>)[key] = input[key];
    }
  }

  const maxProc = clampNumber(input.maxProcessorState, 50, 100);
  if (maxProc !== undefined) patch.maxProcessorState = Math.round(maxProc);

  const thermalTemp = clampNumber(input.thermalAlertTempC, 0, 110);
  if (thermalTemp !== undefined) patch.thermalAlertTempC = Math.round(thermalTemp);

  const standbyMB = clampNumber(input.standbyFreeRamThresholdMB, 256, 65536);
  if (standbyMB !== undefined) patch.standbyFreeRamThresholdMB = Math.round(standbyMB);

  const overlayOpacity = clampNumber(input.overlayOpacity, 40, 100);
  if (overlayOpacity !== undefined) patch.overlayOpacity = Math.round(overlayOpacity);

  if (input.gpuPowerLimitW === null) {
    patch.gpuPowerLimitW = null;
  } else if (typeof input.gpuPowerLimitW === 'number') {
    const clamped = clampNumber(input.gpuPowerLimitW, 10, 1000);
    if (clamped !== undefined) patch.gpuPowerLimitW = Math.round(clamped);
  }

  if (typeof input.pingHost === 'string') {
    const host = input.pingHost.trim();
    if (HOSTNAME_RE.test(host)) patch.pingHost = host;
  }

  if (typeof input.globalHotkey === 'string' && input.globalHotkey.length <= 64) {
    patch.globalHotkey = input.globalHotkey.trim();
  }
  if (typeof input.overlayHotkey === 'string' && input.overlayHotkey.length <= 64) {
    patch.overlayHotkey = input.overlayHotkey.trim();
  }

  if (input.gamingAudioDeviceId === null || typeof input.gamingAudioDeviceId === 'string') {
    patch.gamingAudioDeviceId =
      typeof input.gamingAudioDeviceId === 'string'
        ? input.gamingAudioDeviceId.slice(0, 260)
        : null;
  }
  if (input.activeCustomProfileId === null || typeof input.activeCustomProfileId === 'string') {
    patch.activeCustomProfileId =
      typeof input.activeCustomProfileId === 'string'
        ? input.activeCustomProfileId.slice(0, 120)
        : null;
  }
  if (input.lastCacheCleanAt === null || typeof input.lastCacheCleanAt === 'string') {
    patch.lastCacheCleanAt =
      typeof input.lastCacheCleanAt === 'string' ? input.lastCacheCleanAt.slice(0, 64) : null;
  }

  if (input.overlayPosition === null) {
    patch.overlayPosition = null;
  } else if (input.overlayPosition && typeof input.overlayPosition === 'object') {
    const pos = input.overlayPosition as Record<string, unknown>;
    const x = clampNumber(pos.x, -10000, 20000);
    const y = clampNumber(pos.y, -10000, 20000);
    if (x !== undefined && y !== undefined) {
      patch.overlayPosition = { x: Math.round(x), y: Math.round(y) };
    }
  }

  if (input.pauseServices && typeof input.pauseServices === 'object') {
    const ps = input.pauseServices as Record<string, unknown>;
    const nextPs: Partial<AppSettings['pauseServices']> = {};
    if (typeof ps.wuauserv === 'boolean') nextPs.wuauserv = ps.wuauserv;
    if (typeof ps.bits === 'boolean') nextPs.bits = ps.bits;
    if (typeof ps.sysMain === 'boolean') nextPs.sysMain = ps.sysMain;
    if (Object.keys(nextPs).length > 0) {
      patch.pauseServices = nextPs as AppSettings['pauseServices'];
    }
  }

  if (input.overlayMetrics && typeof input.overlayMetrics === 'object') {
    const om = input.overlayMetrics as Record<string, unknown>;
    const keys: (keyof OverlayMetricsConfig)[] = [
      'cpu',
      'ram',
      'gpu',
      'vram',
      'temp',
      'watts',
      'ping',
      'fps',
      'clock'
    ];
    const nextOm: Partial<OverlayMetricsConfig> = {};
    for (const key of keys) {
      if (typeof om[key] === 'boolean') {
        nextOm[key] = om[key];
      }
    }
    if (Object.keys(nextOm).length > 0) {
      patch.overlayMetrics = nextOm as OverlayMetricsConfig;
    }
  }

  const killTargets = sanitizeStringArray(input.killTargets, 200);
  if (killTargets) patch.killTargets = killTargets;

  const safelist = sanitizeStringArray(input.safelist, 200);
  if (safelist) patch.safelist = safelist;

  const watchedGames = sanitizeStringArray(input.watchedGames, 300);
  if (watchedGames) patch.watchedGames = watchedGames;

  const favoriteGames = sanitizeStringArray(input.favoriteGames, 300);
  if (favoriteGames) patch.favoriteGames = favoriteGames;

  const hiddenGames = sanitizeStringArray(input.hiddenGames, 300);
  if (hiddenGames) patch.hiddenGames = hiddenGames;

  const processRules = sanitizeProcessRules(input.processRules);
  if (processRules) patch.processRules = processRules;

  const customProfiles = sanitizeCustomProfiles(input.customProfiles);
  if (customProfiles) patch.customProfiles = customProfiles;

  const gameProfiles = sanitizeGameProfiles(input.gameProfiles);
  if (gameProfiles) patch.gameProfiles = gameProfiles;

  const customGameArt = sanitizeCustomGameArt(input.customGameArt);
  if (customGameArt) patch.customGameArt = customGameArt;

  if (options.allowMachineLocal) {
    if (input.presentMonPath === null || typeof input.presentMonPath === 'string') {
      patch.presentMonPath =
        typeof input.presentMonPath === 'string' ? input.presentMonPath.trim() : null;
    }
    if (input.syncFolderPath === null || typeof input.syncFolderPath === 'string') {
      patch.syncFolderPath =
        typeof input.syncFolderPath === 'string' ? input.syncFolderPath.trim() : null;
    }
  } else if (options.allowNullMachineLocal) {
    if (input.presentMonPath === null) patch.presentMonPath = null;
    if (input.syncFolderPath === null) patch.syncFolderPath = null;
  }

  return patch;
}
