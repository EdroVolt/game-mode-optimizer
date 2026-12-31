import fs from 'fs';
import path from 'path';
import type { AppSettings } from '../types';
import { writeFileAtomicSync } from './atomicFs';
import { sanitizeSettingsPatch } from './settingsSanitizer';

export const PORTABLE_BUNDLE_FILENAME = 'gamemode-portable-bundle.json';

const PORTABLE_KEYS: (keyof AppSettings)[] = [
  'targetPowerPlan',
  'enableWindowsGameMode',
  'disableTransparency',
  'flushDns',
  'trimRamOnEngage',
  'closeTargetAppsOnEngage',
  'backgroundAppAction',
  'pauseServices',
  'killTargets',
  'safelist',
  'autoDetectEnabled',
  'watchedGames',
  'minimizeToTray',
  'timerResolutionMs',
  'standbyAutoCleanEnabled',
  'standbyFreeRamThresholdMB',
  'gamePriority',
  'cpuBoostMode',
  'maxProcessorState',
  'muteNotificationsOnEngage',
  'thermalAlertTempC',
  'preventHighPerfOnBattery',
  'globalHotkeyEnabled',
  'globalHotkey',
  'gameProfiles',
  'overlayCorner',
  'overlayHotkey',
  'pingHost',
  'wifiMaxPerfOnEngage',
  'cpuAffinityEnabled',
  'autoRefreshRateEnabled',
  'autoLowerHzOnBattery',
  'accentTheme',
  'overlayLayout',
  'overlayOpacity',
  'overlayMetrics',
  'disableGameDvrOnEngage',
  'activeCoolingPolicyOnEngage',
  'gpuPowerLimitW',
  'autoConsoleModeOnController',
  'globalControllerChordEnabled',
  'enableWindowsDscpQos',
  'consoleSoundEnabled',
  'bootIntroEnabled',
  'favoriteGames',
  'hiddenGames',
  'hdrModeOnEngage',
  'customProfiles',
  'activeCustomProfileId',
  'processRules',
  'cacheAutoCleanDays',
  'autoThermalStepDown',
  'autoRestoreOnBatteryUnplug'
];

export interface PortableProfileBundle {
  schemaVersion: 1;
  appVersion: string;
  exportedAt: string;
  settings: Partial<AppSettings>;
}

export function buildPortableBundle(
  settings: AppSettings,
  appVersion: string
): PortableProfileBundle {
  const portable: Partial<AppSettings> = {};
  for (const key of PORTABLE_KEYS) {
    (portable as Record<string, unknown>)[key] = settings[key];
  }
  return {
    schemaVersion: 1,
    appVersion,
    exportedAt: new Date().toISOString(),
    settings: portable
  };
}

export function mergePortableBundle(
  current: AppSettings,
  bundle: unknown
): Partial<AppSettings> | null {
  if (!bundle || typeof bundle !== 'object') return null;
  const raw = bundle as Partial<PortableProfileBundle>;
  if (raw.schemaVersion !== 1 || !raw.settings || typeof raw.settings !== 'object') {
    return null;
  }

  const incoming = raw.settings as Record<string, unknown>;
  const rawPatch: Partial<AppSettings> = {};
  for (const key of PORTABLE_KEYS) {
    if (incoming[key] !== undefined) {
      (rawPatch as Record<string, unknown>)[key] = incoming[key];
    }
  }

  const patch = sanitizeSettingsPatch(rawPatch, { allowMachineLocal: false });

  // Always preserve machine-local fields
  patch.presentMonPath = current.presentMonPath;
  patch.syncFolderPath = current.syncFolderPath;
  patch.gamingAudioDeviceId = current.gamingAudioDeviceId;
  return patch;
}

export function writePortableBundleToFolder(
  folderPath: string,
  settings: AppSettings,
  appVersion: string
): { ok: boolean; message: string; path?: string } {
  try {
    if (!folderPath || !fs.existsSync(folderPath)) {
      return { ok: false, message: 'Sync folder does not exist.' };
    }
    const bundle = buildPortableBundle(settings, appVersion);
    const filePath = path.join(folderPath, PORTABLE_BUNDLE_FILENAME);
    writeFileAtomicSync(filePath, JSON.stringify(bundle, null, 2));
    return {
      ok: true,
      path: filePath,
      message: `Synced profile bundle to ${PORTABLE_BUNDLE_FILENAME}.`
    };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Failed to write sync bundle.'
    };
  }
}

export function readPortableBundleFromFolder(
  folderPath: string,
  currentSettings: AppSettings
): { ok: boolean; message: string; patch?: Partial<AppSettings> } {
  try {
    const filePath = path.join(folderPath, PORTABLE_BUNDLE_FILENAME);
    if (!fs.existsSync(filePath)) {
      return { ok: false, message: `No ${PORTABLE_BUNDLE_FILENAME} found in sync folder.` };
    }
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    const patch = mergePortableBundle(currentSettings, parsed);
    if (!patch) {
      return { ok: false, message: 'Sync bundle file is invalid or incompatible.' };
    }
    return {
      ok: true,
      patch,
      message: `Loaded profile bundle from ${PORTABLE_BUNDLE_FILENAME}.`
    };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Failed to read sync bundle.'
    };
  }
}
