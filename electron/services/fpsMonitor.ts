import { spawn, type ChildProcess } from 'child_process';
import fs from 'fs';
import path from 'path';
import type { FpsTelemetry } from '../types';

export function computeFpsStats(msBetweenPresents: number[]): {
  fps: number | null;
  low1PercentFps: number | null;
  low01PercentFps: number | null;
  frametimeMs: number | null;
  stutterCount: number;
} {
  const valid = msBetweenPresents.filter((v) => Number.isFinite(v) && v > 0 && v < 1000);
  if (valid.length === 0) {
    return {
      fps: null,
      low1PercentFps: null,
      low01PercentFps: null,
      frametimeMs: null,
      stutterCount: 0
    };
  }

  const avgMs = valid.reduce((a, b) => a + b, 0) / valid.length;
  const sorted = [...valid].sort((a, b) => a - b);
  const p99Idx = Math.min(sorted.length - 1, Math.floor(sorted.length * 0.99));
  const p999Idx = Math.min(sorted.length - 1, Math.floor(sorted.length * 0.999));
  const p99Ms = sorted[p99Idx];
  const p999Ms = sorted[p999Idx];
  const stutterThreshold = Math.max(avgMs * 2, 33.3);
  const stutterCount = valid.reduce((count, v) => count + (v > stutterThreshold ? 1 : 0), 0);

  return {
    fps: Math.round((1000 / avgMs) * 10) / 10,
    low1PercentFps: Math.round((1000 / p99Ms) * 10) / 10,
    low01PercentFps: Math.round((1000 / p999Ms) * 10) / 10,
    frametimeMs: Math.round(avgMs * 10) / 10,
    stutterCount
  };
}

export class FpsMonitor {
  private child: ChildProcess | null = null;
  private customPath: string | null = null;
  private readonly dataDir: string;
  private latest: FpsTelemetry = {
    available: false,
    fps: null,
    low1PercentFps: null,
    low01PercentFps: null,
    frametimeMs: null,
    stutterCount: 0,
    processName: null
  };
  private appIdx = -1;
  private msIdx = -1;
  private buffer: number[] = [];
  private recordingBenchmark = false;
  private benchmarkFrames: number[] = [];
  private lastProcess: string | null = null;
  private flushTimer: NodeJS.Timeout | null = null;

  public startBenchmarkCapture(): void {
    this.benchmarkFrames = [];
    this.recordingBenchmark = true;
  }

  public stopBenchmarkCapture(): number[] {
    this.recordingBenchmark = false;
    const frames = this.benchmarkFrames;
    this.benchmarkFrames = [];
    return frames;
  }

  constructor(dataDir: string) {
    this.dataDir = dataDir;
  }

  public setCustomPath(exePath: string | null): void {
    this.customPath = exePath && exePath.trim() ? exePath.trim() : null;
  }

  public resolveExePath(): string | null {
    if (this.customPath && fs.existsSync(this.customPath)) {
      return this.customPath;
    }
    const localTool = path.join(this.dataDir, 'tools', 'PresentMon.exe');
    if (fs.existsSync(localTool)) return localTool;

    const pathDirs = (process.env.PATH || '').split(path.delimiter);
    for (const dir of pathDirs) {
      const candidate = path.join(dir, 'PresentMon.exe');
      if (dir && fs.existsSync(candidate)) return candidate;
    }
    return null;
  }

  public isAvailable(): boolean {
    return this.resolveExePath() !== null;
  }

  public getLatest(): FpsTelemetry {
    return {
      ...this.latest,
      available: this.isAvailable() && this.child !== null && this.latest.fps !== null
    };
  }

  public start(): boolean {
    if (this.child) return true;
    const exe = this.resolveExePath();
    if (!exe) {
      this.latest = {
        available: false,
        fps: null,
        low1PercentFps: null,
        frametimeMs: null,
        processName: null
      };
      return false;
    }

    try {
      this.appIdx = -1;
      this.msIdx = -1;
      this.buffer = [];
      let leftover = '';

      const proc = spawn(
        exe,
        ['--output_stdout', '--stop_existing_session', '--no_top', '--exclude_dropped'],
        { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] }
      );
      this.child = proc;

      proc.stdout?.on('data', (chunk: Buffer) => {
        const text = leftover + chunk.toString('utf8');
        const lines = text.split(/\r?\n/);
        leftover = lines.pop() || '';

        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (!line) continue;
          const cols = line.split(',');

          if (this.msIdx === -1) {
            this.appIdx = cols.findIndex((c) => /^application$/i.test(c.trim()));
            this.msIdx = cols.findIndex(
              (c) => /^msbetweenpresents$/i.test(c.trim()) || /^msbetweenDisplayChange$/i.test(c.trim())
            );
            continue;
          }

          if (this.msIdx >= 0 && cols.length > this.msIdx) {
            const ms = Number.parseFloat(cols[this.msIdx]);
            if (Number.isFinite(ms) && ms > 0 && ms < 1000) {
              this.buffer.push(ms);
              if (this.recordingBenchmark && this.benchmarkFrames.length < 30_000) {
                this.benchmarkFrames.push(ms);
              }
              if (this.appIdx >= 0 && cols[this.appIdx]) {
                this.lastProcess = cols[this.appIdx].trim();
              }
            }
          }
        }
      });

