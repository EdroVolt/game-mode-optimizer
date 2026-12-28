import React, { useState } from 'react';
import { Download, FolderOpen, Lock, Unlock } from 'lucide-react';
import type {
  AppSettings,
  AppState,
  OverlayCorner,
  OverlayLayout
} from '../../../electron/types';
import { eventToAccelerator, METRIC_LABELS, ToggleRow } from './shared';

interface OverlayHotkeysSettingsProps {
  appState: AppState;
  onUpdateSettings: (partial: Partial<AppSettings>) => Promise<void>;
  onToggleOverlay: () => Promise<boolean>;
  onSetOverlayUnlocked: (unlocked: boolean) => Promise<boolean>;
  onRefreshState: () => Promise<void>;
  showNotice: (msg: string) => void;
}

export const OverlayHotkeysSettings: React.FC<OverlayHotkeysSettingsProps> = ({
  appState,
  onUpdateSettings,
  onToggleOverlay,
  onSetOverlayUnlocked,
  onRefreshState,
  showNotice
}) => {
  const { settings } = appState;
  const [recording, setRecording] = useState<'toggle' | 'overlay' | null>(null);
  const [downloadingPm, setDownloadingPm] = useState(false);

  const handleRecordKey = (target: 'toggle' | 'overlay', e: React.KeyboardEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const accel = eventToAccelerator(e);
    if (!accel) return;
    if (target === 'toggle') void onUpdateSettings({ globalHotkey: accel });
    else void onUpdateSettings({ overlayHotkey: accel });
    setRecording(null);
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

  return (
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
  );
};
