import React, { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowDownToLine,
  Cpu,
  Gamepad2,
  Gauge,
  Minus,
  Rocket,
  ScrollText,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Square,
  Wifi,
  X
} from 'lucide-react';
import type {
  AppSettings,
  AppState,
  ShaderCacheCleanResult,
  StandbyPurgeResult,
  UpdateCheckResult
} from '../electron/types';
import type { NavTabId } from './components/CommandPalette';
import { Dashboard } from './components/Dashboard';
import type { SettingsTab } from './components/SystemTweaks';
import { TelemetryProvider, useTelemetry } from './context/TelemetryContext';

const BootIntro = lazy(() =>
  import('./components/BootIntro').then((m) => ({ default: m.BootIntro }))
);

const ActivityLog = lazy(() =>
  import('./components/ActivityLog').then((m) => ({ default: m.ActivityLog }))
);
const CommandPalette = lazy(() =>
  import('./components/CommandPalette').then((m) => ({ default: m.CommandPalette }))
);
const ConsoleMode = lazy(() =>
  import('./components/ConsoleMode').then((m) => ({ default: m.ConsoleMode }))
);
const GameAutoDetect = lazy(() =>
  import('./components/GameAutoDetect').then((m) => ({ default: m.GameAutoDetect }))
);
const NetworkQos = lazy(() =>
  import('./components/NetworkQos').then((m) => ({ default: m.NetworkQos }))
);
const OverlayHud = lazy(() =>
  import('./components/OverlayHud').then((m) => ({ default: m.OverlayHud }))
);
const ProcessManager = lazy(() =>
  import('./components/ProcessManager').then((m) => ({ default: m.ProcessManager }))
);
const StartupManager = lazy(() =>
  import('./components/StartupManager').then((m) => ({ default: m.StartupManager }))
);
const SystemTweaks = lazy(() =>
  import('./components/SystemTweaks').then((m) => ({ default: m.SystemTweaks }))
);

type TabId = NavTabId;

const BOOT_INTRO_CACHE_KEY = 'gm:bootIntroEnabled';

export default function App() {
  if (typeof window !== 'undefined' && window.location.hash === '#/overlay') {
    return (
      <Suspense fallback={null}>
        <OverlayHud />
      </Suspense>
    );
  }
  return (
    <TelemetryProvider>
      <DesktopApp />
    </TelemetryProvider>
  );
}

const SidebarTelemetryFooter: React.FC<{ appState: AppState | null }> = ({ appState }) => {
  const { telemetry } = useTelemetry();
  return (
    <div className="border-t border-[var(--border-hairline)] pt-3 px-2 pb-1 space-y-1.5 text-[11px]">
      <div className="flex items-center justify-between text-[var(--text-muted)]">
        <span>CPU</span>
        <span className="font-mono text-[var(--text-secondary)] tabular-nums">
          {telemetry ? `${telemetry.cpuUsagePercent.toFixed(0)}%` : '—'}
        </span>
      </div>
      <div className="flex items-center justify-between text-[var(--text-muted)]">
        <span>Memory</span>
        <span className="font-mono text-[var(--text-secondary)] tabular-nums">
          {telemetry ? `${telemetry.ramPercent.toFixed(0)}%` : '—'}
        </span>
      </div>
      {telemetry?.gpu?.available && telemetry.gpu.tempC !== null && (
        <div className="flex items-center justify-between text-[var(--text-muted)]">
          <span>GPU</span>
          <span className="font-mono text-[var(--text-secondary)] tabular-nums">
            {telemetry.gpu.usagePercent !== null ? `${telemetry.gpu.usagePercent.toFixed(0)}% · ` : ''}
            {Math.round(telemetry.gpu.tempC)}°C
          </span>
        </div>
      )}
      <div className="flex items-center justify-between text-[var(--text-muted)]">
        <span>Ping</span>
        <span className="font-mono text-[var(--text-secondary)] tabular-nums">
          {telemetry?.network?.pingMs != null ? `${telemetry.network.pingMs} ms` : '—'}
        </span>
      </div>
      {appState && (
        <div className="pt-1.5 mt-1.5 border-t border-[var(--border-hairline)] flex items-center justify-between text-[10px] text-[var(--text-muted)]">
          <span>{appState.onBattery ? 'On battery' : 'AC power'}</span>
          <span>
            {appState.timerResolutionActiveMs > 0
              ? `${appState.timerResolutionActiveMs}ms lock`
              : `v${appState.appVersion || __APP_VERSION__}`}
          </span>
        </div>
      )}
    </div>
  );
};

