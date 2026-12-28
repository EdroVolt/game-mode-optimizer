import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Cpu,
  Gamepad2,
  Gauge,
  Layers,
  Monitor,
  Play,
  Power,
  Rocket,
  ScrollText,
  Search,
  Settings,
  Trash2,
  Wifi,
  Zap
} from 'lucide-react';
import type { AppState, DiscoveredGame } from '../../electron/types';

export type NavTabId = 'dashboard' | 'processes' | 'games' | 'network' | 'startup' | 'tweaks' | 'logs';

interface CommandItem {
  id: string;
  group: 'Navigation' | 'Quick Actions' | 'Installed Games';
  label: string;
  hint?: string;
  icon: React.ReactNode;
  run: () => void | Promise<void>;
}

interface CommandPaletteProps {
  open: boolean;
  appState: AppState | null;
  onClose: () => void;
  onNavigate: (tab: NavTabId) => void;
  onEnterConsoleMode: () => void;
  onToggleGamingMode: () => Promise<void>;
  onToggleOverlay: () => Promise<boolean>;
  onPurgeStandby: () => Promise<unknown>;
  onTrimRam: () => Promise<void>;
  onCleanShaders: () => Promise<unknown>;
  onFlushDns: () => Promise<void>;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  open,
  appState,
  onClose,
  onNavigate,
  onEnterConsoleMode,
  onToggleGamingMode,
  onToggleOverlay,
  onPurgeStandby,
  onTrimRam,
  onCleanShaders,
  onFlushDns
}) => {
  const [query, setQuery] = useState('');
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [games, setGames] = useState<DiscoveredGame[]>([]);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const openerRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (open) {
      openerRef.current = document.activeElement as HTMLElement | null;
      setQuery('');
      setSelectedIdx(0);
      requestAnimationFrame(() => inputRef.current?.focus());
      void window.gameModeApi.scanInstalledGames().then(setGames).catch(() => {});
    } else if (openerRef.current) {
      openerRef.current.focus?.();
      openerRef.current = null;
    }
  }, [open]);

  const items = useMemo<CommandItem[]>(() => {
    const active = appState?.gamingModeActive ?? false;
    const base: CommandItem[] = [
      {
        id: 'nav-console',
        group: 'Navigation',
        label: 'Open Console Mode',
        hint: 'PS5 Cinema Stage',
        icon: <Gamepad2 className="h-4 w-4 text-[var(--accent)]" />,
        run: () => onEnterConsoleMode()
      },
      {
        id: 'nav-dashboard',
        group: 'Navigation',
        label: 'Overview',
        hint: 'Dashboard',
        icon: <Gauge className="h-4 w-4" />,
        run: () => onNavigate('dashboard')
      },
      {
        id: 'nav-processes',
        group: 'Navigation',
        label: 'Processes',
        hint: 'Suspend / close apps',
        icon: <Cpu className="h-4 w-4" />,
        run: () => onNavigate('processes')
      },
      {
        id: 'nav-games',
        group: 'Navigation',
        label: 'Games Hub',
        hint: 'Library & profiles',
        icon: <Gamepad2 className="h-4 w-4" />,
        run: () => onNavigate('games')
      },
      {
        id: 'nav-network',
        group: 'Navigation',
        label: 'Network & Router QoS',
        hint: '50% caps & DSCP 46',
        icon: <Wifi className="h-4 w-4" />,
        run: () => onNavigate('network')
      },
      {
        id: 'nav-startup',
        group: 'Navigation',
        label: 'Startup Apps',
        hint: 'HKCU / HKLM',
        icon: <Rocket className="h-4 w-4" />,
        run: () => onNavigate('startup')
      },
      {
        id: 'nav-tweaks',
        group: 'Navigation',
        label: 'Settings',
        hint: 'Power, thermal, HUD',
        icon: <Settings className="h-4 w-4" />,
        run: () => onNavigate('tweaks')
      },
      {
        id: 'nav-logs',
        group: 'Navigation',
        label: 'Activity Log',
        hint: 'Session events',
        icon: <ScrollText className="h-4 w-4" />,
        run: () => onNavigate('logs')
      },
      {
        id: 'act-toggle',
        group: 'Quick Actions',
        label: active ? 'Restore Original System' : 'Engage Gaming Mode',
        hint: 'Ctrl+Shift+G',
        icon: <Power className="h-4 w-4 text-emerald-400" />,
        run: async () => { await onToggleGamingMode(); }
      },
      {
        id: 'act-hud',
        group: 'Quick Actions',
        label: appState?.overlayVisible ? 'Hide In-Game HUD' : 'Show In-Game HUD',
        hint: 'Ctrl+Shift+O',
        icon: <Monitor className="h-4 w-4" />,
        run: async () => { await onToggleOverlay(); }
      },
      {
        id: 'act-standby',
        group: 'Quick Actions',
        label: 'Purge Standby Memory List',
        hint: 'Admin',
        icon: <Layers className="h-4 w-4" />,
        run: async () => { await onPurgeStandby(); }
      },
      {
        id: 'act-trim',
        group: 'Quick Actions',
        label: 'Trim RAM Working Sets',
        hint: 'Game-safe',
        icon: <Zap className="h-4 w-4" />,
        run: async () => { await onTrimRam(); }
      },
      {
        id: 'act-shaders',
        group: 'Quick Actions',
        label: 'Clean Shader Caches',
        hint: 'DirectX & GPU',
        icon: <Trash2 className="h-4 w-4" />,
        run: async () => { await onCleanShaders(); }
      },
      {
        id: 'act-dns',
        group: 'Quick Actions',
        label: 'Flush DNS Cache',
        hint: 'Network',
        icon: <Wifi className="h-4 w-4" />,
        run: async () => { await onFlushDns(); }
      }
    ];

    const gameItems: CommandItem[] = games.map((g) => ({
      id: `game-${g.launcher}-${g.exeName}`,
      group: 'Installed Games',
      label: `Play ${g.title}`,
      hint: g.launcher,
      icon: <Play className="h-3.5 w-3.5 fill-current text-[var(--accent)]" />,
      run: async () => {
        await window.gameModeApi.launchGameOptimized({
          exeName: g.exeName,
          launchUri: g.launchUri,
          exePath: g.exePath
        });
      }
    }));

    return [...base, ...gameItems];
  }, [
    appState?.gamingModeActive,
    appState?.overlayVisible,
    games,
    onCleanShaders,
    onEnterConsoleMode,
    onFlushDns,
    onNavigate,
    onPurgeStandby,
    onToggleGamingMode,
    onToggleOverlay,
    onTrimRam
  ]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (i) =>
        i.label.toLowerCase().includes(q) ||
        (i.hint && i.hint.toLowerCase().includes(q)) ||
        i.group.toLowerCase().includes(q)
    );
  }, [items, query]);

  useEffect(() => {
    if (selectedIdx >= filtered.length) {
      setSelectedIdx(Math.max(0, filtered.length - 1));
    }
  }, [filtered.length, selectedIdx]);

  if (!open) return null;

  const execute = (item: CommandItem | undefined) => {
    if (!item) return;
    onClose();
    void item.run();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIdx((i) => (filtered.length ? (i + 1) % filtered.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIdx((i) => (filtered.length ? (i - 1 + filtered.length) % filtered.length : 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      execute(filtered[selectedIdx]);
    }
  };

  return (
    <div
      className="cinema-backdrop-fade fixed inset-0 z-50 flex items-start justify-center bg-black/65 backdrop-blur-sm pt-[12vh] px-4"
      onClick={onClose}
      onKeyDown={handleKeyDown}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Command Palette"
        className="cinema-view-enter w-full max-w-xl rounded-2xl bg-[#101015]/95 border border-[var(--border-strong)] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-[var(--border-hairline)]">
          <Search className="h-4 w-4 text-[var(--text-muted)] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIdx(0);
            }}
            placeholder="Jump to a tab, run an action, or launch a game…"
            className="flex-1 bg-transparent text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
          />
          <kbd className="rounded bg-white/[0.06] border border-[var(--border-hairline)] px-1.5 py-0.5 text-[10px] font-mono text-[var(--text-muted)]">
            Esc
          </kbd>
        </div>

        <div className="max-h-[360px] overflow-y-auto p-2 space-y-1">
          {filtered.length === 0 ? (
            <div className="px-4 py-8 text-center text-xs text-[var(--text-muted)]">
              No matching commands or games.
            </div>
          ) : (
            filtered.map((item, idx) => {
              const selected = idx === selectedIdx;
              const prevGroup = idx > 0 ? filtered[idx - 1].group : null;
              return (
                <React.Fragment key={item.id}>
                  {item.group !== prevGroup && (
                    <div className="px-3 pt-2.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                      {item.group}
                    </div>
                  )}
                  <button
                    onMouseEnter={() => setSelectedIdx(idx)}
                    onClick={() => execute(item)}
                    className={`w-full flex items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-[13px] transition cursor-pointer ${
                      selected
                        ? 'bg-white/[0.1] text-[var(--text-primary)]'
                        : 'text-[var(--text-secondary)] hover:bg-white/[0.05]'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <span className="text-[var(--text-muted)] shrink-0">{item.icon}</span>
                      <span className="truncate font-medium">{item.label}</span>
                    </span>
                    {item.hint && (
                      <span className="text-[11px] font-mono text-[var(--text-muted)] shrink-0">
                        {item.hint}
                      </span>
                    )}
                  </button>
                </React.Fragment>
              );
            })
          )}
        </div>

        <div className="px-4 py-2 border-t border-[var(--border-hairline)] bg-white/[0.02] flex items-center justify-between text-[10px] font-mono text-[var(--text-muted)]">
          <span>↑↓ Navigate · Enter Run</span>
          <span>Ctrl+K Toggle</span>
        </div>
      </div>
    </div>
  );
};
