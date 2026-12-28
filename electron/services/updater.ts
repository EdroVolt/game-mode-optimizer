import { spawn } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import type { UpdateCheckResult } from '../types';

export const GITHUB_REPO = 'EdroVolt/game-mode-optimizer';
export const ALLOWED_RELEASE_PREFIX = `https://github.com/${GITHUB_REPO}/`;
export const ALLOWED_DOWNLOAD_PREFIX = `https://github.com/${GITHUB_REPO}/releases/download/`;

export function compareSemver(a: string, b: string): number {
  const parse = (v: string): [number, number, number] => {
    const clean = v.trim().replace(/^v/i, '').split('-')[0];
    const parts = clean.split('.').map((p) => Number.parseInt(p, 10));
    return [
      Number.isFinite(parts[0]) ? parts[0] : 0,
      Number.isFinite(parts[1]) ? parts[1] : 0,
      Number.isFinite(parts[2]) ? parts[2] : 0
    ];
  };
  const pa = parse(a);
  const pb = parse(b);
  for (let i = 0; i < 3; i++) {
    if (pa[i] !== pb[i]) return pa[i] > pb[i] ? 1 : -1;
  }
  return 0;
}

export function parseLatestReleasePayload(
  currentVersion: string,
  payload: unknown
): UpdateCheckResult {
  const checkedAt = new Date().toISOString();
  if (!payload || typeof payload !== 'object') {
    return {
      currentVersion,
      latestVersion: null,
      updateAvailable: false,
      releaseUrl: null,
      downloadUrl: null,
      assetName: null,
      releaseNotes: null,
      checkedAt,
      error: 'Invalid release payload.'
    };
  }

  const data = payload as {
    tag_name?: unknown;
    html_url?: unknown;
    body?: unknown;
    assets?: unknown;
  };

  const rawTag = typeof data.tag_name === 'string' ? data.tag_name.trim() : '';
  const latestVersion = rawTag ? rawTag.replace(/^v/i, '') : null;
  const releaseUrl =
    typeof data.html_url === 'string' && data.html_url.startsWith(ALLOWED_RELEASE_PREFIX)
      ? data.html_url
      : null;
  const releaseNotes =
    typeof data.body === 'string' && data.body.trim()
      ? data.body.trim().slice(0, 600)
      : null;

  const assets = Array.isArray(data.assets) ? data.assets : [];
  let downloadUrl: string | null = null;
  let assetName: string | null = null;
  for (const item of assets) {
    if (!item || typeof item !== 'object') continue;
    const a = item as { name?: unknown; browser_download_url?: unknown };
    if (
      typeof a.name === 'string' &&
      /\.exe$/i.test(a.name) &&
      typeof a.browser_download_url === 'string' &&
      a.browser_download_url.startsWith(ALLOWED_DOWNLOAD_PREFIX)
    ) {
      assetName = path.basename(a.name);
      downloadUrl = a.browser_download_url;
      break;
    }
  }

  const updateAvailable = Boolean(
    latestVersion && compareSemver(latestVersion, currentVersion) > 0
  );

  return {
    currentVersion,
    latestVersion,
    updateAvailable,
    releaseUrl,
    downloadUrl,
    assetName,
    releaseNotes,
    checkedAt
  };
}

export async function checkForGithubUpdate(currentVersion: string): Promise<UpdateCheckResult> {
  try {
    const res = await fetch(`https://api.github.com/repos/${GITHUB_REPO}/releases/latest`, {
      headers: {
        'User-Agent': `GameMode-Optimizer/${currentVersion}`,
        Accept: 'application/vnd.github+json'
      },
      signal: AbortSignal.timeout(8000)
    });
    if (!res.ok) {
      return {
        currentVersion,
        latestVersion: null,
        updateAvailable: false,
        releaseUrl: null,
        downloadUrl: null,
        assetName: null,
        releaseNotes: null,
        checkedAt: new Date().toISOString(),
        error: res.status === 404 ? 'No published releases found yet.' : `GitHub returned ${res.status}.`
      };
    }
    const payload = await res.json();
    return parseLatestReleasePayload(currentVersion, payload);
  } catch (err) {
    return {
      currentVersion,
      latestVersion: null,
      updateAvailable: false,
      releaseUrl: null,
      downloadUrl: null,
      assetName: null,
      releaseNotes: null,
      checkedAt: new Date().toISOString(),
      error: err instanceof Error ? err.message : 'Unable to reach GitHub.'
    };
  }
}

export async function downloadAndLaunchInstaller(
  downloadUrl: string,
  assetName: string
): Promise<{ ok: boolean; message: string; path?: string }> {
  if (!downloadUrl || !downloadUrl.startsWith(ALLOWED_DOWNLOAD_PREFIX)) {
    return { ok: false, message: 'Blocked: untrusted update download URL.' };
  }
  if (!assetName || !/\.exe$/i.test(assetName)) {
    return { ok: false, message: 'Blocked: invalid installer file type.' };
  }

  const safeName = path.basename(assetName).replace(/[^a-zA-Z0-9._ -]/g, '_');
  const targetPath = path.join(os.tmpdir(), safeName);

  try {
    const res = await fetch(downloadUrl, {
      headers: { 'User-Agent': 'GameMode-Optimizer-Updater' },
      signal: AbortSignal.timeout(60_000)
    });
    if (!res.ok) {
      return { ok: false, message: `Installer download failed (${res.status}).` };
    }
    const buf = await res.arrayBuffer();
    if (buf.byteLength < 1024 * 1024) {
      return { ok: false, message: 'Downloaded installer was unexpectedly small.' };
    }
    fs.writeFileSync(targetPath, Buffer.from(buf));

    const child = spawn(targetPath, [], { detached: true, stdio: 'ignore' });
    child.unref();
    return {
      ok: true,
      path: targetPath,
      message: `Downloaded ${safeName} and launched installer.`
    };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Failed to download installer.'
    };
  }
}
