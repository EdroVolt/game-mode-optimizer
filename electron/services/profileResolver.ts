import type {
  AdvisorInsight,
  AppSettings,
  CpuBoostMode,
  DisplayResolution,
  GamePriority,
  GameProfilePreset,
  HdrMode,
  SessionSummary,
  TimerResolutionMs
} from '../types';

export interface EffectiveProfileConfig {
  preset: GameProfilePreset;
  targetPowerPlan: 'high' | 'ultimate';
  timerResolutionMs: TimerResolutionMs;
  gamePriority: GamePriority;
  cpuBoostMode: CpuBoostMode;
  maxProcessorState: number;
  gpuPowerLimitW: number | null;
  refreshRateHz: number | null;
  resolution: DisplayResolution | null;
  hdrMode: HdrMode;
  audioDeviceId: string | null;
  autoShowOverlay: boolean;
  extraSuspendApps: string[];
}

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

export function resolveEffectiveConfig(
  settings: AppSettings,
  detectedGame?: string
): EffectiveProfileConfig {
  const profile = detectedGame
    ? settings.gameProfiles.find((p) => p.exeName.toLowerCase() === detectedGame.toLowerCase())
    : undefined;
  const preset: GameProfilePreset = profile?.preset || 'default';

  const customProfile =
    (profile?.customProfileId
      ? settings.customProfiles.find((c) => c.id === profile.customProfileId)
      : undefined) ??
    ((!profile || profile.preset === 'default') && settings.activeCustomProfileId
      ? settings.customProfiles.find((c) => c.id === settings.activeCustomProfileId)
      : undefined);

  let base: {
    targetPowerPlan: 'high' | 'ultimate';
    timerResolutionMs: TimerResolutionMs;
    gamePriority: GamePriority;
    cpuBoostMode: CpuBoostMode;
    maxProcessorState: number;
    gpuPowerLimitW: number | null;
    refreshRateHz: number | null;
    hdrMode: HdrMode;
    autoShowOverlay: boolean;
  };

  if (customProfile) {
    base = {
      targetPowerPlan: customProfile.targetPowerPlan,
      timerResolutionMs: customProfile.timerResolutionMs,
      gamePriority: customProfile.gamePriority,
      cpuBoostMode: customProfile.cpuBoostMode,
      maxProcessorState: customProfile.maxProcessorState,
      gpuPowerLimitW:
        customProfile.gpuPowerLimitW !== undefined
          ? customProfile.gpuPowerLimitW
          : settings.gpuPowerLimitW,
      refreshRateHz:
        customProfile.refreshRateHz && customProfile.refreshRateHz > 0
          ? customProfile.refreshRateHz
          : null,
      hdrMode: customProfile.hdrMode ?? settings.hdrModeOnEngage,
      autoShowOverlay: Boolean(customProfile.autoShowOverlay)
    };
  } else if (preset === 'competitive') {
    base = {
      targetPowerPlan: 'ultimate',
      timerResolutionMs: 0.5,
      gamePriority: 'High',
      cpuBoostMode: 'aggressive',
      maxProcessorState: 100,
      gpuPowerLimitW: settings.gpuPowerLimitW,
      refreshRateHz: null,
      hdrMode: settings.hdrModeOnEngage,
      autoShowOverlay: false
    };
  } else if (preset === 'thermal_cool') {
    base = {
      targetPowerPlan: 'high',
      timerResolutionMs: 1,
      gamePriority: 'AboveNormal',
      cpuBoostMode: 'efficient_aggressive',
      maxProcessorState: 99,
      gpuPowerLimitW: settings.gpuPowerLimitW,
      refreshRateHz: null,
      hdrMode: settings.hdrModeOnEngage,
      autoShowOverlay: false
    };
  } else {
    base = {
      targetPowerPlan: settings.targetPowerPlan,
      timerResolutionMs: settings.timerResolutionMs,
      gamePriority: settings.gamePriority,
      cpuBoostMode: settings.cpuBoostMode,
      maxProcessorState: settings.maxProcessorState,
      gpuPowerLimitW: settings.gpuPowerLimitW,
      refreshRateHz: null,
      hdrMode: settings.hdrModeOnEngage,
      autoShowOverlay: false
    };
  }

  return {
    preset,
    targetPowerPlan: base.targetPowerPlan,
    gamePriority: base.gamePriority,
    cpuBoostMode: base.cpuBoostMode,
    maxProcessorState: base.maxProcessorState,
    timerResolutionMs:
      profile?.timerResolutionMs !== undefined && profile.timerResolutionMs !== null
        ? profile.timerResolutionMs
        : base.timerResolutionMs,
    gpuPowerLimitW:
      profile?.gpuPowerLimitW !== undefined ? profile.gpuPowerLimitW : base.gpuPowerLimitW,
    refreshRateHz:
      profile?.refreshRateHz && profile.refreshRateHz > 0
        ? profile.refreshRateHz
        : base.refreshRateHz,
    resolution:
      profile?.resolution && profile.resolution.width >= 800 && profile.resolution.height >= 600
        ? { width: profile.resolution.width, height: profile.resolution.height }
        : null,
    hdrMode: profile?.hdrMode && profile.hdrMode !== 'keep' ? profile.hdrMode : base.hdrMode,
    audioDeviceId:
      profile?.audioDeviceId !== undefined ? profile.audioDeviceId : settings.gamingAudioDeviceId,
    autoShowOverlay:
      profile?.autoShowOverlay !== undefined
        ? Boolean(profile.autoShowOverlay)
        : base.autoShowOverlay,
    extraSuspendApps: Array.isArray(profile?.extraSuspendApps)
      ? profile.extraSuspendApps
          .filter((x) => typeof x === 'string' && x.trim().length > 0)
          .map((x) => x.trim())
      : []
  };
}
