import { execFile, spawn, type ChildProcess } from 'child_process';
import os from 'os';
import { promisify } from 'util';
import type {
  AudioDeviceInfo,
  DisplayModeInfo,
  ProcessActionResult,
  ProcessPriorityLevel,
  StandbyPurgeResult,
  TimerResolutionMs
} from '../types';
import { isProcessProtected, runTasklist } from './processes';

const execFileAsync = promisify(execFile);

function encodePs(script: string): string {
  return Buffer.from(script.trim(), 'utf16le').toString('base64');
}

function escapePsSingle(val: string): string {
  return val.replace(/'/g, "''");
}

/**
 * Holds a high-precision Windows timer resolution (0.5 ms or 1.0 ms) using a single
 * lightweight suspended PowerShell process that blocks on stdin. Exiting or killing
 * the process automatically releases the OS timer request.
 */
export class TimerResolutionController {
  private child: ChildProcess | null = null;
  private activeMs: TimerResolutionMs = 0;

  public getActiveMs(): TimerResolutionMs {
    return this.activeMs;
  }

  public async start(ms: 0.5 | 1): Promise<boolean> {
    this.stop();
    const desired100ns = ms === 0.5 ? 5000 : 10000;

    const script = `
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class WinTimer {
  [DllImport("ntdll.dll", SetLastError = true)]
  public static extern int NtSetTimerResolution(uint DesiredResolution, bool SetResolution, out uint CurrentResolution);
}
"@
[uint32]$cur = 0
$status = [WinTimer]::NtSetTimerResolution(${desired100ns}, $true, [ref]$cur)
if ($status -eq 0) {
  [Console]::Out.WriteLine("OK:$cur")
  [Console]::Out.Flush()
  [void][Console]::In.ReadLine()
  [void][WinTimer]::NtSetTimerResolution(${desired100ns}, $false, [ref]$cur)
} else {
  [Console]::Out.WriteLine("ERR:$status")
  [Console]::Out.Flush()
}
`;

    return new Promise<boolean>((resolve) => {
      let settled = false;
      const finish = (ok: boolean) => {
        if (!settled) {
          settled = true;
          resolve(ok);
        }
      };

      try {
        const proc = spawn(
          'powershell.exe',
          ['-NoProfile', '-NonInteractive', '-EncodedCommand', encodePs(script)],
          { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] }
        );
        this.child = proc;

        const timer = setTimeout(() => finish(false), 6000);

        proc.stdout?.on('data', (chunk: Buffer) => {
          const text = chunk.toString('utf8');
          if (text.includes('OK:')) {
            clearTimeout(timer);
            this.activeMs = ms;
            finish(true);
          } else if (text.includes('ERR:')) {
            clearTimeout(timer);
            this.activeMs = 0;
            this.child = null;
            finish(false);
          }
        });

        proc.on('exit', () => {
          clearTimeout(timer);
          if (this.child === proc) {
            this.child = null;
            this.activeMs = 0;
          }
          finish(false);
        });

        proc.on('error', () => {
          clearTimeout(timer);
          if (this.child === proc) {
            this.child = null;
            this.activeMs = 0;
          }
          finish(false);
        });
      } catch {
        this.child = null;
        this.activeMs = 0;
        finish(false);
      }
    });
  }

  public stop(): void {
    const proc = this.child;
    this.child = null;
    this.activeMs = 0;
    if (!proc) return;
    try {
      proc.stdin?.write('\n');
      proc.stdin?.end();
    } catch {
      // Ignore write error if already exiting
    }
    setTimeout(() => {
      try {
        if (!proc.killed) proc.kill();
      } catch {
        // Ignore
      }
    }, 300);
  }
}

/**
 * Purges inactive Windows Standby List memory pages using NtSetSystemInformation
 * (SystemMemoryListInformation = 80, MemoryPurgeStandbyList = 4).
 * Requires SeProfileSingleProcessPrivilege (Administrator).
 */
