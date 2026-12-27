import { execFile } from 'child_process';
import { promisify } from 'util';
import type { BatteryHealthInfo } from '../types';

const execFileAsync = promisify(execFile);

export function computeBatteryHealthPercent(
  designMWh: number | null,
  fullMWh: number | null
): number | null {
  if (!designMWh || !fullMWh || designMWh <= 0 || fullMWh <= 0) return null;
  const pct = Math.round((fullMWh / designMWh) * 1000) / 10;
  return Math.min(100, Math.max(1, pct));
}

export async function getBatteryHealth(onAcPower: boolean): Promise<BatteryHealthInfo | null> {
  const script = `
$ErrorActionPreference = 'SilentlyContinue'
$b = Get-CimInstance Win32_Battery | Select-Object -First 1
if (-not $b) {
  Write-Output '{"present":false}'
  exit 0
}
$sd = Get-CimInstance -Namespace root\\wmi -ClassName BatteryStaticData | Select-Object -First 1
$fc = Get-CimInstance -Namespace root\\wmi -ClassName BatteryFullChargedCapacity | Select-Object -First 1
$bs = Get-CimInstance -Namespace root\\wmi -ClassName BatteryStatus | Select-Object -First 1
$obj = [ordered]@{
  present = $true
  chargePercent = if ($null -ne $b.EstimatedChargeRemaining) { [int]$b.EstimatedChargeRemaining } else { $null }
  isCharging = if ($null -ne $bs.Charging) { [bool]$bs.Charging } else { ($b.BatteryStatus -eq 2) }
  discharging = if ($null -ne $bs.Discharging) { [bool]$bs.Discharging } else { ($b.BatteryStatus -eq 1) }
  designCapacityMWh = if ($null -ne $sd.DesignedCapacity) { [int]$sd.DesignedCapacity } else { $null }
  fullChargeCapacityMWh = if ($null -ne $fc.FullChargedCapacity) { [int]$fc.FullChargedCapacity } else { $null }
}
$obj | ConvertTo-Json -Compress
`.trim();

  const encoded = Buffer.from(script, 'utf16le').toString('base64');

  try {
    const { stdout } = await execFileAsync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded],
      { windowsHide: true, timeout: 7000 }
    );
    const line = stdout.trim().split(/\r?\n/).pop();
    if (!line) return null;
    const raw = JSON.parse(line) as {
      present?: boolean;
      chargePercent?: number | null;
      isCharging?: boolean;
      discharging?: boolean;
      designCapacityMWh?: number | null;
      fullChargeCapacityMWh?: number | null;
    };
    if (!raw.present) {
      return {
        present: false,
        chargePercent: null,
        isCharging: false,
        isDischargingOnAc: false,
        designCapacityMWh: null,
        fullChargeCapacityMWh: null,
        healthPercent: null
      };
    }

    const chargePercent = typeof raw.chargePercent === 'number' ? raw.chargePercent : null;
    const designCapacityMWh =
      typeof raw.designCapacityMWh === 'number' && raw.designCapacityMWh > 0
        ? raw.designCapacityMWh
        : null;
    const fullChargeCapacityMWh =
      typeof raw.fullChargeCapacityMWh === 'number' && raw.fullChargeCapacityMWh > 0
        ? raw.fullChargeCapacityMWh
        : null;

    return {
      present: true,
      chargePercent,
      isCharging: Boolean(raw.isCharging),
      isDischargingOnAc: Boolean(
        onAcPower && raw.discharging && chargePercent !== null && chargePercent < 98
      ),
      designCapacityMWh,
      fullChargeCapacityMWh,
      healthPercent: computeBatteryHealthPercent(designCapacityMWh, fullChargeCapacityMWh)
    };
  } catch {
    return null;
  }
}
