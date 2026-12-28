import React, { useState } from 'react';
import { Trash2 } from 'lucide-react';
import type {
  AppSettings,
  AppState,
  CustomProfile,
  GamePriority,
  TimerResolutionMs
} from '../../../electron/types';
import { ToggleRow } from './shared';

interface PerformanceSettingsProps {
  appState: AppState;
  onUpdateSettings: (partial: Partial<AppSettings>) => Promise<void>;
  showNotice: (msg: string) => void;
}

export const PerformanceSettings: React.FC<PerformanceSettingsProps> = ({
  appState,
  onUpdateSettings,
  showNotice
}) => {
  const { settings } = appState;
  const [newProfileName, setNewProfileName] = useState('');

  const handleCreateCustomProfile = async () => {
    const clean = newProfileName.trim();
    if (!clean) return;
    const profile: CustomProfile = {
      id: `cp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: clean,
      targetPowerPlan: settings.targetPowerPlan,
      timerResolutionMs: settings.timerResolutionMs,
      gamePriority: settings.gamePriority,
      cpuBoostMode: settings.cpuBoostMode,
      maxProcessorState: settings.maxProcessorState,
      gpuPowerLimitW: settings.gpuPowerLimitW,
      refreshRateHz: appState.healthAudit?.displayRefreshHz ?? null,
      hdrMode: settings.hdrModeOnEngage,
      autoShowOverlay: false
    };
    await onUpdateSettings({ customProfiles: [...settings.customProfiles, profile] });
    setNewProfileName('');
    showNotice(`Saved custom profile "${clean}".`);
  };

  const handleDeleteCustomProfile = async (id: string) => {
    await onUpdateSettings({
      customProfiles: settings.customProfiles.filter((p) => p.id !== id),
      activeCustomProfileId: settings.activeCustomProfileId === id ? null : settings.activeCustomProfileId
    });
    showNotice('Deleted custom profile.');
  };

  return (
    <div className="space-y-4">
      <div className="card p-5 grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="space-y-1.5">
          <label className="text-xs font-medium text-[var(--text-secondary)]">Timer Resolution</label>
          <select
            value={settings.timerResolutionMs}
            onChange={(e) => void onUpdateSettings({ timerResolutionMs: Number(e.target.value) as TimerResolutionMs })}
            className="input-control w-full px-3 py-2 text-xs"
          >
            <option value={0}>Off (Windows default)</option>
            <option value={1}>1.0 ms (Balanced)</option>
            <option value={0.5}>0.5 ms (Lowest jitter)</option>
          </select>
        </div>
        <div className="space-y-1.5">
          <label className="text-xs font-medium text-[var(--text-secondary)]">Game Process Priority</label>
          <select
            value={settings.gamePriority}
            onChange={(e) => void onUpdateSettings({ gamePriority: e.target.value as GamePriority })}
            className="input-control w-full px-3 py-2 text-xs"
          >
            <option value="Normal">Normal</option>
            <option value="AboveNormal">Above Normal</option>
            <option value="High">High (Recommended)</option>
          </select>
        </div>
        <div className="space-y-1.5">
          <label className="text-xs font-medium text-[var(--text-secondary)]">ISLC Free RAM Threshold</label>
          <select
            value={settings.standbyFreeRamThresholdMB}
            onChange={(e) => void onUpdateSettings({ standbyFreeRamThresholdMB: Number(e.target.value) })}
            className="input-control w-full px-3 py-2 text-xs"
          >
            <option value={2048}>Below 2 GB free</option>
            <option value={4096}>Below 4 GB free</option>
            <option value={6144}>Below 6 GB free</option>
            <option value={8192}>Below 8 GB free</option>
          </select>
        </div>
      </div>

      <div className="card p-5 space-y-3">
        <div className="text-xs font-medium text-[var(--text-secondary)]">Ping monitor target</div>
        <div className="flex flex-wrap gap-2">
          <input
            type="text"
            value={settings.pingHost}
            onChange={(e) => void onUpdateSettings({ pingHost: e.target.value })}
            className="input-control flex-1 min-w-[180px] px-3 py-2 text-xs font-mono"
          />
          {['1.1.1.1', '8.8.8.8', '9.9.9.9'].map((ip) => (
            <button
              key={ip}
              onClick={() => void onUpdateSettings({ pingHost: ip })}
              className={`rounded-lg px-3 py-2 text-xs font-mono cursor-pointer transition ${
                settings.pingHost === ip
                  ? 'bg-[var(--accent-soft)] border border-[var(--accent-border)] text-[var(--accent)]'
                  : 'btn-subtle'
              }`}
            >
              {ip}
            </button>
          ))}
        </div>
      </div>

      <div className="card overflow-hidden">
        <ToggleRow title="Auto-clean Standby List (ISLC)" description="Purges inactive RAM cache if free memory drops below threshold during a session (Admin)." checked={settings.standbyAutoCleanEnabled} onChange={(val) => void onUpdateSettings({ standbyAutoCleanEnabled: val })} />
        <ToggleRow title="Wi-Fi maximum performance" description="Prevents wireless adapter micro-sleeping lag spikes during gameplay." checked={settings.wifiMaxPerfOnEngage} onChange={(val) => void onUpdateSettings({ wifiMaxPerfOnEngage: val })} />
        <ToggleRow title="Hybrid CPU core affinity" description="Pins active game to P-cores and moves background apps to upper cores." checked={settings.cpuAffinityEnabled} onChange={(val) => void onUpdateSettings({ cpuAffinityEnabled: val })} />
        <ToggleRow title="Windows Game Mode" description="Enables GameBar priority flags during sessions and restores afterwards." checked={settings.enableWindowsGameMode} onChange={(val) => void onUpdateSettings({ enableWindowsGameMode: val })} />
        <ToggleRow title="Disable window transparency" description="Reduces DWM compositor overhead while gaming." checked={settings.disableTransparency} onChange={(val) => void onUpdateSettings({ disableTransparency: val })} />
        <ToggleRow title="Flush DNS cache" description="Clears stale DNS records when engaging Gaming Mode." checked={settings.flushDns} onChange={(val) => void onUpdateSettings({ flushDns: val })} />
        <ToggleRow title="Trim background RAM" description="Releases idle working-set memory while excluding watched games." checked={settings.trimRamOnEngage} onChange={(val) => void onUpdateSettings({ trimRamOnEngage: val })} />
        <ToggleRow title="Manage target background apps" description={`Applies "${settings.backgroundAppAction}" to ${settings.killTargets.length} selected apps.`} checked={settings.closeTargetAppsOnEngage} onChange={(val) => void onUpdateSettings({ closeTargetAppsOnEngage: val })} />
        <ToggleRow title="Mute toast notifications" description="Silences Windows pop-up notifications during sessions." checked={settings.muteNotificationsOnEngage} onChange={(val) => void onUpdateSettings({ muteNotificationsOnEngage: val })} />
      </div>

      <div className="card p-5 space-y-3">
        <div>
          <div className="text-[13px] font-semibold text-[var(--text-primary)]">Custom profiles</div>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">
            Snapshot your current Performance & Thermals settings as a reusable named profile (switchable from the system tray and per-game overrides).
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <input
            type="text"
            value={newProfileName}
            onChange={(e) => setNewProfileName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void handleCreateCustomProfile();
            }}
            placeholder="Profile name (e.g. Silent Night, LAN Tournament)"
            className="input-control flex-1 min-w-[200px] px-3 py-2 text-xs"
          />
          <button
            onClick={() => void handleCreateCustomProfile()}
            className="btn-accent rounded-lg px-3.5 py-2 text-xs cursor-pointer"
          >
            Save current as profile
          </button>
        </div>
        {settings.customProfiles.length > 0 && (
          <div className="divide-y divide-[var(--border-hairline)] border-t border-[var(--border-hairline)] pt-1">
            {settings.customProfiles.map((cp) => {
              const isActive = settings.activeCustomProfileId === cp.id;
              return (
                <div key={cp.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div>
                    <div className="font-medium text-[var(--text-primary)]">{cp.name}</div>
                    <div className="text-[11px] font-mono text-[var(--text-muted)]">
                      {cp.targetPowerPlan} · {cp.timerResolutionMs}ms · {cp.gamePriority} · {cp.maxProcessorState}% CPU
                      {cp.gpuPowerLimitW != null ? ` · ${cp.gpuPowerLimitW}W` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() =>
                        void onUpdateSettings({ activeCustomProfileId: isActive ? null : cp.id })
                      }
                      className={`rounded-md px-2.5 py-1 text-[11px] font-medium cursor-pointer transition ${
                        isActive
                          ? 'bg-[var(--accent-soft)] border border-[var(--accent-border)] text-[var(--accent)]'
                          : 'btn-subtle'
                      }`}
                    >
                      {isActive ? 'Active' : 'Set active'}
                    </button>
                    <button
                      onClick={() => void handleDeleteCustomProfile(cp.id)}
                      className="btn-subtle rounded-md p-1.5 text-[var(--text-muted)] hover:text-red-400 cursor-pointer"
                      aria-label={`Delete ${cp.name}`}
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