export async function purgeStandbyList(): Promise<StandbyPurgeResult> {
  const freeBefore = os.freemem();

  const script = `
Add-Type -TypeDefinition @"
using System;
using System.Diagnostics;
using System.Runtime.InteropServices;

public static class StandbyPurge {
  [DllImport("advapi32.dll", SetLastError = true)]
  private static extern bool OpenProcessToken(IntPtr ProcessHandle, uint DesiredAccess, out IntPtr TokenHandle);

  [DllImport("advapi32.dll", SetLastError = true, CharSet = CharSet.Auto)]
  private static extern bool LookupPrivilegeValue(string lpSystemName, string lpName, out LUID lpLuid);

  [DllImport("advapi32.dll", SetLastError = true)]
  private static extern bool AdjustTokenPrivileges(IntPtr TokenHandle, bool DisableAllPrivileges, ref TOKEN_PRIVILEGES NewState, uint BufferLength, IntPtr PreviousState, IntPtr ReturnLength);

  [DllImport("kernel32.dll", SetLastError = true)]
  private static extern bool CloseHandle(IntPtr hObject);

  [DllImport("ntdll.dll")]
  private static extern int NtSetSystemInformation(int SystemInformationClass, ref int SystemInformation, int SystemInformationLength);

  [StructLayout(LayoutKind.Sequential)]
  private struct LUID { public uint LowPart; public int HighPart; }

  [StructLayout(LayoutKind.Sequential)]
  private struct TOKEN_PRIVILEGES {
    public uint PrivilegeCount;
    public LUID Luid;
    public uint Attributes;
  }

  public static int Purge() {
    IntPtr token;
    if (!OpenProcessToken(Process.GetCurrentProcess().Handle, 0x0020 | 0x0008, out token)) {
      return -1;
    }
    try {
      LUID luid;
      if (!LookupPrivilegeValue(null, "SeProfileSingleProcessPrivilege", out luid)) {
        return -2;
      }
      TOKEN_PRIVILEGES tp = new TOKEN_PRIVILEGES {
        PrivilegeCount = 1,
        Luid = luid,
        Attributes = 0x00000002
      };
      if (!AdjustTokenPrivileges(token, false, ref tp, 0, IntPtr.Zero, IntPtr.Zero)) {
        return -3;
      }
      int cmd = 4; // MemoryPurgeStandbyList
      return NtSetSystemInformation(80, ref cmd, sizeof(int));
    } finally {
      CloseHandle(token);
    }
  }
}
"@
Write-Output ([StandbyPurge]::Purge())
`;

  try {
    const { stdout } = await execFileAsync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-EncodedCommand', encodePs(script)],
      { windowsHide: true, timeout: 12000 }
    );
    const code = Number.parseInt(stdout.trim().split(/\r?\n/).pop() || '-99', 10);
    const freeAfter = os.freemem();
    const freedMB = Math.max(0, Math.round((freeAfter - freeBefore) / (1024 * 1024)));

    if (code === 0) {
      return {
        ok: true,
        freedMB,
        message: `Purged Windows standby list (~${freedMB} MB freed).`
      };
    }

    // 0xC0000061 = STATUS_PRIVILEGE_NOT_HELD (-1073741727), 0xC0000022 = STATUS_ACCESS_DENIED
    if (code === -1073741727 || code === -1073741790 || code < 0) {
      return {
        ok: false,
        freedMB: 0,
        message: 'Standby list purge requires Administrator privileges.'
      };
    }
    return {
      ok: false,
      freedMB: 0,
      message: `Standby purge returned status ${code}.`
    };
  } catch (err) {
    return {
      ok: false,
      freedMB: 0,
      message: err instanceof Error ? err.message : 'Failed to purge standby list.'
    };
  }
}

async function runSuspendOrResume(
  names: string[],
  mode: 'suspend' | 'resume'
): Promise<ProcessActionResult> {
  const result: ProcessActionResult = { affected: [], failed: [] };
  if (names.length === 0) return result;

  const uniqueNames = Array.from(new Set(names.map((n) => n.trim()).filter(Boolean)));
  const nameLiterals = uniqueNames
    .map((n) => `'${escapePsSingle(n.replace(/\.exe$/i, '').toLowerCase())}'`)
    .join(',');

  const apiName = mode === 'suspend' ? 'NtSuspendProcess' : 'NtResumeProcess';

  const script = `
$ErrorActionPreference = 'SilentlyContinue'
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class ProcPause {
  [DllImport("ntdll.dll")]
  public static extern int ${apiName}(IntPtr processHandle);
}
"@
$targets = @(${nameLiterals})
$hit = New-Object System.Collections.Generic.HashSet[string]
Get-Process | Where-Object { $targets -contains $_.ProcessName.ToLower() } | ForEach-Object {
  try {
    if ($_.Handle -ne [IntPtr]::Zero -and $_.Id -ne $PID) {
      $st = [ProcPause]::${apiName}($_.Handle)
      if ($st -eq 0) {
        [void]$hit.Add($_.ProcessName + '.exe')
      }
    }
  } catch {}
}
$hit | ForEach-Object { Write-Output $_ }
`;

  try {
    const { stdout } = await execFileAsync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-EncodedCommand', encodePs(script)],
      { windowsHide: true, timeout: 12000 }
    );
    const lines = stdout
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    result.affected = Array.from(new Set(lines));
  } catch (err) {
    result.failed.push({
      name: uniqueNames.join(', '),
      reason: err instanceof Error ? err.message : `Failed to ${mode} processes`
    });
  }

  return result;
}

export async function suspendProcessesByNames(
  names: string[],
  safelist: string[]
): Promise<ProcessActionResult> {
  const safeTargets: string[] = [];
  const failed: { name: string; reason: string }[] = [];

  const running = await runTasklist();
  const runningLower = new Map<string, string>();
  for (const r of running) runningLower.set(r.name.toLowerCase(), r.name);

  for (const name of Array.from(new Set(names.map((n) => n.trim()).filter(Boolean)))) {
    if (isProcessProtected(name, safelist)) {
      failed.push({ name, reason: 'Protected process' });
      continue;
    }
    const actual = runningLower.get(name.toLowerCase());
    if (actual) safeTargets.push(actual);
  }

  if (safeTargets.length === 0) {
    return { affected: [], failed };
  }

  const res = await runSuspendOrResume(safeTargets, 'suspend');
  return {
    affected: res.affected,
    failed: [...failed, ...res.failed]
  };
}

