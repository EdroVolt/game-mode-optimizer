import { execFile, spawn, type ChildProcess } from 'child_process';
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
    source: 'nvidia-smi',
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

export function parseWindowsGpuPerfJson(stdout: string, fallbackName: string): GpuInfo | null {
  const trimmed = stdout.trim();
  if (!trimmed) return null;
  try {
    const parsed = JSON.parse(trimmed) as {
      name?: string;
      vramTotalMB?: number | null;
      usagePercent?: number | null;
      vramUsedMB?: number | null;
    };
    const rawUsage = typeof parsed.usagePercent === 'number' && Number.isFinite(parsed.usagePercent)
      ? parsed.usagePercent
      : null;
    const rawUsed = typeof parsed.vramUsedMB === 'number' && Number.isFinite(parsed.vramUsedMB) && parsed.vramUsedMB >= 0
      ? parsed.vramUsedMB
      : null;
    const rawTotal = typeof parsed.vramTotalMB === 'number' && Number.isFinite(parsed.vramTotalMB) && parsed.vramTotalMB > 0
      ? parsed.vramTotalMB
      : null;

    if (rawUsage === null && rawUsed === null) return null;

    return {
      available: true,
      name: (typeof parsed.name === 'string' && parsed.name.trim()) || fallbackName,
      source: 'windows-perf',
      usagePercent: rawUsage !== null ? Math.min(100, Math.max(0, Math.round(rawUsage * 10) / 10)) : null,
      vramUsedMB: rawUsed !== null ? Math.round(rawUsed) : null,
      vramTotalMB: rawTotal !== null ? Math.round(rawTotal) : null,
      tempC: null,
      powerDrawW: null,
      clockMHz: null,
      thermalThrottling: false,
      powerThrottling: false
    };
  } catch {
    return null;
  }
}

export function parseCpuTempCelsius(stdout: string): number | null {
  const trimmed = stdout.trim();
  if (!trimmed) return null;
  let celsius: number | null = null;
  try {
    const parsed = JSON.parse(trimmed) as number | { celsius?: number | null; kelvinTenths?: number | null; kelvin?: number | null };
    if (typeof parsed === 'number' && Number.isFinite(parsed)) {
      celsius = parsed > 2000 ? parsed / 10 - 273.15 : parsed > 200 ? parsed - 273.15 : parsed;
    } else if (parsed && typeof parsed === 'object') {
      if (typeof parsed.celsius === 'number' && Number.isFinite(parsed.celsius)) {
        celsius = parsed.celsius;
      } else if (typeof parsed.kelvinTenths === 'number' && Number.isFinite(parsed.kelvinTenths)) {
        celsius = parsed.kelvinTenths / 10 - 273.15;
      } else if (typeof parsed.kelvin === 'number' && Number.isFinite(parsed.kelvin)) {
        celsius = parsed.kelvin - 273.15;
      }
    }
  } catch {
    const num = Number.parseFloat(trimmed);
    if (Number.isFinite(num)) {
      celsius = num > 2000 ? num / 10 - 273.15 : num > 200 ? num - 273.15 : num;
    }
  }

  if (celsius === null || !Number.isFinite(celsius) || celsius < 20 || celsius > 115) {
    return null;
  }
  return Math.round(celsius * 10) / 10;
}

