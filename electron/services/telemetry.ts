import { execFile } from 'child_process';
import os from 'os';
import { promisify } from 'util';
import type { FpsTelemetry, GpuInfo, NetworkTelemetry, PowerPlanRef, TelemetrySnapshot } from '../types';
import { NetworkMonitor } from './network';
import { getActivePowerPlan } from './tweaks';

const execFileAsync = promisify(execFile);

interface CpuTimes {
  idle: number;
  total: number;
}

function captureCpuTimes(): CpuTimes {
  const cpus = os.cpus();
  let idle = 0;
  let total = 0;
  for (const cpu of cpus) {
    const { user, nice, sys, idle: cpuIdle, irq } = cpu.times;
    idle += cpuIdle;
    total += user + nice + sys + cpuIdle + irq;
  }
  return { idle, total };
}

export function parseNvidiaSmiCsv(line: string): GpuInfo | null {
  const firstLine = line.trim().split(/\r?\n/)[0];
  if (!firstLine) return null;
  const parts = firstLine.split(',').map((p) => p.trim());
  if (parts.length < 5) return null;

  const parseNum = (val: string | undefined) => {
    if (!val) return null;
    const n = Number.parseFloat(val);
    return Number.isNaN(n) ? null : n;
  };

  const isActive = (val: string | undefined) => Boolean(val && /^active$/i.test(val.trim()));

  return {
    available: true,
    name: parts[0],
    usagePercent: parseNum(parts[1]),
    vramUsedMB: parseNum(parts[2]),
    vramTotalMB: parseNum(parts[3]),
    tempC: parseNum(parts[4]),
    powerDrawW: parts.length >= 6 ? parseNum(parts[5]) : null,
    clockMHz: parts.length >= 7 ? parseNum(parts[6]) : null,
    thermalThrottling: parts.length >= 8 ? isActive(parts[7]) : false,
    powerThrottling: parts.length >= 9 ? isActive(parts[8]) : false
  };
}

export class TelemetryService {
  private prevCpu: CpuTimes = captureCpuTimes();
  private timer: NodeJS.Timeout | null = null;
  private tickCount = 0;
  private nvidiaAvailable: boolean | null = null;
  private nvidiaExtendedSupported: boolean | null = null;
  private fallbackGpuName: string | null = null;
  private cachedPowerPlan: PowerPlanRef | null = null;
  private cachedNetwork: NetworkTelemetry | null = null;
  private networkMonitor = new NetworkMonitor();
  private pingHost = '1.1.1.1';
  private onUpdate: (snapshot: TelemetrySnapshot) => void;
  private getFpsTelemetry?: () => FpsTelemetry | null;
  private isPaused = false;
  private inFlight = false;

  constructor(
    onUpdate: (snapshot: TelemetrySnapshot) => void,
    getFpsTelemetry?: () => FpsTelemetry | null
  ) {
    this.onUpdate = onUpdate;
    this.getFpsTelemetry = getFpsTelemetry;
  }

  public getNetworkMonitor(): NetworkMonitor {
    return this.networkMonitor;
  }

  public setPingHost(host: string): void {
    const clean = host.trim() || '1.1.1.1';
    if (clean !== this.pingHost) {
      this.pingHost = clean;
      this.networkMonitor.reset();
    }
  }

  public start(intervalMs = 1500): void {
    this.stop();
    void this.emitTick(true);
    this.timer = setInterval(() => {
      if (!this.isPaused) {
        void this.emitTick(false);
      }
    }, intervalMs);
  }

  public stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  public setPaused(paused: boolean): void {
    this.isPaused = paused;
    if (!paused) {
      void this.emitTick(true);
    }
  }

  public invalidatePowerPlanCache(): void {
    this.cachedPowerPlan = null;
  }