export async function resumeProcessesByNames(names: string[]): Promise<ProcessActionResult> {
  return runSuspendOrResume(names, 'resume');
}

export async function setGameProcessPriority(
  exeName: string,
  priority: ProcessPriorityLevel
): Promise<boolean> {
  const baseName = exeName.replace(/\.exe$/i, '').trim();
  if (!baseName) return false;
  const safeBase = escapePsSingle(baseName.toLowerCase());

  const script = `
$ErrorActionPreference = 'SilentlyContinue'
$changed = 0
Get-Process | Where-Object { $_.ProcessName.ToLower() -eq '${safeBase}' } | ForEach-Object {
  try {
    $_.PriorityClass = [System.Diagnostics.ProcessPriorityClass]::${priority}
    $changed++
  } catch {}
}
Write-Output $changed
`;

  try {
    const { stdout } = await execFileAsync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-EncodedCommand', encodePs(script)],
      { windowsHide: true, timeout: 6000 }
    );
    const count = Number.parseInt(stdout.trim().split(/\r?\n/).pop() || '0', 10);
    return count > 0;
  } catch {
    return false;
  }
}

/**
 * Pins a process to P-cores (lower half of logical CPUs), E-cores (upper half),
 * or resets affinity to all logical cores. Uses os.cpus().length to compute bitmask safely.
 */
export async function setProcessAffinity(
  exeName: string,
  mode: 'all' | 'pcores' | 'ecores'
): Promise<boolean> {
  const baseName = exeName.replace(/\.exe$/i, '').trim();
  if (!baseName) return false;
  const cores = os.cpus().length;
  if (cores < 2) return false;

  const fullMask = (1n << BigInt(Math.min(cores, 62))) - 1n;
  let mask = fullMask;
  if (cores >= 8) {
    const half = Math.floor(cores / 2);
    const lowMask = (1n << BigInt(half)) - 1n;
    if (mode === 'pcores') {
      mask = lowMask;
    } else if (mode === 'ecores') {
      mask = fullMask & ~lowMask;
    }
  }

  const safeBase = escapePsSingle(baseName.toLowerCase());
  const script = `
$ErrorActionPreference = 'SilentlyContinue'
$changed = 0
$mask = [IntPtr]::new([Int64]${mask.toString()})
Get-Process | Where-Object { $_.ProcessName.ToLower() -eq '${safeBase}' } | ForEach-Object {
  try {
    $_.ProcessorAffinity = $mask
    $changed++
  } catch {}
}
Write-Output $changed
`;

  try {
    const { stdout } = await execFileAsync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-EncodedCommand', encodePs(script)],
      { windowsHide: true, timeout: 6000 }
    );
    const count = Number.parseInt(stdout.trim().split(/\r?\n/).pop() || '0', 10);
    return count > 0;
  } catch {
    return false;
  }
}

export async function getSupportedRefreshRates(): Promise<number[]> {
  const script = `
Add-Type -TypeDefinition @"
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;

public static class DispInfo {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Auto)]
  public struct DEVMODE {
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)]
    public string dmDeviceName;
    public short dmSpecVersion;
    public short dmDriverVersion;
    public short dmSize;
    public short dmDriverExtra;
    public int dmFields;
    public int dmPositionX;
    public int dmPositionY;
    public int dmDisplayOrientation;
    public int dmDisplayFixedOutput;
    public short dmColor;
    public short dmDuplex;
    public short dmYResolution;
    public short dmTTOption;
    public short dmCollate;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)]
    public string dmFormName;
    public short dmLogPixels;
    public int dmBitsPerPel;
    public int dmPelsWidth;
    public int dmPelsHeight;
    public int dmDisplayFlags;
    public int dmDisplayFrequency;
    public int dmICMMethod;
    public int dmICMIntent;
    public int dmMediaType;
    public int dmDitherType;
    public int dmReserved1;
    public int dmReserved2;
    public int dmPanningWidth;
    public int dmPanningHeight;
  }

  [DllImport("user32.dll", CharSet = CharSet.Auto)]
  public static extern bool EnumDisplaySettings(string deviceName, int modeNum, ref DEVMODE devMode);

  public static int[] GetRates() {
    DEVMODE cur = new DEVMODE();
    cur.dmSize = (short)Marshal.SizeOf(typeof(DEVMODE));
    if (!EnumDisplaySettings(null, -1, ref cur)) return new int[0];

    HashSet<int> rates = new HashSet<int>();
    DEVMODE dm = new DEVMODE();
    dm.dmSize = (short)Marshal.SizeOf(typeof(DEVMODE));
    int i = 0;
    while (EnumDisplaySettings(null, i++, ref dm)) {
      if (dm.dmPelsWidth == cur.dmPelsWidth && dm.dmPelsHeight == cur.dmPelsHeight && dm.dmBitsPerPel == cur.dmBitsPerPel && dm.dmDisplayFrequency >= 30) {
        rates.Add(dm.dmDisplayFrequency);
      }
    }
    List<int> list = new List<int>(rates);
    list.Sort();
    return list.ToArray();
  }
}
"@
([DispInfo]::GetRates()) -join ','
`;

  try {
    const { stdout } = await execFileAsync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-EncodedCommand', encodePs(script)],
      { windowsHide: true, timeout: 8000 }
    );
    const line = stdout.trim().split(/\r?\n/).pop() || '';
    return line
      .split(',')
      .map((s) => Number.parseInt(s.trim(), 10))
      .filter((n) => !Number.isNaN(n) && n >= 30);
  } catch {
    return [];
  }
}

