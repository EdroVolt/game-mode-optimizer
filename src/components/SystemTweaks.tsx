import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Check,
  Download,
  FolderOpen,
  Lock,
  RefreshCw,
  ShieldAlert,
  Trash2,
  Unlock,
  Upload
} from 'lucide-react';
import type {
  AccentTheme,
  AppSettings,
  AppState,
  CacheCategoryInfo,
  CpuBoostMode,
  CustomProfile,
  GamePriority,
  HdrMode,
  OverlayCorner,
  OverlayLayout,
  OverlayMetricsConfig,
  ShaderCacheCleanResult,
  TimerResolutionMs,
  UpdateCheckResult
} from '../../electron/types';

export type SettingsTab = 'performance' | 'thermals' | 'display' | 'overlay' | 'system';

interface SystemTweaksProps {
  appState: AppState;
  initialSubTab?: SettingsTab;
  updateInfo?: UpdateCheckResult | null;
  onUpdateInfoChange?: (info: UpdateCheckResult | null) => void;
  onUpdateSettings: (partial: Partial<AppSettings>) => Promise<void>;
  onSetPowerPlan: (guid: string) => Promise<void>;
  onRelaunchAdmin: () => Promise<void>;
  onToggleOverlay: () => Promise<boolean>;
  onSetOverlayUnlocked: (unlocked: boolean) => Promise<boolean>;
  onCleanShaders: () => Promise<ShaderCacheCleanResult>;
  onSetRefreshRate: (hz: number) => Promise<void>;
  onRefreshHardware: () => Promise<void>;
  onRefreshState: () => Promise<void>;
}

const ToggleRow: React.FC<{
  title: string;
  description: string;
  checked: boolean;
  onChange: (val: boolean) => void;
}> = ({ title, description, checked, onChange }) => (
  <div className="flex items-center justify-between gap-4 py-3.5 px-5 border-b border-[var(--border-hairline)] last:border-b-0">
    <div>
      <div className="text-[13px] font-medium text-[var(--text-primary)]">{title}</div>
      <div className="text-xs text-[var(--text-muted)] mt-0.5">{description}</div>
    </div>
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="relative inline-flex h-5 w-9 shrink-0 rounded-full transition-colors cursor-pointer"
      style={{ backgroundColor: checked ? 'var(--accent)' : 'rgba(255,255,255,0.12)' }}
    >
      <span
        className={`pointer-events-none inline-block h-4 w-4 mt-0.5 rounded-full bg-white shadow transition-transform ${
          checked ? 'translate-x-4.5' : 'translate-x-0.5'
        }`}
      />
    </button>
  </div>
);

function eventToAccelerator(e: React.KeyboardEvent): string | null {
  const modifiers: string[] = [];
  if (e.ctrlKey || e.metaKey) modifiers.push('CommandOrControl');
  if (e.altKey) modifiers.push('Alt');
  if (e.shiftKey) modifiers.push('Shift');
  const key = e.key;
  if (['Control', 'Shift', 'Alt', 'Meta'].includes(key) || modifiers.length === 0) return null;
  return [...modifiers, key.length === 1 ? key.toUpperCase() : key].join('+');
}

const THEMES: { id: AccentTheme; label: string; color: string }[] = [
  { id: 'cyan', label: 'Ice Blue', color: '#38bdf8' },
  { id: 'emerald', label: 'Emerald', color: '#34d399' },
  { id: 'crimson', label: 'Crimson', color: '#fb7185' },
  { id: 'amber', label: 'Amber', color: '#fbbf24' }
];

const METRIC_LABELS: { key: keyof OverlayMetricsConfig; label: string }[] = [
  { key: 'fps', label: 'FPS' },
  { key: 'cpu', label: 'CPU' },
  { key: 'ram', label: 'RAM' },
  { key: 'gpu', label: 'GPU' },
  { key: 'temp', label: 'Temp' },
  { key: 'watts', label: 'Watts' },
  { key: 'vram', label: 'VRAM' },
  { key: 'ping', label: 'Ping' },
  { key: 'clock', label: 'Clock' }
];