  public async collect(forceRefresh = false): Promise<TelemetrySnapshot> {
    const nowCpu = captureCpuTimes();
    const totalDelta = nowCpu.total - this.prevCpu.total;
    const idleDelta = nowCpu.idle - this.prevCpu.idle;
    this.prevCpu = nowCpu;

    const cpuUsagePercent =
      totalDelta > 0
        ? Math.min(100, Math.max(0, Math.round(((totalDelta - idleDelta) / totalDelta) * 1000) / 10))
        : 0;

    const cpus = os.cpus();
    const cpuModel = cpus[0]?.model?.trim() || 'Unknown CPU';
    const cpuCores = cpus.length;

    const totalMemBytes = os.totalmem();
    const freeMemBytes = os.freemem();
    const usedMemBytes = totalMemBytes - freeMemBytes;
    const ramTotalMB = Math.round(totalMemBytes / (1024 * 1024));
    const ramUsedMB = Math.round(usedMemBytes / (1024 * 1024));
    const ramPercent = ramTotalMB > 0 ? Math.round((ramUsedMB / ramTotalMB) * 1000) / 10 : 0;

    if (forceRefresh || this.tickCount % 5 === 0 || !this.cachedPowerPlan) {
      this.cachedPowerPlan = await getActivePowerPlan();
    }

    const shouldPing = forceRefresh || this.tickCount % 2 === 0 || !this.cachedNetwork;
    this.tickCount++;

    const [gpu, network] = await Promise.all([
      this.collectGpuInfo(),
      shouldPing ? this.networkMonitor.probe(this.pingHost) : Promise.resolve(this.cachedNetwork)
    ]);
    this.cachedNetwork = network;

    return {
      timestamp: Date.now(),
      cpuUsagePercent,
      cpuModel,
      cpuCores,
      ramUsedMB,
      ramTotalMB,
      ramPercent,
      gpu,
      network,
      fps: this.getFpsTelemetry ? this.getFpsTelemetry() : null,
      activePowerPlan: this.cachedPowerPlan
    };
  }

  private async emitTick(forceRefresh: boolean): Promise<void> {
    if (this.inFlight) return;
    this.inFlight = true;
    try {
      const snapshot = await this.collect(forceRefresh);
      this.onUpdate(snapshot);
    } finally {
      this.inFlight = false;
    }
  }

  private async collectGpuInfo(): Promise<GpuInfo | null> {
    if (this.nvidiaAvailable !== false) {
      const tryExtended = this.nvidiaExtendedSupported !== false;
      const query = tryExtended
        ? '--query-gpu=name,utilization.gpu,memory.used,memory.total,temperature.gpu,power.draw,clocks.gr,clocks_event_reasons.hw_thermal_slowdown,clocks_event_reasons.sw_power_cap'
        : '--query-gpu=name,utilization.gpu,memory.used,memory.total,temperature.gpu';

      try {
        const { stdout } = await execFileAsync(
          'nvidia-smi',
          [query, '--format=csv,noheader,nounits'],
          { windowsHide: true, timeout: 4000 }
        );
        const parsed = parseNvidiaSmiCsv(stdout);
        if (parsed) {
          this.nvidiaAvailable = true;
          if (tryExtended) this.nvidiaExtendedSupported = true;
          return parsed;
        }
      } catch {
        if (tryExtended && this.nvidiaExtendedSupported === null) {
          this.nvidiaExtendedSupported = false;
          return this.collectGpuInfo();
        }
        this.nvidiaAvailable = false;
      }
    }

    if (this.fallbackGpuName === null) {
      try {
        const ps = '(Get-CimInstance Win32_VideoController | Select-Object -First 1 -ExpandProperty Name)';
        const encoded = Buffer.from(ps, 'utf16le').toString('base64');
        const { stdout } = await execFileAsync(
          'powershell.exe',
          ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded],
          { windowsHide: true, timeout: 6000 }
        );
        this.fallbackGpuName = stdout.trim() || 'Integrated / Standard GPU';
      } catch {
        this.fallbackGpuName = 'GPU telemetry unavailable';
      }
    }

    return {
      available: false,
      name: this.fallbackGpuName,
      usagePercent: null,
      vramUsedMB: null,
      vramTotalMB: null,
      tempC: null,
      powerDrawW: null,
      clockMHz: null,
      thermalThrottling: false,
      powerThrottling: false
    };
  }
}
