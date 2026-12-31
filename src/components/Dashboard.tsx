import React, { useEffect, useState } from 'react';
import {
  Activity,
  ArrowUpRight,
  Check,
  Download,
  Flame,
  Layers,
  Monitor,
  Pause,
  Play,
  Power,
  RefreshCw,
  Shield,
  Trash2,
  Wifi,
  Zap
} from 'lucide-react';
import type {
  AdvisorInsight,
  AppSettings,
  AppState,
  NetworkBurstResult,
  ShaderCacheCleanResult,
  StandbyPurgeResult,
  TelemetrySnapshot
} from '../../electron/types';
import { ActiveSessionInspector } from './ActiveSessionInspector';
import { SessionComparePanel, SessionTimelineChart } from './SessionAnalytics';
import { Sparkline } from './Sparkline';

interface DashboardProps {
  appState: AppState;
  telemetry: TelemetrySnapshot | null;
  cpuHistory: number[];
  ramHistory: number[];
  gpuHistory: number[];
  pingHistory: number[];
  onEngage: () => Promise<void>;
  onRestore: () => Promise<void>;
  onTrimRam: () => Promise<void>;
  onPurgeStandby: () => Promise<StandbyPurgeResult>;
  onCleanShaders: () => Promise<ShaderCacheCleanResult>;
  onToggleOverlay: () => Promise<boolean>;
  onFlushDns: () => Promise<void>;
  onRefreshTelemetry: () => Promise<void>;
  onRefreshAudit: () => Promise<void>;
  onOpenSetting: (uri: string) => Promise<void>;
  onClearHistory: () => Promise<void>;
  onUpdateSettings: (partial: Partial<AppSettings>) => Promise<void>;
}

function formatDuration(sec: number): string {
  if (sec < 60) return `${sec}s`;
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  if (m < 60) return `${m}m ${s}s`;
  const h = Math.floor(m / 60);
  return `${h}h ${m % 60}m`;
}