      let emptyTicks = 0;
      this.flushTimer = setInterval(() => {
        if (this.buffer.length === 0) {
          emptyTicks++;
          if (emptyTicks >= 3 && this.latest.available) {
            this.latest = {
              available: false,
              fps: null,
              low1PercentFps: null,
              low01PercentFps: null,
              frametimeMs: null,
              stutterCount: 0,
              processName: null
            };
          }
          return;
        }
        emptyTicks = 0;
        const stats = computeFpsStats(this.buffer);
        this.buffer = [];
        this.latest = {
          available: stats.fps !== null,
          fps: stats.fps,
          low1PercentFps: stats.low1PercentFps,
          low01PercentFps: stats.low01PercentFps,
          frametimeMs: stats.frametimeMs,
          stutterCount: stats.stutterCount,
          processName: this.lastProcess
        };
      }, 1000);

      proc.on('exit', () => {
        if (this.child === proc) this.stop();
      });
      proc.on('error', () => {
        if (this.child === proc) this.stop();
      });

      return true;
    } catch {
      this.stop();
      return false;
    }
  }

  public stop(): void {
    if (this.flushTimer) {
      clearInterval(this.flushTimer);
      this.flushTimer = null;
    }
    const proc = this.child;
    this.child = null;
    if (proc) {
      try {
        proc.kill();
      } catch {
        // Ignore
      }
    }
    this.buffer = [];
    this.latest = {
      available: false,
      fps: null,
      low1PercentFps: null,
      low01PercentFps: null,
      frametimeMs: null,
      stutterCount: 0,
      processName: null
    };
  }
}

const ALLOWED_PRESENTMON_PREFIX = 'https://github.com/GameTechDev/PresentMon/releases/download/';

export async function downloadOfficialPresentMon(dataDir: string): Promise<{
  ok: boolean;
  path?: string;
  version?: string;
  message: string;
}> {
  try {
    const apiRes = await fetch(
      'https://api.github.com/repos/GameTechDev/PresentMon/releases/latest',
      {
        headers: {
          'User-Agent': 'GameMode-Optimizer/8.0',
          Accept: 'application/vnd.github+json'
        },
        signal: AbortSignal.timeout(15_000)
      }
    );
    if (!apiRes.ok) {
      return { ok: false, message: `GitHub API returned ${apiRes.status}.` };
    }

    const release = (await apiRes.json()) as {
      tag_name?: string;
      assets?: { name?: string; browser_download_url?: string }[];
    };
    const assets = Array.isArray(release.assets) ? release.assets : [];
    const exeAsset = assets.find(
      (a) =>
        a.name &&
        /^PresentMon.*-x64\.exe$/i.test(a.name) &&
        a.browser_download_url?.startsWith(ALLOWED_PRESENTMON_PREFIX)
    );

    if (!exeAsset || !exeAsset.browser_download_url) {
      return { ok: false, message: 'Could not find PresentMon x64 executable in latest release.' };
    }

    const binRes = await fetch(exeAsset.browser_download_url, {
      headers: { 'User-Agent': 'GameMode-Optimizer/8.0' },
      signal: AbortSignal.timeout(60_000)
    });
    if (!binRes.ok) {
      return { ok: false, message: `Download failed (${binRes.status}).` };
    }

    const arrayBuf = await binRes.arrayBuffer();
    if (arrayBuf.byteLength < 100 * 1024) {
      return { ok: false, message: 'Downloaded file was unexpectedly small.' };
    }

    const toolsDir = path.join(dataDir, 'tools');
    fs.mkdirSync(toolsDir, { recursive: true });
    const targetPath = path.join(toolsDir, 'PresentMon.exe');
    const tmpPath = `${targetPath}.tmp`;
    fs.writeFileSync(tmpPath, Buffer.from(arrayBuf));
    fs.renameSync(tmpPath, targetPath);

    return {
      ok: true,
      path: targetPath,
      version: release.tag_name || undefined,
      message: `Installed official Intel PresentMon ${release.tag_name || ''}.`.trim()
    };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Failed to download PresentMon.'
    };
  }
}