export class TelemetryService {
  private prevCpu: CpuTimes = captureCpuTimes();
  private timer: NodeJS.Timeout | null = null;
  private tickCount = 0;
  private nvidiaAvailable: boolean | null = null;
  private nvidiaRetryAfterMs = 0;
  private nvidiaExtendedSupported: boolean | null = null;
  private nvidiaStream: ChildProcess | null = null;
  private nvidiaStreamBuffer = '';
  private nvidiaStreamReceivedLine = false;
  private latestNvidiaGpu: GpuInfo | null = null;
  private latestNvidiaAtMs = 0;
  private winGpuAdapterMeta: { name: string; vramTotalMB: number | null } | null = null;
  private winGpuPerfFailures = 0;
  private winGpuPerfRetryAfterMs = 0;
  private cachedWinGpu: GpuInfo | null = null;
  private cachedCpuTempC: number | null = null;
  private cpuTempFailures = 0;
  private cpuTempRetryAfterMs = 0;
  private cachedPowerPlan: PowerPlanRef | null = null;
  private cachedNetwork: NetworkTelemetry | null = null;
  private networkMonitor = new NetworkMonitor();
  private pingHost = '1.1.1.1';
  private onUpdate: (snapshot: TelemetrySnapshot) => void;
  private getFpsTelemetry?: () => FpsTelemetry | null;
  private isPaused = false;
  private lowOverheadMode = false;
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
    this.startNvidiaStream();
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
    this.stopNvidiaStream();
  }

  public setPaused(paused: boolean): void {
    this.isPaused = paused;
    if (paused) {
      this.stopNvidiaStream();
    } else {
      this.startNvidiaStream();
      void this.emitTick(true);
    }
  }

  private startNvidiaStream(): void {
    if (this.nvidiaStream || this.nvidiaAvailable === false) return;
    if (Date.now() < this.nvidiaRetryAfterMs) return;

    const tryExtended = this.nvidiaExtendedSupported !== false;
    const query = tryExtended
      ? '--query-gpu=name,utilization.gpu,memory.used,memory.total,temperature.gpu,power.draw,clocks.gr,clocks_event_reasons.hw_thermal_slowdown,clocks_event_reasons.sw_power_cap'
      : '--query-gpu=name,utilization.gpu,memory.used,memory.total,temperature.gpu';

    this.nvidiaStreamReceivedLine = false;
    this.nvidiaStreamBuffer = '';

    try {
      const proc = spawn(
        'nvidia-smi',
        [query, '--format=csv,noheader,nounits', '-lms', '1500'],
        { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] }
      );
      this.nvidiaStream = proc;

      proc.stdout?.on('data', (chunk: Buffer) => {
        this.nvidiaStreamBuffer += chunk.toString('utf8');
        const lines = this.nvidiaStreamBuffer.split(/\r?\n/);
        this.nvidiaStreamBuffer = lines.pop() || '';
        for (const rawLine of lines) {
          const parsed = parseNvidiaSmiCsv(rawLine);
          if (parsed) {
            this.nvidiaAvailable = true;
            if (tryExtended) this.nvidiaExtendedSupported = true;
            this.nvidiaStreamReceivedLine = true;
            this.latestNvidiaGpu = parsed;
            this.latestNvidiaAtMs = Date.now();
          }
        }
      });

      proc.on('error', (err: NodeJS.ErrnoException) => {
        if (this.nvidiaStream === proc) {
          this.nvidiaStream = null;
        }
        if (err?.code === 'ENOENT') {
          this.nvidiaAvailable = false;
        } else {
          this.nvidiaRetryAfterMs = Date.now() + 60_000;
        }
      });

      proc.on('exit', () => {
        if (this.nvidiaStream !== proc) return;
        this.nvidiaStream = null;
        if (!this.nvidiaStreamReceivedLine && tryExtended && this.nvidiaExtendedSupported === null) {
          this.nvidiaExtendedSupported = false;
          if (!this.isPaused) this.startNvidiaStream();
          return;
        }
        if (this.nvidiaAvailable !== false) {
          this.nvidiaRetryAfterMs = Date.now() + 60_000;
        }
      });
    } catch {
      this.nvidiaStream = null;
      this.nvidiaRetryAfterMs = Date.now() + 60_000;
    }
  }

  private stopNvidiaStream(): void {
    const proc = this.nvidiaStream;
    this.nvidiaStream = null;
    this.nvidiaStreamBuffer = '';
    if (proc) {
      try {
        proc.kill();
      } catch {
        // Ignore
      }
    }
  }

  public setLowOverheadMode(enabled: boolean): void {
    this.lowOverheadMode = enabled;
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

    const powerPlanInterval = this.lowOverheadMode ? 20 : 10;
    if (forceRefresh || this.tickCount % powerPlanInterval === 0 || !this.cachedPowerPlan) {
      this.cachedPowerPlan = await getActivePowerPlan();
    }

    const shouldPing = forceRefresh || this.tickCount % 2 === 0 || !this.cachedNetwork;
    const shouldCheckCpuTemp =
      forceRefresh || (!this.lowOverheadMode && this.tickCount % 8 === 1);
    this.tickCount++;

    const [gpu, network, cpuTempC] = await Promise.all([
      this.collectGpuInfo(forceRefresh),
      shouldPing ? this.networkMonitor.probe(this.pingHost) : Promise.resolve(this.cachedNetwork),
      shouldCheckCpuTemp ? this.collectCpuTempC(forceRefresh) : Promise.resolve(this.cachedCpuTempC)
    ]);
    this.cachedNetwork = network;

    return {
      timestamp: Date.now(),
      cpuUsagePercent,
      cpuModel,
      cpuCores,
      cpuTempC,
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

  private async collectCpuTempC(forceRefresh = false): Promise<number | null> {
    if (!forceRefresh && this.cpuTempFailures >= 2 && Date.now() < this.cpuTempRetryAfterMs) {
      return this.cachedCpuTempC;
    }
    try {
      const ps = [
        '$val = $null;',
        'foreach ($ns in @("root/LibreHardwareMonitor", "root/OpenHardwareMonitor")) {',
        '  if ($val) { break }',
        '  $sensors = Get-CimInstance -Namespace $ns -ClassName Sensor -Filter "SensorType=\'Temperature\'" -ErrorAction SilentlyContinue;',
        '  if ($sensors) {',
        '    $cpuS = $sensors | Where-Object { $_.Name -match "CPU Package|Tctl|Tdie|Core Average" } | Select-Object -First 1;',
        '    if ($cpuS -and $cpuS.Value -gt 0) { $val = @{ celsius = [double]$cpuS.Value } }',
        '  }',
        '}',
        'if (-not $val) { $tz = Get-CimInstance -ClassName Win32_PerfFormattedData_Counters_ThermalZoneInformation -ErrorAction SilentlyContinue; if ($tz) { $m = ($tz | Measure-Object -Property Temperature -Maximum).Maximum; if ($m -gt 200) { $val = @{ kelvin = [double]$m } } } }',
        'if (-not $val) { $acpi = Get-CimInstance -Namespace root/wmi -ClassName MSAcpi_ThermalZoneTemperature -ErrorAction SilentlyContinue; if ($acpi) { $m = ($acpi | Measure-Object -Property CurrentTemperature -Maximum).Maximum; if ($m -gt 2000) { $val = @{ kelvinTenths = [double]$m } } } }',
        'if ($val) { $val | ConvertTo-Json -Compress }'
      ].join(' ');
      const encoded = Buffer.from(ps, 'utf16le').toString('base64');
      const { stdout } = await execFileAsync(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded],
        { windowsHide: true, timeout: 4500 }
      );
      const parsed = parseCpuTempCelsius(stdout);
      if (parsed !== null) {
        this.cpuTempFailures = 0;
        this.cpuTempRetryAfterMs = 0;
        this.cachedCpuTempC = parsed;
        return parsed;
      }
      this.cpuTempFailures++;
      if (this.cpuTempFailures >= 2) this.cpuTempRetryAfterMs = Date.now() + 60_000;
      return this.cachedCpuTempC;
    } catch {
      this.cpuTempFailures++;
      if (this.cpuTempFailures >= 2) this.cpuTempRetryAfterMs = Date.now() + 60_000;
      return this.cachedCpuTempC;
    }
  }

  private async collectGpuInfo(forceRefresh = false): Promise<GpuInfo | null> {
    if (
      !forceRefresh &&
      this.latestNvidiaGpu &&
      Date.now() - this.latestNvidiaAtMs < 5000
    ) {
      return this.latestNvidiaGpu;
    }

    const canTryNvidia =
      this.nvidiaAvailable !== false &&
      (forceRefresh || Date.now() >= this.nvidiaRetryAfterMs);

    if (canTryNvidia && !this.nvidiaStream && !this.isPaused) {
      this.startNvidiaStream();
    }

    if (canTryNvidia && (forceRefresh || !this.latestNvidiaGpu)) {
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
          this.nvidiaRetryAfterMs = 0;
          if (tryExtended) this.nvidiaExtendedSupported = true;
          return parsed;
        }
      } catch (err) {
        const code = (err as NodeJS.ErrnoException | undefined)?.code;
        if (code === 'ENOENT') {
          this.nvidiaAvailable = false;
        } else if (tryExtended && this.nvidiaExtendedSupported === null) {
          this.nvidiaExtendedSupported = false;
          return this.collectGpuInfo(forceRefresh);
        } else {
          // Transient timeout or driver reset: back off 60s instead of permanently disabling
          this.nvidiaRetryAfterMs = Date.now() + 60_000;
        }
      }
    }

    if (this.winGpuAdapterMeta === null) {
      try {
        const ps = [
          '$adapters = @(Get-CimInstance Win32_VideoController -ErrorAction SilentlyContinue);',
          '$real = @($adapters | Where-Object { $_.Name -and $_.Name -notmatch "Microsoft Basic" });',
          '$list = if ($real.Count -gt 0) { $real } else { $adapters };',
          '$best = $list | Sort-Object { [int64]($_.AdapterRAM) } -Descending | Select-Object -First 1;',
          'if ($best) { @{ name = [string]$best.Name; vramTotalMB = if ($best.AdapterRAM -gt 0) { [math]::Round([double]$best.AdapterRAM / 1MB) } else { $null } } | ConvertTo-Json -Compress }'
        ].join(' ');
        const encoded = Buffer.from(ps, 'utf16le').toString('base64');
        const { stdout } = await execFileAsync(
          'powershell.exe',
          ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded],
          { windowsHide: true, timeout: 6000 }
        );
        const trimmed = stdout.trim();
        if (trimmed) {
          const parsed = JSON.parse(trimmed) as { name?: string; vramTotalMB?: number | null };
          this.winGpuAdapterMeta = {
            name: parsed.name?.trim() || 'Integrated / Standard GPU',
            vramTotalMB:
              typeof parsed.vramTotalMB === 'number' && parsed.vramTotalMB > 0
                ? Math.round(parsed.vramTotalMB)
                : null
          };
        } else {
          this.winGpuAdapterMeta = { name: 'Integrated / Standard GPU', vramTotalMB: null };
        }
      } catch {
        this.winGpuAdapterMeta = { name: 'GPU telemetry unavailable', vramTotalMB: null };
      }
    }

    if (
      (forceRefresh || this.winGpuPerfFailures < 2 || Date.now() >= this.winGpuPerfRetryAfterMs) &&
      (forceRefresh || this.tickCount % 4 === 1 || !this.cachedWinGpu)
    ) {
      try {
        const ps = [
          '$uSamples = (Get-Counter "\\GPU Engine(*engtype_3D)\\Utilization Percentage" -ErrorAction SilentlyContinue).CounterSamples;',
          '$usage = if ($uSamples) { [math]::Min(100, [math]::Round((($uSamples | Measure-Object -Property CookedValue -Sum).Sum), 1)) } else { $null };',
          '$mSamples = (Get-Counter "\\GPU Adapter Memory(*)\\Dedicated Usage" -ErrorAction SilentlyContinue).CounterSamples;',
          '$vramUsed = if ($mSamples) { [math]::Round((($mSamples | Measure-Object -Property CookedValue -Sum).Sum) / 1MB) } else { $null };',
          '@{ usagePercent = $usage; vramUsedMB = $vramUsed } | ConvertTo-Json -Compress'
        ].join(' ');
        const encoded = Buffer.from(ps, 'utf16le').toString('base64');
        const { stdout } = await execFileAsync(
          'powershell.exe',
          ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded],
          { windowsHide: true, timeout: 6000 }
        );
        const rawObj = JSON.parse(stdout.trim()) as {
          usagePercent?: number | null;
          vramUsedMB?: number | null;
        };
        const merged = JSON.stringify({
          name: this.winGpuAdapterMeta.name,
          vramTotalMB: this.winGpuAdapterMeta.vramTotalMB,
          usagePercent: rawObj.usagePercent ?? null,
          vramUsedMB: rawObj.vramUsedMB ?? null
        });
        const parsed = parseWindowsGpuPerfJson(merged, this.winGpuAdapterMeta.name);
        if (parsed) {
          this.winGpuPerfFailures = 0;
          this.winGpuPerfRetryAfterMs = 0;
          this.cachedWinGpu = parsed;
          return parsed;
        }
        this.winGpuPerfFailures++;
        if (this.winGpuPerfFailures >= 2) this.winGpuPerfRetryAfterMs = Date.now() + 60_000;
      } catch {
        this.winGpuPerfFailures++;
        if (this.winGpuPerfFailures >= 2) this.winGpuPerfRetryAfterMs = Date.now() + 60_000;
      }
    }

    if (this.cachedWinGpu) return this.cachedWinGpu;

    return {
      available: false,
      name: this.winGpuAdapterMeta.name,
      source: 'unavailable',
      usagePercent: null,
      vramUsedMB: null,
      vramTotalMB: this.winGpuAdapterMeta.vramTotalMB,
      tempC: null,
      powerDrawW: null,
      clockMHz: null,
      thermalThrottling: false,
      powerThrottling: false
    };
  }
}