export const Dashboard: React.FC<DashboardProps> = ({
  appState,
  telemetry,
  cpuHistory,
  ramHistory,
  gpuHistory,
  pingHistory,
  onEngage,
  onRestore,
  onTrimRam,
  onPurgeStandby,
  onCleanShaders,
  onToggleOverlay,
  onFlushDns,
  onRefreshTelemetry,
  onRefreshAudit,
  onOpenSetting,
  onClearHistory,
  onUpdateSettings
}) => {
  const [busyAction, setBusyAction] = useState<
    'toggle' | 'trim' | 'standby' | 'shader' | 'dns' | 'refresh' | 'audit' | 'nettest' | null
  >(null);
  const [toast, setToast] = useState<string | null>(null);
  const [burstResult, setBurstResult] = useState<NetworkBurstResult | null>(null);
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [selectedTimelineId, setSelectedTimelineId] = useState<string | null>(null);
  const [paused, setPaused] = useState(false);
  const [frozenCharts, setFrozenCharts] = useState<{
    cpu: number[];
    ram: number[];
    gpu: number[];
    ping: number[];
  } | null>(null);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const [elapsedText, setElapsedText] = useState('00:00');
  const toastTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  const handleApplyInsight = async (insight: AdvisorInsight) => {
    if (insight.actionType === 'set_profile' && insight.targetGame && insight.targetPreset) {
      const targetLower = insight.targetGame.toLowerCase();
      const existing = appState.settings.gameProfiles.find(
        (p) => p.exeName.toLowerCase() === targetLower
      );
      const filtered = appState.settings.gameProfiles.filter(
        (p) => p.exeName.toLowerCase() !== targetLower
      );
      await onUpdateSettings({
        gameProfiles: [
          ...filtered,
          existing
            ? { ...existing, preset: insight.targetPreset }
            : { exeName: insight.targetGame, preset: insight.targetPreset }
        ]
      });
      showToast(`Applied ${insight.targetPreset.replace('_', ' ')} profile to ${insight.targetGame}.`);
    } else if (insight.actionType === 'enable_islc') {
      await onUpdateSettings({ standbyAutoCleanEnabled: true });
      showToast('Enabled ISLC Standby Auto-Clean.');
    }
  };

  const active = appState.gamingModeActive;

  useEffect(() => {
    if (!active || !appState.snapshot?.activatedAt) {
      setElapsedText('00:00');
      return;
    }
    const startMs = new Date(appState.snapshot.activatedAt).getTime();
    const tick = () => {
      const totalSec = Math.max(0, Math.floor((Date.now() - startMs) / 1000));
      const h = Math.floor(totalSec / 3600);
      const m = Math.floor((totalSec % 3600) / 60);
      const s = totalSec % 60;
      const pad = (n: number) => String(n).padStart(2, '0');
      setElapsedText(h > 0 ? `${pad(h)}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`);
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [active, appState.snapshot?.activatedAt]);

  useEffect(() => {
    if (!confirmClearOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setConfirmClearOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [confirmClearOpen]);

  const togglePause = () => {
    if (!paused) {
      setFrozenCharts({
        cpu: [...cpuHistory],
        ram: [...ramHistory],
        gpu: [...gpuHistory],
        ping: [...pingHistory]
      });
      setPaused(true);
    } else {
      setFrozenCharts(null);
      setPaused(false);
    }
  };

  const chartCpu = paused && frozenCharts ? frozenCharts.cpu : cpuHistory;
  const chartRam = paused && frozenCharts ? frozenCharts.ram : ramHistory;
  const chartGpu = paused && frozenCharts ? frozenCharts.gpu : gpuHistory;
  const chartPing = paused && frozenCharts ? frozenCharts.ping : pingHistory;

  const showToast = (msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => {
      toastTimerRef.current = null;
      setToast(null);
    }, 3500);
  };

  const handleToggle = async () => {
    setBusyAction('toggle');
    try {
      if (active) {
        await onRestore();
        showToast('System restored to pre-gaming state.');
      } else {
        await onEngage();
        showToast('Gaming Mode engaged — snapshot saved.');
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleTrim = async () => {
    setBusyAction('trim');
    try {
      await onTrimRam();
      showToast('RAM trimmed (active games excluded).');
    } finally {
      setBusyAction(null);
    }
  };

  const handleStandby = async () => {
    setBusyAction('standby');
    try {
      const res = await onPurgeStandby();
      showToast(res.message);
    } finally {
      setBusyAction(null);
    }
  };

  const handleCleanShaders = async () => {
    setBusyAction('shader');
    try {
      const res = await onCleanShaders();
      showToast(`Cleaned ${res.filesDeleted} shader files (${res.freedMB} MB freed).`);
    } finally {
      setBusyAction(null);
    }
  };

  const handleNetworkTest = async () => {
    setBusyAction('nettest');
    try {
      const res = await window.gameModeApi.runNetworkBurstTest(appState.settings.pingHost);
      setBurstResult(res);
    } finally {
      setBusyAction(null);
    }
  };

  const handleToggleBenchmark = async () => {
    if (appState.benchmark.running) {
      const res = await window.gameModeApi.stopBenchmark();
      if (res) {
        showToast(
          `Benchmark saved: ${res.avgFps ?? '—'} FPS avg · ${res.low1PercentFps ?? '—'} 1% low · ${res.stutterCount ?? 0} stutters.`
        );
      }
    } else {
      await window.gameModeApi.startBenchmark(60);
      showToast('Started 60s benchmark capture.');
    }
  };

  const handleExportHistory = async (format: 'csv' | 'json') => {
    const res = await window.gameModeApi.exportSessionHistory(format);
    if (res.ok) showToast(`Exported session history (${format.toUpperCase()}).`);
  };

  const toggleCompare = (id: string) => {
    setCompareIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 2) return [prev[1], id];
      return [...prev, id];
    });
  };

  const comparedSessions = compareIds
    .map((id) => appState.sessionHistory.find((s) => s.id === id))
    .filter((s): s is NonNullable<typeof s> => Boolean(s));

  const ramUsedGB = telemetry ? (telemetry.ramUsedMB / 1024).toFixed(1) : '—';
  const ramTotalGB = telemetry ? (telemetry.ramTotalMB / 1024).toFixed(1) : '—';
  const gpu = telemetry?.gpu;
  const net = telemetry?.network;
  const isGpuHot = Boolean(
    gpu?.available &&
      (gpu.thermalThrottling ||
        (gpu.tempC !== null &&
          appState.settings.thermalAlertTempC > 0 &&
          gpu.tempC >= appState.settings.thermalAlertTempC))
  );
  const activePlanName =
    telemetry?.activePowerPlan?.name ||
    appState.powerPlans.find((p) => p.isActive)?.name ||
    'Unknown';
  const audit = appState.healthAudit;
  const dscpCount = appState.snapshot?.appliedDscpPolicies?.length ?? 0;
  const ramTargetPct = telemetry && telemetry.ramTotalMB > 0
    ? Math.min(98, Math.max(10, Math.round(((telemetry.ramTotalMB - appState.settings.standbyFreeRamThresholdMB) / telemetry.ramTotalMB) * 100)))
    : 75;
  const gpuTempPct = gpu?.available && gpu.tempC !== null ? Math.min(100, Math.max(0, gpu.tempC)) : 0;
  const gpuTargetTemp = Math.min(98, Math.max(50, appState.settings.thermalAlertTempC || 85));

  return (
    <div className="space-y-6">
      {/* Precision Hero Strip with subtle ambient wash */}
      <section
        className="card relative overflow-hidden"
        style={active ? { borderTopColor: 'var(--status-active)', borderTopWidth: '2px' } : undefined}
      >
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background: active
              ? 'radial-gradient(ellipse 60% 80% at 15% 0%, rgba(34, 197, 94, 0.12), transparent 65%)'
              : 'radial-gradient(ellipse 55% 80% at 15% 0%, var(--accent-soft), transparent 65%)'
          }}
        />
        <div className="relative p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
              <span
                className="h-1.5 w-1.5 rounded-full"
                style={{
                  backgroundColor: active ? 'var(--status-active)' : 'var(--accent)'
                }}
              />
              <span>{active ? 'Session Active' : 'Ready'}</span>
              {active && (
                <span className="rounded bg-emerald-500/15 border border-emerald-500/25 px-1.5 py-0.5 font-mono text-[10px] text-emerald-300 tabular-nums">
                  {elapsedText}
                </span>
              )}
              {active && appState.snapshot?.detectedGame && (
                <span className="text-[var(--text-secondary)] normal-case tracking-normal">
                  · {appState.snapshot.detectedGame}
                </span>
              )}
              {active && appState.timerResolutionActiveMs > 0 && (
                <span className="font-mono text-[var(--text-secondary)] normal-case">
                  · {appState.timerResolutionActiveMs}ms
                </span>
              )}
              {active && dscpCount > 0 && (
                <span className="inline-flex items-center gap-1 rounded bg-white/[0.06] border border-[var(--border-hairline)] px-1.5 py-0.5 font-mono text-[10px] text-emerald-300 normal-case">
                  <Shield className="h-2.5 w-2.5" /> DSCP 46 ({dscpCount})
                </span>
              )}
            </div>

            <h1 className="font-display text-[26px] font-bold tracking-tight text-[var(--text-primary)] leading-tight">
              {active ? 'Performance mode is active' : 'System overview'}
            </h1>
            <p className="text-[13px] text-[var(--text-secondary)] max-w-lg">
              {active
                ? `Running ${activePlanName}. All power, display, audio, DSCP, and background app changes revert automatically on restore.`
                : `Active plan: ${activePlanName}. Engage to snapshot your configuration and optimize laptop resources safely.`}
            </p>
          </div>

          <button
            onClick={() => void handleToggle()}
            disabled={busyAction === 'toggle'}
            className={`inline-flex items-center justify-center gap-2 rounded-lg px-5 py-2.5 text-[13px] shrink-0 cursor-pointer disabled:opacity-50 ${
              active
                ? 'bg-white text-zinc-950 font-semibold hover:bg-zinc-200 transition'
                : 'btn-accent'
            }`}
          >
            <Power className="h-4 w-4" />
            <span>
              {busyAction === 'toggle'
                ? active
                  ? 'Restoring…'
                  : 'Optimizing…'
                : active
                ? 'Restore System'
                : 'Engage Gaming Mode'}
            </span>
          </button>
        </div>

        {/* Quiet Monochrome Quick Action Bar */}
        <div className="px-6 py-3 border-t border-[var(--border-hairline)] bg-white/[0.015] flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              onClick={() => void onToggleOverlay()}
              className="btn-subtle inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[11px] font-medium cursor-pointer"
            >
              <Monitor className="h-3 w-3 text-[var(--text-muted)]" />
              {appState.overlayVisible ? 'Hide HUD' : 'Show HUD'}
            </button>
            <button
              onClick={() => void handleStandby()}
              disabled={busyAction === 'standby'}
              className="btn-subtle inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[11px] font-medium cursor-pointer disabled:opacity-50"
            >
              <Layers className="h-3 w-3 text-[var(--text-muted)]" />
              {busyAction === 'standby' ? 'Purging…' : 'Purge Standby'}
            </button>
            <button
              onClick={() => void handleTrim()}
              disabled={busyAction === 'trim'}
              className="btn-subtle inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[11px] font-medium cursor-pointer disabled:opacity-50"
            >
              <Zap className="h-3 w-3 text-[var(--text-muted)]" />
              Trim RAM
            </button>
            <button
              onClick={() => void handleCleanShaders()}
              disabled={busyAction === 'shader'}
              className="btn-subtle inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[11px] font-medium cursor-pointer disabled:opacity-50"
            >
              <Trash2 className="h-3 w-3 text-[var(--text-muted)]" />
              Shader Cache
            </button>
            <button
              onClick={() => void onFlushDns()}
              className="btn-subtle inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[11px] font-medium cursor-pointer"
            >
              <Wifi className="h-3 w-3 text-[var(--text-muted)]" />
              Flush DNS
            </button>
            <button
              onClick={() => void handleNetworkTest()}
              disabled={busyAction === 'nettest'}
              className="btn-subtle inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[11px] font-medium cursor-pointer disabled:opacity-50"
            >
              <Activity className="h-3 w-3 text-[var(--text-muted)]" />
              {busyAction === 'nettest' ? 'Testing…' : 'Ping Test'}
            </button>
            <button
              onClick={() => void handleToggleBenchmark()}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[11px] font-medium cursor-pointer transition ${
                appState.benchmark.running
                  ? 'bg-amber-500/20 border border-amber-400/40 text-amber-300'
                  : 'btn-subtle'
              }`}
              title="Capture a 60-second FPS/frametime/thermal benchmark saved to Recent Sessions"
            >
              <Flame className={`h-3 w-3 ${appState.benchmark.running ? 'animate-pulse text-amber-300' : 'text-[var(--text-muted)]'}`} />
              {appState.benchmark.running
                ? `Stop Bench (${appState.benchmark.elapsedSec}/${appState.benchmark.durationSec}s)`
                : '60s Benchmark'}
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              onClick={togglePause}
              className="btn-subtle inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[11px] font-medium cursor-pointer"
              title={paused ? 'Resume live telemetry charts' : 'Pause live telemetry charts for inspection'}
            >
              {paused ? <Play className="h-3 w-3 text-amber-400" /> : <Pause className="h-3 w-3 text-[var(--text-muted)]" />}
              {paused ? 'Resume Charts' : 'Pause'}
            </button>
            <button
              onClick={() => void onRefreshTelemetry()}
              className="text-[var(--text-muted)] hover:text-[var(--text-primary)] p-1.5 rounded-md hover:bg-white/[0.06] cursor-pointer transition"
              title="Refresh telemetry"
              aria-label="Refresh telemetry"
            >
              <RefreshCw className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </section>

      {active && appState.snapshot && (
        <ActiveSessionInspector
          snapshot={appState.snapshot}
          activePowerPlanName={activePlanName}
          onResumeSuspended={(exe) => {
            void window.gameModeApi.resumeSuspendedProcess(exe).then(() => {
              showToast(`Resumed ${exe}.`);
            });
          }}
        />
      )}

      {toast && (
        <div className="rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-strong)] px-3.5 py-2 text-xs text-[var(--text-primary)] inline-flex items-center gap-2">
          <Check className="h-3.5 w-3.5 text-emerald-400" />
          {toast}
        </div>
      )}

      {/* Pre-Match Network Burst Test Result */}
      {burstResult && (
        <div className="card px-5 py-3.5 flex flex-wrap items-center justify-between gap-4 text-xs">
          <div className="flex items-center gap-3">
            <span
              className={`font-semibold ${
                burstResult.grade === 'Excellent' || burstResult.grade === 'Good'
                  ? 'text-emerald-400'
                  : burstResult.grade === 'Fair'
                  ? 'text-amber-400'
                  : 'text-red-400'
              }`}
            >
              {burstResult.grade}
            </span>
            <span className="text-[var(--text-muted)]">
              {burstResult.host} · {burstResult.received}/{burstResult.sent} packets · {burstResult.packetLossPercent}% loss
            </span>
          </div>
          <div className="flex items-center gap-4 font-mono tabular-nums text-[var(--text-secondary)]">
            <span>min <strong className="text-[var(--text-primary)]">{burstResult.minMs ?? '—'}</strong></span>
            <span>avg <strong className="text-[var(--text-primary)]">{burstResult.avgMs ?? '—'}</strong></span>
            <span>p99 <strong className="text-[var(--text-primary)]">{burstResult.p99Ms ?? '—'}</strong></span>
            <span>max <strong className="text-[var(--text-primary)]">{burstResult.maxMs ?? '—'}</strong></span>
            <span>jitter <strong className="text-[var(--text-primary)]">{burstResult.jitterMs ?? '—'}ms</strong></span>
          </div>
        </div>
      )}

      {/* 4 Precision Telemetry Cards — Streaming area charts + bullet target gauges */}
      <section className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="card card-interactive p-4 flex flex-col justify-between gap-3">
          <div className="flex items-start justify-between">
            <div>
              <div className="text-[11px] font-medium uppercase tracking-wider text-[var(--text-muted)]">CPU</div>
              <div className="mt-1 font-display text-[28px] leading-none font-bold tabular-nums tracking-tight text-[var(--text-primary)]">
                {telemetry ? `${telemetry.cpuUsagePercent.toFixed(1)}%` : '—'}
              </div>
            </div>
            <span className="text-[10px] font-mono text-[var(--text-muted)] tabular-nums">
              {telemetry
                ? `${telemetry.cpuCores}T${telemetry.cpuTempC != null ? ` · ${Math.round(telemetry.cpuTempC)}°C` : ''}`
                : ''}
            </span>
          </div>
          <Sparkline
            data={chartCpu}
            color="var(--accent)"
            max={100}
            unit="%"
            anomalyThreshold={90}
            showLiveDot={!paused}
            ariaLabel="CPU usage over time"
          />
          <div className="text-[11px] text-[var(--text-muted)] truncate" title={telemetry?.cpuModel}>
            {telemetry?.cpuModel || 'Detecting…'}
          </div>
        </div>

        <div className="card card-interactive p-4 flex flex-col justify-between gap-3">
          <div className="flex items-start justify-between">
            <div>
              <div className="text-[11px] font-medium uppercase tracking-wider text-[var(--text-muted)]">Memory</div>
              <div className="mt-1 font-display text-[28px] leading-none font-bold tabular-nums tracking-tight text-[var(--text-primary)]">
                {telemetry ? `${telemetry.ramPercent.toFixed(1)}%` : '—'}
              </div>
            </div>
            <span className="text-[10px] font-mono text-[var(--text-muted)] tabular-nums">
              {ramUsedGB} / {ramTotalGB} GB
            </span>
          </div>
          <Sparkline
            data={chartRam}
            color="var(--text-secondary)"
            max={100}
            unit="%"
            anomalyThreshold={90}
            thresholdLine={ramTargetPct}
            showLiveDot={!paused}
            ariaLabel="Memory usage over time"
          />
          {/* Compact Bullet Target Gauge */}
          <div className="space-y-1">
            <div className="relative h-1.5 w-full rounded-full overflow-hidden flex bg-white/[0.06]">
              <div className="h-full bg-emerald-500/25" style={{ width: '60%' }} />
              <div className="h-full bg-amber-500/25" style={{ width: '25%' }} />
              <div className="h-full bg-red-500/25" style={{ width: '15%' }} />
              <div
                className="absolute inset-y-0 left-0 bg-[var(--text-primary)]/85 transition-all duration-300"
                style={{ width: `${Math.min(100, telemetry?.ramPercent ?? 0)}%` }}
              />
              <div
                className="absolute -top-0.5 -bottom-0.5 w-[2px] bg-[var(--accent)]"
                style={{ left: `${ramTargetPct}%` }}
                title="Standby auto-clean threshold"
              />
            </div>
            <div className="flex items-center justify-between text-[10px] font-mono text-[var(--text-muted)] tabular-nums">
              <span>
                {telemetry
                  ? `${Math.max(0, Math.round(((telemetry.ramTotalMB - telemetry.ramUsedMB) / 1024) * 10) / 10)} GB free`
                  : '—'}
              </span>
              <span>Clean &lt;{Math.round(appState.settings.standbyFreeRamThresholdMB / 1024)}GB</span>
            </div>
          </div>
        </div>

        <div
          className="card card-interactive p-4 flex flex-col justify-between gap-3"
          style={isGpuHot ? { borderColor: 'rgba(239, 68, 68, 0.45)' } : undefined}
        >
          <div className="flex items-start justify-between">
            <div>
              <div className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
                <span>GPU</span>
                {gpu?.available && gpu.source === 'windows-perf' && (
                  <span className="rounded bg-white/[0.06] px-1 py-0.2 text-[9px] font-mono normal-case tracking-normal text-[var(--text-secondary)]">
                    Perf
                  </span>
                )}
              </div>
              <div className="mt-1 font-display text-[28px] leading-none font-bold tabular-nums tracking-tight text-[var(--text-primary)]">
                {gpu?.available && gpu.usagePercent !== null ? `${gpu.usagePercent.toFixed(0)}%` : 'N/A'}
              </div>
            </div>
            <div className="text-right font-mono text-[10px] tabular-nums space-y-0.5">
              {gpu?.available && gpu.tempC !== null && (
                <div className={isGpuHot ? 'text-red-400 font-semibold' : 'text-[var(--text-secondary)]'}>
                  {Math.round(gpu.tempC)}°C
                </div>
              )}
              {gpu?.available && gpu.powerDrawW !== null && (
                <div className="text-[var(--text-muted)]">{gpu.powerDrawW.toFixed(0)}W</div>
              )}
            </div>
          </div>
          <Sparkline
            data={chartGpu}
            color={isGpuHot ? 'var(--status-danger)' : 'var(--accent)'}
            max={100}
            unit="%"
            anomalyThreshold={95}
            showLiveDot={!paused}
            ariaLabel="GPU usage over time"
          />
          {/* Compact Thermal Bullet Gauge */}
          <div className="space-y-1">
            <div className="relative h-1.5 w-full rounded-full overflow-hidden flex bg-white/[0.06]">
              <div className="h-full bg-emerald-500/25" style={{ width: '65%' }} />
              <div className="h-full bg-amber-500/25" style={{ width: '20%' }} />
              <div className="h-full bg-red-500/25" style={{ width: '15%' }} />
              <div
                className="absolute inset-y-0 left-0 transition-all duration-300"
                style={{
                  width: `${gpuTempPct}%`,
                  backgroundColor: isGpuHot ? 'var(--status-danger)' : 'var(--accent)'
                }}
              />
              <div
                className="absolute -top-0.5 -bottom-0.5 w-[2px] bg-white"
                style={{ left: `${gpuTargetTemp}%` }}
                title={`Alert threshold: ${gpuTargetTemp}°C`}
              />
            </div>
            <div className="flex items-center justify-between gap-2 text-[10px] font-mono text-[var(--text-muted)]">
              <span className="truncate">
                {gpu?.available && gpu.vramUsedMB !== null && gpu.vramTotalMB !== null
                  ? `${(gpu.vramUsedMB / 1024).toFixed(1)}/${(gpu.vramTotalMB / 1024).toFixed(1)}GB`
                  : gpu?.name || '—'}
              </span>
              {gpu?.thermalThrottling ? (
                <span className="inline-flex items-center gap-0.5 text-red-400 shrink-0 font-semibold">
                  <Flame className="h-3 w-3" /> Hot
                </span>
              ) : (
                <span className="shrink-0">Alert {gpuTargetTemp}°C</span>
              )}
            </div>
          </div>
        </div>

        <div className="card card-interactive p-4 flex flex-col justify-between gap-3">
          <div className="flex items-start justify-between">
            <div>
              <div className="text-[11px] font-medium uppercase tracking-wider text-[var(--text-muted)]">Network</div>
              <div className="mt-1 font-display text-[28px] leading-none font-bold tabular-nums tracking-tight text-[var(--text-primary)]">
                {net?.pingMs != null ? `${net.pingMs} ms` : '—'}
              </div>
            </div>
            <span className="text-[10px] font-mono text-[var(--text-muted)]">
              {net?.host || appState.settings.pingHost}
            </span>
          </div>
          <Sparkline
            data={chartPing}
            color={net?.pingMs != null && net.pingMs > 100 ? 'var(--status-danger)' : 'var(--text-secondary)'}
            max={Math.max(120, ...chartPing, 60)}
            unit="ms"
            anomalyThreshold={100}
            thresholdLine={60}
            showLiveDot={!paused}
            ariaLabel="Network ping over time"
          />
          <div className="text-[11px] font-mono text-[var(--text-muted)] tabular-nums">
            jitter {net?.jitterMs != null ? `${net.jitterMs}ms` : '—'} · loss {net?.packetLossPercent ?? 0}%
          </div>
        </div>
      </section>

      {/* Smart Thermal & Performance Advisor */}
      {appState.advisorInsights.length > 0 && (
        <section className="card overflow-hidden">
          <div className="px-5 py-3 border-b border-[var(--border-hairline)] text-[12px] font-semibold text-[var(--text-primary)]">
            Smart Advisor
          </div>
          <div className="divide-y divide-[var(--border-hairline)]">
            {appState.advisorInsights.map((insight) => (
              <div key={insight.id} className="px-5 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex items-start gap-2.5">
                  <span
                    className="h-1.5 w-1.5 rounded-full mt-1.5 shrink-0"
                    style={{ backgroundColor: insight.severity === 'warn' ? 'var(--status-warn)' : 'var(--accent)' }}
                  />
                  <div>
                    <div className="font-medium text-[var(--text-primary)]">{insight.title}</div>
                    <div className="text-[11px] text-[var(--text-muted)] mt-0.5">{insight.detail}</div>
                  </div>
                </div>
                {insight.actionLabel && (
                  <button
                    onClick={() => void handleApplyInsight(insight)}
                    className="btn-subtle rounded-md px-3 py-1.5 text-[11px] font-medium cursor-pointer shrink-0"
                  >
                    {insight.actionLabel}
                  </button>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Bottom 2-Column Section — Hairline dividers instead of nested boxes */}
      <section className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <div className="card overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[var(--border-hairline)] flex items-center justify-between">
            <h2 className="text-[13px] font-semibold text-[var(--text-primary)]">
              Windows readiness
            </h2>
            <button
              onClick={() => void onRefreshAudit()}
              className="text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer transition"
            >
              Re-scan
            </button>
          </div>
          <div className="divide-y divide-[var(--border-hairline)] text-xs">
            <div className="px-5 py-3 flex items-center justify-between gap-4">
              <div>
                <div className="font-medium text-[var(--text-primary)]">GPU scheduling (HAGS)</div>
                <div className="text-[11px] text-[var(--text-muted)]">Lowers frame latency by 2–5 ms</div>
              </div>
              <div className="flex items-center gap-2.5">
                <span className={`font-medium ${audit?.hagsEnabled ? 'text-emerald-400' : 'text-[var(--text-secondary)]'}`}>
                  {audit?.hagsEnabled === true ? 'On' : audit?.hagsEnabled === false ? 'Off' : 'Unknown'}
                </span>
                <button
                  onClick={() => void onOpenSetting('ms-settings:display-advancedgraphics')}
                  className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                  aria-label="Open Graphics Settings"
                >
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <div className="px-5 py-3 flex items-center justify-between gap-4">
              <div>
                <div className="font-medium text-[var(--text-primary)]">Windowed game optimizations</div>
                <div className="text-[11px] text-[var(--text-muted)]">Flip-model presentation for borderless apps</div>
              </div>
              <div className="flex items-center gap-2.5">
                <span className={`font-medium ${audit?.windowedOptEnabled ? 'text-emerald-400' : 'text-[var(--text-secondary)]'}`}>
                  {audit?.windowedOptEnabled === true ? 'On' : audit?.windowedOptEnabled === false ? 'Off' : 'Default'}
                </span>
                <button
                  onClick={() => void onOpenSetting('ms-settings:display-advancedgraphics')}
                  className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                  aria-label="Open Graphics Settings"
                >
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <div className="px-5 py-3 flex items-center justify-between gap-4">
              <div>
                <div className="font-medium text-[var(--text-primary)]">Memory Integrity (VBS)</div>
                <div className="text-[11px] text-[var(--text-muted)]">Disabling lifts 1% lows ~5–15% (security trade-off)</div>
              </div>
              <div className="flex items-center gap-2.5">
                <span className={`font-medium ${audit?.vbsEnabled ? 'text-amber-400' : 'text-emerald-400'}`}>
                  {audit?.vbsEnabled === true ? 'Active' : audit?.vbsEnabled === false ? 'Off' : 'Unknown'}
                </span>
                <button
                  onClick={() => void onOpenSetting('windowsdefender://coreisolation/')}
                  className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                  aria-label="Open Core Isolation"
                >
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <div className="px-5 py-3 flex items-center justify-between gap-4">
              <div>
                <div className="font-medium text-[var(--text-primary)]">Display FPS cap advisor</div>
                <div className="text-[11px] text-[var(--text-muted)]">3 FPS below refresh avoids GPU queue lag</div>
              </div>
              <span className="font-mono font-medium text-[var(--text-primary)] tabular-nums">
                {audit?.displayRefreshHz ? `${audit.displayRefreshHz} Hz → ${audit.recommendedFpsCap}` : '—'}
              </span>
            </div>

            {appState.batteryHealth?.present && (
              <div className="px-5 py-3 flex items-center justify-between gap-4">
                <div>
                  <div className="font-medium text-[var(--text-primary)]">Battery health</div>
                  <div className="text-[11px] text-[var(--text-muted)]">
                    {appState.batteryHealth.isDischargingOnAc
                      ? 'Draining while plugged in — check charger wattage'
                      : appState.batteryHealth.chargePercent !== null
                      ? `Charge ${appState.batteryHealth.chargePercent}%${appState.batteryHealth.isCharging ? ' (charging)' : ''}`
                      : 'Design vs full-charge capacity'}
                  </div>
                </div>
                <span
                  className={`font-mono font-medium tabular-nums ${
                    appState.batteryHealth.isDischargingOnAc
                      ? 'text-amber-400'
                      : 'text-[var(--text-primary)]'
                  }`}
                >
                  {appState.batteryHealth.healthPercent !== null
                    ? `${appState.batteryHealth.healthPercent}%`
                    : '—'}
                </span>
              </div>
            )}
          </div>
        </div>

        <div className="card overflow-hidden flex flex-col">
          <div className="px-5 py-3.5 border-b border-[var(--border-hairline)] flex items-center justify-between gap-2">
            <h2 className="text-[13px] font-semibold text-[var(--text-primary)]">
              Recent sessions
            </h2>
            {appState.sessionHistory.length > 0 && (
              <div className="flex items-center gap-2 text-[11px]">
                <button
                  onClick={() => void handleExportHistory('csv')}
                  className="inline-flex items-center gap-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  <Download className="h-3 w-3" /> CSV
                </button>
                <button
                  onClick={() => void handleExportHistory('json')}
                  className="inline-flex items-center gap-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  <Download className="h-3 w-3" /> JSON
                </button>
                <button
                  onClick={() => setConfirmClearOpen(true)}
                  className="text-[var(--text-muted)] hover:text-red-400 cursor-pointer"
                  aria-label="Clear history"
                  title="Clear session history"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            )}
          </div>

          {appState.sessionHistory.length === 0 ? (
            <div className="flex-1 flex items-center justify-center px-6 py-10 text-center text-xs text-[var(--text-muted)]">
              Finish a session to track duration, FPS, temps, and compare runs side by side.
            </div>
          ) : (
            <div className="divide-y divide-[var(--border-hairline)] max-h-[210px] overflow-y-auto">
              {appState.sessionHistory.slice(0, 10).map((s) => {
                const checked = compareIds.includes(s.id);
                return (
                  <label
                    key={s.id}
                    className={`px-5 py-2.5 flex items-center justify-between gap-3 text-xs cursor-pointer transition ${
                      checked ? 'bg-[var(--accent-soft)]' : 'hover:bg-white/[0.02]'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleCompare(s.id)}
                        className="accent-[var(--accent)]"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="font-medium text-[var(--text-primary)] truncate">
                            {s.detectedGame || 'Manual session'}
                          </span>
                          {s.isBenchmark && (
                            <span className="shrink-0 rounded bg-amber-500/15 border border-amber-400/30 px-1.5 py-0.2 text-[9px] font-mono text-amber-300">
                              BENCH
                            </span>
                          )}
                          {s.appliedProfilePreset && s.appliedProfilePreset !== 'default' && (
                            <span className="shrink-0 rounded bg-white/[0.06] border border-[var(--border-hairline)] px-1.5 py-0.2 text-[9px] font-mono text-[var(--text-secondary)]">
                              {s.appliedProfilePreset === 'competitive' ? 'COMP' : 'COOL'}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] font-mono text-[var(--text-muted)] tabular-nums">
                          {formatDuration(s.durationSec)} · CPU {s.avgCpuPercent}%
                          {s.avgFps != null ? ` · ${Math.round(s.avgFps)} FPS` : ''}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-3 font-mono text-[11px] tabular-nums shrink-0 text-[var(--text-secondary)]">
                      {s.timeline && s.timeline.length >= 2 && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.preventDefault();
                            setSelectedTimelineId(selectedTimelineId === s.id ? null : s.id);
                          }}
                          className="text-[var(--accent)] hover:underline cursor-pointer"
                        >
                          {selectedTimelineId === s.id ? 'Hide' : 'Graph'}
                        </button>
                      )}
                      {s.peakGpuTempC !== null && <span>{Math.round(s.peakGpuTempC)}°C</span>}
                      <span>+{s.ramFreedMB}MB</span>
                    </div>
                  </label>
                );
              })}
            </div>
          )}

          {selectedTimelineId && (() => {
            const target = appState.sessionHistory.find((x) => x.id === selectedTimelineId);
            if (!target?.timeline || target.timeline.length < 2) return null;
            return (
              <SessionTimelineChart
                session={target}
                onClose={() => setSelectedTimelineId(null)}
              />
            );
          })()}

          {comparedSessions.length === 2 && (
            <SessionComparePanel
              sessionA={comparedSessions[0]}
              sessionB={comparedSessions[1]}
              onSwap={() => setCompareIds(([a, b]) => [b, a])}
              onClear={() => setCompareIds([])}
            />
          )}
        </div>
      </section>

      {/* Safe Destructive Confirmation Dialog */}
      {confirmClearOpen && (
        <div
          className="cinema-backdrop-fade fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm px-4"
          onClick={() => setConfirmClearOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Clear session history"
            className="cinema-view-enter w-full max-w-sm rounded-2xl bg-[#101015] border border-[var(--border-strong)] p-5 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="space-y-1">
              <h3 className="font-display text-base font-bold text-[var(--text-primary)]">
                Clear session history?
              </h3>
              <p className="text-xs text-[var(--text-secondary)]">
                This permanently removes {appState.sessionHistory.length} recorded gaming session(s) and their FPS/temperature timelines.
              </p>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                onClick={() => setConfirmClearOpen(false)}
                className="btn-subtle rounded-lg px-3.5 py-1.5 text-xs font-medium cursor-pointer"
              >
                Keep history
              </button>
              <button
                onClick={() => {
                  setConfirmClearOpen(false);
                  void onClearHistory();
                  showToast('Session history cleared.');
                }}
                className="rounded-lg bg-red-500 hover:bg-red-400 px-3.5 py-1.5 text-xs font-semibold text-white transition cursor-pointer"
              >
                Clear history
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
