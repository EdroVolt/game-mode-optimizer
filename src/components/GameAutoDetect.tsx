import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  Clock,
  Eye,
  EyeOff,
  FolderOpen,
  Gamepad2,
  ImagePlus,
  Play,
  Plus,
  ScanSearch,
  Search,
  SlidersHorizontal,
  Star,
  X
} from 'lucide-react';
import type {
  AppSettings,
  AppState,
  DiscoveredGame,
  GameArtworkAssets,
  GameProfile,
  GameProfilePreset,
  HdrMode,
  ProcessGroup,
  TimerResolutionMs
} from '../../electron/types';

interface GameAutoDetectProps {
  appState: AppState;
  onUpdateSettings: (partial: Partial<AppSettings>) => Promise<void>;
}

const POPULAR_GAMES = [
  'cs2.exe',
  'VALORANT-Win64-Shipping.exe',
  'FortniteClient-Win64-Shipping.exe',
  'eldenring.exe',
  'r5apex.exe',
  'GTA5.exe',
  'Cyberpunk2077.exe',
  'League of Legends.exe'
];

type SortMode = 'favorites' | 'playtime' | 'alpha';

function formatPlaytime(sec: number): string {
  if (sec < 60) return '<1m';
  const mins = Math.floor(sec / 60);
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem > 0 ? `${hrs}h ${rem}m` : `${hrs}h`;
}

function hasCustomOverrides(p?: GameProfile): boolean {
  if (!p) return false;
  return Boolean(
    p.customProfileId ||
      p.gpuPowerLimitW != null ||
      p.refreshRateHz != null ||
      p.resolution != null ||
      (p.hdrMode && p.hdrMode !== 'keep') ||
      p.audioDeviceId != null ||
      p.timerResolutionMs != null ||
      p.autoShowOverlay ||
      (p.launchArgs && p.launchArgs.trim().length > 0) ||
      (p.extraSuspendApps && p.extraSuspendApps.length > 0)
  );
}

