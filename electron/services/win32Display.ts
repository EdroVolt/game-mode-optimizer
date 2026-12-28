import { execFile } from 'child_process';
import { promisify } from 'util';
import type { DisplayModeInfo } from '../types';
import { encodePs } from './win32Ps';

const execFileAsync = promisify(execFile);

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