interface DashboardContainerProps {
  appState: AppState;
  onEngage: () => Promise<void>;
  onRestore: () => Promise<void>;
  onTrimRam: () => Promise<void>;
  onPurgeStandby: () => Promise<StandbyPurgeResult>;
  onCleanShaders: () => Promise<ShaderCacheCleanResult>;
  onToggleOverlay: () => Promise<boolean>;
  onFlushDns: () => Promise<void>;
  onRefreshAudit: () => Promise<void>;
  onOpenSetting: (uri: string) => Promise<void>;
  onClearHistory: () => Promise<void>;
  onUpdateSettings: (partial: Partial<AppSettings>) => Promise<void>;
}

const DashboardContainer: React.FC<DashboardContainerProps> = (props) => {
  const { telemetry, cpuHistory, ramHistory, gpuHistory, pingHistory, refreshTelemetry } =
    useTelemetry();
  return (
    <Dashboard
      {...props}
      telemetry={telemetry}
      cpuHistory={cpuHistory}
      ramHistory={ramHistory}
      gpuHistory={gpuHistory}
      pingHistory={pingHistory}
      onRefreshTelemetry={refreshTelemetry}
    />
  );
};

interface ConsoleModeContainerProps {
  appState: AppState;
  onExit: () => void;
  onEngage: () => Promise<void>;
  onRestore: () => Promise<void>;
  onTrimRam: () => Promise<void>;
  onPurgeStandby: () => Promise<StandbyPurgeResult>;
  onCleanShaders: () => Promise<ShaderCacheCleanResult>;
  onToggleOverlay: () => Promise<boolean>;
  onUpdateSettings: (partial: Partial<AppSettings>) => Promise<void>;
  onSetRefreshRate: (hz: number) => Promise<void>;
}

const ConsoleModeContainer: React.FC<ConsoleModeContainerProps> = (props) => {
  const { telemetry } = useTelemetry();
  return <ConsoleMode {...props} telemetry={telemetry} />;
};

