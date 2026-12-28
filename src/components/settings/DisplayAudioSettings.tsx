import React from 'react';
import { RefreshCw } from 'lucide-react';
import type { AppSettings, AppState, HdrMode } from '../../../electron/types';
import { ToggleRow } from './shared';

interface DisplayAudioSettingsProps {
  appState: AppState;
  onUpdateSettings: (partial: Partial<AppSettings>) => Promise<void>;
  onSetRefreshRate: (hz: number) => Promise<void>;
  onRefreshHardware: () => Promise<void>;
}

export const DisplayAudioSettings: React.FC<DisplayAudioSettingsProps> = ({
  appState,
  onUpdateSettings,
  onSetRefreshRate,
  onRefreshHardware
}) => {
  const { settings } = appState;

  return (
    <div className="space-y-4">
      <div className="card p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div className="text-[13px] font-semibold text-[var(--text-primary)]">Display refresh rate</div>
          <button
            onClick={() => void onRefreshHardware()}
            className="btn-subtle inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[11px] cursor-pointer"
          >
            <RefreshCw className="h-3 w-3" /> Refresh
          </button>
        </div>
        {appState.supportedRefreshRates.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {appState.supportedRefreshRates.map((hz) => {
              const isCurrent = appState.healthAudit?.displayRefreshHz === hz;
              return (
                <button
                  key={hz}
                  onClick={() => void onSetRefreshRate(hz)}
                  className={`rounded-lg px-3.5 py-2 text-xs font-mono cursor-pointer transition ${
                    isCurrent
                      ? 'bg-[var(--accent-soft)] border border-[var(--accent-border)] text-[var(--accent)] font-semibold'
                      : 'btn-subtle'
                  }`}
                >
                  {hz} Hz
                </button>
              );
            })}
          </div>
        )}
      </div>

      <div className="card p-5 space-y-2">
        <label className="text-[13px] font-semibold text-[var(--text-primary)]">Gaming audio output</label>
        <p className="text-xs text-[var(--text-muted)]">Automatically switched when Gaming Mode engages and restored afterwards.</p>
        <select
          value={settings.gamingAudioDeviceId || ''}
          onChange={(e) => void onUpdateSettings({ gamingAudioDeviceId: e.target.value || null })}
          className="input-control w-full px-3 py-2 text-xs mt-1"
        >
          <option value="">Keep current Windows default</option>
          {appState.audioDevices.map((dev) => (
            <option key={dev.id} value={dev.id}>
              {dev.name} {dev.isDefault ? '(Default)' : ''}
            </option>
          ))}
        </select>
      </div>

      <div className="card overflow-hidden">
        <ToggleRow title="Auto-switch to max refresh rate" description="Switches to highest supported Hz when Gaming Mode engages on AC." checked={settings.autoRefreshRateEnabled} onChange={(val) => void onUpdateSettings({ autoRefreshRateEnabled: val })} />
        <ToggleRow title="Drop to 60 Hz on battery" description="Lowers display refresh rate when unplugged for longer battery life." checked={settings.autoLowerHzOnBattery} onChange={(val) => void onUpdateSettings({ autoLowerHzOnBattery: val })} />
      </div>

      <div className="card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-[13px] font-semibold text-[var(--text-primary)]">Resolution & HDR</div>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              Switch display resolution or toggle Windows HDR. Per-game overrides revert automatically when Gaming Mode ends.
            </p>
          </div>
          {appState.hdrEnabled !== null && (
            <button
              onClick={() => void window.gameModeApi.setHdrEnabled(!appState.hdrEnabled)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer transition ${
                appState.hdrEnabled
                  ? 'bg-[var(--accent-soft)] border border-[var(--accent-border)] text-[var(--accent)]'
                  : 'btn-subtle'
              }`}
            >
              HDR: {appState.hdrEnabled ? 'On' : 'Off'}
            </button>
          )}
        </div>

        {appState.supportedDisplayModes.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {appState.supportedDisplayModes.slice(0, 8).map((mode) => (
              <button
                key={`${mode.width}x${mode.height}`}
                onClick={() =>
                  void window.gameModeApi.setDisplayMode(mode.width, mode.height, mode.maxHz)
                }
                className="btn-subtle rounded-lg px-3 py-1.5 text-xs font-mono cursor-pointer"
              >
                {mode.width}×{mode.height} · {mode.maxHz}Hz
              </button>
            ))}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[var(--border-hairline)] text-xs">
          <span className="text-[var(--text-secondary)]">HDR behavior on Gaming Mode engage</span>
          <select
            value={settings.hdrModeOnEngage}
            onChange={(e) => void onUpdateSettings({ hdrModeOnEngage: e.target.value as HdrMode })}
            className="input-control px-3 py-1.5 text-xs"
          >
            <option value="keep">Keep Windows default</option>
            <option value="on">Force HDR On</option>
            <option value="off">Force HDR Off</option>
          </select>
        </div>
      </div>
    </div>
  );
};