export async function setDisplayRefreshRate(hz: number): Promise<boolean> {
  const targetHz = Math.round(hz);
  if (targetHz < 30 || targetHz > 540) return false;

  const script = `
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;

public static class DispSet {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Auto)]
  public struct DEVMODE {
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)]
    public string dmDeviceName;
    public short dmSpecVersion;
    public short dmDriverVersion;
    public short dmSize;
    public short dmDriverExtra;
    public int dmFields;
    public int dmPositionX;
    public int dmPositionY;
    public int dmDisplayOrientation;
    public int dmDisplayFixedOutput;
    public short dmColor;
    public short dmDuplex;
    public short dmYResolution;
    public short dmTTOption;
    public short dmCollate;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)]
    public string dmFormName;
    public short dmLogPixels;
    public int dmBitsPerPel;
    public int dmPelsWidth;
    public int dmPelsHeight;
    public int dmDisplayFlags;
    public int dmDisplayFrequency;
    public int dmICMMethod;
    public int dmICMIntent;
    public int dmMediaType;
    public int dmDitherType;
    public int dmReserved1;
    public int dmReserved2;
    public int dmPanningWidth;
    public int dmPanningHeight;
  }

  [DllImport("user32.dll", CharSet = CharSet.Auto)]
  public static extern bool EnumDisplaySettings(string deviceName, int modeNum, ref DEVMODE devMode);

  [DllImport("user32.dll", CharSet = CharSet.Auto)]
  public static extern int ChangeDisplaySettings(ref DEVMODE devMode, int flags);

  public static int SetHz(int hz) {
    DEVMODE cur = new DEVMODE();
    cur.dmSize = (short)Marshal.SizeOf(typeof(DEVMODE));
    if (!EnumDisplaySettings(null, -1, ref cur)) return -1;
    if (cur.dmDisplayFrequency == hz) return 0;

    cur.dmDisplayFrequency = hz;
    cur.dmFields = 0x00400000; // DM_DISPLAYFREQUENCY
    return ChangeDisplaySettings(ref cur, 0);
  }
}
"@
Write-Output ([DispSet]::SetHz(${targetHz}))
`;

  try {
    const { stdout } = await execFileAsync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-EncodedCommand', encodePs(script)],
      { windowsHide: true, timeout: 8000 }
    );
    const code = Number.parseInt(stdout.trim().split(/\r?\n/).pop() || '-1', 10);
    return code === 0;
  } catch {
    return false;
  }
}

