import { execFile } from 'child_process';
import fs from 'fs';
import path from 'path';
import { promisify } from 'util';
import type {
  CpuBoostMode,
  GameModeRegistryState,
  GpuPowerLimits,
  PowerPlanInfo,
  PowerPlanRef,
  ServiceState,
  ServiceStatus,
  ShaderCacheCleanResult,
  SystemHealthAudit
} from '../types';
import { UUID_RE } from './settingsSanitizer';

const execFileAsync = promisify(execFile);

const HIGH_PERF_GUID = '8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c';
const ULTIMATE_PERF_GUID = 'e9a42b02-d5df-448d-aa00-03f14749eb61';

const GAME_BAR_KEY = 'HKCU\\Software\\Microsoft\\GameBar';
const PERSONALIZE_KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize';
const NOTIFICATIONS_KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Notifications\\Settings';
const GRAPHICS_DRIVERS_KEY = 'HKLM\\SYSTEM\\CurrentControlSet\\Control\\GraphicsDrivers';
const DIRECTX_PREFS_KEY = 'HKCU\\Software\\Microsoft\\DirectX\\UserGpuPreferences';

const BOOST_MODE_VALUE: Record<Exclude<CpuBoostMode, 'default'>, number> = {
  disabled: 0,
  aggressive: 2,
  efficient_aggressive: 4
};

export const TRACKED_SERVICES: { key: 'wuauserv' | 'bits' | 'sysMain'; name: string; displayName: string }[] = [
  { key: 'wuauserv', name: 'wuauserv', displayName: 'Windows Update' },
  { key: 'bits', name: 'BITS', displayName: 'Background Intelligent Transfer' },
  { key: 'sysMain', name: 'SysMain', displayName: 'SysMain (Superfetch)' }
];

export async function checkIsAdmin(): Promise<boolean> {
  try {
    await execFileAsync('net', ['session'], {
      windowsHide: true,
      timeout: 4000
    });
    return true;
  } catch {
    return false;
  }
}

export async function relaunchAsAdmin(execPath: string, args: string[]): Promise<{ ok: boolean; message?: string }> {
  const safePath = execPath.replace(/'/g, "''");
  const argList = args.map((a) => `'${a.replace(/'/g, "''")}'`).join(',');
  const psCommand = argList
    ? `Start-Process -FilePath '${safePath}' -ArgumentList @(${argList}) -Verb RunAs`
    : `Start-Process -FilePath '${safePath}' -Verb RunAs`;
  const encoded = Buffer.from(psCommand, 'utf16le').toString('base64');

  try {
    await execFileAsync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded],
      {
        windowsHide: true,
        timeout: 15000
      }
    );
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'UAC elevation cancelled or failed'
    };
  }
}

export function parsePowerPlanLine(line: string): PowerPlanInfo | null {
  // Locale-independent: matches GUID, parenthesized plan name, and optional trailing active '*'
  // Examples:
  //   "Power Scheme GUID: 381b4222-f694-41f0-9685-ff5bb260df2e  (Balanced) *"
  //   "Energieschema-GUID: 381b4222-f694-41f0-9685-ff5bb260df2e  (Ausbalanciert) *"
  const match = line.match(
    /([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})\s+\(([^)]+)\)(\s*\*)?/
  );
  if (!match) return null;
  return {
    guid: match[1].toLowerCase(),
    name: match[2].trim(),
    isActive: Boolean(match[3])
  };
}

export async function getActivePowerPlan(): Promise<PowerPlanRef | null> {
  try {
    const { stdout } = await execFileAsync('powercfg', ['/getactivescheme'], {
      windowsHide: true,
      timeout: 5000
    });
    const parsed = parsePowerPlanLine(stdout);
    if (!parsed) return null;
    return { guid: parsed.guid, name: parsed.name };
  } catch {
    return null;
  }
}

export async function listPowerPlans(): Promise<PowerPlanInfo[]> {
  try {
    const { stdout } = await execFileAsync('powercfg', ['/list'], {
      windowsHide: true,
      timeout: 5000
    });
    const plans: PowerPlanInfo[] = [];
    for (const line of stdout.split(/\r?\n/)) {
      const parsed = parsePowerPlanLine(line);
      if (parsed) plans.push(parsed);
    }
    return plans;
  } catch {
    return [];
  }
}

