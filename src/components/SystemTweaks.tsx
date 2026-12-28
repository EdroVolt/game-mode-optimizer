import React, { useEffect, useState } from 'react';
import { Check } from 'lucide-react';
import type {
  AppSettings,
  AppState,
  ShaderCacheCleanResult,
  UpdateCheckResult
} from '../../electron/types';
import { DisplayAudioSettings } from './settings/DisplayAudioSettings';
import { OverlayHotkeysSettings } from './settings/OverlayHotkeysSettings';
import { PerformanceSettings } from './settings/PerformanceSettings';
import { SystemBackupSettings } from './settings/SystemBackupSettings';
import { ThermalsSettings } from './settings/ThermalsSettings';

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
  onCleanShaders?: () => Promise<ShaderCacheCleanResult>;
  onSetRefreshRate: (hz: number) => Promise<void>;
  onRefreshHardware: () => Promise<void>;
  onRefreshState: () => Promise<void>;
}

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
  onSetRefreshRate,
  onRefreshHardware,
  onRefreshState
}) => {
  const [subTab, setSubTab] = useState<SettingsTab>(initialSubTab || 'performance');
  const [localUpdateInfo, setLocalUpdateInfo] = useState<UpdateCheckResult | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const updateInfo = updateInfoProp !== undefined ? updateInfoProp : localUpdateInfo;
  const setUpdateInfo = (info: UpdateCheckResult | null) => {
    setLocalUpdateInfo(info);
    onUpdateInfoChange?.(info);
  };

  useEffect(() => {
    if (initialSubTab) setSubTab(initialSubTab);
  }, [initialSubTab]);

  const showNotice = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(null), 3500);
  };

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

      {subTab === 'performance' && (
        <PerformanceSettings
          appState={appState}
          onUpdateSettings={onUpdateSettings}
          showNotice={showNotice}
        />
      )}
      {subTab === 'thermals' && (
        <ThermalsSettings
          appState={appState}
          onUpdateSettings={onUpdateSettings}
          onSetPowerPlan={onSetPowerPlan}
        />
      )}
      {subTab === 'display' && (
        <DisplayAudioSettings
          appState={appState}
          onUpdateSettings={onUpdateSettings}
          onSetRefreshRate={onSetRefreshRate}
          onRefreshHardware={onRefreshHardware}
        />
      )}
      {subTab === 'overlay' && (
        <OverlayHotkeysSettings
          appState={appState}
          onUpdateSettings={onUpdateSettings}
          onToggleOverlay={onToggleOverlay}
          onSetOverlayUnlocked={onSetOverlayUnlocked}
          onRefreshState={onRefreshState}
          showNotice={showNotice}
        />
      )}
      {subTab === 'system' && (
        <SystemBackupSettings
          appState={appState}
          updateInfo={updateInfo}
          setUpdateInfo={setUpdateInfo}
          onUpdateSettings={onUpdateSettings}
          onRelaunchAdmin={onRelaunchAdmin}
          onRefreshState={onRefreshState}
          showNotice={showNotice}
        />
      )}
    </div>
  );
};