export async function listAudioPlaybackDevices(): Promise<AudioDeviceInfo[]> {
  const script = `
$ErrorActionPreference = 'SilentlyContinue'
Add-Type -TypeDefinition @"
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;

public static class AudioEnum {
  [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")]
  private class MMDeviceEnumerator {}

  [Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  private interface IMMDeviceEnumerator {
    int EnumAudioEndpoints(int dataFlow, int dwStateMask, out IMMDeviceCollection ppDevices);
    int GetDefaultAudioEndpoint(int dataFlow, int role, out IMMDevice ppEndpoint);
  }

  [Guid("0BD7A1BE-7A1A-44DB-8397-CC5392387B5E"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  private interface IMMDeviceCollection {
    int GetCount(out uint pcDevices);
    int Item(uint nDevice, out IMMDevice ppDevice);
  }

  [Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  private interface IMMDevice {
    int Activate(ref Guid iid, int dwClsCtx, IntPtr pActivationParams, out IntPtr ppInterface);
    int OpenPropertyStore(int stgmAccess, out IPropertyStore ppProperties);
    int GetId([MarshalAs(UnmanagedType.LPWStr)] out string ppstrId);
  }

  [Guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  private interface IPropertyStore {
    int GetCount(out uint cProps);
    int GetAt(uint iProp, out PROPERTYKEY pkey);
    int GetValue(ref PROPERTYKEY key, out PROPVARIANT pv);
  }

  [StructLayout(LayoutKind.Sequential)]
  private struct PROPERTYKEY {
    public Guid fmtid;
    public uint pid;
  }

  [StructLayout(LayoutKind.Sequential)]
  private struct PROPVARIANT {
    public ushort vt;
    public ushort r1, r2, r3;
    public IntPtr val1;
    public IntPtr val2;
  }

  public static string[] List() {
    List<string> results = new List<string>();
    IMMDeviceEnumerator en = (IMMDeviceEnumerator)new MMDeviceEnumerator();
    IMMDevice defDev;
    string defId = "";
    if (en.GetDefaultAudioEndpoint(0, 1, out defDev) == 0 && defDev != null) {
      defDev.GetId(out defId);
    }
    IMMDeviceCollection col;
    if (en.EnumAudioEndpoints(0, 1, out col) != 0 || col == null) return results.ToArray();
    uint count = 0;
    col.GetCount(out count);
    PROPERTYKEY pkey = new PROPERTYKEY { fmtid = new Guid("A45C254E-DF1C-4EFD-8020-67D146A850E0"), pid = 14 };
    for (uint i = 0; i < count; i++) {
      IMMDevice dev;
      if (col.Item(i, out dev) != 0 || dev == null) continue;
      string id = "";
      dev.GetId(out id);
      IPropertyStore store;
      string name = id;
      if (dev.OpenPropertyStore(0, out store) == 0 && store != null) {
        PROPVARIANT pv;
        if (store.GetValue(ref pkey, out pv) == 0 && pv.vt == 31 && pv.val1 != IntPtr.Zero) {
          name = Marshal.PtrToStringUni(pv.val1) ?? id;
        }
      }
      string isDef = string.Equals(id, defId, StringComparison.OrdinalIgnoreCase) ? "1" : "0";
      results.Add(id + "|" + isDef + "|" + name.Replace("|", " "));
    }
    return results.ToArray();
  }
}
"@
[AudioEnum]::List() | ForEach-Object { Write-Output $_ }
`;

  try {
    const { stdout } = await execFileAsync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-EncodedCommand', encodePs(script)],
      { windowsHide: true, timeout: 8000 }
    );
    const devices: AudioDeviceInfo[] = [];
    for (const rawLine of stdout.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || !line.includes('|')) continue;
      const parts = line.split('|');
      if (parts.length < 3) continue;
      devices.push({
        id: parts[0],
        isDefault: parts[1] === '1',
        name: parts.slice(2).join('|')
      });
    }
    return devices;
  } catch {
    return [];
  }
}

export async function setDefaultAudioDevice(deviceId: string): Promise<boolean> {
  if (!deviceId.trim()) return false;
  const safeId = escapePsSingle(deviceId.trim());
  const script = `
$ErrorActionPreference = 'SilentlyContinue'
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;

public static class AudioSwitch {
  [ComImport, Guid("870AF99C-171D-4F9E-AF0D-E63DF40C2BC9")]
  private class PolicyConfigClient {}

  [Guid("F8679F50-850A-41CF-9C72-430F290290C8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  private interface IPolicyConfig {
    int GetMixFormat(string id, IntPtr fmt);
    int GetDeviceFormat(string id, int def, IntPtr fmt);
    int ResetDeviceFormat(string id);
    int SetDeviceFormat(string id, IntPtr fmt1, IntPtr fmt2);
    int GetProcessingPeriod(string id, int def, IntPtr p1, IntPtr p2);
    int SetProcessingPeriod(string id, IntPtr p1);
    int GetShareMode(string id, IntPtr mode);
    int SetShareMode(string id, IntPtr mode);
    int GetPropertyValue(string id, int fx, IntPtr key, IntPtr val);
    int SetPropertyValue(string id, int fx, IntPtr key, IntPtr val);
    int SetDefaultEndpoint([MarshalAs(UnmanagedType.LPWStr)] string wszDeviceId, int eRole);
    int SetEndpointVisibility(string id, int visible);
  }

  public static int SetDefault(string id) {
    IPolicyConfig cfg = (IPolicyConfig)new PolicyConfigClient();
    int r1 = cfg.SetDefaultEndpoint(id, 0); // eConsole
    int r2 = cfg.SetDefaultEndpoint(id, 1); // eMultimedia
    return (r1 == 0 && r2 == 0) ? 0 : -1;
  }
}
"@
Write-Output ([AudioSwitch]::SetDefault('${safeId}'))
`;

  try {
    const { stdout } = await execFileAsync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-EncodedCommand', encodePs(script)],
      { windowsHide: true, timeout: 8000 }
    );
    const code = Number.parseInt(stdout.trim().split(/\r?\n/).pop() || '-1', 10);
    return code === 0;
  } catch {
    return false;
  }
}

export function parseDisplayModesCsv(stdout: string): DisplayModeInfo[] {
  const bestByRes = new Map<string, DisplayModeInfo>();
  for (const rawLine of stdout.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const parts = line.split(',').map((p) => Number.parseInt(p.trim(), 10));
    if (parts.length < 3) continue;
    const [width, height, hz] = parts;
    if (!Number.isFinite(width) || !Number.isFinite(height) || !Number.isFinite(hz)) continue;
    if (width < 1024 || height < 720 || hz < 30) continue;
    const key = `${width}x${height}`;
    const prev = bestByRes.get(key);
    if (!prev || hz > prev.maxHz) {
      bestByRes.set(key, { width, height, maxHz: hz });
    }
  }
  return Array.from(bestByRes.values()).sort((a, b) => {
    const areaDiff = b.width * b.height - a.width * a.height;
    return areaDiff !== 0 ? areaDiff : b.maxHz - a.maxHz;
  });
}

