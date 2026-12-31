import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { protocol } from 'electron';

export function getCustomArtDir(userDataDir: string): string {
  return path.join(userDataDir, 'custom-art');
}

export function writeCustomArtFile(
  userDataDir: string,
  buf: Buffer,
  ext: 'png' | 'jpeg' | 'webp'
): string {
  const dir = getCustomArtDir(userDataDir);
  fs.mkdirSync(dir, { recursive: true });
  const hash = crypto.createHash('sha256').update(buf).digest('hex').slice(0, 16);
  const fileName = `${hash}.${ext === 'jpeg' ? 'jpg' : ext}`;
  const fullPath = path.join(dir, fileName);
  if (!fs.existsSync(fullPath)) {
    fs.writeFileSync(fullPath, buf);
  }
  return `gm-art://custom/${fileName}`;
}

export function registerCustomArtProtocol(userDataDir: string): void {
  const artDir = path.resolve(getCustomArtDir(userDataDir));
  protocol.handle('gm-art', async (request) => {
    try {
      const parsed = new URL(request.url);
      if (parsed.hostname !== 'custom') {
        return new Response('Not found', { status: 404 });
      }
      const fileName = path.basename(decodeURIComponent(parsed.pathname));
      if (!/^[a-zA-Z0-9._-]+\.(png|jpg|jpeg|webp)$/i.test(fileName)) {
        return new Response('Invalid artwork name', { status: 400 });
      }
      const fullPath = path.resolve(artDir, fileName);
      if (!fullPath.startsWith(artDir + path.sep)) {
        return new Response('Forbidden', { status: 403 });
      }
      const data = await fs.promises.readFile(fullPath);
      const ext = path.extname(fileName).toLowerCase();
      const mime = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
      return new Response(data, {
        headers: {
          'Content-Type': mime,
          'Cache-Control': 'public, max-age=31536000, immutable'
        }
      });
    } catch {
      return new Response('Not found', { status: 404 });
    }
  });
}

export function migrateLegacyCustomGameArt(
  userDataDir: string,
  currentArt: Record<string, string>
): { changed: boolean; nextArt: Record<string, string> } {
  let changed = false;
  const nextArt: Record<string, string> = {};
  for (const [key, value] of Object.entries(currentArt)) {
    const match =
      typeof value === 'string'
        ? /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(value)
        : null;
    if (match) {
      try {
        const ext = match[1] as 'png' | 'jpeg' | 'webp';
        const buf = Buffer.from(match[2], 'base64');
        nextArt[key] = writeCustomArtFile(userDataDir, buf, ext);
        changed = true;
      } catch {
        changed = true;
      }
    } else if (typeof value === 'string' && value.startsWith('gm-art://custom/')) {
      nextArt[key] = value;
    } else {
      changed = true;
    }
  }
  return { changed, nextArt };
}

export async function pruneOrphanedCustomArtAsync(
  userDataDir: string,
  activeCustomGameArt: Record<string, string>
): Promise<number> {
  const artDir = getCustomArtDir(userDataDir);
  let entries: fs.Dirent[];
  try {
    entries = await fs.promises.readdir(artDir, { withFileTypes: true });
  } catch {
    return 0;
  }

  const referenced = new Set<string>();
  for (const val of Object.values(activeCustomGameArt || {})) {
    if (typeof val === 'string' && val.startsWith('gm-art://custom/')) {
      referenced.add(path.basename(val.slice('gm-art://custom/'.length)).toLowerCase());
    }
  }

  let removed = 0;
  for (const entry of entries) {
    if (!entry.isFile()) continue;
    if (!referenced.has(entry.name.toLowerCase())) {
      try {
        await fs.promises.unlink(path.join(artDir, entry.name));
        removed++;
      } catch {
        // Ignore locked/inaccessible files
      }
    }
  }
  return removed;
}

export async function pruneStaleUpdateDirsAsync(
  userDataDir: string,
  maxAgeMs = 86_400_000,
  nowMs = Date.now()
): Promise<number> {
  let entries: fs.Dirent[];
  try {
    entries = await fs.promises.readdir(userDataDir, { withFileTypes: true });
  } catch {
    return 0;
  }

  let removed = 0;
  for (const entry of entries) {
    if (!entry.isDirectory() || !entry.name.startsWith('gm-update-')) continue;
    const fullPath = path.join(userDataDir, entry.name);
    try {
      const stat = await fs.promises.stat(fullPath);
      if (nowMs - stat.mtimeMs >= maxAgeMs) {
        await fs.promises.rm(fullPath, { recursive: true, force: true });
        removed++;
      }
    } catch {
      // Ignore
    }
  }
  return removed;
}
