import { spawn, type ChildProcess } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';

export type Win32WorkerOp =
  | 'purgeStandby'
  | 'suspendProcs'
  | 'resumeProcs'
  | 'setPriority'
  | 'setAffinity'
  | 'getTopology'
  | 'getRefreshRates'
  | 'setRefreshRate'
  | 'getDisplayModes'
  | 'getCurrentDisplayMode'
  | 'setDisplayMode'
  | 'getHdr'
  | 'setHdr'
  | 'listAudio'
  | 'setAudio';

export interface Win32WorkerResponse<T = unknown> {
  id: number;
  ok: boolean;
  data?: T;
  error?: string;
}

const WORKER_SCRIPT = `
$ErrorActionPreference = 'SilentlyContinue'
Add-Type -TypeDefinition @"
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;

public static class GmWin32 {
  // --- Standby Purge ---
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

  public static int PurgeStandby() {
    IntPtr token;
    if (!OpenProcessToken(System.Diagnostics.Process.GetCurrentProcess().Handle, 0x0020 | 0x0008, out token)) return -1;
    try {
      LUID luid;
      if (!LookupPrivilegeValue(null, "SeProfileSingleProcessPrivilege", out luid)) return -2;
      TOKEN_PRIVILEGES tp = new TOKEN_PRIVILEGES { PrivilegeCount = 1, Luid = luid, Attributes = 0x00000002 };
      if (!AdjustTokenPrivileges(token, false, ref tp, 0, IntPtr.Zero, IntPtr.Zero)) return -3;
      int cmd = 4;
      return NtSetSystemInformation(80, ref cmd, sizeof(int));
    } finally {
      CloseHandle(token);
    }
  }

  // --- Suspend / Resume ---
  [DllImport("ntdll.dll")]
  public static extern int NtSuspendProcess(IntPtr processHandle);
  [DllImport("ntdll.dll")]
  public static extern int NtResumeProcess(IntPtr processHandle);

  // --- CPU Topology ---
  [DllImport("kernel32.dll", SetLastError = true)]
  private static extern bool GetLogicalProcessorInformationEx(int RelationshipType, IntPtr Buffer, ref int ReturnedLength);

  public static string GetTopology() {
    int len = 0;
    GetLogicalProcessorInformationEx(0, IntPtr.Zero, ref len);
    if (len <= 0) return "";
    IntPtr buf = Marshal.AllocHGlobal(len);
    try {
      if (!GetLogicalProcessorInformationEx(0, buf, ref len)) return "";
      List<string> items = new List<string>();
      int offset = 0;
      while (offset + 48 <= len) {
        IntPtr entry = IntPtr.Add(buf, offset);
        int rel = Marshal.ReadInt32(entry, 0);
        int size = Marshal.ReadInt32(entry, 4);
        if (size <= 0) break;
        if (rel == 0) {
          byte effClass = Marshal.ReadByte(entry, 9);
          ushort groupCount = (ushort)Marshal.ReadInt16(entry, 30);
          if (groupCount >= 1) {
            long mask = Marshal.ReadInt64(entry, 32);
            ushort group = (ushort)Marshal.ReadInt16(entry, 40);
            if (group == 0) items.Add(effClass + ":" + mask);
          }
        }
        offset += size;
      }
      return string.Join(",", items);
    } finally {
      Marshal.FreeHGlobal(buf);
    }
  }

  // --- Display ---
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

  public static int[] GetRefreshRates() {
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

  public static int SetRefreshRate(int hz) {
    DEVMODE cur = new DEVMODE();
    cur.dmSize = (short)Marshal.SizeOf(typeof(DEVMODE));
    if (!EnumDisplaySettings(null, -1, ref cur)) return -1;
    if (cur.dmDisplayFrequency == hz) return 0;
    cur.dmDisplayFrequency = hz;
    cur.dmFields = 0x00400000;
    return ChangeDisplaySettings(ref cur, 0);
  }

  public static string[] GetDisplayModes() {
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
    return new List<string>(modes).ToArray();
  }

  public static string GetCurrentDisplayMode() {
    DEVMODE cur = new DEVMODE();
    cur.dmSize = (short)Marshal.SizeOf(typeof(DEVMODE));
    if (!EnumDisplaySettings(null, -1, ref cur)) return "";
    return cur.dmPelsWidth + "," + cur.dmPelsHeight + "," + cur.dmDisplayFrequency;
  }

  public static int SetDisplayMode(int w, int h, int hz) {
    DEVMODE cur = new DEVMODE();
    cur.dmSize = (short)Marshal.SizeOf(typeof(DEVMODE));
    if (!EnumDisplaySettings(null, -1, ref cur)) return -1;
    cur.dmPelsWidth = w;
    cur.dmPelsHeight = h;
    cur.dmFields = 0x00080000 | 0x00100000;
    if (hz > 0) {
      cur.dmDisplayFrequency = hz;
      cur.dmFields |= 0x00400000;
    }
    return ChangeDisplaySettings(ref cur, 0);
  }

  // --- HDR ---
  [StructLayout(LayoutKind.Sequential)]
  public struct DLUID { public uint LowPart; public int HighPart; }
  [StructLayout(LayoutKind.Sequential)]
  public struct DISPLAYCONFIG_PATH_SOURCE_INFO { public DLUID adapterId; public uint id; public uint modeInfoIdx; public uint statusFlags; }
  [StructLayout(LayoutKind.Sequential)]
  public struct DISPLAYCONFIG_RATIONAL { public uint Numerator; public uint Denominator; }
  [StructLayout(LayoutKind.Sequential)]
  public struct DISPLAYCONFIG_PATH_TARGET_INFO {
    public DLUID adapterId; public uint id; public uint modeInfoIdx; public uint outputTechnology; public uint rotation;
    public uint scaling; public DISPLAYCONFIG_RATIONAL refreshRate; public uint scanLineOrdering; public bool targetAvailable; public uint statusFlags;
  }
  [StructLayout(LayoutKind.Sequential)]
  public struct DISPLAYCONFIG_PATH_INFO { public DISPLAYCONFIG_PATH_SOURCE_INFO sourceInfo; public DISPLAYCONFIG_PATH_TARGET_INFO targetInfo; public uint flags; }
  [StructLayout(LayoutKind.Sequential)]
  public struct DISPLAYCONFIG_MODE_INFO {
    public uint infoType; public uint id; public DLUID adapterId;
    [MarshalAs(UnmanagedType.ByValArray, SizeConst = 48)]
    public byte[] data;
  }
  [StructLayout(LayoutKind.Sequential)]
  public struct DISPLAYCONFIG_DEVICE_INFO_HEADER { public uint type; public uint size; public DLUID adapterId; public uint id; }
  [StructLayout(LayoutKind.Sequential)]
  public struct DISPLAYCONFIG_GET_ADVANCED_COLOR_INFO { public DISPLAYCONFIG_DEVICE_INFO_HEADER header; public uint value; public uint colorEncoding; public uint bitsPerColorChannel; }
  [StructLayout(LayoutKind.Sequential)]
  public struct DISPLAYCONFIG_SET_ADVANCED_COLOR_STATE { public DISPLAYCONFIG_DEVICE_INFO_HEADER header; public uint value; }

  [DllImport("user32.dll")]
  public static extern int GetDisplayConfigBufferSizes(uint flags, out uint numPaths, out uint numModes);
  [DllImport("user32.dll")]
  public static extern int QueryDisplayConfig(uint flags, ref uint numPaths, [Out] DISPLAYCONFIG_PATH_INFO[] paths, ref uint numModes, [Out] DISPLAYCONFIG_MODE_INFO[] modes, IntPtr topology);
  [DllImport("user32.dll")]
  public static extern int DisplayConfigGetDeviceInfo(ref DISPLAYCONFIG_GET_ADVANCED_COLOR_INFO req);
  [DllImport("user32.dll")]
  public static extern int DisplayConfigSetDeviceInfo(ref DISPLAYCONFIG_SET_ADVANCED_COLOR_STATE req);

  private static int FindPrimaryPathIndex(DISPLAYCONFIG_PATH_INFO[] paths, uint pc, DISPLAYCONFIG_MODE_INFO[] modes, uint mc) {
    for (uint i = 0; i < pc; i++) {
      uint sIdx = paths[i].sourceInfo.modeInfoIdx;
      if (sIdx < mc && modes[sIdx].infoType == 1 && modes[sIdx].data != null && modes[sIdx].data.Length >= 20) {
        int posX = BitConverter.ToInt32(modes[sIdx].data, 12);
        int posY = BitConverter.ToInt32(modes[sIdx].data, 16);
        if (posX == 0 && posY == 0) return (int)i;
      }
    }
    return 0;
  }

  public static int GetHdrState() {
    uint pc = 0, mc = 0;
    if (GetDisplayConfigBufferSizes(2, out pc, out mc) != 0 || pc == 0) return -1;
    var paths = new DISPLAYCONFIG_PATH_INFO[pc];
    var modes = new DISPLAYCONFIG_MODE_INFO[mc];
    if (QueryDisplayConfig(2, ref pc, paths, ref mc, modes, IntPtr.Zero) != 0) return -1;
    int primaryIdx = FindPrimaryPathIndex(paths, pc, modes, mc);
    var info = new DISPLAYCONFIG_GET_ADVANCED_COLOR_INFO();
    info.header.type = 9;
    info.header.size = (uint)Marshal.SizeOf(typeof(DISPLAYCONFIG_GET_ADVANCED_COLOR_INFO));
    info.header.adapterId = paths[primaryIdx].targetInfo.adapterId;
    info.header.id = paths[primaryIdx].targetInfo.id;
    if (DisplayConfigGetDeviceInfo(ref info) != 0) return -1;
    if ((info.value & 1u) == 0) return -2;
    return (info.value & 2u) != 0 ? 1 : 0;
  }

  public static int SetHdrState(bool enabled) {
    uint pc = 0, mc = 0;
    if (GetDisplayConfigBufferSizes(2, out pc, out mc) != 0 || pc == 0) return -1;
    var paths = new DISPLAYCONFIG_PATH_INFO[pc];
    var modes = new DISPLAYCONFIG_MODE_INFO[mc];
    if (QueryDisplayConfig(2, ref pc, paths, ref mc, modes, IntPtr.Zero) != 0) return -1;
    int primaryIdx = FindPrimaryPathIndex(paths, pc, modes, mc);
    var req = new DISPLAYCONFIG_SET_ADVANCED_COLOR_STATE();
    req.header.type = 10;
    req.header.size = (uint)Marshal.SizeOf(typeof(DISPLAYCONFIG_SET_ADVANCED_COLOR_STATE));
    req.header.adapterId = paths[primaryIdx].targetInfo.adapterId;
    req.header.id = paths[primaryIdx].targetInfo.id;
    req.value = enabled ? 1u : 0u;
    return DisplayConfigSetDeviceInfo(ref req);
  }

  // --- Audio ---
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
  private struct PROPERTYKEY { public Guid fmtid; public uint pid; }
  [StructLayout(LayoutKind.Sequential)]
  private struct PROPVARIANT { public ushort vt; public ushort r1, r2, r3; public IntPtr val1; public IntPtr val2; }

  public static string[] ListAudio() {
    List<string> results = new List<string>();
    IMMDeviceEnumerator en = (IMMDeviceEnumerator)new MMDeviceEnumerator();
    IMMDevice defDev;
    string defId = "";
    if (en.GetDefaultAudioEndpoint(0, 1, out defDev) == 0 && defDev != null) defDev.GetId(out defId);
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

  public static int SetAudio(string id) {
    IPolicyConfig cfg = (IPolicyConfig)new PolicyConfigClient();
    int r1 = cfg.SetDefaultEndpoint(id, 0);
    int r2 = cfg.SetDefaultEndpoint(id, 1);
    return (r1 == 0 && r2 == 0) ? 0 : -1;
  }
}
"@

[Console]::Out.WriteLine("READY")
[Console]::Out.Flush()

while ($true) {
  $line = [Console]::In.ReadLine()
  if ($null -eq $line) { break }
  $line = $line.Trim()
  if (-not $line) { continue }
  $reqId = 0
  try {
    $req = $line | ConvertFrom-Json
    $reqId = [int]$req.id
    $op = [string]$req.op
    $argsObj = $req.args
    $data = $null
    switch ($op) {
      "purgeStandby" { $data = [GmWin32]::PurgeStandby() }
      "suspendProcs" {
        $targets = @($argsObj.names | ForEach-Object { ([string]$_).ToLower() })
        $hit = New-Object System.Collections.Generic.HashSet[string]
        Get-Process | Where-Object { $targets -contains $_.ProcessName.ToLower() } | ForEach-Object {
          try {
            if ($_.Handle -ne [IntPtr]::Zero -and $_.Id -ne $PID) {
              if ([GmWin32]::NtSuspendProcess($_.Handle) -eq 0) { [void]$hit.Add($_.ProcessName + ".exe") }
            }
          } catch {}
        }
        $data = @($hit)
      }
      "resumeProcs" {
        $targets = @($argsObj.names | ForEach-Object { ([string]$_).ToLower() })
        $hit = New-Object System.Collections.Generic.HashSet[string]
        Get-Process | Where-Object { $targets -contains $_.ProcessName.ToLower() } | ForEach-Object {
          try {
            if ($_.Handle -ne [IntPtr]::Zero -and $_.Id -ne $PID) {
              if ([GmWin32]::NtResumeProcess($_.Handle) -eq 0) { [void]$hit.Add($_.ProcessName + ".exe") }
            }
          } catch {}
        }
        $data = @($hit)
      }
      "setPriority" {
        $base = ([string]$argsObj.baseName).ToLower()
        $prio = [string]$argsObj.priority
        $changed = 0
        Get-Process | Where-Object { $_.ProcessName.ToLower() -eq $base } | ForEach-Object {
          try {
            $_.PriorityClass = [System.Diagnostics.ProcessPriorityClass]::$prio
            $changed++
          } catch {}
        }
        $data = $changed
      }
      "setAffinity" {
        $base = ([string]$argsObj.baseName).ToLower()
        $mask = [IntPtr]::new([Int64]$argsObj.mask)
        $changed = 0
        Get-Process | Where-Object { $_.ProcessName.ToLower() -eq $base } | ForEach-Object {
          try {
            $_.ProcessorAffinity = $mask
            $changed++
          } catch {}
        }
        $data = $changed
      }
      "getTopology" { $data = [GmWin32]::GetTopology() }
      "getRefreshRates" { $data = @([GmWin32]::GetRefreshRates()) }
      "setRefreshRate" { $data = [GmWin32]::SetRefreshRate([int]$argsObj.hz) }
      "getDisplayModes" { $data = @([GmWin32]::GetDisplayModes()) }
      "getCurrentDisplayMode" { $data = [GmWin32]::GetCurrentDisplayMode() }
      "setDisplayMode" { $data = [GmWin32]::SetDisplayMode([int]$argsObj.width, [int]$argsObj.height, [int]$argsObj.hz) }
      "getHdr" { $data = [GmWin32]::GetHdrState() }
      "setHdr" { $data = [GmWin32]::SetHdrState([bool]$argsObj.enabled) }
      "listAudio" { $data = @([GmWin32]::ListAudio()) }
      "setAudio" { $data = [GmWin32]::SetAudio([string]$argsObj.deviceId) }
      default {
        throw "Unknown op: $op"
      }
    }
    $resp = @{ id = $reqId; ok = $true; data = $data } | ConvertTo-Json -Compress -Depth 5
    [Console]::Out.WriteLine($resp)
    [Console]::Out.Flush()
  } catch {
    $errMsg = $_.Exception.Message
    $resp = @{ id = $reqId; ok = $false; error = $errMsg } | ConvertTo-Json -Compress
    [Console]::Out.WriteLine($resp)
    [Console]::Out.Flush()
  }
}
`;