export async function getSupportedDisplayModes(): Promise<DisplayModeInfo[]> {
  const script = `
Add-Type -TypeDefinition @"
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;

public static class DispModes {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Auto)]
  public struct DEVMODE {
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)]
    public string dmDeviceName;
    public short dmSpecVersion;
    public short dmDriverVersion;
    public short dmSize;
    public short dmDriverExtra;
    public int dmFields;
    public int dmPositionX;
    public int dmPositionY;
    public int dmDisplayOrientation;
    public int dmDisplayFixedOutput;
    public short dmColor;
    public short dmDuplex;
    public short dmYResolution;
    public short dmTTOption;
    public short dmCollate;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)]
    public string dmFormName;
    public short dmLogPixels;
    public int dmBitsPerPel;
    public int dmPelsWidth;
    public int dmPelsHeight;
    public int dmDisplayFlags;
    public int dmDisplayFrequency;
    public int dmICMMethod;
    public int dmICMIntent;
    public int dmMediaType;
    public int dmDitherType;
    public int dmReserved1;
    public int dmReserved2;
    public int dmPanningWidth;
    public int dmPanningHeight;
  }

  [DllImport("user32.dll", CharSet = CharSet.Auto)]
  public static extern bool EnumDisplaySettings(string deviceName, int modeNum, ref DEVMODE devMode);

  public static string[] List() {
    DEVMODE cur = new DEVMODE();
    cur.dmSize = (short)Marshal.SizeOf(typeof(DEVMODE));
    if (!EnumDisplaySettings(null, -1, ref cur)) return new string[0];

    HashSet<string> modes = new HashSet<string>();
    DEVMODE dm = new DEVMODE();
    dm.dmSize = (short)Marshal.SizeOf(typeof(DEVMODE));
    int i = 0;
    while (EnumDisplaySettings(null, i++, ref dm)) {
      if (dm.dmBitsPerPel == cur.dmBitsPerPel && dm.dmPelsWidth >= 1024 && dm.dmPelsHeight >= 720 && dm.dmDisplayFrequency >= 30) {
        modes.Add(dm.dmPelsWidth + "," + dm.dmPelsHeight + "," + dm.dmDisplayFrequency);
      }
    }
    List<string> list = new List<string>(modes);
    return list.ToArray();
  }
}
"@
[DispModes]::List() | ForEach-Object { Write-Output $_ }
`;

  try {
    const { stdout } = await execFileAsync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-EncodedCommand', encodePs(script)],
      { windowsHide: true, timeout: 8000 }
    );
    return parseDisplayModesCsv(stdout);
  } catch {
    return [];
  }
}

export async function getCurrentDisplayMode(): Promise<{
  width: number;
  height: number;
  refreshHz: number;
} | null> {
  const script = `
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;

public static class DispCur {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Auto)]
  public struct DEVMODE {
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)]
    public string dmDeviceName;
    public short dmSpecVersion;
    public short dmDriverVersion;
    public short dmSize;
    public short dmDriverExtra;
    public int dmFields;
    public int dmPositionX;
    public int dmPositionY;
    public int dmDisplayOrientation;
    public int dmDisplayFixedOutput;
    public short dmColor;
    public short dmDuplex;
    public short dmYResolution;
    public short dmTTOption;
    public short dmCollate;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)]
    public string dmFormName;
    public short dmLogPixels;
    public int dmBitsPerPel;
    public int dmPelsWidth;
    public int dmPelsHeight;
    public int dmDisplayFlags;
    public int dmDisplayFrequency;
    public int dmICMMethod;
    public int dmICMIntent;
    public int dmMediaType;
    public int dmDitherType;
    public int dmReserved1;
    public int dmReserved2;
    public int dmPanningWidth;
    public int dmPanningHeight;
  }

  [DllImport("user32.dll", CharSet = CharSet.Auto)]
  public static extern bool EnumDisplaySettings(string deviceName, int modeNum, ref DEVMODE devMode);

  public static string Get() {
    DEVMODE cur = new DEVMODE();
    cur.dmSize = (short)Marshal.SizeOf(typeof(DEVMODE));
    if (!EnumDisplaySettings(null, -1, ref cur)) return "";
    return cur.dmPelsWidth + "," + cur.dmPelsHeight + "," + cur.dmDisplayFrequency;
  }
}
"@
Write-Output ([DispCur]::Get())
`;

  try {
    const { stdout } = await execFileAsync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-EncodedCommand', encodePs(script)],
      { windowsHide: true, timeout: 6000 }
    );
    const line = stdout.trim().split(/\r?\n/).pop() || '';
    const parts = line.split(',').map((p) => Number.parseInt(p.trim(), 10));
    if (parts.length < 3 || parts.some((n) => !Number.isFinite(n) || n <= 0)) return null;
    return { width: parts[0], height: parts[1], refreshHz: parts[2] };
  } catch {
    return null;
  }
}