export async function setPowerPlan(guid: string): Promise<boolean> {
  if (typeof guid !== 'string' || !UUID_RE.test(guid.trim())) return false;
  try {
    await execFileAsync('powercfg', ['/setactive', guid.trim()], {
      windowsHide: true,
      timeout: 5000
    });
    return true;
  } catch {
    return false;
  }
}

async function duplicateScheme(baseGuid: string): Promise<string | null> {
  try {
    const { stdout } = await execFileAsync('powercfg', ['-duplicatescheme', baseGuid], {
      windowsHide: true,
      timeout: 5000
    });
    const match = stdout.match(/([0-9a-fA-F-]{36})/);
    return match ? match[1].toLowerCase() : null;
  } catch {
    return null;
  }
}

export async function activateGamingPowerPlan(
  preferred: 'high' | 'ultimate'
): Promise<{ ok: boolean; appliedGuid: string | null; appliedName: string | null }> {
  let plans = await listPowerPlans();

  const tryFindUltimate = () =>
    plans.find(
      (p) => p.guid === ULTIMATE_PERF_GUID || p.name.toLowerCase().includes('ultimate performance')
    );

  const tryFindHigh = () =>
    plans.find(
      (p) => p.guid === HIGH_PERF_GUID || p.name.toLowerCase().includes('high performance')
    );

  let target: PowerPlanInfo | undefined;

  if (preferred === 'ultimate') {
    target = tryFindUltimate();
    if (!target) {
      const createdGuid = await duplicateScheme(ULTIMATE_PERF_GUID);
      if (createdGuid) {
        plans = await listPowerPlans();
        target = plans.find((p) => p.guid === createdGuid) || {
          guid: createdGuid,
          name: 'Ultimate Performance',
          isActive: false
        };
      }
    }
  }

  if (!target) {
    target = tryFindHigh();
    if (!target) {
      const createdGuid = await duplicateScheme(HIGH_PERF_GUID);
      if (createdGuid) {
        plans = await listPowerPlans();
        target = plans.find((p) => p.guid === createdGuid) || {
          guid: createdGuid,
          name: 'High performance',
          isActive: false
        };
      }
    }
  }

  if (!target) {
    return { ok: false, appliedGuid: null, appliedName: null };
  }

  const ok = await setPowerPlan(target.guid);
  return {
    ok,
    appliedGuid: ok ? target.guid : null,
    appliedName: ok ? target.name : null
  };
}

async function queryRegDword(key: string, valueName: string): Promise<number | null> {
  try {
    const { stdout } = await execFileAsync('reg', ['query', key, '/v', valueName], {
      windowsHide: true,
      timeout: 4000
    });
    const match = stdout.match(/REG_DWORD\s+0x([0-9a-fA-F]+)/i);
    if (!match) return null;
    return Number.parseInt(match[1], 16);
  } catch {
    return null;
  }
}

async function setRegDword(key: string, valueName: string, data: number): Promise<boolean> {
  try {
    await execFileAsync(
      'reg',
      ['add', key, '/v', valueName, '/t', 'REG_DWORD', '/d', String(data), '/f'],
      {
        windowsHide: true,
        timeout: 4000
      }
    );
    return true;
  } catch {
    return false;
  }
}

async function deleteRegValue(key: string, valueName: string): Promise<boolean> {
  try {
    await execFileAsync('reg', ['delete', key, '/v', valueName, '/f'], {
      windowsHide: true,
      timeout: 4000
    });
    return true;
  } catch {
    return false;
  }
}

export async function getGameModeSettings(): Promise<GameModeRegistryState> {
  const [allowAutoGameMode, autoGameModeEnabled] = await Promise.all([
    queryRegDword(GAME_BAR_KEY, 'AllowAutoGameMode'),
    queryRegDword(GAME_BAR_KEY, 'AutoGameModeEnabled')
  ]);
  return { allowAutoGameMode, autoGameModeEnabled };
}

export async function setGameModeSettings(
  allow: number | null,
  enabled: number | null
): Promise<boolean> {
  const ok1 =
    allow === null
      ? await deleteRegValue(GAME_BAR_KEY, 'AllowAutoGameMode')
      : await setRegDword(GAME_BAR_KEY, 'AllowAutoGameMode', allow);
  const ok2 =
    enabled === null
      ? await deleteRegValue(GAME_BAR_KEY, 'AutoGameModeEnabled')
      : await setRegDword(GAME_BAR_KEY, 'AutoGameModeEnabled', enabled);
  return ok1 && ok2;
}

export async function getTransparencySetting(): Promise<number | null> {
  return queryRegDword(PERSONALIZE_KEY, 'EnableTransparency');
}

