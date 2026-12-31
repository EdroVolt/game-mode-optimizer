import { execFile } from 'child_process';
import fs from 'fs';
import path from 'path';
import type { DiscoveredGame, GameArtworkAssets } from '../types';

const SKIP_EXE_PATTERNS = [
  /unins/i,
  /setup/i,
  /install/i,
  /redist/i,
  /vcredist/i,
  /dxsetup/i,
  /dxwebsetup/i,
  /crash/i,
  /report/i,
  /updater/i,
  /helper/i,
  /cefprocess/i,
  /anticheat/i,
  /easyanticheat/i,
  /battleye/i,
  /beservice/i,
  /dotnet/i,
  /ue4prereq/i,
  /ue5prereq/i,
  /ueprereq/i,
  /unitycrash/i,
  /vc_redist/i,
  /launcher/i,
  /bootstrap/i,
  /ffmpeg/i,
  /social-club/i,
  /socialclub/i,
  /cleanup/i,
  /touchup/i,
  /rockstar-games-launcher/i,
  /playgtav/i,
  /eaapp/i,
  /origin/i,
  /ubisoftconnect/i
];

const SKIP_DIR_PATTERN =
  /^(commonredist|redist|redistributables|_commonredist|directx|support|docs|crash|logs|__installer|installer|eaanticheat|battleye|easyanticheat|riot client|gamesave|shadercache|temp|downloading)$/i;

const NON_GAME_NAME_PATTERN =
  /(epic games launcher|gog galaxy|ubisoft connect|amazon games|rockstar games launcher|riot client|riot vanguard|^steam$|ea app|^origin$|^battle\.net$|microsoft visual c\+\+|directx|^camera \(|nvidia|backend|runtime|redistributable|sdk|driver)/i;

export function inferLauncherFromPath(installPath: string): DiscoveredGame['launcher'] {
  const lower = (installPath || '').toLowerCase().replace(/\//g, '\\');
  if (lower.includes('steamapps')) return 'Steam';
  if (lower.includes('epic games') || lower.includes('epicgames')) return 'Epic';
  if (lower.includes('riot games') || lower.includes('league of legends') || lower.includes('teamfight tactics') || lower.includes('valorant')) return 'Riot';
  if (lower.includes('ea games') || lower.includes('origin games')) return 'EA';
  if (lower.includes('ubisoft')) return 'Ubisoft';
  if (lower.includes('xboxgames')) return 'Xbox';
  if (lower.includes('gog')) return 'GOG';
  if (
    lower.includes('battle.net') ||
    lower.includes('overwatch') ||
    lower.includes('diablo') ||
    lower.includes('world of warcraft') ||
    lower.includes('hearthstone') ||
    lower.includes('call of duty')
  ) {
    return 'Battle.net';
  }
  return 'Custom';
}

export function isLauncherOrNonGameName(displayName: string): boolean {
  const name = (displayName || '').trim();
  if (!name) return true;
  return NON_GAME_NAME_PATTERN.test(name);
}

export function parseRegistryUninstallJson(
  jsonText: string
): { displayName: string; installLocation: string }[] {
  if (!jsonText || !jsonText.trim()) return [];
  try {
    const parsed = JSON.parse(jsonText) as
      | { DisplayName?: string; InstallLocation?: string }
      | { DisplayName?: string; InstallLocation?: string }[];
    const list = Array.isArray(parsed) ? parsed : [parsed];
    const results: { displayName: string; installLocation: string }[] = [];
    for (const item of list) {
      const displayName = (item?.DisplayName || '').trim();
      const installLocation = (item?.InstallLocation || '').trim();
      if (!displayName || !installLocation) continue;
      if (isLauncherOrNonGameName(displayName)) continue;
      results.push({ displayName, installLocation });
    }
    return results;
  } catch {
    return [];
  }
}

function prettifyFolderTitle(folderName: string): string {
  return folderName
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseSteamLibraryFolders(vdfText: string): string[] {
  const paths: string[] = [];
  const regex = /"path"\s+"([^"]+)"/gi;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(vdfText)) !== null) {
    const rawPath = match[1].replace(/\\\\/g, '\\');
    if (rawPath && !paths.some((p) => p.toLowerCase() === rawPath.toLowerCase())) {
      paths.push(rawPath);
    }
  }
  return paths;
}