const SUB_TABS: { id: SettingsTab; label: string }[] = [
  { id: 'performance', label: 'Performance' },
  { id: 'thermals', label: 'Thermals & Power' },
  { id: 'display', label: 'Display & Audio' },
  { id: 'overlay', label: 'Overlay & Hotkeys' },
  { id: 'system', label: 'System & Backup' }
];

export const SystemTweaks: React.FC<SystemTweaksProps> = ({
  appState,
  initialSubTab,
  updateInfo: updateInfoProp,
  onUpdateInfoChange,
  onUpdateSettings,
  onSetPowerPlan,
  onRelaunchAdmin,
  onToggleOverlay,
  onSetOverlayUnlocked,
  onCleanShaders,
  onSetRefreshRate,
  onRefreshHardware,
  onRefreshState
}) => {
  const { settings } = appState;
  const [subTab, setSubTab] = useState<SettingsTab>(initialSubTab || 'performance');
  const [recording, setRecording] = useState<'toggle' | 'overlay' | null>(null);
  const [cleaning, setCleaning] = useState(false);
  const [downloadingPm, setDownloadingPm] = useState(false);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [installingUpdate, setInstallingUpdate] = useState(false);
  const [localUpdateInfo, setLocalUpdateInfo] = useState<UpdateCheckResult | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [newProfileName, setNewProfileName] = useState('');
  const [cacheCategories, setCacheCategories] = useState<CacheCategoryInfo[] | null>(null);
  const [selectedCaches, setSelectedCaches] = useState<string[]>(['d3d', 'nvidia', 'amd', 'steam', 'epic', 'crashdumps']);
  const [scanningCaches, setScanningCaches] = useState(false);
  const [syncBusy, setSyncBusy] = useState(false);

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

  const handleScanCaches = async () => {
    setScanningCaches(true);
    try {
      const list = await window.gameModeApi.scanCacheCategories();
      setCacheCategories(list);
    } finally {
      setScanningCaches(false);
    }
  };

  const handleCleanSelectedCaches = async () => {
    setCleaning(true);
    try {
      const res = await window.gameModeApi.cleanCacheCategories(selectedCaches);
      showNotice(`Deleted ${res.filesDeleted} files (${res.freedMB} MB freed).`);
      await handleScanCaches();
    } finally {
      setCleaning(false);
    }
  };

  const handlePickSyncFolder = async () => {
    const res = await window.gameModeApi.pickSyncFolder();
    if (res.ok && res.path) {
      await onRefreshState();
      showNotice(`Sync folder set to ${res.path}`);
    }
  };

  const handleSyncPush = async () => {
    setSyncBusy(true);
    try {
      const res = await window.gameModeApi.syncPushProfile();
      showNotice(res.message);
    } finally {
      setSyncBusy(false);
    }
  };

  const handleSyncPull = async () => {
    setSyncBusy(true);
    try {
      const res = await window.gameModeApi.syncPullProfile();
      if (res.ok) await onRefreshState();
      showNotice(res.message);
    } finally {
      setSyncBusy(false);
    }
  };

  const updateInfo = updateInfoProp !== undefined ? updateInfoProp : localUpdateInfo;
  const setUpdateInfo = (info: UpdateCheckResult | null) => {
    setLocalUpdateInfo(info);
    onUpdateInfoChange?.(info);
  };

  useEffect(() => {
    if (initialSubTab) setSubTab(initialSubTab);
  }, [initialSubTab]);

  const handleCheckUpdates = async () => {
    setCheckingUpdate(true);
    try {
      const res = await window.gameModeApi.checkForUpdates();
      setUpdateInfo(res);
      if (res.error) showNotice(res.error);
      else if (res.updateAvailable) showNotice(`Update v${res.latestVersion} is available.`);
      else showNotice(`You are up to date (v${res.currentVersion}).`);
    } finally {
      setCheckingUpdate(false);
    }
  };

  const handleInstallUpdate = async () => {
    if (!updateInfo?.downloadUrl || !updateInfo.assetName) return;
    setInstallingUpdate(true);
    try {
      const res = await window.gameModeApi.downloadAndInstallUpdate(
        updateInfo.downloadUrl,
        updateInfo.assetName
      );
      showNotice(res.message);
    } finally {
      setInstallingUpdate(false);
    }
  };

  const showNotice = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(null), 3500);
  };

  const serviceKeyMap: Record<string, 'wuauserv' | 'bits' | 'sysMain'> = {
    wuauserv: 'wuauserv',
    bits: 'bits',
    sysmain: 'sysMain'
  };

  const handleRecordKey = (target: 'toggle' | 'overlay', e: React.KeyboardEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const accel = eventToAccelerator(e);
    if (!accel) return;
    if (target === 'toggle') void onUpdateSettings({ globalHotkey: accel });
    else void onUpdateSettings({ overlayHotkey: accel });
    setRecording(null);
  };

  const handleCleanShaders = async () => {
    setCleaning(true);
    try {
      const res = await onCleanShaders();
      showNotice(`Deleted ${res.filesDeleted} shader files (${res.freedMB} MB freed).`);
    } finally {
      setCleaning(false);
    }
  };

  const handlePickPresentMon = async () => {
    const res = await window.gameModeApi.pickPresentMonExe();
    if (res.ok) {
      await onRefreshState();
      showNotice('PresentMon configured.');
    }
  };

  const handleDownloadPresentMon = async () => {
    setDownloadingPm(true);
    try {
      const res = await window.gameModeApi.downloadPresentMon();
      await onRefreshState();
      showNotice(res.message);
    } finally {
      setDownloadingPm(false);
    }
  };

  const handleExportConfig = async () => {
    const res = await window.gameModeApi.exportConfig();
    if (res.ok) showNotice('Configuration exported.');
  };

  const handleImportConfig = async () => {
    const res = await window.gameModeApi.importConfig();
    if (res.ok) {
      await onRefreshState();
      showNotice('Configuration imported.');
    } else if (res.message) {
      showNotice(`Import failed: ${res.message}`);
    }
  };

  const gpuLimits = appState.gpuPowerLimits;

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-[20px] font-semibold tracking-tight text-[var(--text-primary)]">
            Settings
          </h1>
          <p className="text-[13px] text-[var(--text-secondary)] mt-0.5">
            Every system change is snapshotted and restored when your session ends.
          </p>
        </div>
        {notice && (
          <div className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-strong)] px-3 py-1.5 text-xs text-[var(--text-primary)]">
            <Check className="h-3.5 w-3.5 text-emerald-400" />
            {notice}
          </div>
        )}
      </div>

      {/* Segmented Sub-Tab Navigation */}
      <div className="inline-flex flex-wrap gap-1 rounded-xl bg-[var(--bg-sidebar)] border border-[var(--border-hairline)] p-1">
        {SUB_TABS.map((t) => {
          const active = subTab === t.id;
          return (
            <button
              key={t.id}
              onClick={() => setSubTab(t.id)}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-medium transition cursor-pointer ${
                active
                  ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)] border border-[var(--border-strong)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] border border-transparent'
              }`}
            >
              {t.label}
            </button>
          );
        })}
      </div>

      {/* PERFORMANCE */}
      {subTab === 'performance' && (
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
      )}

      {/* THERMALS & POWER */}
      {subTab === 'thermals' && (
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
          </div>
        </div>
      )}

      {/* DISPLAY & AUDIO */}
      {subTab === 'display' && (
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
      )}

      {/* OVERLAY & HOTKEYS */}
      {subTab === 'overlay' && (
        <div className="space-y-4">
          <div className="card p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-[13px] font-semibold text-[var(--text-primary)]">Click-through HUD overlay</div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => void onSetOverlayUnlocked(!appState.overlayUnlocked)}
                  className="btn-subtle inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium cursor-pointer"
                >
                  {appState.overlayUnlocked ? <Lock className="h-3.5 w-3.5" /> : <Unlock className="h-3.5 w-3.5" />}
                  {appState.overlayUnlocked ? 'Lock Position' : 'Unlock & Drag'}
                </button>
                <button
                  onClick={() => void onToggleOverlay()}
                  className={appState.overlayVisible ? 'btn-accent rounded-md px-3 py-1.5 text-xs cursor-pointer' : 'btn-subtle rounded-md px-3 py-1.5 text-xs font-medium cursor-pointer'}
                >
                  {appState.overlayVisible ? 'Hide HUD' : 'Show HUD'}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[var(--text-secondary)]">Layout</label>
                <select
                  value={settings.overlayLayout}
                  onChange={(e) => void onUpdateSettings({ overlayLayout: e.target.value as OverlayLayout })}
                  className="input-control w-full px-3 py-2 text-xs"
                >
                  <option value="compact">Compact pill</option>
                  <option value="detailed">Detailed (2-row)</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[var(--text-secondary)]">Corner snap</label>
                <select
                  value={settings.overlayCorner}
                  onChange={(e) => void onUpdateSettings({ overlayCorner: e.target.value as OverlayCorner })}
                  className="input-control w-full px-3 py-2 text-xs"
                >
                  <option value="top-left">Top Left</option>
                  <option value="top-right">Top Right</option>
                  <option value="bottom-left">Bottom Left</option>
                  <option value="bottom-right">Bottom Right</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[var(--text-secondary)]">
                  Opacity · <span className="font-mono text-[var(--text-primary)]">{settings.overlayOpacity}%</span>
                </label>
                <input
                  type="range"
                  min={40}
                  max={100}
                  value={settings.overlayOpacity}
                  onChange={(e) => void onUpdateSettings({ overlayOpacity: Number(e.target.value) })}
                  className="w-full mt-2"
                  style={{ accentColor: 'var(--accent)' }}
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5 pt-1">
              {METRIC_LABELS.map((item) => {
                const checked = settings.overlayMetrics[item.key];
                return (
                  <button
                    key={item.key}
                    onClick={() =>
                      void onUpdateSettings({
                        overlayMetrics: { ...settings.overlayMetrics, [item.key]: !checked }
                      })
                    }
                    className={`rounded-md px-2.5 py-1 text-xs font-medium cursor-pointer transition ${
                      checked
                        ? 'bg-[var(--accent-soft)] border border-[var(--accent-border)] text-[var(--accent)]'
                        : 'btn-subtle text-[var(--text-muted)]'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="card p-5 grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[var(--text-secondary)]">Gaming Mode hotkey</label>
              <div className="flex gap-1.5">
                <button
                  onClick={() => setRecording(recording === 'toggle' ? null : 'toggle')}
                  onKeyDown={(e) => recording === 'toggle' && handleRecordKey('toggle', e)}
                  className={`flex-1 rounded-lg px-3 py-2 text-xs font-mono text-left cursor-pointer border transition ${
                    recording === 'toggle'
                      ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--text-primary)]'
                      : 'input-control'
                  }`}
                >
                  {recording === 'toggle' ? 'Press combo…' : settings.globalHotkey.replace(/CommandOrControl/gi, 'Ctrl')}
                </button>
                <button onClick={() => void onUpdateSettings({ globalHotkey: 'CommandOrControl+Shift+G' })} className="btn-subtle rounded-lg px-2 text-[11px] cursor-pointer">
                  Reset
                </button>
              </div>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[var(--text-secondary)]">Overlay hotkey</label>
              <div className="flex gap-1.5">
                <button
                  onClick={() => setRecording(recording === 'overlay' ? null : 'overlay')}
                  onKeyDown={(e) => recording === 'overlay' && handleRecordKey('overlay', e)}
                  className={`flex-1 rounded-lg px-3 py-2 text-xs font-mono text-left cursor-pointer border transition ${
                    recording === 'overlay'
                      ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--text-primary)]'
                      : 'input-control'
                  }`}
                >
                  {recording === 'overlay' ? 'Press combo…' : settings.overlayHotkey.replace(/CommandOrControl/gi, 'Ctrl')}
                </button>
                <button onClick={() => void onUpdateSettings({ overlayHotkey: 'CommandOrControl+Shift+O' })} className="btn-subtle rounded-lg px-2 text-[11px] cursor-pointer">
                  Reset
                </button>
              </div>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[var(--text-secondary)]">
                PresentMon FPS ({appState.presentMonAvailable ? 'Ready' : 'Optional'})
              </label>
              <div className="flex gap-1.5">
                <button
                  onClick={() => void handleDownloadPresentMon()}
                  disabled={downloadingPm}
                  className="btn-accent flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 text-[11px] cursor-pointer disabled:opacity-50"
                >
                  <Download className="h-3 w-3" />
                  {downloadingPm ? 'Installing…' : 'Auto-install'}
                </button>
                <button
                  onClick={() => void handlePickPresentMon()}
                  className="btn-subtle inline-flex items-center justify-center gap-1 rounded-lg px-2.5 py-2 text-[11px] cursor-pointer"
                  title="Locate existing PresentMon.exe"
                >
                  <FolderOpen className="h-3 w-3 text-[var(--text-muted)]" />
                </button>
              </div>
            </div>
          </div>

          <div className="card overflow-hidden">
            <ToggleRow title="Show overlay on startup" description="Opens the HUD automatically when the app launches." checked={settings.overlayEnabled} onChange={(val) => void onUpdateSettings({ overlayEnabled: val })} />
            <ToggleRow title="Enable global toggle hotkey" description="Allows toggling Gaming Mode from inside any full-screen game." checked={settings.globalHotkeyEnabled} onChange={(val) => void onUpdateSettings({ globalHotkeyEnabled: val })} />
            <ToggleRow title="Controller summon chord (LB + RB + Start)" description="Summons Console Mode from the desktop or system tray using any Xbox/XInput controller." checked={settings.globalControllerChordEnabled} onChange={(val) => void onUpdateSettings({ globalControllerChordEnabled: val })} />
          </div>
        </div>
      )}

      {/* SYSTEM & BACKUP */}
      {subTab === 'system' && (
        <div className="space-y-4">
          <div className="card p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-2.5">
              <div className="text-[13px] font-semibold text-[var(--text-primary)]">Accent color</div>
              <div className="flex flex-wrap gap-2">
                {THEMES.map((t) => (
                  <button
                    key={t.id}
                    onClick={() => void onUpdateSettings({ accentTheme: t.id })}
                    className={`inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer transition ${
                      settings.accentTheme === t.id
                        ? 'bg-[var(--accent-soft)] border border-[var(--accent-border)] text-[var(--text-primary)]'
                        : 'btn-subtle text-[var(--text-secondary)]'
                    }`}
                  >
                    <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: t.color }} />
                    {t.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button onClick={() => void handleExportConfig()} className="btn-subtle inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs cursor-pointer">
                <Download className="h-3.5 w-3.5" /> Export JSON
              </button>
              <button onClick={() => void handleImportConfig()} className="btn-subtle inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs cursor-pointer">
                <Upload className="h-3.5 w-3.5" /> Import JSON
              </button>
            </div>
          </div>

          <div className="card overflow-hidden">
            <ToggleRow title="Boot intro animation" description="Plays the animated logo intro when launching Desktop or Console Mode." checked={settings.bootIntroEnabled} onChange={(val) => void onUpdateSettings({ bootIntroEnabled: val })} />
            <ToggleRow title="Start with Windows" description="Launches silently in the system tray (~30 MB RAM)." checked={settings.startWithWindows} onChange={(val) => void onUpdateSettings({ startWithWindows: val })} />
            <ToggleRow title="Destroy window on close to tray" description="Frees Chromium renderer RAM and GPU memory when minimized." checked={settings.minimizeToTray} onChange={(val) => void onUpdateSettings({ minimizeToTray: val })} />
          </div>

          <div className="card p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-[13px] font-semibold text-[var(--text-primary)]">App updates</div>
                <p className="text-xs text-[var(--text-muted)] mt-0.5">
                  Current version: <span className="font-mono text-[var(--text-secondary)]">v{updateInfo?.currentVersion || '8.0.0'}</span>
                  {updateInfo?.latestVersion && !updateInfo.updateAvailable && (
                    <span className="text-emerald-400"> · Up to date</span>
                  )}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {updateInfo?.releaseUrl && (
                  <button
                    onClick={() => void window.gameModeApi.openExternalUrl(updateInfo.releaseUrl!)}
                    className="btn-subtle inline-flex items-center gap-1 rounded-lg px-3 py-2 text-xs font-medium cursor-pointer"
                  >
                    GitHub <ArrowUpRight className="h-3 w-3" />
                  </button>
                )}
                <button
                  onClick={() => void handleCheckUpdates()}
                  disabled={checkingUpdate}
                  className="btn-subtle inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${checkingUpdate ? 'animate-spin' : ''}`} />
                  {checkingUpdate ? 'Checking…' : 'Check for updates'}
                </button>
              </div>
            </div>

            {updateInfo?.error && (
              <div className="text-xs text-amber-300">{updateInfo.error}</div>
            )}

            {updateInfo?.updateAvailable && (
              <div className="rounded-xl bg-[var(--accent-soft)] border border-[var(--accent-border)] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-semibold text-[var(--text-primary)]">
                    Version v{updateInfo.latestVersion} is ready to install
                  </div>
                  {updateInfo.downloadUrl && updateInfo.assetName && (
                    <button
                      onClick={() => void handleInstallUpdate()}
                      disabled={installingUpdate}
                      className="btn-accent inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs cursor-pointer disabled:opacity-50"
                    >
                      <Download className="h-3.5 w-3.5" />
                      {installingUpdate ? 'Downloading…' : 'Download & Install'}
                    </button>
                  )}
                </div>
                {updateInfo.releaseNotes && (
                  <pre className="whitespace-pre-wrap font-mono text-[11px] text-[var(--text-secondary)] max-h-28 overflow-y-auto">
                    {updateInfo.releaseNotes}
                  </pre>
                )}
              </div>
            )}
          </div>

          <div className="card p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-[13px] font-semibold text-[var(--text-primary)]">Storage & game cache maintenance</div>
                <p className="text-xs text-[var(--text-muted)] mt-0.5">
                  Scan and clean unlocked DirectX, NVIDIA, AMD, Steam, Epic web caches, and crash dumps.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <select
                  value={settings.cacheAutoCleanDays}
                  onChange={(e) =>
                    void onUpdateSettings({
                      cacheAutoCleanDays: Number(e.target.value) as 0 | 7 | 14 | 30
                    })
                  }
                  className="input-control px-2.5 py-1.5 text-xs"
                  aria-label="Cache auto-clean schedule"
                >
                  <option value={0}>Manual only</option>
                  <option value={7}>Every 7 days</option>
                  <option value={14}>Every 14 days</option>
                  <option value={30}>Every 30 days</option>
                </select>
                <button
                  onClick={() => void handleScanCaches()}
                  disabled={scanningCaches}
                  className="btn-subtle inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${scanningCaches ? 'animate-spin' : ''}`} />
                  Scan
                </button>
                <button
                  onClick={() => void handleCleanSelectedCaches()}
                  disabled={cleaning || selectedCaches.length === 0}
                  className="btn-accent inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs cursor-pointer disabled:opacity-50"
                >
                  <Trash2 className="h-3.5 w-3.5" /> {cleaning ? 'Cleaning…' : 'Clean selected'}
                </button>
              </div>
            </div>

            {cacheCategories && (
              <div className="divide-y divide-[var(--border-hairline)] border-t border-[var(--border-hairline)] text-xs">
                {cacheCategories.map((cat) => {
                  const checked = selectedCaches.includes(cat.id);
                  return (
                    <label
                      key={cat.id}
                      className="py-2.5 flex items-center justify-between gap-3 cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setSelectedCaches((prev) =>
                              checked ? prev.filter((x) => x !== cat.id) : [...prev, cat.id]
                            )
                          }
                          className="accent-[var(--accent)]"
                        />
                        <div>
                          <div className="font-medium text-[var(--text-primary)]">{cat.label}</div>
                          <div className="text-[11px] text-[var(--text-muted)]">{cat.description}</div>
                        </div>
                      </div>
                      <span className="font-mono text-[11px] text-[var(--text-secondary)] tabular-nums shrink-0">
                        {cat.fileCount} files · {cat.sizeMB} MB
                      </span>
                    </label>
                  );
                })}
              </div>
            )}
          </div>

          <div className="card p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-[13px] font-semibold text-[var(--text-primary)]">Portable profile sync</div>
                <p className="text-xs text-[var(--text-muted)] mt-0.5">
                  Sync custom profiles, game overrides, favorites, and rules via a cloud-synced folder (OneDrive, Dropbox, Google Drive).
                </p>
              </div>
              <button
                onClick={() => void handlePickSyncFolder()}
                className="btn-subtle inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer"
              >
                <FolderOpen className="h-3.5 w-3.5" /> Choose folder
              </button>
            </div>
            {settings.syncFolderPath && (
              <div className="space-y-2.5 pt-2 border-t border-[var(--border-hairline)] text-xs">
                <div className="font-mono text-[11px] text-[var(--text-secondary)] truncate">
                  {settings.syncFolderPath}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="inline-flex items-center gap-2 cursor-pointer text-[var(--text-secondary)]">
                    <input
                      type="checkbox"
                      checked={settings.autoSyncOnChange}
                      onChange={(e) => void onUpdateSettings({ autoSyncOnChange: e.target.checked })}
                      className="accent-[var(--accent)]"
                    />
                    Auto-push on settings change
                  </label>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => void handleSyncPush()}
                      disabled={syncBusy}
                      className="btn-subtle inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs cursor-pointer disabled:opacity-50"
                    >
                      <Upload className="h-3.5 w-3.5" /> Push
                    </button>
                    <button
                      onClick={() => void handleSyncPull()}
                      disabled={syncBusy}
                      className="btn-accent inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs cursor-pointer disabled:opacity-50"
                    >
                      <Download className="h-3.5 w-3.5" /> Pull
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="card overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[var(--border-hairline)] flex items-center justify-between">
              <div className="text-[13px] font-semibold text-[var(--text-primary)]">Background Windows services</div>
              {!appState.isAdmin && (
                <button
                  onClick={() => void onRelaunchAdmin()}
                  className="inline-flex items-center gap-1 rounded-md bg-amber-500/10 border border-amber-500/25 px-2.5 py-1 text-[11px] font-medium text-amber-300 cursor-pointer"
                >
                  <ShieldAlert className="h-3 w-3" /> Elevate
                </button>
              )}
            </div>
            {!appState.isAdmin && (
              <div className="px-5 py-2.5 bg-amber-500/5 border-b border-[var(--border-hairline)] flex items-center gap-2 text-xs text-amber-200/80">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                Pausing services, Standby List purge, and GPU power limits require Administrator privileges.
              </div>
            )}
            <div className="divide-y divide-[var(--border-hairline)]">
              {appState.services.map((svc) => {
                const key = serviceKeyMap[svc.name.toLowerCase()];
                const enabled = key ? settings.pauseServices[key] : false;
                return (
                  <div key={svc.name} className="px-5 py-3 flex items-center justify-between gap-4">
                    <div className="flex items-center gap-2 text-xs">
                      <span className="font-medium text-[var(--text-primary)]">{svc.displayName}</span>
                      <span className="font-mono text-[var(--text-muted)]">{svc.name}</span>
                      <span className={`text-[11px] ${svc.state === 'RUNNING' ? 'text-emerald-400' : 'text-[var(--text-muted)]'}`}>
                        {svc.state}
                      </span>
                    </div>
                    {key && (
                      <button
                        type="button"
                        role="switch"
                        aria-checked={enabled}
                        onClick={() => void onUpdateSettings({ pauseServices: { ...settings.pauseServices, [key]: !enabled } })}
                        className="relative inline-flex h-5 w-9 shrink-0 rounded-full transition-colors cursor-pointer"
                        style={{ backgroundColor: enabled ? 'var(--accent)' : 'rgba(255,255,255,0.12)' }}
                      >
                        <span className={`pointer-events-none inline-block h-4 w-4 mt-0.5 rounded-full bg-white shadow transition-transform ${enabled ? 'translate-x-4.5' : 'translate-x-0.5'}`} />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