const IDLE_TIMEOUT_MS = 5 * 60 * 1000;

interface PendingRequest {
  resolve: (resp: Win32WorkerResponse) => void;
  timer: NodeJS.Timeout;
}

class Win32Worker {
  private child: ChildProcess | null = null;
  private scriptDir: string | null = null;
  private ready = false;
  private readyPromise: Promise<boolean> | null = null;
  private buffer = '';
  private nextId = 1;
  private pending = new Map<number, PendingRequest>();
  private idleTimer: NodeJS.Timeout | null = null;

  public async run<T = unknown>(
    op: Win32WorkerOp,
    args: Record<string, unknown> = {},
    timeoutMs = 10_000
  ): Promise<Win32WorkerResponse<T>> {
    this.resetIdleTimer();
    const ok = await this.ensureStarted();
    if (!ok || !this.child?.stdin?.writable) {
      return { id: 0, ok: false, error: 'Win32 worker unavailable' };
    }

    const id = this.nextId++;
    return new Promise<Win32WorkerResponse<T>>((resolve) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        resolve({ id, ok: false, error: `Win32 worker op ${op} timed out` });
      }, timeoutMs);

      this.pending.set(id, {
        resolve: resolve as (resp: Win32WorkerResponse) => void,
        timer
      });

      try {
        this.child?.stdin?.write(`${JSON.stringify({ id, op, args })}\n`);
      } catch (err) {
        clearTimeout(timer);
        this.pending.delete(id);
        resolve({
          id,
          ok: false,
          error: err instanceof Error ? err.message : 'Failed to write to Win32 worker'
        });
      }
    });
  }

  public stop(): void {
    if (this.idleTimer) {
      clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }
    this.ready = false;
    this.readyPromise = null;
    this.buffer = '';

    for (const [id, req] of this.pending.entries()) {
      clearTimeout(req.timer);
      req.resolve({ id, ok: false, error: 'Win32 worker stopped' });
    }
    this.pending.clear();

    const proc = this.child;
    this.child = null;
    if (proc) {
      try {
        proc.stdin?.end();
        proc.kill();
      } catch {
        // Ignore
      }
    }
    const dir = this.scriptDir;
    this.scriptDir = null;
    if (dir) {
      try {
        fs.rmSync(dir, { recursive: true, force: true });
      } catch {
        // Ignore
      }
    }
  }

  private resetIdleTimer(): void {
    if (this.idleTimer) clearTimeout(this.idleTimer);
    this.idleTimer = setTimeout(() => {
      if (this.pending.size === 0) {
        this.stop();
      }
    }, IDLE_TIMEOUT_MS);
  }

  private ensureStarted(): Promise<boolean> {
    if (this.ready && this.child) return Promise.resolve(true);
    if (this.readyPromise) return this.readyPromise;

    this.readyPromise = new Promise<boolean>((resolve) => {
      let settled = false;
      const finish = (ok: boolean) => {
        if (settled) return;
        settled = true;
        resolve(ok);
      };

      try {
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gm-win32-'));
        const scriptPath = path.join(dir, 'worker.ps1');
        fs.writeFileSync(scriptPath, WORKER_SCRIPT, 'utf8');
        this.scriptDir = dir;

        const proc = spawn(
          'powershell.exe',
          ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', scriptPath],
          { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] }
        );
        this.child = proc;
        this.buffer = '';

        const startupTimer = setTimeout(() => {
          this.stop();
          finish(false);
        }, 12_000);

        proc.stdout?.on('data', (chunk: Buffer) => {
          this.buffer += chunk.toString('utf8');
          const lines = this.buffer.split(/\r?\n/);
          this.buffer = lines.pop() || '';

          for (const rawLine of lines) {
            const line = rawLine.trim();
            if (!line) continue;
            if (!this.ready) {
              if (line === 'READY') {
                clearTimeout(startupTimer);
                this.ready = true;
                finish(true);
              }
              continue;
            }
            try {
              const parsed = JSON.parse(line) as Win32WorkerResponse;
              const req = this.pending.get(parsed.id);
              if (req) {
                clearTimeout(req.timer);
                this.pending.delete(parsed.id);
                req.resolve(parsed);
              }
            } catch {
              // Ignore non-JSON output line
            }
          }
        });

        proc.on('exit', () => {
          clearTimeout(startupTimer);
          if (this.child === proc) {
            this.stop();
          }
          finish(false);
        });

        proc.on('error', () => {
          clearTimeout(startupTimer);
          if (this.child === proc) {
            this.stop();
          }
          finish(false);
        });
      } catch {
        this.stop();
        finish(false);
      }
    });

    return this.readyPromise;
  }
}

const sharedWorker = new Win32Worker();

export function runWin32Worker<T = unknown>(
  op: Win32WorkerOp,
  args: Record<string, unknown> = {},
  timeoutMs = 10_000
): Promise<Win32WorkerResponse<T>> {
  return sharedWorker.run<T>(op, args, timeoutMs);
}

export function stopWin32Worker(): void {
  sharedWorker.stop();
}