export function parseSteamAcfManifest(
  acfText: string
): { appId: string | null; name: string; installDir: string } | null {
  const nameMatch = acfText.match(/"name"\s+"([^"]+)"/i);
  const dirMatch = acfText.match(/"installdir"\s+"([^"]+)"/i);
  const appIdMatch = acfText.match(/"appid"\s+"(\d+)"/i);
  if (!nameMatch || !dirMatch) return null;
  const name = nameMatch[1].trim();
  const installDir = dirMatch[1].trim();
  if (!name || !installDir) return null;
  if (/steamworks|proton|redistributables|steam linux runtime/i.test(name)) return null;
  return {
    appId: appIdMatch ? appIdMatch[1] : null,
    name,
    installDir
  };
}

function collectExes(dir: string, depth: number, results: { file: string; full: string; size: number }[]): void {
  if (depth < 0) return;
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }

  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (depth > 0 && !SKIP_DIR_PATTERN.test(entry.name)) {
        collectExes(full, depth - 1, results);
      }
    } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.exe')) {
      if (SKIP_EXE_PATTERNS.some((re) => re.test(entry.name))) continue;
      try {
        const stat = fs.statSync(full);
        if (stat.size > 200 * 1024) {
          results.push({ file: entry.name, full, size: stat.size });
        }
      } catch {
        // Skip unreadable files
      }
    }
  }
}

export function pickMainGameExecutable(
  installDir: string
): { exeName: string; exePath: string } | null {
  if (!fs.existsSync(installDir)) return null;
  const candidates: { file: string; full: string; size: number }[] = [];
  collectExes(installDir, 3, candidates);
  if (candidates.length === 0) return null;

  const shipping = candidates.find((c) => /win64-shipping\.exe$/i.test(c.file));
  if (shipping) return { exeName: shipping.file, exePath: shipping.full };

  const substantial = candidates.filter((c) => c.size >= 500 * 1024);
  const pool = substantial.length > 0 ? substantial : candidates;
  pool.sort((a, b) => b.size - a.size);
  return { exeName: pool[0].file, exePath: pool[0].full };
}

async function pathExists(p: string): Promise<boolean> {
  try {
    await fs.promises.access(p);
    return true;
  } catch {
    return false;
  }
}

async function collectExesAsync(
  dir: string,
  depth: number,
  results: { file: string; full: string; size: number }[]
): Promise<void> {
  if (depth < 0) return;
  let entries: fs.Dirent[];
  try {
    entries = await fs.promises.readdir(dir, { withFileTypes: true });
  } catch {
    return;
  }

  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (depth > 0 && !SKIP_DIR_PATTERN.test(entry.name)) {
        await collectExesAsync(full, depth - 1, results);
      }
    } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.exe')) {
      if (SKIP_EXE_PATTERNS.some((re) => re.test(entry.name))) continue;
      try {
        const stat = await fs.promises.stat(full);
        if (stat.size > 200 * 1024) {
          results.push({ file: entry.name, full, size: stat.size });
        }
      } catch {
        // Skip unreadable files
      }
    }
  }
}

async function pickMainGameExecutableAsync(
  installDir: string
): Promise<{ exeName: string; exePath: string } | null> {
  if (!(await pathExists(installDir))) return null;
  const candidates: { file: string; full: string; size: number }[] = [];
  await collectExesAsync(installDir, 3, candidates);
  if (candidates.length === 0) return null;

  const shipping = candidates.find((c) => /win64-shipping\.exe$/i.test(c.file));
  if (shipping) return { exeName: shipping.file, exePath: shipping.full };

  const substantial = candidates.filter((c) => c.size >= 500 * 1024);
  const pool = substantial.length > 0 ? substantial : candidates;
  pool.sort((a, b) => b.size - a.size);
  return { exeName: pool[0].file, exePath: pool[0].full };
}

