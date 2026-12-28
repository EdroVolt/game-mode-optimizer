import { execFile } from 'child_process';
import os from 'os';
import { promisify } from 'util';
import type { CloseProcessResult, ProcessGroup, TrimRamResult } from '../types';

const execFileAsync = promisify(execFile);

export const PROTECTED_PROCESSES = new Set<string>([
  'system',
  'system idle process',
  'registry',
  'smss.exe',
  'csrss.exe',
  'wininit.exe',
  'winlogon.exe',
  'services.exe',
  'lsass.exe',
  'svchost.exe',
  'dwm.exe',
  'explorer.exe',
  'fontdrvhost.exe',
  'audiodg.exe',
  'sihost.exe',
  'taskhostw.exe',
  'runtimebroker.exe',
  'ctfmon.exe',
  'electron.exe',
  'game-mode-optimizer.exe',
  'gamemode optimizer.exe',
  'conhost.exe',
  'cmd.exe',
  'powershell.exe',
  'pwsh.exe',
  'nvcontainer.exe',
  'nvdisplay.container.exe',
  'securityhealthservice.exe',
  'msmpeng.exe',
  'searchindexer.exe',
  'spoolsv.exe',
  'wudfhost.exe',
  'dashost.exe',
  'dllhost.exe',
  'memory compression',
  'taskmgr.exe',
  'shellhost.exe',
  'startmenuexperiencehost.exe',
  'searchhost.exe',
  'textinputhost.exe',
  'applicationframehost.exe',
  'wmiprvse.exe'
]);

export interface RawProcessEntry {
  name: string;
  pid: number;
  memoryKB: number;
}

function parseCsvLine(line: string): string[] {
  const fields: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      fields.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  fields.push(current);
  return fields;
}

export function parseTasklistCsv(csvOutput: string): RawProcessEntry[] {
  const entries: RawProcessEntry[] = [];
  const lines = csvOutput.split(/\r?\n/);

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || !line.startsWith('"')) continue;

    const fields = parseCsvLine(line);
    if (fields.length < 5) continue;

    const name = fields[0].trim();
    const pid = Number.parseInt(fields[1].trim(), 10);
    if (!name || Number.isNaN(pid)) continue;

    // Memory field can look like "145,280 K", "145 280 K", "145.280 K", or "1234 K"
    const digitsOnly = fields[4].replace(/[^\d]/g, '');
    const memoryKB = digitsOnly ? Number.parseInt(digitsOnly, 10) : 0;

    entries.push({
      name,
      pid,
      memoryKB: Number.isNaN(memoryKB) ? 0 : memoryKB
    });
  }

  return entries;
}

export async function runTasklist(): Promise<RawProcessEntry[]> {
  try {
    const { stdout } = await execFileAsync('tasklist', ['/FO', 'CSV', '/NH'], {
      windowsHide: true,
      maxBuffer: 16 * 1024 * 1024,
      timeout: 8000
    });
    return parseTasklistCsv(stdout);
  } catch {
    return [];
  }
}

export function isProcessProtected(name: string, safelist: string[], pids: number[] = []): boolean {
  const lower = name.toLowerCase();
  if (PROTECTED_PROCESSES.has(lower)) return true;
  if (safelist.some((item) => item.toLowerCase() === lower)) return true;
  if (pids.includes(process.pid)) return true;
  return false;
}

export async function listProcessGroups(
  killTargets: string[],
  safelist: string[],
  watchedGames: string[] = []
): Promise<ProcessGroup[]> {
  const entries = await runTasklist();
  const targetSet = new Set(killTargets.map((n) => n.toLowerCase()));
  const watchedSet = new Set(watchedGames.map((n) => n.toLowerCase()));

  const grouped = new Map<string, { name: string; pids: number[]; memoryKB: number }>();

  for (const entry of entries) {
    const key = entry.name.toLowerCase();
    const existing = grouped.get(key);
    if (existing) {
      existing.pids.push(entry.pid);
      existing.memoryKB += entry.memoryKB;
    } else {
      grouped.set(key, {
        name: entry.name,
        pids: [entry.pid],
        memoryKB: entry.memoryKB
      });
    }
  }

  const groups: ProcessGroup[] = [];
  for (const [key, group] of grouped.entries()) {
    groups.push({
      name: group.name,
      pids: group.pids,
      memoryMB: Math.round((group.memoryKB / 1024) * 10) / 10,
      isProtected: isProcessProtected(group.name, safelist, group.pids),
      isKillTarget: targetSet.has(key),
      isWatchedGame: watchedSet.has(key)
    });
  }

  groups.sort((a, b) => b.memoryMB - a.memoryMB);
  return groups;
}

export async function closeProcessesByNames(
  names: string[],
  safelist: string[]
): Promise<CloseProcessResult> {
  const result: CloseProcessResult = { closed: [], failed: [] };
  if (names.length === 0) return result;

  const running = await runTasklist();
  const runningByLower = new Map<string, string>();
  for (const proc of running) {
    runningByLower.set(proc.name.toLowerCase(), proc.name);
  }

  const uniqueNames = Array.from(new Set(names.map((n) => n.trim()).filter(Boolean)));

  for (const name of uniqueNames) {
    const lower = name.toLowerCase();
    if (isProcessProtected(name, safelist)) {
      result.failed.push({ name, reason: 'Protected process' });
      continue;
    }

    const actualName = runningByLower.get(lower);
    if (!actualName) continue;

    try {
      await execFileAsync('taskkill', ['/IM', actualName, '/F'], {
        windowsHide: true,
        timeout: 6000
      });
      result.closed.push(actualName);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to terminate';
      result.failed.push({
        name: actualName,
        reason: message.includes('Access is denied') ? 'Access denied (requires Admin)' : 'Could not terminate'
      });
    }
  }

  return result;
}

export async function trimWorkingSets(excludeNames: string[] = []): Promise<TrimRamResult> {
  const freeBefore = os.freemem();

  const excludes = Array.from(
    new Set(
      [...Array.from(PROTECTED_PROCESSES), ...excludeNames]
        .map((n) => n.replace(/\.exe$/i, '').toLowerCase().trim())
        .filter(Boolean)
    )
  );
  const excludeLiteral = excludes.map((n) => `'${n.replace(/'/g, "''")}'`).join(',');

  const psScript = `
$ErrorActionPreference = 'SilentlyContinue'
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public class MemTrim {
  [DllImport("psapi.dll")]
  public static extern int EmptyWorkingSet(IntPtr hProcess);
}
"@
$exclude = @(${excludeLiteral})
$count = 0
Get-Process | ForEach-Object {
  try {
    if ($_.Handle -ne [IntPtr]::Zero -and $_.Id -ne $PID -and ($exclude -notcontains $_.ProcessName.ToLower())) {
      [void][MemTrim]::EmptyWorkingSet($_.Handle)
      $count++
    }
  } catch {}
}
Write-Output $count
`.trim();

  const encoded = Buffer.from(psScript, 'utf16le').toString('base64');
  let trimmedCount: number;

  try {
    const { stdout } = await execFileAsync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded],
      {
        windowsHide: true,
        timeout: 15000
      }
    );
    const parsed = Number.parseInt(stdout.trim().split(/\r?\n/).pop() || '0', 10);
    trimmedCount = Number.isNaN(parsed) ? 0 : parsed;
  } catch {
    trimmedCount = 0;
  }

  const freeAfter = os.freemem();
  const freedMB = Math.max(0, Math.round((freeAfter - freeBefore) / (1024 * 1024)));

  return { trimmedCount, freedMB };
}
