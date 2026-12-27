import React, { useMemo, useState } from 'react';
import { Trash2 } from 'lucide-react';
import type { ActivityLogEntry, LogLevel } from '../../electron/types';

interface ActivityLogProps {
  logs: ActivityLogEntry[];
  onClear: () => Promise<void>;
}

const LEVEL_DOT: Record<LogLevel, string> = {
  info: '#38bdf8',
  success: '#22c55e',
  warn: '#f59e0b',
  error: '#ef4444'
};

export const ActivityLog: React.FC<ActivityLogProps> = ({ logs, onClear }) => {
  const [filter, setFilter] = useState<'all' | LogLevel>('all');
  const filtered = useMemo(() => (filter === 'all' ? logs : logs.filter((e) => e.level === filter)), [logs, filter]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[20px] font-semibold tracking-tight text-[var(--text-primary)]">Activity</h1>
          <p className="text-[13px] text-[var(--text-secondary)] mt-0.5">
            Audit trail of snapshots, tweaks, process changes, and restorations.
          </p>
        </div>
        <button onClick={() => void onClear()} disabled={logs.length === 0} className="btn-subtle inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer disabled:opacity-40">
          <Trash2 className="h-3.5 w-3.5" /> Clear
        </button>
      </div>

      <div className="inline-flex gap-1 rounded-xl bg-[var(--bg-sidebar)] border border-[var(--border-hairline)] p-1">
        {(['all', 'info', 'success', 'warn', 'error'] as const).map((lvl) => (
          <button
            key={lvl}
            onClick={() => setFilter(lvl)}
            className={`rounded-lg px-3 py-1 text-xs font-medium capitalize cursor-pointer transition ${
              filter === lvl ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)] border border-[var(--border-strong)]' : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] border border-transparent'
            }`}
          >
            {lvl}
          </button>
        ))}
      </div>

      <div className="card overflow-hidden">
        <div className="max-h-[500px] overflow-y-auto divide-y divide-[var(--border-hairline)]">
          {filtered.length === 0 ? (
            <div className="py-12 text-center text-xs text-[var(--text-muted)]">No activity entries.</div>
          ) : (
            filtered.map((entry) => (
              <div key={entry.id} className="px-4 py-2.5 flex items-start gap-3 text-xs hover:bg-white/[0.02]">
                <span className="h-1.5 w-1.5 rounded-full mt-1.5 shrink-0" style={{ backgroundColor: LEVEL_DOT[entry.level] }} />
                <span className="font-mono text-[var(--text-muted)] tabular-nums shrink-0">{new Date(entry.timestamp).toLocaleTimeString()}</span>
                <span className="font-mono text-[10px] uppercase text-[var(--text-muted)] shrink-0 mt-0.5 w-14">{entry.category}</span>
                <span className="text-[var(--text-primary)] leading-relaxed">{entry.message}</span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