async function scanSteamGames(found: DiscoveredGame[]): Promise<void> {
  const defaultSteamDirs = [
    'C:\\Program Files (x86)\\Steam',
    'C:\\Program Files\\Steam'
  ];

  const libraries = new Set<string>();
  for (const dir of defaultSteamDirs) {
    if (await pathExists(dir)) {
      libraries.add(dir);
      const vdfPath = path.join(dir, 'steamapps', 'libraryfolders.vdf');
      if (await pathExists(vdfPath)) {
        try {
          const text = await fs.promises.readFile(vdfPath, 'utf8');
          for (const lib of parseSteamLibraryFolders(text)) {
            libraries.add(lib);
          }
        } catch {
          // Ignore
        }
      }
    }
  }

  for (const lib of libraries) {
    const steamapps = path.join(lib, 'steamapps');
    if (!(await pathExists(steamapps))) continue;
    let files: string[];
    try {
      files = (await fs.promises.readdir(steamapps)).filter((f) => /^appmanifest_\d+\.acf$/i.test(f));
    } catch {
      continue;
    }

    for (const file of files) {
      try {
        const text = await fs.promises.readFile(path.join(steamapps, file), 'utf8');
        const manifest = parseSteamAcfManifest(text);
        if (!manifest) continue;
        const installDir = path.join(steamapps, 'common', manifest.installDir);
        const picked = await pickMainGameExecutableAsync(installDir);
        if (picked) {
          found.push({
            title: manifest.name,
            exeName: picked.exeName,
            launcher: 'Steam',
            installDir,
            launchUri: manifest.appId ? `steam://rungameid/${manifest.appId}` : null,
            exePath: picked.exePath,
            appId: manifest.appId
          });
        }
      } catch {
        // Skip broken manifest
      }
    }
  }
}

async function scanEpicGames(found: DiscoveredGame[]): Promise<void> {
  const manifestsDir = 'C:\\ProgramData\\Epic\\EpicGamesLauncher\\Data\\Manifests';
  if (!(await pathExists(manifestsDir))) return;

  let files: string[];
  try {
    files = (await fs.promises.readdir(manifestsDir)).filter((f) => f.toLowerCase().endsWith('.item'));
  } catch {
    return;
  }

  for (const file of files) {
    try {
      const raw = JSON.parse(await fs.promises.readFile(path.join(manifestsDir, file), 'utf8')) as {
        DisplayName?: string;
        InstallLocation?: string;
        LaunchExecutable?: string;
        AppName?: string;
      };
      if (!raw.DisplayName || !raw.InstallLocation) continue;
      const picked = raw.LaunchExecutable
        ? {
            exeName: path.basename(raw.LaunchExecutable),
            exePath: path.join(raw.InstallLocation, raw.LaunchExecutable)
          }
        : await pickMainGameExecutableAsync(raw.InstallLocation);
      if (picked && picked.exeName.toLowerCase().endsWith('.exe')) {
        found.push({
          title: raw.DisplayName,
          exeName: picked.exeName,
          launcher: 'Epic',
          installDir: raw.InstallLocation,
          launchUri: raw.AppName
            ? `com.epicgames.launcher://apps/${encodeURIComponent(raw.AppName)}?action=launch&silent=true`
            : null,
          exePath: (await pathExists(picked.exePath)) ? picked.exePath : null
        });
      }
    } catch {
      // Ignore
    }
  }
}

async function scanRiotGames(found: DiscoveredGame[]): Promise<void> {
  const knownRiot: { dir: string; title: string; exe: string }[] = [
    { dir: 'C:\\Riot Games\\VALORANT\\live', title: 'VALORANT', exe: 'VALORANT-Win64-Shipping.exe' },
    { dir: 'C:\\Riot Games\\League of Legends', title: 'League of Legends', exe: 'League of Legends.exe' },
    { dir: 'D:\\Riot Games\\VALORANT\\live', title: 'VALORANT', exe: 'VALORANT-Win64-Shipping.exe' },
    { dir: 'D:\\Riot Games\\League of Legends', title: 'League of Legends', exe: 'League of Legends.exe' }
  ];

  for (const g of knownRiot) {
    if (await pathExists(g.dir)) {
      const candidate = path.join(g.dir, g.exe);
      found.push({
        title: g.title,
        exeName: g.exe,
        launcher: 'Riot',
        installDir: g.dir,
        launchUri: null,
        exePath: (await pathExists(candidate)) ? candidate : null
      });
    }
  }
}