export async function setTransparencySetting(value: number | null): Promise<boolean> {
  if (value === null) return deleteRegValue(PERSONALIZE_KEY, 'EnableTransparency');
  return setRegDword(PERSONALIZE_KEY, 'EnableTransparency', value);
}

export async function flushDns(): Promise<{ ok: boolean; message: string }> {
  try {
    const { stdout } = await execFileAsync('ipconfig', ['/flushdns'], {
      windowsHide: true,
      timeout: 6000
    });
    const clean = stdout.trim().replace(/\s+/g, ' ');
    return { ok: true, message: clean || 'DNS resolver cache flushed' };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Failed to flush DNS cache'
    };
  }
}

export function parseServiceState(stdout: string): ServiceState {
  if (/STATE\s*:\s*\d+\s+RUNNING/i.test(stdout)) return 'RUNNING';
  if (/STATE\s*:\s*\d+\s+STOPPED/i.test(stdout)) return 'STOPPED';
  return 'UNKNOWN';
}

async function queryServiceState(name: string): Promise<ServiceState> {
  try {
    const { stdout } = await execFileAsync('sc', ['query', name], {
      windowsHide: true,
      timeout: 4000
    });
    return parseServiceState(stdout);
  } catch {
    return 'UNKNOWN';
  }
}

export async function getServicesStatus(): Promise<ServiceStatus[]> {
  return Promise.all(
    TRACKED_SERVICES.map(async (svc) => ({
      name: svc.name,
      displayName: svc.displayName,
      state: await queryServiceState(svc.name)
    }))
  );
}

