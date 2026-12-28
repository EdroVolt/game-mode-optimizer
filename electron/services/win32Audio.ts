import { execFile } from 'child_process';
import { promisify } from 'util';
import type { AudioDeviceInfo } from '../types';
import { encodePs, escapePsSingle } from './win32Ps';

const execFileAsync = promisify(execFile);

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