export function parseGogInfoJson(
  jsonText: string
): { name: string; exeRelPath: string | null } | null {
  try {
    const raw = JSON.parse(jsonText) as {
      name?: string;
      playTasks?: { path?: string; isPrimary?: boolean }[];
    };
    if (!raw.name || !raw.name.trim()) return null;
    const tasks = Array.isArray(raw.playTasks) ? raw.playTasks : [];
    const primary = tasks.find((t) => t.isPrimary && t.path) || tasks.find((t) => t.path);
    return {
      name: raw.name.trim(),
      exeRelPath: primary?.path || null
    };
  } catch {
    return null;
  }
}

async function scanXboxGames(found: DiscoveredGame[]): Promise<void> {
  const roots = ['C:\\XboxGames', 'D:\\XboxGames'];
  for (const root of roots) {
    if (!(await pathExists(root))) continue;
    let entries: fs.Dirent[];
    try {
      entries = await fs.promises.readdir(root, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const baseDir = path.join(root, entry.name);
      const contentDir = path.join(baseDir, 'Content');
      const scanDir = (await pathExists(contentDir)) ? contentDir : baseDir;
      const picked = await pickMainGameExecutableAsync(scanDir);
      if (picked) {
        found.push({
          title: entry.name,
          exeName: picked.exeName,
          launcher: 'Xbox',
          installDir: scanDir,
          launchUri: null,
          exePath: picked.exePath
        });
      }
    }
  }
}

async function scanGogGames(found: DiscoveredGame[]): Promise<void> {
  const roots = [
    'C:\\Program Files (x86)\\GOG Galaxy\\Games',
    'C:\\GOG Games',
    'D:\\GOG Games'
  ];
  for (const root of roots) {
    if (!(await pathExists(root))) continue;
    let entries: fs.Dirent[];
    try {
      entries = await fs.promises.readdir(root, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const dir = path.join(root, entry.name);
      let infoFiles: string[];
      try {
        infoFiles = (await fs.promises.readdir(dir)).filter((f) => /^goggame-\d+\.info$/i.test(f));
      } catch {
        continue;
      }

      let added = false;
      for (const infoFile of infoFiles) {
        try {
          const parsed = parseGogInfoJson(await fs.promises.readFile(path.join(dir, infoFile), 'utf8'));
          if (!parsed) continue;
          const exePath = parsed.exeRelPath ? path.join(dir, parsed.exeRelPath) : null;
          if (exePath && (await pathExists(exePath)) && exePath.toLowerCase().endsWith('.exe')) {
            found.push({
              title: parsed.name,
              exeName: path.basename(exePath),
              launcher: 'GOG',
              installDir: dir,
              launchUri: null,
              exePath
            });
            added = true;
            break;
          }
        } catch {
          // Ignore malformed info file
        }
      }

      if (!added) {
        const picked = await pickMainGameExecutableAsync(dir);
        if (picked) {
          found.push({
            title: entry.name,
            exeName: picked.exeName,
            launcher: 'GOG',
            installDir: dir,
            launchUri: null,
            exePath: picked.exePath
          });
        }
      }
    }
  }
}

async function getExistingDriveRootsAsync(): Promise<string[]> {
  const roots: string[] = [];
  for (let code = 67; code <= 90; code++) {
    const root = `${String.fromCharCode(code)}:\\`;
    if (await pathExists(root)) roots.push(root);
  }
  return roots;
}

function scanRegistryGames(found: DiscoveredGame[]): Promise<void> {
  const script = [
    "[Console]::OutputEncoding = [System.Text.Encoding]::UTF8",
    "$paths = @(",
    "  'HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*',",
    "  'HKLM:\\Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*',",
    "  'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*'",
    ")",
    "$items = Get-ItemProperty $paths -ErrorAction SilentlyContinue |",
    "  Where-Object { $_.DisplayName -and $_.InstallLocation -and ($_.InstallLocation -match 'windows_games|Epic Games|EpicGames|EA Games|Origin Games|Ubisoft Game Launcher[\\\\/]games|Riot Games|SteamLibrary|GOG|XboxGames|Battle\\.net|Overwatch|Diablo|World of Warcraft|Hearthstone|\\\\games\\\\') } |",
    "  Select-Object DisplayName, InstallLocation",
    "if ($items) { $items | ConvertTo-Json -Compress } else { '[]' }"
  ].join('\n');

  return new Promise((resolve) => {
    const encoded = Buffer.from(script, 'utf16le').toString('base64');
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded],
      { timeout: 8000, windowsHide: true, maxBuffer: 2 * 1024 * 1024 },
      async (err, stdout) => {
        if (err || !stdout) {
          resolve();
          return;
        }
        const entries = parseRegistryUninstallJson(stdout);
        for (const entry of entries) {
          const normalizedDir = entry.installLocation.replace(/\//g, '\\').replace(/\\+$/, '');
          if (!(await pathExists(normalizedDir))) continue;
          const launcher = inferLauncherFromPath(normalizedDir);
          if (launcher === 'Steam') continue; // Steam ACF scan has richer appId + launchUri
          const picked = await pickMainGameExecutableAsync(normalizedDir);
          if (!picked) continue;
          found.push({
            title: entry.displayName,
            exeName: picked.exeName,
            launcher,
            installDir: normalizedDir,
            launchUri: null,
            exePath: picked.exePath
          });
        }
        resolve();
      }
    );
  });
}

async function scanAdditionalGameFolders(found: DiscoveredGame[]): Promise<void> {
  const driveRoots = await getExistingDriveRootsAsync();
  const containerDirs: { dir: string; launcher: DiscoveredGame['launcher'] }[] = [];

  for (const root of driveRoots) {
    containerDirs.push(
      { dir: path.join(root, 'Program Files', 'Epic Games'), launcher: 'Epic' },
      { dir: path.join(root, 'Epic Games'), launcher: 'Epic' },
      { dir: path.join(root, 'windows_games', 'EpicGames'), launcher: 'Epic' },
      { dir: path.join(root, 'Program Files', 'EA Games'), launcher: 'EA' },
      { dir: path.join(root, 'EA Games'), launcher: 'EA' },
      { dir: path.join(root, 'Program Files (x86)', 'Ubisoft', 'Ubisoft Game Launcher', 'games'), launcher: 'Ubisoft' },
      { dir: path.join(root, 'Program Files', 'Ubisoft', 'Ubisoft Game Launcher', 'games'), launcher: 'Ubisoft' },
      { dir: path.join(root, 'Riot Games', 'Riot Games'), launcher: 'Riot' },
      { dir: path.join(root, 'windows_games', 'Riot Games'), launcher: 'Riot' },
      { dir: path.join(root, 'windows_games'), launcher: 'Custom' },
      { dir: path.join(root, 'Games'), launcher: 'Custom' }
    );
  }

  const skipContainers = new Set(['epicgames', 'riot games', 'riot client', 'gamesave', 'steamlibrary']);

  for (const { dir, launcher } of containerDirs) {
    if (!(await pathExists(dir))) continue;
    let entries: fs.Dirent[];
    try {
      entries = await fs.promises.readdir(dir, { withFileTypes: true });
    } catch {
      continue;
    }

    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      if (skipContainers.has(entry.name.toLowerCase())) continue;
      const fullDir = path.join(dir, entry.name);
      const picked = await pickMainGameExecutableAsync(fullDir);
      if (!picked) continue;

      const inferred = launcher === 'Custom' ? inferLauncherFromPath(fullDir) : launcher;
      found.push({
        title: prettifyFolderTitle(entry.name),
        exeName: picked.exeName,
        launcher: inferred,
        installDir: fullDir,
        launchUri: null,
        exePath: picked.exePath
      });
    }
  }
}

