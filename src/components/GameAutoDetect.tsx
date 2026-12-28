import React, { useCallback, useEffect, useState } from 'react';
import { Check, FolderOpen, Gamepad2, ImagePlus, Play, Plus, ScanSearch, X } from 'lucide-react';
import type {
  AppSettings,
  AppState,
  DiscoveredGame,
  GameArtworkAssets,
  GameProfilePreset,
  ProcessGroup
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

      // Resolve artwork progressively in batches of 6 for ALL games (Steam & non-Steam)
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
    const res = await window.gameModeApi.launchGameOptimized({
      exeName: game.exeName,
      launchUri: game.launchUri,
      exePath: game.exePath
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

  const getGamePreset = (exeName: string): GameProfilePreset =>
    settings.gameProfiles.find((p) => p.exeName.toLowerCase() === exeName.toLowerCase())?.preset || 'default';

  const setGamePreset = async (exeName: string, preset: GameProfilePreset) => {
    const filtered = settings.gameProfiles.filter((p) => p.exeName.toLowerCase() !== exeName.toLowerCase());
    await onUpdateSettings({ gameProfiles: preset === 'default' ? filtered : [...filtered, { exeName, preset }] });
  };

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
            <div className="text-xs text-[var(--text-muted)]">Click Play to engage the game's profile and launch immediately.</div>
          </div>
          <div className="flex items-center gap-2">
            {discovered && discovered.length > 0 && (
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

        {discovered !== null && (
          discovered.length === 0 ? (
            <div className="px-5 py-8 text-center text-xs text-[var(--text-muted)]">
              No Steam, Epic, or Riot games found in default directories. Add an executable below.
            </div>
          ) : (
            <div className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {discovered.map((game) => {
                const added = settings.watchedGames.some((g) => g.toLowerCase() === game.exeName.toLowerCase());
                const art = resolveCardArt(game);
                const preset = getGamePreset(game.exeName);
                const presetLabel =
                  preset === 'competitive' ? 'Competitive' : preset === 'thermal_cool' ? 'Cool & Quiet' : 'Default';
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
                      <span className="rounded-full bg-black/55 border border-white/15 backdrop-blur-md px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-200">
                        {game.launcher}
                      </span>
                      <span className="rounded-full bg-black/55 border border-white/12 backdrop-blur-md px-2 py-0.5 text-[10px] font-mono text-zinc-300">
                        {presetLabel}
                      </span>
                    </div>

                    <div className="relative z-10 p-3.5 space-y-2.5">
                      <div>
                        <div className="font-display text-base font-bold text-white truncate drop-shadow">
                          {game.title}
                        </div>
                        <div className="text-[10px] font-mono text-zinc-300/80 truncate">{game.exeName}</div>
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
          <span className="text-[var(--text-muted)]">Assign per-game performance presets</span>
        </div>
        <div className="divide-y divide-[var(--border-hairline)]">
          {settings.watchedGames.map((game) => {
            const running = activeDetectedGames.some((d) => d.toLowerCase() === game.toLowerCase());
            return (
              <div key={game} className="px-5 py-3 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="h-1.5 w-1.5 rounded-full shrink-0" style={{ backgroundColor: running ? 'var(--status-active)' : 'var(--text-muted)' }} />
                  <span className="text-xs font-mono text-[var(--text-primary)] truncate">{game}</span>
                  {running && <span className="text-[10px] font-medium text-emerald-400">Running</span>}
                </div>
                <div className="flex items-center gap-2">
                  <select
                    value={getGamePreset(game)}
                    onChange={(e) => void setGamePreset(game, e.target.value as GameProfilePreset)}
                    className="input-control px-2.5 py-1 text-[11px]"
                  >
                    <option value="default">Global default</option>
                    <option value="competitive">Competitive FPS</option>
                    <option value="thermal_cool">Cool & Quiet</option>
                  </select>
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
    </div>
  );
};