export async function stopService(name: string): Promise<{ ok: boolean; reason?: string }> {
  try {
    await execFileAsync('sc', ['stop', name], {
      windowsHide: true,
      timeout: 8000
    });
    return { ok: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Failed to stop service';
    return {
      ok: false,
      reason: /\b5\b|FAILED\s+5|access is denied/i.test(msg)
        ? 'Access denied (restart as Admin)'
        : msg
    };
  }
}

export async function startService(name: string): Promise<{ ok: boolean; reason?: string }> {
  try {
    await execFileAsync('sc', ['start', name], {
      windowsHide: true,
      timeout: 8000
    });
    return { ok: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Failed to start service';
    return {
      ok: false,
      reason: /\b5\b|FAILED\s+5|access is denied/i.test(msg)
        ? 'Access denied (restart as Admin)'
        : msg
    };
  }
}

async function queryPowerAcIndex(planGuid: string, subgroup: string, setting: string): Promise<number | null> {
  try {
    const { stdout } = await execFileAsync('powercfg', ['/query', planGuid, subgroup, setting], {
      windowsHide: true,
      timeout: 5000
    });
    const engMatch = stdout.match(/Current AC Power Setting Index:\s*0x([0-9a-fA-F]+)/i);
    if (engMatch) return Number.parseInt(engMatch[1], 16);
    // Locale-independent fallback: last two 0x... values are AC and DC indices
    const hexMatches = Array.from(stdout.matchAll(/:\s*0x([0-9a-fA-F]+)/gi));
    if (hexMatches.length >= 2) {
      return Number.parseInt(hexMatches[hexMatches.length - 2][1], 16);
    }
    return null;
  } catch {
    return null;
  }
}

export async function getCpuPowerValues(planGuid: string): Promise<{
  boostMode: number | null;
  maxProcessorState: number | null;
}> {
  const [boostMode, maxProcessorState] = await Promise.all([
    queryPowerAcIndex(planGuid, 'SUB_PROCESSOR', 'PERFBOOSTMODE'),
    queryPowerAcIndex(planGuid, 'SUB_PROCESSOR', 'PROCTHROTTLEMAX')
  ]);
  return { boostMode, maxProcessorState };
}

export async function setCpuBoostModeRaw(planGuid: string, value: number): Promise<boolean> {
  try {
    await execFileAsync(
      'powercfg',
      ['/setacvalueindex', planGuid, 'SUB_PROCESSOR', 'PERFBOOSTMODE', String(value)],
      { windowsHide: true, timeout: 5000 }
    );
    await execFileAsync('powercfg', ['/setactive', planGuid], {
      windowsHide: true,
      timeout: 5000
    });
    return true;
  } catch {
    return false;
  }
}

export async function setCpuBoostMode(planGuid: string, mode: CpuBoostMode): Promise<boolean> {
  if (mode === 'default') return true;
  return setCpuBoostModeRaw(planGuid, BOOST_MODE_VALUE[mode]);
}

export async function setMaxProcessorState(planGuid: string, percent: number): Promise<boolean> {
  const clamped = Math.min(100, Math.max(50, Math.round(percent)));
  try {
    await execFileAsync(
      'powercfg',
      ['/setacvalueindex', planGuid, 'SUB_PROCESSOR', 'PROCTHROTTLEMAX', String(clamped)],
      { windowsHide: true, timeout: 5000 }
    );
    await execFileAsync('powercfg', ['/setactive', planGuid], {
      windowsHide: true,
      timeout: 5000
    });
    return true;
  } catch {
    return false;
  }
}

export async function getToastsEnabled(): Promise<number | null> {
  return queryRegDword(NOTIFICATIONS_KEY, 'NOC_GLOBAL_SETTING_TOASTS_ENABLED');
}

export async function setToastsEnabled(value: number | null): Promise<boolean> {
  if (value === null) return deleteRegValue(NOTIFICATIONS_KEY, 'NOC_GLOBAL_SETTING_TOASTS_ENABLED');
  return setRegDword(NOTIFICATIONS_KEY, 'NOC_GLOBAL_SETTING_TOASTS_ENABLED', value);
}

async function queryRegString(key: string, valueName: string): Promise<string | null> {
  try {
    const { stdout } = await execFileAsync('reg', ['query', key, '/v', valueName], {
      windowsHide: true,
      timeout: 4000
    });
    const match = stdout.match(/REG_SZ\s+(.+)/i);
    return match ? match[1].trim() : null;
  } catch {
    return null;
  }
}

export async function getSystemHealthAudit(
  displayRefreshHz: number | null
): Promise<SystemHealthAudit> {
  const [hwSchMode, dxGlobal] = await Promise.all([
    queryRegDword(GRAPHICS_DRIVERS_KEY, 'HwSchMode'),
    queryRegString(DIRECTX_PREFS_KEY, 'DirectXUserGlobalSettings')
  ]);

  let vbsEnabled: boolean | null = null;
  try {
    const ps =
      '(Get-CimInstance -Namespace root\\Microsoft\\Windows\\DeviceGuard -ClassName Win32_DeviceGuard -ErrorAction SilentlyContinue).VirtualizationBasedSecurityStatus';
    const encoded = Buffer.from(ps, 'utf16le').toString('base64');
    const { stdout } = await execFileAsync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded],
      { windowsHide: true, timeout: 6000 }
    );
    const parsed = Number.parseInt(stdout.trim().split(/\r?\n/).pop() || '', 10);
    if (!Number.isNaN(parsed)) {
      vbsEnabled = parsed === 2;
    }
  } catch {
    vbsEnabled = null;
  }

  const hagsEnabled = hwSchMode === null ? null : hwSchMode === 2;
  const windowedOptEnabled =
    dxGlobal === null ? null : /SwapEffectUpgradeEnable=1/i.test(dxGlobal);
  const roundedHz =
    displayRefreshHz && displayRefreshHz > 0 ? Math.round(displayRefreshHz) : null;
  const recommendedFpsCap = roundedHz && roundedHz > 30 ? roundedHz - 3 : null;

  return {
    hagsEnabled,
    windowedOptEnabled,
    vbsEnabled,
    displayRefreshHz: roundedHz,
    recommendedFpsCap
  };
}

const WIFI_SUBGROUP_GUID = '19cbb8fa-5279-450e-9fac-8a3d5fedd0c1';
const WIFI_POWER_SAVING_GUID = '12bbebe6-58d6-4636-95bb-3217ef867c1a';

export async function getWifiPowerMode(planGuid: string): Promise<number | null> {
  return queryPowerAcIndex(planGuid, WIFI_SUBGROUP_GUID, WIFI_POWER_SAVING_GUID);
}

export async function setWifiPowerMode(planGuid: string, value: number): Promise<boolean> {
  try {
    await execFileAsync(
      'powercfg',
      ['/setacvalueindex', planGuid, WIFI_SUBGROUP_GUID, WIFI_POWER_SAVING_GUID, String(value)],
      { windowsHide: true, timeout: 5000 }
    );
    await execFileAsync('powercfg', ['/setactive', planGuid], {
      windowsHide: true,
      timeout: 5000
    });
    return true;
  } catch {
    return false;
  }
}

