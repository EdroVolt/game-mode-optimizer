import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, Layers, RefreshCw, Search, Shield, Trash2, Zap } from 'lucide-react';
import type {
  AppSettings,
  AppState,
  ProcessGroup,
  ProcessPriorityLevel,
  ProcessRule,
  StandbyPurgeResult
} from '../../electron/types';

interface ProcessManagerProps {
  appState: AppState;
  onUpdateSettings: (partial: Partial<AppSettings>) => Promise<void>;
  onRefreshState: () => Promise<void>;
  onPurgeStandby: () => Promise<StandbyPurgeResult>;
}

export const ProcessManager: React.FC<ProcessManagerProps> = ({
  appState,
  onUpdateSettings,
  onRefreshState,
  onPurgeStandby
}) => {
  const [processes, setProcesses] = useState<ProcessGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [targetsOnly, setTargetsOnly] = useState(false);
  const [trimming, setTrimming] = useState(false);
  const [purging, setPurging] = useState(false);
  const [closingName, setClosingName] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const noticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
    };
  }, []);

  const loadProcesses = useCallback(async () => {
    setLoading(true);
    try {
      setProcesses(await window.gameModeApi.listProcesses());
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadProcesses();
  }, [loadProcesses, appState.settings.killTargets, appState.settings.safelist]);

  const showNotice = (msg: string) => {
    setNotice(msg);
    if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = setTimeout(() => {
      noticeTimerRef.current = null;
      setNotice(null);
    }, 3500);
  };

  const handleTrimRam = async () => {
    setTrimming(true);
    try {
      const res = await window.gameModeApi.trimRam();
      showNotice(`Trimmed ${res.trimmedCount} processes (~${res.freedMB} MB freed).`);
      await loadProcesses();
    } finally {
      setTrimming(false);
    }
  };

  const handlePurgeStandby = async () => {
    setPurging(true);
    try {
      const res = await onPurgeStandby();
      showNotice(res.message);
    } finally {
      setPurging(false);
    }
  };

  const handleCloseNow = async (name: string) => {
    setClosingName(name);
    try {
      const res = await window.gameModeApi.closeProcess(name);
      showNotice(res.closed.length > 0 ? `Closed ${res.closed.join(', ')}.` : `Skipped ${name}: ${res.failed[0]?.reason || 'Protected'}`);
      await loadProcesses();
      await onRefreshState();
    } finally {
      setClosingName(null);
    }
  };

  const toggleKillTarget = async (name: string) => {
    const lower = name.toLowerCase();
    const exists = appState.settings.killTargets.some((t) => t.toLowerCase() === lower);
    await onUpdateSettings({
      killTargets: exists ? appState.settings.killTargets.filter((t) => t.toLowerCase() !== lower) : [...appState.settings.killTargets, name],
      safelist: appState.settings.safelist.filter((s) => s.toLowerCase() !== lower)
    });
  };

  const toggleSafelist = async (name: string) => {
    const lower = name.toLowerCase();
    const exists = appState.settings.safelist.some((s) => s.toLowerCase() === lower);
    await onUpdateSettings({
      safelist: exists ? appState.settings.safelist.filter((s) => s.toLowerCase() !== lower) : [...appState.settings.safelist, name],
      killTargets: exists ? appState.settings.killTargets : appState.settings.killTargets.filter((t) => t.toLowerCase() !== lower)
    });
  };

  const getProcessRule = (name: string): ProcessRule | undefined =>
    appState.settings.processRules.find((r) => r.exeName.toLowerCase() === name.toLowerCase());

  const upsertProcessRule = async (
    name: string,
    patch: Partial<Pick<ProcessRule, 'priority' | 'affinity'>>
  ) => {
    const lower = name.toLowerCase();
    const existing = getProcessRule(name);
    const next: ProcessRule = {
      exeName: existing?.exeName ?? name,
      priority: patch.priority ?? existing?.priority ?? 'Normal',
      affinity: patch.affinity ?? existing?.affinity ?? 'all'
    };
    const filtered = appState.settings.processRules.filter((r) => r.exeName.toLowerCase() !== lower);
    if (next.priority === 'Normal' && next.affinity === 'all') {
      await onUpdateSettings({ processRules: filtered });
    } else {
      await onUpdateSettings({ processRules: [...filtered, next] });
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return processes.filter((p) => {
      if (targetsOnly && !p.isKillTarget) return false;
      if (q && !p.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [processes, search, targetsOnly]);

  const totalMemMB = useMemo(() => Math.round(processes.reduce((acc, p) => acc + p.memoryMB, 0)), [processes]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[20px] font-semibold tracking-tight text-[var(--text-primary)]">Processes</h1>
          <p className="text-[13px] text-[var(--text-secondary)] mt-0.5">
            Active games are excluded from RAM trims. Critical Windows processes are locked.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button onClick={() => void handlePurgeStandby()} disabled={purging} className="btn-subtle inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer disabled:opacity-50">
            <Layers className="h-3.5 w-3.5 text-[var(--text-muted)]" />
            {purging ? 'Purging…' : 'Purge Standby'}
          </button>
          <button onClick={() => void handleTrimRam()} disabled={trimming} className="btn-accent inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs cursor-pointer disabled:opacity-50">
            <Zap className="h-3.5 w-3.5" />
            {trimming ? 'Trimming…' : 'Trim RAM'}
          </button>
          <button onClick={() => void loadProcesses()} className="btn-subtle rounded-lg p-1.5 cursor-pointer" aria-label="Refresh">
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {notice && (
        <div className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-strong)] px-3 py-1.5 text-xs text-[var(--text-primary)]">
          <Check className="h-3.5 w-3.5 text-emerald-400" />
          {notice}
        </div>
      )}

      <div className="card p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs">
          <span className="font-medium text-[var(--text-primary)]">Target app action</span>
          <span className="text-[var(--text-muted)] ml-2">Suspend keeps tabs open at 0% CPU and auto-resumes on exit.</span>
        </div>
        <div className="inline-flex rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)] p-0.5 text-xs">
          <button
            onClick={() => void onUpdateSettings({ backgroundAppAction: 'suspend' })}
            className={`rounded-md px-3 py-1 font-medium cursor-pointer transition ${
              appState.settings.backgroundAppAction === 'suspend'
                ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)] border border-[var(--border-strong)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] border border-transparent'
            }`}
          >
            Suspend & resume
          </button>
          <button
            onClick={() => void onUpdateSettings({ backgroundAppAction: 'close' })}
            className={`rounded-md px-3 py-1 font-medium cursor-pointer transition ${
              appState.settings.backgroundAppAction === 'close'
                ? 'bg-[var(--bg-elevated)] text-red-400 border border-[var(--border-strong)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] border border-transparent'
            }`}
          >
            Force close
          </button>
        </div>
      </div>

      <div className="card overflow-hidden">
        <div className="px-4 py-3 border-b border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--text-muted)]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter processes…"
              className="input-control w-full pl-8 pr-3 py-1.5 text-xs"
            />
          </div>
          <div className="flex items-center gap-4 text-xs text-[var(--text-muted)]">
            {appState.settings.processRules.length > 0 && (
              <button
                onClick={() => void onUpdateSettings({ processRules: [] })}
                className="text-[var(--accent)] hover:underline cursor-pointer"
                title="Clear all custom process priority/affinity rules"
              >
                {appState.settings.processRules.length} rule(s) · Clear
              </button>
            )}
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input type="checkbox" checked={targetsOnly} onChange={(e) => setTargetsOnly(e.target.checked)} className="accent-[var(--accent)]" />
              Targets only ({appState.settings.killTargets.length})
            </label>
            <span className="font-mono tabular-nums">{processes.length} · {(totalMemMB / 1024).toFixed(1)} GB</span>
          </div>
        </div>

        <div className="max-h-[460px] overflow-y-auto">
          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 bg-[var(--bg-surface)] border-b border-[var(--border-hairline)] text-[11px] font-medium text-[var(--text-muted)]">
              <tr>
                <th className="py-2.5 px-4">Application</th>
                <th className="py-2.5 px-3 text-right">Count</th>
                <th className="py-2.5 px-3 text-right">Memory</th>
                <th className="py-2.5 px-3">State</th>
                <th className="py-2.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-hairline)] text-xs">
              {filtered.map((proc) => (
                <tr key={proc.name.toLowerCase()} className="hover:bg-white/[0.025] transition-colors">
                  <td className="py-2.5 px-4 font-medium text-[var(--text-primary)]">{proc.name}</td>
                  <td className="py-2.5 px-3 text-right font-mono text-[var(--text-muted)] tabular-nums">{proc.pids.length}</td>
                  <td className="py-2.5 px-3 text-right font-mono text-[var(--text-secondary)] tabular-nums">{proc.memoryMB.toFixed(1)} MB</td>
                  <td className="py-2.5 px-3">
                    <div className="flex flex-wrap gap-1.5 text-[10px] font-medium">
                      {proc.isProtected && (
                        <span className="inline-flex items-center gap-1 text-[var(--text-muted)]">
                          <Shield className="h-2.5 w-2.5" /> System
                        </span>
                      )}
                      {proc.isKillTarget && <span className="text-red-400">{appState.settings.backgroundAppAction === 'suspend' ? 'Suspend' : 'Close'} target</span>}
                      {proc.isWatchedGame && <span className="text-emerald-400">Game</span>}
                    </div>
                  </td>
                  <td className="py-2.5 px-4 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      {!proc.isProtected && (() => {
                        const rule = getProcessRule(proc.name);
                        return (
                          <>
                            <select
                              value={rule?.priority || 'Normal'}
                              onChange={(e) =>
                                void upsertProcessRule(proc.name, {
                                  priority: e.target.value as ProcessPriorityLevel
                                })
                              }
                              className="input-control px-1.5 py-1 text-[10px]"
                              title="Persistent priority rule during Gaming Mode"
                              aria-label={`Priority rule for ${proc.name}`}
                            >
                              <option value="Normal">Pri: Auto</option>
                              <option value="Idle">Idle</option>
                              <option value="BelowNormal">Below</option>
                              <option value="AboveNormal">Above</option>
                              <option value="High">High</option>
                            </select>
                            <select
                              value={rule?.affinity || 'all'}
                              onChange={(e) =>
                                void upsertProcessRule(proc.name, {
                                  affinity: e.target.value as ProcessRule['affinity']
                                })
                              }
                              className="input-control px-1.5 py-1 text-[10px]"
                              title="Persistent CPU core affinity rule during Gaming Mode"
                              aria-label={`Affinity rule for ${proc.name}`}
                            >
                              <option value="all">Cores: All</option>
                              <option value="pcores">P-Cores</option>
                              <option value="ecores">E-Cores</option>
                            </select>
                          </>
                        );
                      })()}
                      <button
                        onClick={() => void toggleKillTarget(proc.name)}
                        disabled={proc.isProtected && !appState.settings.safelist.some((s) => s.toLowerCase() === proc.name.toLowerCase())}
                        className={`rounded-md px-2 py-1 text-[11px] font-medium cursor-pointer disabled:opacity-25 ${
                          proc.isKillTarget ? 'bg-red-500/15 text-red-300 border border-red-500/30' : 'btn-subtle'
                        }`}
                      >
                        {proc.isKillTarget ? 'Untarget' : 'Target'}
                      </button>
                      <button
                        onClick={() => void toggleSafelist(proc.name)}
                        className={`rounded-md px-2 py-1 text-[11px] font-medium cursor-pointer ${
                          appState.settings.safelist.some((s) => s.toLowerCase() === proc.name.toLowerCase())
                            ? 'bg-[var(--accent-soft)] text-[var(--accent)] border border-[var(--accent-border)]'
                            : 'btn-subtle text-[var(--text-muted)]'
                        }`}
                      >
                        Safe
                      </button>
                      <button
                        onClick={() => void handleCloseNow(proc.name)}
                        disabled={proc.isProtected || closingName === proc.name}
                        className="btn-subtle rounded-md p-1.5 text-[var(--text-muted)] hover:text-red-400 cursor-pointer disabled:opacity-25"
                        aria-label={`Close ${proc.name}`}
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
