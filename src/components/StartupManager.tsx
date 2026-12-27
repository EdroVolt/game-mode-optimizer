import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Check, RefreshCw, Search, ShieldAlert } from 'lucide-react';
import type { AppState, StartupItem } from '../../electron/types';

interface StartupManagerProps {
  appState: AppState;
  onRelaunchAdmin: () => Promise<void>;
}

export const StartupManager: React.FC<StartupManagerProps> = ({ appState, onRelaunchAdmin }) => {
  const [items, setItems] = useState<StartupItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setItems(await window.gameModeApi.listStartupItems());
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleToggle = async (item: StartupItem) => {
    setBusyId(item.id);
    try {
      const res = await window.gameModeApi.toggleStartupItem(item, !item.enabled);
      setNotice(res.message);
      setTimeout(() => setNotice(null), 3500);
      await load();
    } finally {
      setBusyId(null);
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return q ? items.filter((i) => i.name.toLowerCase().includes(q) || i.command.toLowerCase().includes(q)) : items;
  }, [items, search]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[20px] font-semibold tracking-tight text-[var(--text-primary)]">Startup</h1>
          <p className="text-[13px] text-[var(--text-secondary)] mt-0.5">
            Disabled entries are backed up locally and can be restored anytime.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {!appState.isAdmin && (
            <button onClick={() => void onRelaunchAdmin()} className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500/10 border border-amber-500/25 px-3 py-1.5 text-xs font-medium text-amber-300 cursor-pointer">
              <ShieldAlert className="h-3.5 w-3.5" /> Elevate for HKLM
            </button>
          )}
          <button onClick={() => void load()} className="btn-subtle rounded-lg p-1.5 cursor-pointer" aria-label="Refresh">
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

      <div className="card overflow-hidden">
        <div className="px-4 py-3 border-b border-[var(--border-hairline)] flex items-center gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--text-muted)]" />
            <input type="text" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search startup items…" className="input-control w-full pl-8 pr-3 py-1.5 text-xs" />
          </div>
          <span className="text-xs font-mono text-[var(--text-muted)] tabular-nums">
            {items.filter((i) => i.enabled).length} / {items.length} enabled
          </span>
        </div>

        <div className="divide-y divide-[var(--border-hairline)] max-h-[500px] overflow-y-auto">
          {filtered.map((item) => (
            <div key={item.id} className="px-5 py-3 flex items-center justify-between gap-4 hover:bg-white/[0.02]">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="text-[13px] font-medium text-[var(--text-primary)] truncate">{item.name}</span>
                  <span className="text-[10px] font-mono text-[var(--text-muted)]">{item.scope}</span>
                </div>
                <div className="text-[11px] font-mono text-[var(--text-muted)] truncate mt-0.5" title={item.command}>
                  {item.command}
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={item.enabled}
                disabled={busyId === item.id}
                onClick={() => void handleToggle(item)}
                className="relative inline-flex h-5 w-9 shrink-0 rounded-full transition-colors cursor-pointer disabled:opacity-50"
                style={{ backgroundColor: item.enabled ? 'var(--accent)' : 'rgba(255,255,255,0.12)' }}
              >
                <span className={`pointer-events-none inline-block h-4 w-4 mt-0.5 rounded-full bg-white shadow transition-transform ${item.enabled ? 'translate-x-4.5' : 'translate-x-0.5'}`} />
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