async function deleteUnlockedFilesInDir(dir: string): Promise<{ deleted: number; bytes: number }> {
  let deleted = 0;
  let bytes = 0;

  let entries: fs.Dirent[];
  try {
    entries = await fs.promises.readdir(dir, { withFileTypes: true });
  } catch {
    return { deleted, bytes };
  }

  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      const sub = await deleteUnlockedFilesInDir(full);
      deleted += sub.deleted;
      bytes += sub.bytes;
    } else if (entry.isFile()) {
      try {
        const size = (await fs.promises.stat(full)).size;
        await fs.promises.unlink(full);
        deleted++;
        bytes += size;
      } catch {
        // Locked shader file currently in use — skip safely
      }
    }
  }
  return { deleted, bytes };
}

export async function cleanShaderCaches(): Promise<ShaderCacheCleanResult> {
  const localAppData = process.env.LOCALAPPDATA || '';
  if (!localAppData) return { filesDeleted: 0, freedMB: 0 };

  const cacheDirs = [
    path.join(localAppData, 'D3DSCache'),
    path.join(localAppData, 'NVIDIA', 'DXCache'),
    path.join(localAppData, 'NVIDIA', 'GLCache'),
    path.join(localAppData, 'AMD', 'DxCache')
  ];

  let filesDeleted = 0;
  let totalBytes = 0;

  for (const dir of cacheDirs) {
    const res = await deleteUnlockedFilesInDir(dir);
    filesDeleted += res.deleted;
    totalBytes += res.bytes;
  }

  return {
    filesDeleted,
    freedMB: Math.round((totalBytes / (1024 * 1024)) * 10) / 10
  };
}

const GAME_DVR_KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\GameDVR';

export async function getGameDvrEnabled(): Promise<number | null> {
  return queryRegDword(GAME_DVR_KEY, 'AppCaptureEnabled');
}

export async function setGameDvrEnabled(value: number | null): Promise<boolean> {
  if (value === null) return deleteRegValue(GAME_DVR_KEY, 'AppCaptureEnabled');
  return setRegDword(GAME_DVR_KEY, 'AppCaptureEnabled', value);
}

export async function getCoolingPolicy(planGuid: string): Promise<number | null> {
  return queryPowerAcIndex(planGuid, 'SUB_PROCESSOR', 'SYSCOOLPOL');
}

export async function setCoolingPolicy(planGuid: string, policy: number): Promise<boolean> {
  const val = policy === 0 ? 0 : 1; // 1 = Active, 0 = Passive
  try {
    await execFileAsync(
      'powercfg',
      ['/setacvalueindex', planGuid, 'SUB_PROCESSOR', 'SYSCOOLPOL', String(val)],
      { windowsHide: true, timeout: 5000 }
    );
    await execFileAsync('powercfg', ['/setactive', planGuid], {
      windowsHide: true,
      timeout: 5000
    });
    return true;
  } catch {
    return false;
  }
}

export async function getGpuPowerLimits(): Promise<GpuPowerLimits | null> {
  try {
    const { stdout } = await execFileAsync(
      'nvidia-smi',
      [
        '--query-gpu=power.limit,power.min_limit,power.max_limit,power.default_limit',
        '--format=csv,noheader,nounits'
      ],
      { windowsHide: true, timeout: 4000 }
    );
    const firstLine = stdout.trim().split(/\r?\n/)[0];
    if (!firstLine) return null;
    const parts = firstLine.split(',').map((p) => p.trim());
    if (parts.length < 4) return null;
    const parseVal = (s: string) => {
      const n = Number.parseFloat(s);
      return Number.isNaN(n) ? null : n;
    };
    return {
      currentW: parseVal(parts[0]),
      minW: parseVal(parts[1]),
      maxW: parseVal(parts[2]),
      defaultW: parseVal(parts[3])
    };
  } catch {
    return null;
  }
}

export async function setGpuPowerLimit(watts: number): Promise<{ ok: boolean; message: string }> {
  const target = Math.round(watts);
  try {
    await execFileAsync('nvidia-smi', ['-pl', String(target)], {
      windowsHide: true,
      timeout: 6000
    });
    return { ok: true, message: `Set GPU power limit to ${target}W.` };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unable to set GPU power limit';
    return {
      ok: false,
      message: /privilege|permission|administrator|denied/i.test(msg)
        ? 'Setting GPU power limit requires Administrator privileges.'
        : /not supported/i.test(msg)
        ? 'GPU power limit adjustment is locked by this laptop VBIOS/driver.'
        : msg
    };
  }
}