async function scanBattleNetGames(found: DiscoveredGame[]): Promise<void> {
  const knownTitles = [
    { dir: 'Overwatch', title: 'Overwatch 2', exe: 'Overwatch.exe' },
    { dir: 'Diablo IV', title: 'Diablo IV', exe: 'Diablo IV.exe' },
    { dir: 'Hearthstone', title: 'Hearthstone', exe: 'Hearthstone.exe' },
    { dir: 'World of Warcraft', title: 'World of Warcraft', exe: 'Wow.exe' },
    { dir: 'Call of Duty', title: 'Call of Duty', exe: 'cod.exe' }
  ];
  const driveRoots = await getExistingDriveRootsAsync();
  const baseDirs: string[] = [];
  for (const root of driveRoots) {
    baseDirs.push(
      path.join(root, 'Program Files (x86)'),
      path.join(root, 'Program Files'),
      path.join(root, 'Battle.net'),
      path.join(root, 'Games')
    );
  }

  for (const base of baseDirs) {
    for (const item of knownTitles) {
      const gameDir = path.join(base, item.dir);
      if (!(await pathExists(gameDir))) continue;
      const directExe = path.join(gameDir, item.exe);
      if (await pathExists(directExe)) {
        found.push({
          title: item.title,
          exeName: item.exe,
          launcher: 'Battle.net',
          installDir: gameDir,
          launchUri: null,
          exePath: directExe
        });
      } else {
        const picked = await pickMainGameExecutableAsync(gameDir);
        if (picked) {
          found.push({
            title: item.title,
            exeName: picked.exeName,
            launcher: 'Battle.net',
            installDir: gameDir,
            launchUri: null,
            exePath: picked.exePath
          });
        }
      }
    }
  }
}

