import { execFile } from 'child_process';
import fs from 'fs';
import path from 'path';
import { promisify } from 'util';
import type { StartupItem } from '../types';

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
    fs.writeFileSync(backupPath(dataDir), JSON.stringify(list, null, 2), 'utf8');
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
  const regKey = item.scope === 'HKLM' ? HKLM_RUN : HKCU_RUN;
  const backups = loadBackups(dataDir);

  if (enabled) {
    try {
      await execFileAsync(
        'reg',
        ['add', regKey, '/v', item.name, '/t', 'REG_SZ', '/d', item.command, '/f'],
        { windowsHide: true, timeout: 5000 }
      );
      const next = backups.filter((b) => b.id.toLowerCase() !== item.id.toLowerCase());
      saveBackups(dataDir, next);
      return { ok: true, message: `Enabled startup item: ${item.name}.` };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to enable';
      return {
        ok: false,
        message:
          item.scope === 'HKLM' || /access is denied/i.test(msg)
            ? `Restart as Administrator to modify ${item.scope} startup items.`
            : msg
      };
    }
  } else {
    try {
      await execFileAsync('reg', ['delete', regKey, '/v', item.name, '/f'], {
        windowsHide: true,
        timeout: 5000
      });
      const filtered = backups.filter((b) => b.id.toLowerCase() !== item.id.toLowerCase());
      filtered.push({
        id: item.id,
        name: item.name,
        command: item.command,
        scope: item.scope
      });
      saveBackups(dataDir, filtered);
      return { ok: true, message: `Disabled startup item: ${item.name}.` };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to disable';
      return {
        ok: false,
        message:
          item.scope === 'HKLM' || /access is denied/i.test(msg)
            ? `Restart as Administrator to modify ${item.scope} startup items.`
            : msg
      };
    }
  }
}