function DesktopApp() {

  const [appState, setAppState] = useState<AppState | null>(null);
  const [activeTab, setActiveTab] = useState<TabId>('dashboard');
  const [consoleMode, setConsoleMode] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [settingsSubTab, setSettingsSubTab] = useState<SettingsTab | undefined>(undefined);
  const [updateInfo, setUpdateInfo] = useState<UpdateCheckResult | null>(null);
  const [showDesktopBoot, setShowDesktopBoot] = useState(() => {
    try {
      return localStorage.getItem(BOOT_INTRO_CACHE_KEY) !== 'false';
    } catch {
      return true;
    }
  });

  // Mirror bootIntroEnabled setting to localStorage to avoid startup flash when disabled
  const bootIntroEnabled = appState?.settings.bootIntroEnabled;
  useEffect(() => {
    if (bootIntroEnabled === undefined) return;
    try {
      localStorage.setItem(BOOT_INTRO_CACHE_KEY, String(bootIntroEnabled));
    } catch {
      // Ignore storage errors
    }
    if (!bootIntroEnabled) {
      setShowDesktopBoot(false);
    }
  }, [bootIntroEnabled]);

  // Silent background check for updates on GitHub Releases
  useEffect(() => {
    const timer = window.setTimeout(() => {
      void window.gameModeApi
        .checkForUpdates()
        .then((res) => {
          if (!res.error) setUpdateInfo(res);
        })
        .catch(() => {});
    }, 4000);
    return () => window.clearTimeout(timer);
  }, []);

  // Global Ctrl+K / Cmd+K shortcut for Command Palette
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (consoleMode) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [consoleMode]);

  // Sync Accent Theme CSS variable globally across the entire app
  useEffect(() => {
    const theme = appState?.settings.accentTheme || 'cyan';
    document.documentElement.dataset.accent = theme;
  }, [appState?.settings.accentTheme]);

  useEffect(() => {
    const onPadConnected = () => {
      if (appState?.settings.autoConsoleModeOnController) {
        setConsoleMode(true);
      }
    };
    window.addEventListener('gamepadconnected', onPadConnected);
    return () => window.removeEventListener('gamepadconnected', onPadConnected);
  }, [appState?.settings.autoConsoleModeOnController]);

  useEffect(() => {
    void window.gameModeApi.getState().then(setAppState);

    const unsubState = window.gameModeApi.onStateChange((next) => setAppState(next));
    const unsubConsole = window.gameModeApi.onEnterConsoleMode(() => setConsoleMode(true));

    return () => {
      unsubState();
      unsubConsole();
    };
  }, []);

  const refreshState = useCallback(async () => {
    const next = await window.gameModeApi.getState();
    setAppState(next);
  }, []);

  const handleUpdateSettings = useCallback(async (partial: Partial<AppSettings>) => {
    const next = await window.gameModeApi.updateSettings(partial);
    setAppState(next);
  }, []);

  const handleEngage = useCallback(async () => {
    const next = await window.gameModeApi.engageGamingMode();
    setAppState(next);
  }, []);

  const handleRestore = useCallback(async () => {
    const next = await window.gameModeApi.restoreSession();
    setAppState(next);
  }, []);

  const handleDismissStale = useCallback(async () => {
    const next = await window.gameModeApi.dismissStaleSnapshot();
    setAppState(next);
  }, []);

  const handleTrimRam = useCallback(async () => {
    await window.gameModeApi.trimRam();
    await refreshState();
  }, [refreshState]);

  const handlePurgeStandby = useCallback(async () => {
    const res = await window.gameModeApi.purgeStandbyList();
    await refreshState();
    return res;
  }, [refreshState]);

  const handleCleanShaders = useCallback(async () => {
    const res = await window.gameModeApi.cleanShaderCaches();
    await refreshState();
    return res;
  }, [refreshState]);

  const handleToggleOverlay = useCallback(async () => {
    const visible = await window.gameModeApi.toggleOverlay();
    await refreshState();
    return visible;
  }, [refreshState]);

  const handleSetOverlayUnlocked = useCallback(async (unlocked: boolean) => {
    const val = await window.gameModeApi.setOverlayUnlocked(unlocked);
    await refreshState();
    return val;
  }, [refreshState]);

  const handleSetRefreshRate = useCallback(async (hz: number) => {
    await window.gameModeApi.setRefreshRate(hz);
    await refreshState();
  }, [refreshState]);

  const handleRefreshHardware = useCallback(async () => {
    const next = await window.gameModeApi.refreshHardwareOptions();
    setAppState(next);
  }, []);

  const handleFlushDns = useCallback(async () => {
    await window.gameModeApi.flushDns();
    await refreshState();
  }, [refreshState]);

  const handleRefreshAudit = useCallback(async () => {
    await window.gameModeApi.refreshHealthAudit();
    await refreshState();
  }, [refreshState]);

  const handleOpenSetting = useCallback(async (uri: string) => {
    await window.gameModeApi.openWindowsSetting(uri);
  }, []);

  const handleSetPowerPlan = useCallback(async (guid: string) => {
    const next = await window.gameModeApi.setPowerPlan(guid);
    setAppState(next);
  }, []);

  const handleClearLogs = useCallback(async () => {
    const next = await window.gameModeApi.clearLogs();
    setAppState(next);
  }, []);

  const handleClearHistory = useCallback(async () => {
    const next = await window.gameModeApi.clearSessionHistory();
    setAppState(next);
  }, []);

  const handleRelaunchAdmin = useCallback(async () => {
    await window.gameModeApi.relaunchAsAdmin();
  }, []);

  const handleDesktopBootComplete = useCallback(() => setShowDesktopBoot(false), []);

  const navItems: { id: TabId; label: string; icon: React.ReactNode }[] = [
    { id: 'dashboard', label: 'Overview', icon: <Gauge className="h-[15px] w-[15px]" /> },
    { id: 'processes', label: 'Processes', icon: <Cpu className="h-[15px] w-[15px]" /> },
    { id: 'games', label: 'Games Hub', icon: <Gamepad2 className="h-[15px] w-[15px]" /> },
    { id: 'network', label: 'Network', icon: <Wifi className="h-[15px] w-[15px]" /> },
    { id: 'startup', label: 'Startup', icon: <Rocket className="h-[15px] w-[15px]" /> },
    { id: 'tweaks', label: 'Settings', icon: <Settings className="h-[15px] w-[15px]" /> },
    { id: 'logs', label: 'Activity', icon: <ScrollText className="h-[15px] w-[15px]" /> }
  ];

  const isActive = appState?.gamingModeActive ?? false;

  if (consoleMode && appState) {
    return (
      <Suspense fallback={<div className="h-screen w-screen bg-[#040407]" />}>
        <ConsoleModeContainer
          appState={appState}
          onExit={() => setConsoleMode(false)}
          onEngage={handleEngage}
          onRestore={handleRestore}
          onTrimRam={handleTrimRam}
          onPurgeStandby={handlePurgeStandby}
          onCleanShaders={handleCleanShaders}
          onToggleOverlay={handleToggleOverlay}
          onUpdateSettings={handleUpdateSettings}
          onSetRefreshRate={handleSetRefreshRate}
        />
      </Suspense>
    );
  }

  return (
    <div className="h-screen w-screen flex flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)] overflow-hidden select-none">
      {/* Minimal 42px Native Titlebar */}
      <header className="app-drag h-[42px] shrink-0 bg-[var(--bg-sidebar)] border-b border-[var(--border-hairline)] px-4 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="h-5 w-5 rounded-md bg-[var(--bg-elevated)] border border-[var(--border-strong)] flex items-center justify-center">
            <Activity className="h-3 w-3 text-[var(--accent)]" />
          </div>
          <span className="font-display text-[14px] font-bold tracking-wide text-[var(--text-primary)]">
            GameMode
          </span>
          <span className="inline-flex items-center gap-1.5 ml-1 text-[11px] font-medium text-[var(--text-secondary)]">
            <span
              className="h-1.5 w-1.5 rounded-full"
              style={{
                backgroundColor: isActive ? 'var(--status-active)' : 'var(--text-muted)'
              }}
            />
            {isActive
              ? appState?.snapshot?.detectedGame
                ? `Active · ${appState.snapshot.detectedGame}`
                : 'Active'
              : 'Standby'}
          </span>
        </div>

        <div className="app-no-drag flex items-center gap-1.5">
          {updateInfo?.updateAvailable && updateInfo.latestVersion && (
            <button
              onClick={() => {
                setSettingsSubTab('system');
                setActiveTab('tweaks');
              }}
              className="inline-flex items-center gap-1 rounded-md bg-[var(--accent-soft)] border border-[var(--accent-border)] px-2.5 py-1 text-[11px] font-medium text-[var(--accent)] hover:opacity-90 transition cursor-pointer"
              title="Open update settings"
            >
              <ArrowDownToLine className="h-3 w-3" />
              Update v{updateInfo.latestVersion}
            </button>
          )}
          {appState && (
            <button
              onClick={() => setPaletteOpen(true)}
              className="btn-subtle inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[11px] font-medium cursor-pointer text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              title="Open Command Palette (Ctrl+K)"
            >
              <Search className="h-3 w-3" />
              <span className="hidden sm:inline">Search</span>
              <kbd className="font-mono text-[10px] text-[var(--text-muted)] ml-0.5">Ctrl+K</kbd>
            </button>
          )}
          {appState && (
            <button
              onClick={() => setConsoleMode(true)}
              className="btn-subtle inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[11px] font-medium cursor-pointer"
              title="Open full-screen controller interface"
            >
              <Gamepad2 className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
              Console Mode
            </button>
          )}

          {appState && (
            appState.isAdmin ? (
              <span
                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-[var(--text-secondary)]"
                title="Running with Administrator privileges"
              >
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                Admin
              </span>
            ) : (
              <button
                onClick={() => void handleRelaunchAdmin()}
                title="Restart as Administrator for pausing Windows services, Standby purge & GPU power limits"
                className="inline-flex items-center gap-1 rounded-md bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/25 px-2.5 py-1 text-[11px] font-medium text-amber-300 transition cursor-pointer"
              >
                <ShieldAlert className="h-3 w-3" />
                Elevate
              </button>
            )
          )}

          <div className="flex items-center ml-2 pl-2 border-l border-[var(--border-hairline)]">
            <button
              onClick={() => window.gameModeApi.windowMinimize()}
              className="h-7 w-7 flex items-center justify-center rounded-md hover:bg-white/[0.06] text-[var(--text-muted)] hover:text-[var(--text-primary)] transition cursor-pointer"
              aria-label="Minimize"
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
            <button
              onClick={() => window.gameModeApi.windowMaximize()}
              className="h-7 w-7 flex items-center justify-center rounded-md hover:bg-white/[0.06] text-[var(--text-muted)] hover:text-[var(--text-primary)] transition cursor-pointer"
              aria-label="Maximize"
            >
              <Square className="h-3 w-3" />
            </button>
            <button
              onClick={() => window.gameModeApi.windowClose()}
              className="h-7 w-7 flex items-center justify-center rounded-md hover:bg-red-500/80 text-[var(--text-muted)] hover:text-white transition cursor-pointer"
              aria-label="Close"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Layout */}
      <div className="flex-1 flex overflow-hidden">
        {/* Refined 212px Sidebar */}
        <aside className="w-[212px] shrink-0 bg-[var(--bg-sidebar)] border-r border-[var(--border-hairline)] flex flex-col justify-between p-2.5">
          <nav className="space-y-0.5 pt-1">
            {navItems.map((item) => {
              const selected = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setActiveTab(item.id)}
                  className={`relative w-full flex items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] font-medium transition cursor-pointer ${
                    selected
                      ? 'bg-white/[0.07] text-[var(--text-primary)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-white/[0.035]'
                  }`}
                >
                  {selected && (
                    <span
                      className="absolute left-0 top-1.5 bottom-1.5 w-[2px] rounded-full"
                      style={{
                        backgroundColor: isActive ? 'var(--status-active)' : 'var(--accent)'
                      }}
                    />
                  )}
                  <span className={selected ? 'text-[var(--text-primary)]' : 'text-[var(--text-muted)]'}>
                    {item.icon}
                  </span>
                  <span>{item.label}</span>
                  {item.id === 'logs' && appState && appState.logs.length > 0 && (
                    <span className="ml-auto text-[11px] font-mono text-[var(--text-muted)] tabular-nums">
                      {appState.logs.length}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Quiet Live Telemetry Footer */}
          <SidebarTelemetryFooter appState={appState} />
        </aside>

        {/* Content Area */}
        <main className="flex-1 overflow-y-auto px-8 py-6">
          <div className="max-w-5xl mx-auto space-y-6">
            {appState?.staleSnapshotDetected && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-amber-500/10 border border-amber-500/25 px-4 py-3 text-xs text-amber-200">
                <div className="flex items-center gap-2.5">
                  <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0" />
                  <span>
                    Previous session did not exit cleanly. Restore your original Windows settings and resume suspended apps?
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => void handleRestore()}
                    className="rounded-lg bg-amber-400 hover:bg-amber-300 px-3 py-1.5 text-xs font-semibold text-zinc-950 transition cursor-pointer"
                  >
                    Restore
                  </button>
                  <button
                    onClick={() => void handleDismissStale()}
                    className="btn-subtle rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer"
                  >
                    Dismiss
                  </button>
                </div>
              </div>
            )}

            {!appState ? (
              <div className="h-64 flex items-center justify-center text-sm text-[var(--text-muted)]">
                Loading system telemetry…
              </div>
            ) : (
              <div key={activeTab} className="tab-enter space-y-6">
                {activeTab === 'dashboard' && (
                  <DashboardContainer
                    appState={appState}
                    onEngage={handleEngage}
                    onRestore={handleRestore}
                    onTrimRam={handleTrimRam}
                    onPurgeStandby={handlePurgeStandby}
                    onCleanShaders={handleCleanShaders}
                    onToggleOverlay={handleToggleOverlay}
                    onFlushDns={handleFlushDns}
                    onRefreshAudit={handleRefreshAudit}
                    onOpenSetting={handleOpenSetting}
                    onClearHistory={handleClearHistory}
                    onUpdateSettings={handleUpdateSettings}
                  />
                )}
                <Suspense
                  fallback={
                    <div className="h-48 flex items-center justify-center text-xs text-[var(--text-muted)]">
                      Loading…
                    </div>
                  }
                >
                  {activeTab === 'processes' && (
                    <ProcessManager
                      appState={appState}
                      onUpdateSettings={handleUpdateSettings}
                      onRefreshState={refreshState}
                      onPurgeStandby={handlePurgeStandby}
                    />
                  )}
                  {activeTab === 'tweaks' && (
                    <SystemTweaks
                      appState={appState}
                      initialSubTab={settingsSubTab}
                      updateInfo={updateInfo}
                      onUpdateInfoChange={setUpdateInfo}
                      onUpdateSettings={handleUpdateSettings}
                      onSetPowerPlan={handleSetPowerPlan}
                      onRelaunchAdmin={handleRelaunchAdmin}
                      onToggleOverlay={handleToggleOverlay}
                      onSetOverlayUnlocked={handleSetOverlayUnlocked}
                      onCleanShaders={handleCleanShaders}
                      onSetRefreshRate={handleSetRefreshRate}
                      onRefreshHardware={handleRefreshHardware}
                      onRefreshState={refreshState}
                    />
                  )}
                  {activeTab === 'games' && (
                    <GameAutoDetect
                      appState={appState}
                      onUpdateSettings={handleUpdateSettings}
                    />
                  )}
                  {activeTab === 'network' && (
                    <NetworkQos
                      appState={appState}
                      onUpdateSettings={handleUpdateSettings}
                    />
                  )}
                  {activeTab === 'startup' && (
                    <StartupManager
                      appState={appState}
                      onRelaunchAdmin={handleRelaunchAdmin}
                    />
                  )}
                  {activeTab === 'logs' && (
                    <ActivityLog logs={appState.logs} onClear={handleClearLogs} />
                  )}
                </Suspense>
              </div>
            )}
          </div>
        </main>
      </div>

      {paletteOpen && (
        <Suspense fallback={null}>
          <CommandPalette
            open={paletteOpen}
            appState={appState}
            onClose={() => setPaletteOpen(false)}
            onNavigate={(tab) => setActiveTab(tab)}
            onEnterConsoleMode={() => setConsoleMode(true)}
            onToggleGamingMode={isActive ? handleRestore : handleEngage}
            onToggleOverlay={handleToggleOverlay}
            onPurgeStandby={handlePurgeStandby}
            onTrimRam={handleTrimRam}
            onCleanShaders={handleCleanShaders}
            onFlushDns={handleFlushDns}
          />
        </Suspense>
      )}

      {showDesktopBoot && (
        <Suspense fallback={null}>
          <BootIntro
            variant="desktop"
            onComplete={handleDesktopBootComplete}
          />
        </Suspense>
      )}
    </div>
  );
}