export async function setDisplayMode(
  width: number,
  height: number,
  refreshHz?: number | null
): Promise<boolean> {
  const w = Math.round(width);
  const h = Math.round(height);
  const hz = refreshHz && refreshHz >= 30 && refreshHz <= 540 ? Math.round(refreshHz) : 0;
  if (w < 800 || h < 600) return false;

  const script = `
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;

public static class DispModeSet {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Auto)]
  public struct DEVMODE {
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)]
    public string dmDeviceName;
    public short dmSpecVersion;
    public short dmDriverVersion;
    public short dmSize;
    public short dmDriverExtra;
    public int dmFields;
    public int dmPositionX;
    public int dmPositionY;
    public int dmDisplayOrientation;
    public int dmDisplayFixedOutput;
    public short dmColor;
    public short dmDuplex;
    public short dmYResolution;
    public short dmTTOption;
    public short dmCollate;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)]
    public string dmFormName;
    public short dmLogPixels;
    public int dmBitsPerPel;
    public int dmPelsWidth;
    public int dmPelsHeight;
    public int dmDisplayFlags;
    public int dmDisplayFrequency;
    public int dmICMMethod;
    public int dmICMIntent;
    public int dmMediaType;
    public int dmDitherType;
    public int dmReserved1;
    public int dmReserved2;
    public int dmPanningWidth;
    public int dmPanningHeight;
  }

  [DllImport("user32.dll", CharSet = CharSet.Auto)]
  public static extern bool EnumDisplaySettings(string deviceName, int modeNum, ref DEVMODE devMode);

  [DllImport("user32.dll", CharSet = CharSet.Auto)]
  public static extern int ChangeDisplaySettings(ref DEVMODE devMode, int flags);

  public static int Set(int w, int h, int hz) {
    DEVMODE cur = new DEVMODE();
    cur.dmSize = (short)Marshal.SizeOf(typeof(DEVMODE));
    if (!EnumDisplaySettings(null, -1, ref cur)) return -1;
    cur.dmPelsWidth = w;
    cur.dmPelsHeight = h;
    cur.dmFields = 0x00080000 | 0x00100000; // DM_PELSWIDTH | DM_PELSHEIGHT
    if (hz > 0) {
      cur.dmDisplayFrequency = hz;
      cur.dmFields |= 0x00400000; // DM_DISPLAYFREQUENCY
    }
    return ChangeDisplaySettings(ref cur, 0);
  }
}
"@
Write-Output ([DispModeSet]::Set(${w}, ${h}, ${hz}))
`;

  try {
    const { stdout } = await execFileAsync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-EncodedCommand', encodePs(script)],
      { windowsHide: true, timeout: 8000 }
    );
    const code = Number.parseInt(stdout.trim().split(/\r?\n/).pop() || '-1', 10);
    return code === 0;
  } catch {
    return false;
  }
}

