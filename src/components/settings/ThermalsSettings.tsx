import React from 'react';
import type { AppSettings, AppState, CpuBoostMode } from '../../../electron/types';
import { ToggleRow } from './shared';

interface ThermalsSettingsProps {
  appState: AppState;
  onUpdateSettings: (partial: Partial<AppSettings>) => Promise<void>;
  onSetPowerPlan: (guid: string) => Promise<void>;
}

export const ThermalsSettings: React.FC<ThermalsSettingsProps> = ({
  appState,
  onUpdateSettings,
  onSetPowerPlan
}) => {
  const { settings } = appState;
  const gpuLimits = appState.gpuPowerLimits;

  return (
    <div className="space-y-4">
      <div className="card p-5 space-y-4">
        <div className="text-[13px] font-semibold text-[var(--text-primary)]">Gaming Mode power plan</div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {(
            [
              { id: 'high', title: 'High Performance', desc: 'Recommended for most gaming laptops.' },
              { id: 'ultimate', title: 'Ultimate Performance', desc: 'Zero ramp delay (auto-creates if hidden).' }
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              onClick={() => void onUpdateSettings({ targetPowerPlan: opt.id })}
              className={`text-left rounded-lg border p-3.5 transition cursor-pointer ${
                settings.targetPowerPlan === opt.id
                  ? 'bg-[var(--accent-soft)] border-[var(--accent-border)]'
                  : 'bg-[var(--bg-canvas)] border-[var(--border-hairline)] hover:border-[var(--border-strong)]'
              }`}
            >
              <div className="text-[13px] font-medium text-[var(--text-primary)]">{opt.title}</div>
              <p className="mt-0.5 text-xs text-[var(--text-muted)]">{opt.desc}</p>
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-1.5 pt-1">
          {appState.powerPlans.map((plan) => (
            <button
              key={plan.guid}
              onClick={() => void onSetPowerPlan(plan.guid)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium cursor-pointer transition ${
                plan.isActive
                  ? 'bg-[var(--accent-soft)] border border-[var(--accent-border)] text-[var(--accent)]'
                  : 'btn-subtle'
              }`}
            >
              {plan.name}
            </button>
          ))}
        </div>
      </div>

      <div className="card p-5 grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="space-y-1.5">
          <label className="text-xs font-medium text-[var(--text-secondary)]">CPU Boost Mode</label>
          <select
            value={settings.cpuBoostMode}
            onChange={(e) => void onUpdateSettings({ cpuBoostMode: e.target.value as CpuBoostMode })}
            className="input-control w-full px-3 py-2 text-xs"
          >
            <option value="default">Leave Unchanged</option>
            <option value="efficient_aggressive">Efficient Aggressive</option>
            <option value="aggressive">Aggressive</option>
            <option value="disabled">Disabled (Coolest)</option>
          </select>
        </div>
        <div className="space-y-1.5">
          <label className="text-xs font-medium text-[var(--text-secondary)]">Max Processor State</label>
          <select
            value={settings.maxProcessorState}
            onChange={(e) => void onUpdateSettings({ maxProcessorState: Number(e.target.value) })}
            className="input-control w-full px-3 py-2 text-xs"
          >
            <option value={100}>100% (Full Turbo)</option>
            <option value={99}>99% (Thermal Cap)</option>
            <option value={95}>95% (Ultra Quiet)</option>
          </select>
        </div>
        <div className="space-y-1.5">
          <label className="text-xs font-medium text-[var(--text-secondary)]">
            GPU Alert Threshold · <span className="font-mono text-[var(--text-primary)]">{settings.thermalAlertTempC}°C</span>
          </label>
          <input
            type="range"
            min={70}
            max={95}
            value={settings.thermalAlertTempC}
            onChange={(e) => void onUpdateSettings({ thermalAlertTempC: Number(e.target.value) })}
            className="w-full mt-2"
            style={{ accentColor: 'var(--accent)' }}
          />
        </div>
      </div>

      {gpuLimits && gpuLimits.minW !== null && gpuLimits.maxW !== null && (
        <div className="card p-5 space-y-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-[var(--text-primary)]">NVIDIA GPU power limit cap</span>
            <span className="font-mono text-[var(--text-secondary)]">
              {settings.gpuPowerLimitW !== null ? `${settings.gpuPowerLimitW} W` : 'Driver default'}
              {gpuLimits.defaultW !== null ? ` (${gpuLimits.defaultW}W)` : ''}
            </span>
          </div>
          <div className="flex items-center gap-3">
            <input
              type="range"
              min={Math.round(gpuLimits.minW)}
              max={Math.round(gpuLimits.maxW)}
              value={settings.gpuPowerLimitW ?? Math.round(gpuLimits.defaultW ?? gpuLimits.maxW)}
              onChange={(e) => void onUpdateSettings({ gpuPowerLimitW: Number(e.target.value) })}
              className="flex-1"
              style={{ accentColor: 'var(--accent)' }}
            />
            <button
              onClick={() => void onUpdateSettings({ gpuPowerLimitW: null })}
              className="btn-subtle rounded-md px-2.5 py-1 text-[11px] cursor-pointer"
            >
              Reset
            </button>
          </div>
        </div>
      )}

      <div className="card overflow-hidden">
        <ToggleRow title="Active cooling policy" description="Sets Windows cooling to fan-first (SYSCOOLPOL = Active) while plugged in." checked={settings.activeCoolingPolicyOnEngage} onChange={(val) => void onUpdateSettings({ activeCoolingPolicyOnEngage: val })} />
        <ToggleRow title="Disable Xbox Game Bar DVR" description="Turns off background capture (AppCaptureEnabled) to save GPU encoder cycles." checked={settings.disableGameDvrOnEngage} onChange={(val) => void onUpdateSettings({ disableGameDvrOnEngage: val })} />
        <ToggleRow title="Protect battery when unplugged" description="Skips High/Ultimate power plans, CPU boost, GPU cap, and Wi-Fi max power on battery." checked={settings.preventHighPerfOnBattery} onChange={(val) => void onUpdateSettings({ preventHighPerfOnBattery: val })} />
        <ToggleRow title="Auto thermal step-down" description="Steps CPU max state down to 99% if sustained GPU thermal throttling lasts ~30s during Gaming Mode." checked={settings.autoThermalStepDown} onChange={(val) => void onUpdateSettings({ autoThermalStepDown: val })} />
        <ToggleRow title="Auto-restore when unplugged" description="Automatically restores Gaming Mode settings if AC power is disconnected mid-session." checked={settings.autoRestoreOnBatteryUnplug} onChange={(val) => void onUpdateSettings({ autoRestoreOnBatteryUnplug: val })} />
      </div>
    </div>
  );
};
