import { execFile, spawn, type ChildProcess } from 'child_process';
import os from 'os';
import { promisify } from 'util';
import type { ProcessActionResult, ProcessPriorityLevel, StandbyPurgeResult, TimerResolutionMs } from '../types';
import { isProcessProtected, runTasklist } from './processes';
import { encodePs, escapePsSingle } from './win32Ps';

const execFileAsync = promisify(execFile);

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