export async function scanInstalledGames(): Promise<DiscoveredGame[]> {
  const discovered: DiscoveredGame[] = [];
  await scanSteamGames(discovered);
  await scanEpicGames(discovered);
  await scanRegistryGames(discovered);
  await scanRiotGames(discovered);
  await scanBattleNetGames(discovered);
  await scanXboxGames(discovered);
  await scanGogGames(discovered);
  await scanAdditionalGameFolders(discovered);

  // Dedupe by exeName AND normalized title (preferring Win64-Shipping.exe, Steam appId, launchUri, cleaner launcher)
  const scoreItem = (item: DiscoveredGame): number =>
    (item.appId ? 8 : 0) +
    (item.launchUri ? 4 : 0) +
    (/win64-shipping\.exe$/i.test(item.exeName) ? 2 : 0) +
    (item.launcher !== 'Custom' ? 1 : 0);

  const byExe = new Map<string, DiscoveredGame>();
  for (const item of discovered) {
    const key = item.exeName.toLowerCase();
    const existing = byExe.get(key);
    if (!existing || scoreItem(item) > scoreItem(existing)) {
      byExe.set(key, item);
    }
  }

  const byTitle = new Map<string, DiscoveredGame>();
  for (const item of byExe.values()) {
    const key = item.title.toLowerCase().replace(/[™®:\s-]+/g, '');
    const existing = byTitle.get(key);
    if (!existing || scoreItem(item) > scoreItem(existing)) {
      byTitle.set(key, item);
    }
  }

  return Array.from(byTitle.values()).sort((a, b) => a.title.localeCompare(b.title));
}

const STEAM_ART_MAX_BYTES = 5 * 1024 * 1024;
const STEAM_ART_CACHE_MAX = 60;
const steamArtworkCache = new Map<string, GameArtworkAssets>();

function setSteamArtworkCache(appId: string, assets: GameArtworkAssets): void {
  if (steamArtworkCache.has(appId)) {
    steamArtworkCache.delete(appId);
  } else if (steamArtworkCache.size >= STEAM_ART_CACHE_MAX) {
    const oldest = steamArtworkCache.keys().next().value;
    if (oldest !== undefined) steamArtworkCache.delete(oldest);
  }
  steamArtworkCache.set(appId, assets);
}

function collectFilesLimited(dir: string, depth: number, out: string[]): void {
  if (depth < 0) return;
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isFile()) {
      out.push(full);
    } else if (entry.isDirectory() && depth > 0) {
      collectFilesLimited(full, depth - 1, out);
    }
  }
}

