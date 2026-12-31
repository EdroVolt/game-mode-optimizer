import { spawn, type ChildProcess } from 'child_process';
import os from 'os';
import type { ProcessActionResult, ProcessPriorityLevel, StandbyPurgeResult, TimerResolutionMs } from '../types';
import { isProcessProtected, runTasklist } from './processes';
import { VALID_AFFINITIES, VALID_PRIORITIES } from './settingsSanitizer';
import { encodePs } from './win32Ps';
import { runWin32Worker } from './win32Worker';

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

        const timer = setTimeout(() => {
          this.stop();
          finish(false);
        }, 6000);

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

  try {
    const resp = await runWin32Worker<number>('purgeStandby', {}, 12_000);
    if (!resp.ok || resp.data === undefined || resp.data === null) {
      return {
        ok: false,
        freedMB: 0,
        message: resp.error || 'Failed to purge standby list.'
      };
    }
    const code = Number(resp.data);
    const freeAfter = os.freemem();
    const freedMB = Math.max(0, Math.round((freeAfter - freeBefore) / (1024 * 1024)));

    if (code === 0) {
      return {
        ok: true,
        freedMB,
        message: `Purged Windows standby list (~${freedMB} MB freed).`
      };
    }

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

  const uniqueNames = Array.from(
    new Set(names.map((n) => n.replace(/\.exe$/i, '').trim()).filter(Boolean))
  );

  try {
    const op = mode === 'suspend' ? 'suspendProcs' : 'resumeProcs';
    const resp = await runWin32Worker<string[]>(op, { names: uniqueNames }, 12_000);
    if (!resp.ok) {
      result.failed.push({
        name: uniqueNames.join(', '),
        reason: resp.error || `Failed to ${mode} processes`
      });
      return result;
    }
    const list = Array.isArray(resp.data) ? resp.data : [];
    result.affected = Array.from(new Set(list.map((s) => String(s).trim()).filter(Boolean)));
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
  if (!VALID_PRIORITIES.has(priority)) return false;
  const baseName = exeName.replace(/\.exe$/i, '').trim();
  if (!baseName) return false;

  try {
    const resp = await runWin32Worker<number>('setPriority', { baseName, priority }, 6000);
    return resp.ok && Number(resp.data || 0) > 0;
  } catch {
    return false;
  }
}

interface HybridTopology {
  isHybrid: boolean;
  fullMask: bigint;
  pCoreMask: bigint;
  eCoreMask: bigint;
}

let cachedTopology: HybridTopology | null | undefined;

async function detectHybridTopology(): Promise<HybridTopology | null> {
  if (cachedTopology !== undefined) return cachedTopology;

  const cores = os.cpus().length;
  if (cores < 2) {
    cachedTopology = null;
    return null;
  }

  const fallbackFullMask = (1n << BigInt(Math.min(cores, 62))) - 1n;

  try {
    const resp = await runWin32Worker<string>('getTopology', {}, 8000);
    const line = resp.ok && typeof resp.data === 'string' ? resp.data.trim() : '';
    if (!line) {
      cachedTopology = { isHybrid: false, fullMask: fallbackFullMask, pCoreMask: fallbackFullMask, eCoreMask: 0n };
      return cachedTopology;
    }

    const entries: { eff: number; mask: bigint }[] = [];
    for (const part of line.split(',')) {
      const [effStr, maskStr] = part.split(':');
      if (!effStr || !maskStr) continue;
      const eff = Number.parseInt(effStr, 10);
      const mask = BigInt(maskStr);
      if (Number.isFinite(eff) && mask > 0n) {
        entries.push({ eff, mask });
      }
    }

    if (entries.length === 0) {
      cachedTopology = { isHybrid: false, fullMask: fallbackFullMask, pCoreMask: fallbackFullMask, eCoreMask: 0n };
      return cachedTopology;
    }

    const classes = Array.from(new Set(entries.map((e) => e.eff)));
    let fullMask = 0n;
    for (const e of entries) fullMask |= e.mask;

    if (classes.length < 2) {
      cachedTopology = { isHybrid: false, fullMask, pCoreMask: fullMask, eCoreMask: 0n };
      return cachedTopology;
    }

    const minClass = Math.min(...classes);
    let pCoreMask = 0n;
    let eCoreMask = 0n;
    for (const e of entries) {
      if (e.eff > minClass) pCoreMask |= e.mask;
      else eCoreMask |= e.mask;
    }

    cachedTopology = {
      isHybrid: pCoreMask > 0n && eCoreMask > 0n,
      fullMask,
      pCoreMask,
      eCoreMask
    };
    return cachedTopology;
  } catch {
    cachedTopology = { isHybrid: false, fullMask: fallbackFullMask, pCoreMask: fallbackFullMask, eCoreMask: 0n };
    return cachedTopology;
  }
}

/**
 * Pins a process to P-cores, E-cores (only on genuine hybrid CPUs detected via
 * GetLogicalProcessorInformationEx), or resets affinity to all logical cores.
 */
export async function setProcessAffinity(
  exeName: string,
  mode: 'all' | 'pcores' | 'ecores'
): Promise<boolean> {
  if (!VALID_AFFINITIES.has(mode)) return false;
  const baseName = exeName.replace(/\.exe$/i, '').trim();
  if (!baseName) return false;
  const cores = os.cpus().length;
  if (cores < 2) return false;

  const fullFallback = (1n << BigInt(Math.min(cores, 62))) - 1n;
  let mask = fullFallback;

  if (mode !== 'all') {
    const topo = await detectHybridTopology();
    if (!topo || !topo.isHybrid) {
      return false;
    }
    mask = mode === 'pcores' ? topo.pCoreMask : topo.eCoreMask;
    if (mask <= 0n) return false;
  } else if (cachedTopology) {
    mask = cachedTopology.fullMask;
  }

  try {
    const resp = await runWin32Worker<number>(
      'setAffinity',
      { baseName, mask: mask.toString() },
      6000
    );
    return resp.ok && Number(resp.data || 0) > 0;
  } catch {
    return false;
  }
}

