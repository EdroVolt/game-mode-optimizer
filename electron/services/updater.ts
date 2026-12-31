import { execFile, spawn } from 'child_process';
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { promisify } from 'util';
import type { UpdateCheckResult } from '../types';
import { encodePs, escapePsSingle } from './win32Ps';

const execFileAsync = promisify(execFile);

export async function checkAuthenticodeSignature(
  filePath: string
): Promise<{ status: string; signer: string | null }> {
  try {
    const safePath = escapePsSingle(filePath);
    const script = `$sig = Get-AuthenticodeSignature -LiteralPath '${safePath}'; @{ status = [string]$sig.Status; signer = if ($sig.SignerCertificate) { [string]$sig.SignerCertificate.Subject } else { $null } } | ConvertTo-Json -Compress`;
    const { stdout } = await execFileAsync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-EncodedCommand', encodePs(script)],
      { windowsHide: true, timeout: 6000 }
    );
    const parsed = JSON.parse(stdout.trim()) as { status?: string; signer?: string | null };
    return {
      status: parsed.status || 'Unknown',
      signer: parsed.signer || null
    };
  } catch {
    return { status: 'Unknown', signer: null };
  }
}

export const GITHUB_REPO = 'EdroVolt/game-mode-optimizer';
export const ALLOWED_RELEASE_PREFIX = `https://github.com/${GITHUB_REPO}/`;
export const ALLOWED_DOWNLOAD_PREFIX = `https://github.com/${GITHUB_REPO}/releases/download/`;

export function computeSha256Hex(buffer: Buffer): string {
  return crypto.createHash('sha256').update(buffer).digest('hex').toLowerCase();
}

export function parseSha256Sums(text: string): Map<string, string> {
  const map = new Map<string, string>();
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const match = line.match(/^([0-9a-fA-F]{64})\s+\*?(.+)$/);
    if (!match) continue;
    map.set(path.basename(match[2].trim()).toLowerCase(), match[1].toLowerCase());
  }
  return map;
}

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
  let checksumUrl: string | null = null;
  for (const item of assets) {
    if (!item || typeof item !== 'object') continue;
    const a = item as { name?: unknown; browser_download_url?: unknown };
    if (typeof a.name !== 'string' || typeof a.browser_download_url !== 'string') continue;
    if (!a.browser_download_url.startsWith(ALLOWED_DOWNLOAD_PREFIX)) continue;

    if (!downloadUrl && /\.exe$/i.test(a.name)) {
      assetName = path.basename(a.name);
      downloadUrl = a.browser_download_url;
    } else if (/^SHA256SUMS\.txt$/i.test(path.basename(a.name))) {
      checksumUrl = a.browser_download_url;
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
    checksumUrl,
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
  assetName: string,
  checksumUrl?: string | null,
  baseDir?: string
): Promise<{ ok: boolean; message: string; path?: string }> {
  if (!downloadUrl || !downloadUrl.startsWith(ALLOWED_DOWNLOAD_PREFIX)) {
    return { ok: false, message: 'Blocked: untrusted update download URL.' };
  }
  if (!assetName || !/\.exe$/i.test(assetName)) {
    return { ok: false, message: 'Blocked: invalid installer file type.' };
  }
  if (!checksumUrl || !checksumUrl.startsWith(ALLOWED_DOWNLOAD_PREFIX)) {
    return {
      ok: false,
      message: 'Blocked: missing or untrusted SHA256SUMS.txt checksum URL for this release.'
    };
  }

  const safeName = path.basename(assetName).replace(/[^a-zA-Z0-9._ -]/g, '_');
  const rootDir = baseDir || os.tmpdir();
  let tempDir: string;
  try {
    fs.mkdirSync(rootDir, { recursive: true });
    tempDir = fs.mkdtempSync(path.join(rootDir, 'gm-update-'));
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Failed to prepare update directory.'
    };
  }
  const targetPath = path.join(tempDir, safeName);

  try {
    const res = await fetch(downloadUrl, {
      headers: { 'User-Agent': 'GameMode-Optimizer-Updater' },
      signal: AbortSignal.timeout(60_000)
    });
    if (!res.ok) {
      return { ok: false, message: `Installer download failed (${res.status}).` };
    }
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.byteLength < 1024 * 1024) {
      return { ok: false, message: 'Downloaded installer was unexpectedly small.' };
    }

    const sumRes = await fetch(checksumUrl, {
      headers: { 'User-Agent': 'GameMode-Optimizer-Updater' },
      signal: AbortSignal.timeout(10_000)
    });
    if (!sumRes.ok) {
      return { ok: false, message: `Failed to fetch SHA256SUMS.txt (${sumRes.status}).` };
    }
    const sums = parseSha256Sums(await sumRes.text());
    const expected = sums.get(path.basename(assetName).toLowerCase());
    if (!expected) {
      return { ok: false, message: `No SHA-256 entry found for ${assetName} in SHA256SUMS.txt.` };
    }
    const actual = computeSha256Hex(buf);
    if (actual !== expected) {
      return {
        ok: false,
        message: `Checksum mismatch for ${safeName}! Download aborted for safety.`
      };
    }

    fs.writeFileSync(targetPath, buf);

    const sig = await checkAuthenticodeSignature(targetPath);
    const sigLabel = sig.status === 'Valid' ? ' · Authenticode valid' : ` · Unsigned (${sig.status})`;

    const child = spawn(targetPath, [], { detached: true, stdio: 'ignore' });
    child.unref();
    return {
      ok: true,
      path: targetPath,
      message: `Downloaded ${safeName} (SHA-256 verified${sigLabel}) and launched installer.`
    };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Failed to download installer.'
    };
  }
}