export function findSteamAppArtworkFiles(
  cacheRoot: string,
  appId: string
): { heroPath: string | null; coverPath: string | null; logoPath: string | null } {
  if (!/^\d{1,12}$/.test(appId) || !fs.existsSync(cacheRoot)) {
    return { heroPath: null, coverPath: null, logoPath: null };
  }

  const files: string[] = [];
  const appDir = path.join(cacheRoot, appId);
  if (fs.existsSync(appDir)) {
    collectFilesLimited(appDir, 2, files);
  }

  const legacyNames = [
    `${appId}_library_hero.jpg`,
    `${appId}_library_600x900_2x.jpg`,
    `${appId}_library_600x900.jpg`,
    `${appId}_logo.png`,
    `${appId}_header.jpg`,
    `${appId}_library_header.jpg`
  ];
  for (const name of legacyNames) {
    const legacyFull = path.join(cacheRoot, name);
    if (fs.existsSync(legacyFull)) {
      files.push(legacyFull);
    }
  }

  const pickByBase = (patterns: RegExp[]): string | null => {
    for (const re of patterns) {
      const hit = files.find((f) => re.test(path.basename(f).toLowerCase()));
      if (hit) return hit;
    }
    return null;
  };

  const heroPath = pickByBase([
    new RegExp(`^(${appId}_)?library_hero\\.(jpg|jpeg|png|webp)$`),
    new RegExp(`^(${appId}_)?library_header\\.(jpg|jpeg|png|webp)$`),
    new RegExp(`^(${appId}_)?header\\.(jpg|jpeg|png|webp)$`)
  ]);

  const coverPath = pickByBase([
    new RegExp(`^(${appId}_)?library_600x900_2x\\.(jpg|jpeg|png|webp)$`),
    new RegExp(`^(${appId}_)?library_600x900\\.(jpg|jpeg|png|webp)$`),
    new RegExp(`^(${appId}_)?library_header\\.(jpg|jpeg|png|webp)$`),
    new RegExp(`^(${appId}_)?header\\.(jpg|jpeg|png|webp)$`)
  ]);

  const logoPath = pickByBase([
    new RegExp(`^(${appId}_)?logo\\.png$`),
    new RegExp(`^(${appId}_)?logo\\.webp$`)
  ]);

  return { heroPath, coverPath, logoPath };
}

function fileToDataUrl(filePath: string | null): string | null {
  if (!filePath) return null;
  try {
    const stat = fs.statSync(filePath);
    if (!stat.isFile() || stat.size === 0 || stat.size > STEAM_ART_MAX_BYTES) return null;
    const ext = path.extname(filePath).toLowerCase();
    const mime =
      ext === '.png'
        ? 'image/png'
        : ext === '.webp'
          ? 'image/webp'
          : 'image/jpeg';
    return `data:${mime};base64,${fs.readFileSync(filePath).toString('base64')}`;
  } catch {
    return null;
  }
}

export function resolveSteamArtworkDataUrls(appId: string): GameArtworkAssets {
  if (!/^\d{1,12}$/.test(appId)) {
    return { heroUrl: null, coverUrl: null, logoUrl: null };
  }
  const cached = steamArtworkCache.get(appId);
  if (cached) return cached;

  const cacheRoots = [
    'C:\\Program Files (x86)\\Steam\\appcache\\librarycache',
    'C:\\Program Files\\Steam\\appcache\\librarycache'
  ];

  let heroPath: string | null = null;
  let coverPath: string | null = null;
  let logoPath: string | null = null;

  for (const root of cacheRoots) {
    const found = findSteamAppArtworkFiles(root, appId);
    heroPath = heroPath || found.heroPath;
    coverPath = coverPath || found.coverPath;
    logoPath = logoPath || found.logoPath;
    if (heroPath && coverPath && logoPath) break;
  }

  const assets: GameArtworkAssets = {
    heroUrl: fileToDataUrl(heroPath),
    coverUrl: fileToDataUrl(coverPath),
    logoUrl: fileToDataUrl(logoPath)
  };
  setSteamArtworkCache(appId, assets);
  return assets;
}