const HDR_PS_PREAMBLE = `
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;

public static class HdrCtl {
  [StructLayout(LayoutKind.Sequential)]
  public struct LUID { public uint LowPart; public int HighPart; }

  [StructLayout(LayoutKind.Sequential)]
  public struct DISPLAYCONFIG_PATH_SOURCE_INFO {
    public LUID adapterId;
    public uint id;
    public uint modeInfoIdx;
    public uint statusFlags;
  }

  [StructLayout(LayoutKind.Sequential)]
  public struct DISPLAYCONFIG_RATIONAL { public uint Numerator; public uint Denominator; }

  [StructLayout(LayoutKind.Sequential)]
  public struct DISPLAYCONFIG_PATH_TARGET_INFO {
    public LUID adapterId;
    public uint id;
    public uint modeInfoIdx;
    public uint outputTechnology;
    public uint rotation;
    public uint scaling;
    public DISPLAYCONFIG_RATIONAL refreshRate;
    public uint scanLineOrdering;
    public bool targetAvailable;
    public uint statusFlags;
  }

  [StructLayout(LayoutKind.Sequential)]
  public struct DISPLAYCONFIG_PATH_INFO {
    public DISPLAYCONFIG_PATH_SOURCE_INFO sourceInfo;
    public DISPLAYCONFIG_PATH_TARGET_INFO targetInfo;
    public uint flags;
  }

  [StructLayout(LayoutKind.Sequential)]
  public struct DISPLAYCONFIG_MODE_INFO {
    public uint infoType;
    public uint id;
    public LUID adapterId;
    [MarshalAs(UnmanagedType.ByValArray, SizeConst = 48)]
    public byte[] data;
  }

  [StructLayout(LayoutKind.Sequential)]
  public struct DISPLAYCONFIG_DEVICE_INFO_HEADER {
    public uint type;
    public uint size;
    public LUID adapterId;
    public uint id;
  }

  [StructLayout(LayoutKind.Sequential)]
  public struct DISPLAYCONFIG_GET_ADVANCED_COLOR_INFO {
    public DISPLAYCONFIG_DEVICE_INFO_HEADER header;
    public uint value;
    public uint colorEncoding;
    public uint bitsPerColorChannel;
  }

  [StructLayout(LayoutKind.Sequential)]
  public struct DISPLAYCONFIG_SET_ADVANCED_COLOR_STATE {
    public DISPLAYCONFIG_DEVICE_INFO_HEADER header;
    public uint value;
  }

  [DllImport("user32.dll")]
  public static extern int GetDisplayConfigBufferSizes(uint flags, out uint numPaths, out uint numModes);

  [DllImport("user32.dll")]
  public static extern int QueryDisplayConfig(uint flags, ref uint numPaths, [Out] DISPLAYCONFIG_PATH_INFO[] paths, ref uint numModes, [Out] DISPLAYCONFIG_MODE_INFO[] modes, IntPtr topology);

  [DllImport("user32.dll")]
  public static extern int DisplayConfigGetDeviceInfo(ref DISPLAYCONFIG_GET_ADVANCED_COLOR_INFO req);

  [DllImport("user32.dll")]
  public static extern int DisplayConfigSetDeviceInfo(ref DISPLAYCONFIG_SET_ADVANCED_COLOR_STATE req);

  public static int GetState() {
    uint pc = 0, mc = 0;
    if (GetDisplayConfigBufferSizes(2, out pc, out mc) != 0 || pc == 0) return -1;
    DISPLAYCONFIG_PATH_INFO[] paths = new DISPLAYCONFIG_PATH_INFO[pc];
    DISPLAYCONFIG_MODE_INFO[] modes = new DISPLAYCONFIG_MODE_INFO[mc];
    if (QueryDisplayConfig(2, ref pc, paths, ref mc, modes, IntPtr.Zero) != 0) return -1;

    DISPLAYCONFIG_GET_ADVANCED_COLOR_INFO info = new DISPLAYCONFIG_GET_ADVANCED_COLOR_INFO();
    info.header.type = 9; // GET_ADVANCED_COLOR_INFO
    info.header.size = (uint)Marshal.SizeOf(typeof(DISPLAYCONFIG_GET_ADVANCED_COLOR_INFO));
    info.header.adapterId = paths[0].targetInfo.adapterId;
    info.header.id = paths[0].targetInfo.id;
    if (DisplayConfigGetDeviceInfo(ref info) != 0) return -1;
    if ((info.value & 1u) == 0) return -2; // HDR not supported
    return (info.value & 2u) != 0 ? 1 : 0;
  }

  public static int SetState(bool enabled) {
    uint pc = 0, mc = 0;
    if (GetDisplayConfigBufferSizes(2, out pc, out mc) != 0 || pc == 0) return -1;
    DISPLAYCONFIG_PATH_INFO[] paths = new DISPLAYCONFIG_PATH_INFO[pc];
    DISPLAYCONFIG_MODE_INFO[] modes = new DISPLAYCONFIG_MODE_INFO[mc];
    if (QueryDisplayConfig(2, ref pc, paths, ref mc, modes, IntPtr.Zero) != 0) return -1;

    DISPLAYCONFIG_SET_ADVANCED_COLOR_STATE req = new DISPLAYCONFIG_SET_ADVANCED_COLOR_STATE();
    req.header.type = 10; // SET_ADVANCED_COLOR_STATE
    req.header.size = (uint)Marshal.SizeOf(typeof(DISPLAYCONFIG_SET_ADVANCED_COLOR_STATE));
    req.header.adapterId = paths[0].targetInfo.adapterId;
    req.header.id = paths[0].targetInfo.id;
    req.value = enabled ? 1u : 0u;
    return DisplayConfigSetDeviceInfo(ref req);
  }
}
"@
`;

export async function getHdrEnabled(): Promise<boolean | null> {
  try {
    const { stdout } = await execFileAsync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-EncodedCommand', encodePs(`${HDR_PS_PREAMBLE}\nWrite-Output ([HdrCtl]::GetState())`)],
      { windowsHide: true, timeout: 6000 }
    );
    const code = Number.parseInt(stdout.trim().split(/\r?\n/).pop() || '-1', 10);
    if (code === 1) return true;
    if (code === 0) return false;
    return null;
  } catch {
    return null;
  }
}

export async function setHdrEnabled(enabled: boolean): Promise<boolean> {
  try {
    const { stdout } = await execFileAsync(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-EncodedCommand',
        encodePs(`${HDR_PS_PREAMBLE}\nWrite-Output ([HdrCtl]::SetState(${enabled ? '$true' : '$false'}))`)
      ],
      { windowsHide: true, timeout: 6000 }
    );
    const code = Number.parseInt(stdout.trim().split(/\r?\n/).pop() || '-1', 10);
    return code === 0;
  } catch {
    return false;
  }
}
