import { execFile } from 'child_process';
import fs from 'fs';
import path from 'path';
import { promisify } from 'util';
import type { StartupItem } from '../types';
import { writeFileAtomicSync } from './atomicFs';

const execFileAsync = promisify(execFile);

const HKCU_RUN = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run';
const HKLM_RUN = 'HKLM\\Software\\Microsoft\\Windows\\CurrentVersion\\Run';

interface DisabledBackup {
  id: string;
  name: string;
  command: string;
  scope: 'HKCU' | 'HKLM';
}

function backupPath(dataDir: string): string {
  return path.join(dataDir, 'disabled-startup.json');
}

function loadBackups(dataDir: string): DisabledBackup[] {
  try {
    const file = backupPath(dataDir);
    if (fs.existsSync(file)) {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // Ignore
  }
  return [];
}

function saveBackups(dataDir: string, list: DisabledBackup[]): void {
  try {
    writeFileAtomicSync(backupPath(dataDir), JSON.stringify(list, null, 2));
  } catch {
    // Ignore
  }
}

export function parseRegRunKeyOutput(stdout: string, scope: 'HKCU' | 'HKLM'): StartupItem[] {
  const items: StartupItem[] = [];
  for (const rawLine of stdout.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('HKEY_')) continue;
    const match = line.match(/^(.+?)\s+(REG_SZ|REG_EXPAND_SZ)\s+(.+)$/i);
    if (!match) continue;
    const name = match[1].trim();
    const command = match[3].trim();
    if (!name) continue;
    items.push({
      id: `${scope}:${name}`,
      name,
      command,
      scope,
      enabled: true
    });
  }
  return items;
}

async function queryRunKey(key: string, scope: 'HKCU' | 'HKLM'): Promise<StartupItem[]> {
  try {
    const { stdout } = await execFileAsync('reg', ['query', key], {
      windowsHide: true,
      timeout: 5000
    });
    return parseRegRunKeyOutput(stdout, scope);
  } catch {
    return [];
  }
}

export async function listStartupItems(dataDir: string): Promise<StartupItem[]> {
  const [hkcu, hklm] = await Promise.all([
    queryRunKey(HKCU_RUN, 'HKCU'),
    queryRunKey(HKLM_RUN, 'HKLM')
  ]);

  const activeIds = new Set([...hkcu, ...hklm].map((i) => i.id.toLowerCase()));
  const backups = loadBackups(dataDir)
    .filter((b) => !activeIds.has(b.id.toLowerCase()))
    .map((b) => ({
      ...b,
      enabled: false
    }));

  return [...hkcu, ...hklm, ...backups].sort((a, b) => a.name.localeCompare(b.name));
}

export async function toggleStartupItem(
  dataDir: string,
  item: StartupItem,
  enabled: boolean
): Promise<{ ok: boolean; message: string }> {
  if (!item || typeof item.id !== 'string' || !item.id.trim()) {
    return { ok: false, message: 'Invalid startup item.' };
  }
  const targetIdLower = item.id.toLowerCase();
  const backups = loadBackups(dataDir);

  if (enabled) {
    const backup = backups.find((b) => b.id.toLowerCase() === targetIdLower);
    if (!backup) {
      return { ok: false, message: 'Startup item not found in disabled backup list.' };
    }
    const regKey = backup.scope === 'HKLM' ? HKLM_RUN : HKCU_RUN;
    try {
      await execFileAsync(
        'reg',
        ['add', regKey, '/v', backup.name, '/t', 'REG_SZ', '/d', backup.command, '/f'],
        { windowsHide: true, timeout: 5000 }
      );
      const next = backups.filter((b) => b.id.toLowerCase() !== targetIdLower);
      saveBackups(dataDir, next);
      return { ok: true, message: `Enabled startup item: ${backup.name}.` };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to enable';
      return {
        ok: false,
        message:
          backup.scope === 'HKLM' || /access is denied/i.test(msg)
            ? `Restart as Administrator to modify ${backup.scope} startup items.`
            : msg
      };
    }
  } else {
    const scope: 'HKCU' | 'HKLM' = item.scope === 'HKLM' ? 'HKLM' : 'HKCU';
    const regKey = scope === 'HKLM' ? HKLM_RUN : HKCU_RUN;
    const liveItems = await queryRunKey(regKey, scope);
    const liveMatch = liveItems.find((i) => i.id.toLowerCase() === targetIdLower);
    if (!liveMatch) {
      return { ok: false, message: 'Startup item was not found in the Windows registry.' };
    }
    try {
      await execFileAsync('reg', ['delete', regKey, '/v', liveMatch.name, '/f'], {
        windowsHide: true,
        timeout: 5000
      });
      const filtered = backups.filter((b) => b.id.toLowerCase() !== targetIdLower);
      filtered.push({
        id: liveMatch.id,
        name: liveMatch.name,
        command: liveMatch.command,
        scope: liveMatch.scope
      });
      saveBackups(dataDir, filtered);
      return { ok: true, message: `Disabled startup item: ${liveMatch.name}.` };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to disable';
      return {
        ok: false,
        message:
          scope === 'HKLM' || /access is denied/i.test(msg)
            ? `Restart as Administrator to modify ${scope} startup items.`
            : msg
      };
    }
  }
}
