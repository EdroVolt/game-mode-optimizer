import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Download,
  FolderOpen,
  RefreshCw,
  ShieldAlert,
  Trash2,
  Upload
} from 'lucide-react';
import type {
  AppSettings,
  AppState,
  CacheCategoryInfo,
  UpdateCheckResult
} from '../../../electron/types';
import { THEMES, ToggleRow } from './shared';

interface SystemBackupSettingsProps {
  appState: AppState;
  updateInfo: UpdateCheckResult | null;
  setUpdateInfo: (info: UpdateCheckResult | null) => void;
  onUpdateSettings: (partial: Partial<AppSettings>) => Promise<void>;
  onRelaunchAdmin: () => Promise<void>;
  onRefreshState: () => Promise<void>;
  showNotice: (msg: string) => void;
}

export const SystemBackupSettings: React.FC<SystemBackupSettingsProps> = ({
  appState,
  updateInfo,
  setUpdateInfo,
  onUpdateSettings,
  onRelaunchAdmin,
  onRefreshState,
  showNotice
}) => {
  const { settings } = appState;
  const [cleaning, setCleaning] = useState(false);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [installingUpdate, setInstallingUpdate] = useState(false);
  const [cacheCategories, setCacheCategories] = useState<CacheCategoryInfo[] | null>(null);
  const [selectedCaches, setSelectedCaches] = useState<string[]>([
    'd3d',
    'nvidia',
    'amd',
    'steam',
    'epic',
    'crashdumps'
  ]);
  const [scanningCaches, setScanningCaches] = useState(false);
  const [syncBusy, setSyncBusy] = useState(false);

  const serviceKeyMap: Record<string, 'wuauserv' | 'bits' | 'sysMain'> = {
    wuauserv: 'wuauserv',
    bits: 'bits',
    sysmain: 'sysMain'
  };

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
        updateInfo.assetName,
        updateInfo.checksumUrl
      );
      showNotice(res.message);
    } finally {
      setInstallingUpdate(false);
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

  const handleScanCaches = async () => {
    setScanningCaches(true);
    try {
      setCacheCategories(await window.gameModeApi.scanCacheCategories());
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
      showNotice((await window.gameModeApi.syncPushProfile()).message);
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

  const currentVersion = updateInfo?.currentVersion || appState.appVersion || __APP_VERSION__;

  return (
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
            <div className="text-[13px] font-semibold text-[var(--text-primary)]">App updates & diagnostics</div>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              Current version: <span className="font-mono text-[var(--text-secondary)]">v{currentVersion}</span>
              {updateInfo?.latestVersion && !updateInfo.updateAvailable && (
                <span className="text-emerald-400"> · Up to date</span>
              )}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => void window.gameModeApi.openLogsFolder()}
              className="btn-subtle inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium cursor-pointer"
              title="Open rotating crash & diagnostic logs folder"
            >
              <FolderOpen className="h-3.5 w-3.5" /> Open logs
            </button>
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
                {updateInfo.checksumUrl && (
                  <span className="ml-2 text-[10px] font-mono text-emerald-300">SHA-256 verified</span>
                )}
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
  );
};
