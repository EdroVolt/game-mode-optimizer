import type { DisplayModeInfo } from '../types';
import { runWin32Worker } from './win32Worker';

export async function getSupportedRefreshRates(): Promise<number[]> {
  try {
    const resp = await runWin32Worker<number[]>('getRefreshRates', {}, 8000);
    if (!resp.ok || !Array.isArray(resp.data)) return [];
    return resp.data
      .map((n) => Number(n))
      .filter((n) => Number.isFinite(n) && n >= 30);
  } catch {
    return [];
  }
}

export async function setDisplayRefreshRate(hz: number): Promise<boolean> {
  const targetHz = Math.round(hz);
  if (targetHz < 30 || targetHz > 540) return false;
  try {
    const resp = await runWin32Worker<number>('setRefreshRate', { hz: targetHz }, 8000);
    return resp.ok && Number(resp.data) === 0;
  } catch {
    return false;
  }
}

export function parseDisplayModesCsv(stdout: string): DisplayModeInfo[] {
  const bestByRes = new Map<string, DisplayModeInfo>();
  for (const rawLine of stdout.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const parts = line.split(',').map((p) => Number.parseInt(p.trim(), 10));
    if (parts.length < 3) continue;
    const [width, height, hz] = parts;
    if (!Number.isFinite(width) || !Number.isFinite(height) || !Number.isFinite(hz)) continue;
    if (width < 1024 || height < 720 || hz < 30) continue;
    const key = `${width}x${height}`;
    const prev = bestByRes.get(key);
    if (!prev || hz > prev.maxHz) {
      bestByRes.set(key, { width, height, maxHz: hz });
    }
  }
  return Array.from(bestByRes.values()).sort((a, b) => {
    const areaDiff = b.width * b.height - a.width * a.height;
    return areaDiff !== 0 ? areaDiff : b.maxHz - a.maxHz;
  });
}

export async function getSupportedDisplayModes(): Promise<DisplayModeInfo[]> {
  try {
    const resp = await runWin32Worker<string[]>('getDisplayModes', {}, 8000);
    if (!resp.ok || !Array.isArray(resp.data)) return [];
    return parseDisplayModesCsv(resp.data.join('\n'));
  } catch {
    return [];
  }
}

export async function getCurrentDisplayMode(): Promise<{
  width: number;
  height: number;
  refreshHz: number;
} | null> {
  try {
    const resp = await runWin32Worker<string>('getCurrentDisplayMode', {}, 6000);
    if (!resp.ok || typeof resp.data !== 'string' || !resp.data.trim()) return null;
    const parts = resp.data
      .trim()
      .split(',')
      .map((p) => Number.parseInt(p.trim(), 10));
    if (parts.length < 3 || parts.some((n) => !Number.isFinite(n) || n <= 0)) return null;
    return { width: parts[0], height: parts[1], refreshHz: parts[2] };
  } catch {
    return null;
  }
}

export async function setDisplayMode(
  width: number,
  height: number,
  refreshHz?: number | null
): Promise<boolean> {
  const w = Math.round(width);
  const h = Math.round(height);
  const hz = refreshHz && refreshHz >= 30 && refreshHz <= 540 ? Math.round(refreshHz) : 0;
  if (w < 800 || h < 600) return false;
  try {
    const resp = await runWin32Worker<number>('setDisplayMode', { width: w, height: h, hz }, 8000);
    return resp.ok && Number(resp.data) === 0;
  } catch {
    return false;
  }
}

export async function getHdrEnabled(): Promise<boolean | null> {
  try {
    const resp = await runWin32Worker<number>('getHdr', {}, 6000);
    if (!resp.ok) return null;
    const code = Number(resp.data);
    if (code === 1) return true;
    if (code === 0) return false;
    return null;
  } catch {
    return null;
  }
}

export async function setHdrEnabled(enabled: boolean): Promise<boolean> {
  try {
    const resp = await runWin32Worker<number>('setHdr', { enabled: Boolean(enabled) }, 6000);
    return resp.ok && Number(resp.data) === 0;
  } catch {
    return false;
  }
}