export const GameAutoDetect: React.FC<GameAutoDetectProps> = ({ appState, onUpdateSettings }) => {
  const { settings, activeDetectedGames } = appState;
  const [customExe, setCustomExe] = useState('');
  const [showRunningPicker, setShowRunningPicker] = useState(false);
  const [runningProcesses, setRunningProcesses] = useState<ProcessGroup[]>([]);
  const [scanning, setScanning] = useState(false);
  const [discovered, setDiscovered] = useState<DiscoveredGame[] | null>(null);
  const [artMap, setArtMap] = useState<Record<string, GameArtworkAssets>>({});
  const [brokenArt, setBrokenArt] = useState<Record<string, boolean>>({});
  const [launchNotice, setLaunchNotice] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [launcherFilter, setLauncherFilter] = useState<string>('All');
  const [sortMode, setSortMode] = useState<SortMode>('favorites');
  const [showHidden, setShowHidden] = useState(false);
  const [editingExe, setEditingExe] = useState<string | null>(null);
  const [extraAppsInput, setExtraAppsInput] = useState('');

  const addGame = async (exeName: string) => {
    const clean = exeName.trim();
    if (!clean || settings.watchedGames.some((g) => g.toLowerCase() === clean.toLowerCase())) return;
    await onUpdateSettings({ watchedGames: [...settings.watchedGames, clean] });
  };

  const addAllDiscovered = async () => {
    if (!discovered?.length) return;
    const existing = new Set(settings.watchedGames.map((g) => g.toLowerCase()));
    const toAdd = discovered.map((d) => d.exeName).filter((exe) => !existing.has(exe.toLowerCase()));
    if (toAdd.length) await onUpdateSettings({ watchedGames: [...settings.watchedGames, ...toAdd] });
  };

  const handleScanInstalled = useCallback(async () => {
    setScanning(true);
    try {
      const games = await window.gameModeApi.scanInstalledGames();
      setDiscovered(games);

      const BATCH_SIZE = 6;
      for (let i = 0; i < games.length; i += BATCH_SIZE) {
        const batch = games.slice(i, i + BATCH_SIZE);
        const res = await Promise.all(
          batch.map(async (game) => ({
            key: game.exeName.toLowerCase(),
            assets: await window.gameModeApi.resolveGameArtwork(game.title, game.appId)
          }))
        );
        setArtMap((prev) => {
          const next = { ...prev };
          for (const item of res) {
            if (item.assets.heroUrl || item.assets.coverUrl || item.assets.logoUrl) {
              next[item.key] = item.assets;
            }
          }
          return next;
        });
      }
    } finally {
      setScanning(false);
    }
  }, []);

  useEffect(() => {
    void handleScanInstalled();
  }, [handleScanInstalled]);

  const statsByExe = useMemo(() => {
    const map = new Map<string, { totalDurationSec: number; sessions: number; avgFps: number | null; lastPlayedAt: string }>();
    for (const s of appState.sessionHistory) {
      if (!s.detectedGame) continue;
      const key = s.detectedGame.toLowerCase();
      const prev = map.get(key);
      if (!prev) {
        map.set(key, {
          totalDurationSec: s.durationSec,
          sessions: 1,
          avgFps: s.avgFps,
          lastPlayedAt: s.endedAt
        });
      } else {
        prev.totalDurationSec += s.durationSec;
        prev.sessions += 1;
        if (prev.avgFps === null && s.avgFps !== null) prev.avgFps = s.avgFps;
        if (s.endedAt > prev.lastPlayedAt) prev.lastPlayedAt = s.endedAt;
      }
    }
    return map;
  }, [appState.sessionHistory]);

  const getProfile = useCallback(
    (exeName: string): GameProfile | undefined =>
      settings.gameProfiles.find((p) => p.exeName.toLowerCase() === exeName.toLowerCase()),
    [settings.gameProfiles]
  );

  const upsertGameProfile = useCallback(
    async (exeName: string, patch: Partial<Omit<GameProfile, 'exeName'>>) => {
      const lower = exeName.toLowerCase();
      const existing = settings.gameProfiles.find((p) => p.exeName.toLowerCase() === lower);
      const next: GameProfile = {
        exeName: existing?.exeName ?? exeName,
        preset: existing?.preset ?? 'default',
        ...existing,
        ...patch
      };
      const filtered = settings.gameProfiles.filter((p) => p.exeName.toLowerCase() !== lower);
      if (next.preset === 'default' && !hasCustomOverrides(next)) {
        await onUpdateSettings({ gameProfiles: filtered });
      } else {
        await onUpdateSettings({ gameProfiles: [...filtered, next] });
      }
    },
    [onUpdateSettings, settings.gameProfiles]
  );

  const openEditor = (exeName: string) => {
    const p = getProfile(exeName);
    setExtraAppsInput((p?.extraSuspendApps || []).join(', '));
    setEditingExe(exeName);
  };

  useEffect(() => {
    if (!editingExe) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setEditingExe(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [editingExe]);

  const isFavorite = useCallback(
    (exeName: string) =>
      settings.favoriteGames.some((g) => g.toLowerCase() === exeName.toLowerCase()),
    [settings.favoriteGames]
  );

  const isHidden = useCallback(
    (exeName: string) =>
      settings.hiddenGames.some((g) => g.toLowerCase() === exeName.toLowerCase()),
    [settings.hiddenGames]
  );

  const toggleFavorite = async (exeName: string) => {
    const lower = exeName.toLowerCase();
    const exists = settings.favoriteGames.some((g) => g.toLowerCase() === lower);
    await onUpdateSettings({
      favoriteGames: exists
        ? settings.favoriteGames.filter((g) => g.toLowerCase() !== lower)
        : [...settings.favoriteGames, exeName]
    });
  };

  const toggleHidden = async (exeName: string) => {
    const lower = exeName.toLowerCase();
    const exists = settings.hiddenGames.some((g) => g.toLowerCase() === lower);
    await onUpdateSettings({
      hiddenGames: exists
        ? settings.hiddenGames.filter((g) => g.toLowerCase() !== lower)
        : [...settings.hiddenGames, exeName]
    });
  };

  const launchers = useMemo(() => {
    const set = new Set<string>(['All']);
    for (const g of discovered || []) set.add(g.launcher);
    return Array.from(set);
  }, [discovered]);

  const filteredDiscovered = useMemo(() => {
    if (!discovered) return null;
    const q = searchQuery.trim().toLowerCase();
    const list = discovered.filter((g) => {
      const hidden = isHidden(g.exeName);
      if (showHidden ? !hidden : hidden) return false;
      if (launcherFilter !== 'All' && g.launcher !== launcherFilter) return false;
      if (q && !g.title.toLowerCase().includes(q) && !g.exeName.toLowerCase().includes(q)) return false;
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortMode === 'alpha') return a.title.localeCompare(b.title);
      const sa = statsByExe.get(a.exeName.toLowerCase());
      const sb = statsByExe.get(b.exeName.toLowerCase());
      if (sortMode === 'playtime') {
        const diff = (sb?.totalDurationSec ?? 0) - (sa?.totalDurationSec ?? 0);
        return diff !== 0 ? diff : a.title.localeCompare(b.title);
      }
      const fa = isFavorite(a.exeName) ? 1 : 0;
      const fb = isFavorite(b.exeName) ? 1 : 0;
      if (fa !== fb) return fb - fa;
      const la = sa?.lastPlayedAt ?? '';
      const lb = sb?.lastPlayedAt ?? '';
      if (la !== lb) return lb.localeCompare(la);
      return a.title.localeCompare(b.title);
    });
  }, [discovered, isFavorite, isHidden, launcherFilter, searchQuery, showHidden, sortMode, statsByExe]);

  const resolveCardArt = (game: DiscoveredGame): string | null => {
    const key = game.exeName.toLowerCase();
    const custom = settings.customGameArt?.[key];
    if (custom) return custom;
    if (brokenArt[key]) return null;
    const resolved = artMap[key];
    if (resolved?.heroUrl) return resolved.heroUrl;
    if (resolved?.coverUrl) return resolved.coverUrl;
    if (game.appId) {
      return `https://cdn.cloudflare.steamstatic.com/steam/apps/${game.appId}/header.jpg`;
    }
    return null;
  };

  const handleLaunchOptimized = async (game: DiscoveredGame) => {
    const profile = getProfile(game.exeName);
    const res = await window.gameModeApi.launchGameOptimized({
      exeName: game.exeName,
      launchUri: game.launchUri,
      exePath: game.exePath,
      launchArgs: profile?.launchArgs || undefined
    });
    setLaunchNotice(res.message);
    setTimeout(() => setLaunchNotice(null), 4000);
  };

  const removeGame = async (exeName: string) => {
    await onUpdateSettings({
      watchedGames: settings.watchedGames.filter((g) => g.toLowerCase() !== exeName.toLowerCase()),
      gameProfiles: settings.gameProfiles.filter((p) => p.exeName.toLowerCase() !== exeName.toLowerCase())
    });
  };

  const getGamePreset = (exeName: string): GameProfilePreset => getProfile(exeName)?.preset || 'default';

  const handleBrowse = async () => {
    const picked = await window.gameModeApi.pickGameExecutable();
    if (picked) await addGame(picked);
  };

  const handleOpenPicker = async () => {
    const next = !showRunningPicker;
    setShowRunningPicker(next);
    if (next) {
      const list = await window.gameModeApi.listProcesses();
      setRunningProcesses(list.filter((p) => !p.isProtected).slice(0, 36));
    }
  };

  const editingProfile: GameProfile | null = editingExe
    ? getProfile(editingExe) || { exeName: editingExe, preset: 'default' }
    : null;
  const gpuLimits = appState.gpuPowerLimits;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-[24px] font-bold tracking-tight text-[var(--text-primary)]">Games Hub</h1>
          <p className="text-[13px] text-[var(--text-secondary)] mt-0.5">
            Auto-discovers games across Steam, Epic, Riot, EA, Ubisoft, Xbox, GOG, and local game folders.
          </p>
        </div>
        <label className="inline-flex items-center gap-2.5 text-xs font-medium text-[var(--text-primary)] cursor-pointer">
          <span className="text-[var(--text-secondary)]">Auto-detect</span>
          <button
            type="button"
            role="switch"
            aria-checked={settings.autoDetectEnabled}
            onClick={() => void onUpdateSettings({ autoDetectEnabled: !settings.autoDetectEnabled })}
            className="relative inline-flex h-5 w-9 shrink-0 rounded-full transition-colors cursor-pointer"
            style={{ backgroundColor: settings.autoDetectEnabled ? 'var(--accent)' : 'rgba(255,255,255,0.12)' }}
          >
            <span className={`pointer-events-none inline-block h-4 w-4 mt-0.5 rounded-full bg-white shadow transition-transform ${settings.autoDetectEnabled ? 'translate-x-4.5' : 'translate-x-0.5'}`} />
          </button>
        </label>
      </div>

      {launchNotice && (
        <div className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-strong)] px-3.5 py-2 text-xs text-[var(--text-primary)]">
          <Check className="h-3.5 w-3.5 text-emerald-400" />
          {launchNotice}
        </div>
      )}

      {/* Installed Library Scanner */}
      <div className="card overflow-hidden">
        <div className="px-5 py-4 border-b border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-[13px] font-semibold text-[var(--text-primary)]">Installed library</div>
            <div className="text-xs text-[var(--text-muted)]">Pin favorites, tune per-game profiles, or launch immediately.</div>
          </div>
          <div className="flex items-center gap-2">
            {settings.hiddenGames.length > 0 && (
              <button
                onClick={() => setShowHidden((p) => !p)}
                className="btn-subtle inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer"
              >
                {showHidden ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                {showHidden ? 'Show library' : `Hidden (${settings.hiddenGames.length})`}
              </button>
            )}
            {discovered && discovered.length > 0 && !showHidden && (
              <button onClick={() => void addAllDiscovered()} className="btn-subtle rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer">
                Watch all ({discovered.length})
              </button>
            )}
            <button onClick={() => void handleScanInstalled()} disabled={scanning} className="btn-accent inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs cursor-pointer disabled:opacity-50">
              <ScanSearch className="h-3.5 w-3.5" />
              {scanning ? 'Scanning…' : 'Scan games'}
            </button>
          </div>
        </div>

        {/* Search, Launcher Filter & Sort Controls */}
        {discovered && discovered.length > 0 && (
          <div className="px-5 py-3 border-b border-[var(--border-hairline)] bg-white/[0.015] flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[200px]">
              <div className="relative flex-1 max-w-xs">
                <Search className="h-3.5 w-3.5 text-[var(--text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search games…"
                  className="input-control w-full pl-8 pr-3 py-1.5 text-xs"
                />
              </div>
              <div className="flex flex-wrap items-center gap-1">
                {launchers.map((l) => (
                  <button
                    key={l}
                    onClick={() => setLauncherFilter(l)}
                    className={`rounded-md px-2 py-1 text-[11px] font-medium cursor-pointer transition ${
                      launcherFilter === l
                        ? 'bg-[var(--accent-soft)] border border-[var(--accent-border)] text-[var(--accent)]'
                        : 'btn-subtle text-[var(--text-secondary)]'
                    }`}
                  >
                    {l}
                  </button>
                ))}
              </div>
            </div>
            <select
              value={sortMode}
              onChange={(e) => setSortMode(e.target.value as SortMode)}
              className="input-control px-2.5 py-1.5 text-xs"
              aria-label="Sort games"
            >
              <option value="favorites">Favorites & recent</option>
              <option value="playtime">Most played</option>
              <option value="alpha">A–Z</option>
            </select>
          </div>
        )}

        {filteredDiscovered !== null && (
          filteredDiscovered.length === 0 ? (
            <div className="px-5 py-8 text-center text-xs text-[var(--text-muted)]">
              {showHidden
                ? 'No hidden games.'
                : 'No matching games found. Try clearing filters or add an executable below.'}
            </div>
          ) : (
            <div className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredDiscovered.map((game) => {
                const added = settings.watchedGames.some((g) => g.toLowerCase() === game.exeName.toLowerCase());
                const art = resolveCardArt(game);
                const profile = getProfile(game.exeName);
                const preset = profile?.preset || 'default';
                const customCount = hasCustomOverrides(profile);
                const presetLabel =
                  preset === 'competitive' ? 'Competitive' : preset === 'thermal_cool' ? 'Cool & Quiet' : 'Default';
                const fav = isFavorite(game.exeName);
                const hidden = isHidden(game.exeName);
                const stats = statsByExe.get(game.exeName.toLowerCase());

                return (
                  <div
                    key={`${game.launcher}-${game.exeName}`}
                    className="card-interactive group relative aspect-[16/10] rounded-xl overflow-hidden border border-[var(--border-hairline)] bg-[var(--bg-elevated)] flex flex-col justify-between"
                  >
                    {art ? (
                      <img
                        src={art}
                        alt={game.title}
                        onError={() =>
                          setBrokenArt((prev) => ({ ...prev, [game.exeName.toLowerCase()]: true }))
                        }
                        className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                      />
                    ) : (
                      <div className="absolute inset-0 bg-gradient-to-br from-zinc-800 to-zinc-950" />
                    )}
                    <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/35 to-transparent" />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/92 via-black/45 to-black/15" />

                    <div className="relative z-10 p-3 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <span className="rounded-full bg-black/55 border border-white/15 backdrop-blur-md px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-200">
                          {game.launcher}
                        </span>
                        <span className="rounded-full bg-black/55 border border-white/12 backdrop-blur-md px-2 py-0.5 text-[10px] font-mono text-zinc-300">
                          {presetLabel}{customCount ? ' +' : ''}
                        </span>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          onClick={() => void toggleFavorite(game.exeName)}
                          className="h-6 w-6 rounded-full bg-black/55 border border-white/15 flex items-center justify-center text-zinc-200 hover:bg-black/80 cursor-pointer"
                          title={fav ? 'Remove from favorites' : 'Pin to favorites'}
                          aria-label={fav ? `Unfavorite ${game.title}` : `Favorite ${game.title}`}
                        >
                          <Star className={`h-3 w-3 ${fav ? 'fill-amber-400 text-amber-400' : ''}`} />
                        </button>
                        <button
                          onClick={() => openEditor(game.exeName)}
                          className="h-6 w-6 rounded-full bg-black/55 border border-white/15 flex items-center justify-center text-zinc-200 hover:bg-black/80 cursor-pointer"
                          title="Tune per-game profile"
                          aria-label={`Tune profile for ${game.title}`}
                        >
                          <SlidersHorizontal className="h-3 w-3" />
                        </button>
                        <button
                          onClick={() => void toggleHidden(game.exeName)}
                          className="h-6 w-6 rounded-full bg-black/55 border border-white/15 flex items-center justify-center text-zinc-200 hover:bg-black/80 cursor-pointer"
                          title={hidden ? 'Restore to library' : 'Hide from library'}
                          aria-label={hidden ? `Restore ${game.title}` : `Hide ${game.title}`}
                        >
                          {hidden ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
                        </button>
                      </div>
                    </div>

                    <div className="relative z-10 p-3.5 space-y-2.5">
                      <div>
                        <div className="font-display text-base font-bold text-white truncate drop-shadow">
                          {game.title}
                        </div>
                        <div className="flex items-center gap-2 text-[10px] font-mono text-zinc-300/80 truncate">
                          <span className="truncate">{game.exeName}</span>
                          {stats && (
                            <span className="inline-flex items-center gap-1 shrink-0 text-zinc-200">
                              · <Clock className="h-2.5 w-2.5" /> {formatPlaytime(stats.totalDurationSec)}
                              {stats.avgFps != null ? ` · ${Math.round(stats.avgFps)} FPS` : ''}
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => void handleLaunchOptimized(game)}
                          className="btn-accent flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs cursor-pointer"
                          aria-label={`Play ${game.title}`}
                        >
                          <Play className="h-3 w-3 fill-current" /> Play
                        </button>
                        <button
                          disabled={added}
                          onClick={() => void addGame(game.exeName)}
                          className="btn-subtle rounded-lg px-2.5 py-1.5 text-[11px] cursor-pointer disabled:opacity-60"
                          aria-label={added ? `${game.title} watched` : `Watch ${game.title}`}
                        >
                          {added ? 'Watched' : 'Watch'}
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )
        )}
      </div>

      {/* Add Manually */}
      <div className="card p-5 space-y-3">
        <div className="flex flex-wrap gap-2">
          <input
            type="text"
            value={customExe}
            onChange={(e) => setCustomExe(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                void addGame(customExe);
                setCustomExe('');
              }
            }}
            placeholder="Executable name (e.g. Cyberpunk2077.exe)"
            className="input-control flex-1 min-w-[200px] px-3 py-2 text-xs"
          />
          <button
            onClick={() => {
              void addGame(customExe);
              setCustomExe('');
            }}
            className="btn-subtle inline-flex items-center gap-1 rounded-lg px-3 py-2 text-xs font-medium cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" /> Add
          </button>
          <button onClick={() => void handleBrowse()} className="btn-subtle inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium cursor-pointer">
            <FolderOpen className="h-3.5 w-3.5 text-[var(--text-muted)]" /> Browse
          </button>
          <button onClick={() => void handleOpenPicker()} className="btn-subtle inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium cursor-pointer">
            <Gamepad2 className="h-3.5 w-3.5 text-[var(--text-muted)]" /> Running apps
          </button>
        </div>

        {showRunningPicker && (
          <div className="rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)] p-3 flex flex-wrap gap-1.5 max-h-32 overflow-y-auto">
            {runningProcesses.map((proc) => (
              <button
                key={proc.name}
                onClick={() => {
                  void addGame(proc.name);
                  setShowRunningPicker(false);
                }}
                className="btn-subtle rounded-md px-2.5 py-1 text-[11px] cursor-pointer"
              >
                {proc.name}
              </button>
            ))}
          </div>
        )}

        <div className="flex flex-wrap gap-1.5">
          {POPULAR_GAMES.map((game) => {
            const added = settings.watchedGames.some((g) => g.toLowerCase() === game.toLowerCase());
            return (
              <button
                key={game}
                disabled={added}
                onClick={() => void addGame(game)}
                className={`rounded-md px-2 py-1 text-[11px] font-mono cursor-pointer transition ${
                  added ? 'text-emerald-400/70 bg-emerald-500/5 border border-emerald-500/20' : 'btn-subtle text-[var(--text-secondary)]'
                }`}
              >
                {added ? '✓ ' : '+ '}{game}
              </button>
            );
          })}
        </div>
      </div>

      {/* Watched Games */}
      <div className="card overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[var(--border-hairline)] flex items-center justify-between text-xs">
          <span className="text-[13px] font-semibold text-[var(--text-primary)]">Watched games ({settings.watchedGames.length})</span>
          <span className="text-[var(--text-muted)]">Assign per-game presets & hardware overrides</span>
        </div>
        <div className="divide-y divide-[var(--border-hairline)]">
          {settings.watchedGames.map((game) => {
            const running = activeDetectedGames.some((d) => d.toLowerCase() === game.toLowerCase());
            const profile = getProfile(game);
            const custom = hasCustomOverrides(profile);
            const fav = isFavorite(game);
            return (
              <div key={game} className="px-5 py-3 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="h-1.5 w-1.5 rounded-full shrink-0" style={{ backgroundColor: running ? 'var(--status-active)' : 'var(--text-muted)' }} />
                  <span className="text-xs font-mono text-[var(--text-primary)] truncate">{game}</span>
                  {running && <span className="text-[10px] font-medium text-emerald-400">Running</span>}
                  {custom && (
                    <span className="rounded bg-white/[0.06] border border-[var(--border-hairline)] px-1.5 py-0.2 text-[9px] font-mono text-[var(--accent)]">
                      Custom
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => void toggleFavorite(game)}
                    className="btn-subtle rounded-md p-1.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                    title={fav ? 'Unfavorite' : 'Pin to favorites'}
                    aria-label={`Toggle favorite for ${game}`}
                  >
                    <Star className={`h-3 w-3 ${fav ? 'fill-amber-400 text-amber-400' : ''}`} />
                  </button>
                  <select
                    value={getGamePreset(game)}
                    onChange={(e) => void upsertGameProfile(game, { preset: e.target.value as GameProfilePreset })}
                    className="input-control px-2.5 py-1 text-[11px]"
                  >
                    <option value="default">Global default</option>
                    <option value="competitive">Competitive FPS</option>
                    <option value="thermal_cool">Cool & Quiet</option>
                  </select>
                  <button
                    onClick={() => openEditor(game)}
                    className="btn-subtle rounded-md p-1.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                    title="Edit per-game overrides"
                    aria-label={`Edit profile for ${game}`}
                  >
                    <SlidersHorizontal className="h-3 w-3" />
                  </button>
                  <button
                    onClick={() => void window.gameModeApi.pickGameCoverArt(game)}
                    className="btn-subtle rounded-md p-1.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                    title="Set custom cover art for Console Mode"
                    aria-label={`Cover art for ${game}`}
                  >
                    <ImagePlus className="h-3 w-3" />
                  </button>
                  <button onClick={() => void removeGame(game)} className="text-[var(--text-muted)] hover:text-red-400 cursor-pointer p-1" aria-label={`Remove ${game}`}>
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Per-Game Profile Editor Modal */}
      {editingExe && editingProfile && (
        <div
          className="cinema-backdrop-fade fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm px-4"
          onClick={() => setEditingExe(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Edit profile for ${editingExe}`}
            className="cinema-view-enter w-full max-w-lg rounded-2xl bg-[#101015] border border-[var(--border-strong)] p-5 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-display text-base font-bold text-[var(--text-primary)]">
                  Game profile overrides
                </h3>
                <div className="text-xs font-mono text-[var(--text-muted)] mt-0.5">{editingExe}</div>
              </div>
              <button
                onClick={() => setEditingExe(null)}
                className="text-[var(--text-muted)] hover:text-[var(--text-primary)] p-1 rounded cursor-pointer"
                aria-label="Close editor"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="space-y-1">
                <label className="text-[var(--text-secondary)] font-medium">Base preset</label>
                <select
                  value={editingProfile.preset}
                  onChange={(e) =>
                    void upsertGameProfile(editingExe, { preset: e.target.value as GameProfilePreset })
                  }
                  className="input-control w-full px-3 py-2 text-xs"
                >
                  <option value="default">Global default</option>
                  <option value="competitive">Competitive FPS</option>
                  <option value="thermal_cool">Cool & Quiet</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-[var(--text-secondary)] font-medium">Timer resolution</label>
                <select
                  value={editingProfile.timerResolutionMs ?? ''}
                  onChange={(e) =>
                    void upsertGameProfile(editingExe, {
                      timerResolutionMs: e.target.value === '' ? null : (Number(e.target.value) as TimerResolutionMs)
                    })
                  }
                  className="input-control w-full px-3 py-2 text-xs"
                >
                  <option value="">Use preset / global</option>
                  <option value="0">Off</option>
                  <option value="1">1.0 ms</option>
                  <option value="0.5">0.5 ms</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-[var(--text-secondary)] font-medium">Refresh rate</label>
                <select
                  value={editingProfile.refreshRateHz ?? ''}
                  onChange={(e) =>
                    void upsertGameProfile(editingExe, {
                      refreshRateHz: e.target.value === '' ? null : Number(e.target.value)
                    })
                  }
                  className="input-control w-full px-3 py-2 text-xs"
                >
                  <option value="">Use global setting</option>
                  {appState.supportedRefreshRates.map((hz) => (
                    <option key={hz} value={hz}>
                      {hz} Hz
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-[var(--text-secondary)] font-medium">Audio output</label>
                <select
                  value={editingProfile.audioDeviceId ?? ''}
                  onChange={(e) =>
                    void upsertGameProfile(editingExe, {
                      audioDeviceId: e.target.value === '' ? null : e.target.value
                    })
                  }
                  className="input-control w-full px-3 py-2 text-xs"
                >
                  <option value="">Use global setting</option>
                  {appState.audioDevices.map((dev) => (
                    <option key={dev.id} value={dev.id}>
                      {dev.name}
                    </option>
                  ))}
                </select>
              </div>

              {appState.settings.customProfiles.length > 0 && (
                <div className="space-y-1">
                  <label className="text-[var(--text-secondary)] font-medium">Custom profile</label>
                  <select
                    value={editingProfile.customProfileId ?? ''}
                    onChange={(e) =>
                      void upsertGameProfile(editingExe, {
                        customProfileId: e.target.value === '' ? null : e.target.value
                      })
                    }
                    className="input-control w-full px-3 py-2 text-xs"
                  >
                    <option value="">Use built-in preset</option>
                    {appState.settings.customProfiles.map((cp) => (
                      <option key={cp.id} value={cp.id}>
                        {cp.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="space-y-1">
                <label className="text-[var(--text-secondary)] font-medium">Resolution override</label>
                <select
                  value={
                    editingProfile.resolution
                      ? `${editingProfile.resolution.width}x${editingProfile.resolution.height}`
                      : ''
                  }
                  onChange={(e) => {
                    const val = e.target.value;
                    if (!val) {
                      void upsertGameProfile(editingExe, { resolution: null });
                    } else {
                      const [w, h] = val.split('x').map(Number);
                      void upsertGameProfile(editingExe, { resolution: { width: w, height: h } });
                    }
                  }}
                  className="input-control w-full px-3 py-2 text-xs"
                >
                  <option value="">Keep current resolution</option>
                  {appState.supportedDisplayModes.map((mode) => (
                    <option key={`${mode.width}x${mode.height}`} value={`${mode.width}x${mode.height}`}>
                      {mode.width}×{mode.height} (up to {mode.maxHz} Hz)
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-[var(--text-secondary)] font-medium">HDR mode</label>
                <select
                  value={editingProfile.hdrMode ?? 'keep'}
                  onChange={(e) =>
                    void upsertGameProfile(editingExe, { hdrMode: e.target.value as HdrMode })
                  }
                  className="input-control w-full px-3 py-2 text-xs"
                >
                  <option value="keep">Keep / Global</option>
                  <option value="on">Force On</option>
                  <option value="off">Force Off</option>
                </select>
              </div>
            </div>

            {gpuLimits && gpuLimits.minW !== null && gpuLimits.maxW !== null && (
              <div className="space-y-1.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-[var(--text-secondary)] font-medium">GPU power limit override</span>
                  <span className="font-mono text-[var(--text-primary)]">
                    {editingProfile.gpuPowerLimitW != null
                      ? `${editingProfile.gpuPowerLimitW} W`
                      : 'Global'}
                  </span>
                </div>
                <div className="flex items-center gap-3">
                  <input
                    type="range"
                    min={Math.round(gpuLimits.minW)}
                    max={Math.round(gpuLimits.maxW)}
                    value={
                      editingProfile.gpuPowerLimitW ??
                      Math.round(gpuLimits.defaultW ?? gpuLimits.maxW)
                    }
                    onChange={(e) =>
                      void upsertGameProfile(editingExe, { gpuPowerLimitW: Number(e.target.value) })
                    }
                    className="flex-1"
                    style={{ accentColor: 'var(--accent)' }}
                  />
                  <button
                    onClick={() => void upsertGameProfile(editingExe, { gpuPowerLimitW: null })}
                    className="btn-subtle rounded-md px-2.5 py-1 text-[11px] cursor-pointer"
                  >
                    Global
                  </button>
                </div>
              </div>
            )}

            <div className="space-y-1 text-xs">
              <label className="text-[var(--text-secondary)] font-medium">Launch arguments</label>
              <input
                type="text"
                value={editingProfile.launchArgs || ''}
                onChange={(e) => void upsertGameProfile(editingExe, { launchArgs: e.target.value })}
                placeholder="e.g. -novid -high -freq 144"
                className="input-control w-full px-3 py-2 text-xs font-mono"
              />
            </div>

            <div className="space-y-1 text-xs">
              <label className="text-[var(--text-secondary)] font-medium">
                Extra background apps to suspend (comma-separated)
              </label>
              <input
                type="text"
                value={extraAppsInput}
                onChange={(e) => {
                  setExtraAppsInput(e.target.value);
                  const list = e.target.value
                    .split(',')
                    .map((s) => s.trim())
                    .filter(Boolean);
                  void upsertGameProfile(editingExe, { extraSuspendApps: list });
                }}
                placeholder="e.g. chrome.exe, Discord.exe"
                className="input-control w-full px-3 py-2 text-xs font-mono"
              />
            </div>

            <div className="flex items-center justify-between py-2 border-y border-[var(--border-hairline)] text-xs">
              <div>
                <div className="font-medium text-[var(--text-primary)]">Auto-show Overlay HUD</div>
                <div className="text-[11px] text-[var(--text-muted)]">Opens the click-through overlay when this game engages.</div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={Boolean(editingProfile.autoShowOverlay)}
                onClick={() =>
                  void upsertGameProfile(editingExe, { autoShowOverlay: !editingProfile.autoShowOverlay })
                }
                className="relative inline-flex h-5 w-9 shrink-0 rounded-full transition-colors cursor-pointer"
                style={{
                  backgroundColor: editingProfile.autoShowOverlay
                    ? 'var(--accent)'
                    : 'rgba(255,255,255,0.12)'
                }}
              >
                <span
                  className={`pointer-events-none inline-block h-4 w-4 mt-0.5 rounded-full bg-white shadow transition-transform ${
                    editingProfile.autoShowOverlay ? 'translate-x-4.5' : 'translate-x-0.5'
                  }`}
                />
              </button>
            </div>

            <div className="flex items-center justify-between gap-2 pt-1">
              <button
                onClick={() => void window.gameModeApi.pickGameCoverArt(editingExe)}
                className="btn-subtle inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs cursor-pointer"
              >
                <ImagePlus className="h-3.5 w-3.5" /> Set custom cover art
              </button>
              <button
                onClick={() => setEditingExe(null)}
                className="btn-accent rounded-lg px-4 py-1.5 text-xs cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
