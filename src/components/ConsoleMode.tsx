import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  BatteryCharging,
  BatteryWarning,
  CheckCircle2,
  Cpu,
  EyeOff,
  Flame,
  Gamepad2,
  Gauge,
  ImagePlus,
  Layers,
  MemoryStick,
  Monitor,
  Play,
  Power,
  RefreshCw,
  Shield,
  SlidersHorizontal,
  Star,
  Thermometer,
  Trash2,
  Volume2,
  VolumeX,
  Wifi,
  Zap
} from 'lucide-react';
import type {
  AppSettings,
  AppState,
  CpuBoostMode,
  DiscoveredGame,
  GameArtworkAssets,
  GameProfile,
  GameProfilePreset,
  NetworkBurstResult,
  ShaderCacheCleanResult,
  StandbyPurgeResult,
  TelemetrySnapshot,
  TimerResolutionMs
} from '../../electron/types';
import {
  triggerRumble,
  useGamepadNavigation,
  type ControllerGlyphs,
  type NavAction
} from '../hooks/useGamepadNavigation';
import {
  playBackTick,
  playConfirmChime,
  playFocusTick,
  playLaunchSwell,
  playTabWhoosh
} from '../utils/consoleSounds';
import {
  extractAccentFromImageUrl,
  fallbackAccentForTitle
} from '../utils/extractDominantColor';
import { BootIntro } from './BootIntro';

interface ConsoleModeProps {
  appState: AppState;
  telemetry: TelemetrySnapshot | null;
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

type ConsoleTab = 'library' | 'performance' | 'system';

interface LibraryEntry {
  title: string;
  exeName: string;
  launcher: 'Steam' | 'Epic' | 'Riot' | 'EA' | 'Ubisoft' | 'Xbox' | 'GOG' | 'Custom';
  launchUri: string | null;
  exePath: string | null;
  appId: string | null;
}

const PRESET_ORDER: GameProfilePreset[] = ['default', 'competitive', 'thermal_cool'];
const PRESET_LABELS: Record<GameProfilePreset, string> = {
  default: 'Global default',
  competitive: 'Competitive FPS',
  thermal_cool: 'Cool & quiet'
};
const TABS: ConsoleTab[] = ['library', 'performance', 'system'];

function getGlyphsLabels(glyphs: ControllerGlyphs) {
  return glyphs === 'playstation'
    ? { confirm: '✕', back: '○', actionX: '□', actionY: '△', prevTab: 'L1', nextTab: 'R1', menu: 'Options' }
    : { confirm: 'A', back: 'B', actionX: 'X', actionY: 'Y', prevTab: 'LB', nextTab: 'RB', menu: 'Menu' };
}

function rgbStr(rgb: [number, number, number]): string {
  return `${rgb[0]}, ${rgb[1]}, ${rgb[2]}`;
}

function formatPlaytime(sec: number): string {
  if (sec < 60) return '<1m';
  const mins = Math.floor(sec / 60);
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem > 0 ? `${hrs}h ${rem}m` : `${hrs}h`;
}

function formatLastPlayed(iso: string): string {
  const diffDays = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  if (diffDays <= 0) return 'Today';
  if (diffDays === 1) return 'Yesterday';
  if (diffDays < 30) return `${diffDays}d ago`;
  return new Date(iso).toLocaleDateString();
}

type LibraryFilter = 'all' | 'favorites' | 'recent';

export const ConsoleMode: React.FC<ConsoleModeProps> = ({
  appState,
  telemetry,
  onExit,
  onEngage,
  onRestore,
  onTrimRam,
  onPurgeStandby,
  onCleanShaders,
  onToggleOverlay,
  onUpdateSettings,
  onSetRefreshRate
}) => {
  const [activeTab, setActiveTab] = useState<ConsoleTab>('library');
  const [discovered, setDiscovered] = useState<DiscoveredGame[]>([]);
  const [scanning, setScanning] = useState(false);
  const [artCache, setArtCache] = useState<Record<string, GameArtworkAssets>>({});
  const [brokenAssets, setBrokenAssets] = useState<Record<string, boolean>>({});
  const [selectedGameIdx, setSelectedGameIdx] = useState(0);
  const [navDirection, setNavDirection] = useState<'left' | 'right'>('right');
  const [selectedPerfIdx, setSelectedPerfIdx] = useState(0);
  const [selectedSysIdx, setSelectedSysIdx] = useState(0);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerIdx, setDrawerIdx] = useState(0);
  const [toast, setToast] = useState<string | null>(null);
  const [burstResult, setBurstResult] = useState<NetworkBurstResult | null>(null);
  const [clockText, setClockText] = useState(() =>
    new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  );

  // Dual-layer crossfade hero state & ambient accent
  const [heroCurr, setHeroCurr] = useState<string | null>(null);
  const [heroPrev, setHeroPrev] = useState<string | null>(null);
  const [heroVisible, setHeroVisible] = useState(false);
  const [accentRgb, setAccentRgb] = useState<[number, number, number]>([56, 189, 248]);

  // Cinematic launch splash state
  const [showBoot, setShowBoot] = useState(() => appState.settings.bootIntroEnabled);
  const [libraryFilter, setLibraryFilter] = useState<LibraryFilter>('all');
  const [launchingGame, setLaunchingGame] = useState<LibraryEntry | null>(null);
  const [launchStep, setLaunchStep] = useState(0);

  const cardRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const heroFadeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const launchingRef = useRef(false);
  const soundEnabled = appState.settings.consoleSoundEnabled;
  const handleConsoleBootComplete = useCallback(() => setShowBoot(false), []);

  // Enter true fullscreen on Console Mode mount and restore on exit/unmount
  useEffect(() => {
    window.gameModeApi.windowSetFullScreen(true);
    return () => {
      window.gameModeApi.windowSetFullScreen(false);
    };
  }, []);

  const exitToDesktop = useCallback(() => {
    playBackTick(soundEnabled);
    window.gameModeApi.windowSetFullScreen(false);
    onExit();
  }, [onExit, soundEnabled]);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 3000);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      if (heroFadeTimerRef.current) clearTimeout(heroFadeTimerRef.current);
    };
  }, []);

  const refreshLibrary = useCallback(async () => {
    setScanning(true);
    try {
      const games = await window.gameModeApi.scanInstalledGames();
      setDiscovered(games);

      // Resolve artwork progressively in batches of 6 for ALL games (Steam & non-Steam)
      const BATCH_SIZE = 6;
      for (let i = 0; i < games.length; i += BATCH_SIZE) {
        const batch = games.slice(i, i + BATCH_SIZE);
        const results = await Promise.all(
          batch.map(async (g) => ({
            key: g.exeName.toLowerCase(),
            assets: await window.gameModeApi.resolveGameArtwork(g.title, g.appId)
          }))
        );
        setArtCache((prev) => {
          const next = { ...prev };
          for (const item of results) {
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
    void refreshLibrary();
    const t = setInterval(() => {
      setClockText(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
    }, 15_000);
    return () => clearInterval(t);
  }, [refreshLibrary]);

  const lastPlayedByExe = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of appState.sessionHistory) {
      if (!s.detectedGame) continue;
      const key = s.detectedGame.toLowerCase();
      const prev = map.get(key);
      if (!prev || s.endedAt > prev) map.set(key, s.endedAt);
    }
    return map;
  }, [appState.sessionHistory]);

  const isGameFavorite = useCallback(
    (exeName: string) =>
      appState.settings.favoriteGames.some((g) => g.toLowerCase() === exeName.toLowerCase()),
    [appState.settings.favoriteGames]
  );

  // Show installed/discovered games on the cinema shelf; respect hidden, favorites & recency
  const library = useMemo<LibraryEntry[]>(() => {
    const hiddenSet = new Set(appState.settings.hiddenGames.map((g) => g.toLowerCase()));
    const raw: LibraryEntry[] =
      discovered.length > 0
        ? discovered.map((g) => ({
            title: g.title,
            exeName: g.exeName,
            launcher: g.launcher,
            launchUri: g.launchUri,
            exePath: g.exePath,
            appId: g.appId || null
          }))
        : appState.settings.watchedGames.map((exe) => ({
            title: exe.replace(/\.exe$/i, '').replace(/[-_]/g, ' '),
            exeName: exe,
            launcher: 'Custom' as const,
            launchUri: null,
            exePath: null,
            appId: null
          }));

    const visible = raw.filter((g) => !hiddenSet.has(g.exeName.toLowerCase()));
    const filtered =
      libraryFilter === 'favorites'
        ? visible.filter((g) => isGameFavorite(g.exeName))
        : libraryFilter === 'recent'
          ? visible.filter((g) => lastPlayedByExe.has(g.exeName.toLowerCase()))
          : visible;

    return [...filtered].sort((a, b) => {
      if (libraryFilter === 'all') {
        const fa = isGameFavorite(a.exeName) ? 1 : 0;
        const fb = isGameFavorite(b.exeName) ? 1 : 0;
        if (fa !== fb) return fb - fa;
      }
      const la = lastPlayedByExe.get(a.exeName.toLowerCase()) || '';
      const lb = lastPlayedByExe.get(b.exeName.toLowerCase()) || '';
      if (la !== lb) return lb.localeCompare(la);
      return a.title.localeCompare(b.title);
    });
  }, [
    appState.settings.hiddenGames,
    appState.settings.watchedGames,
    discovered,
    isGameFavorite,
    lastPlayedByExe,
    libraryFilter
  ]);

  useEffect(() => {
    if (selectedGameIdx >= library.length && library.length > 0) {
      setSelectedGameIdx(library.length - 1);
    }
  }, [library.length, selectedGameIdx]);

  useEffect(() => {
    if (activeTab === 'library' && cardRefs.current[selectedGameIdx]) {
      cardRefs.current[selectedGameIdx]?.scrollIntoView({
        inline: 'center',
        block: 'nearest',
        behavior: 'smooth'
      });
    }
  }, [selectedGameIdx, activeTab]);

  const markBroken = useCallback((key: string) => {
    setBrokenAssets((prev) => (prev[key] ? prev : { ...prev, [key]: true }));
  }, []);

  const resolveHeroUrl = useCallback(
    (game: LibraryEntry | null): string | null => {
      if (!game) return null;
      const key = game.exeName.toLowerCase();
      const custom = appState.settings.customGameArt?.[key];
      if (custom) return custom;

      const resolved = artCache[key];
      if (resolved?.heroUrl && !brokenAssets[`${key}:heroUrl`]) return resolved.heroUrl;
      if (resolved?.coverUrl && !brokenAssets[`${key}:coverUrl`]) return resolved.coverUrl;

      if (!game.appId) return null;
      const heroCdnKey = `${game.appId}:hero`;
      if (!brokenAssets[heroCdnKey]) {
        return `https://cdn.cloudflare.steamstatic.com/steam/apps/${game.appId}/library_hero.jpg`;
      }
      const headerCdnKey = `${game.appId}:header`;
      if (!brokenAssets[headerCdnKey]) {
        return `https://cdn.cloudflare.steamstatic.com/steam/apps/${game.appId}/header.jpg`;
      }
      return null;
    },
    [appState.settings.customGameArt, artCache, brokenAssets]
  );

  const resolveCoverUrl = useCallback(
    (game: LibraryEntry): string | null => {
      const key = game.exeName.toLowerCase();
      const custom = appState.settings.customGameArt?.[key];
      if (custom) return custom;

      const resolved = artCache[key];
      if (resolved?.coverUrl && !brokenAssets[`${key}:coverUrl`]) return resolved.coverUrl;
      if (resolved?.heroUrl && !brokenAssets[`${key}:heroUrl`]) return resolved.heroUrl;

      if (!game.appId) return null;
      const coverCdnKey = `${game.appId}:cover`;
      if (!brokenAssets[coverCdnKey]) {
        return `https://cdn.cloudflare.steamstatic.com/steam/apps/${game.appId}/library_600x900_2x.jpg`;
      }
      const headerCdnKey = `${game.appId}:header`;
      if (!brokenAssets[headerCdnKey]) {
        return `https://cdn.cloudflare.steamstatic.com/steam/apps/${game.appId}/header.jpg`;
      }
      return null;
    },
    [appState.settings.customGameArt, artCache, brokenAssets]
  );

  const resolveLogoUrl = useCallback(
    (game: LibraryEntry | null): string | null => {
      if (!game) return null;
      const key = game.exeName.toLowerCase();
      const resolved = artCache[key];
      if (resolved?.logoUrl && !brokenAssets[`${key}:logoUrl`]) return resolved.logoUrl;

      if (!game.appId) return null;
      const logoCdnKey = `${game.appId}:logo`;
      if (!brokenAssets[logoCdnKey]) {
        return `https://cdn.cloudflare.steamstatic.com/steam/apps/${game.appId}/logo.png`;
      }
      return null;
    },
    [artCache, brokenAssets]
  );

  const focusedGame = library[selectedGameIdx] ?? null;
  const focusedHeroUrl = resolveHeroUrl(focusedGame);
  const focusedCoverUrl = focusedGame ? resolveCoverUrl(focusedGame) : null;
  const focusedLogoUrl = resolveLogoUrl(focusedGame);

  // Dual-layer smooth hero crossfade
  useEffect(() => {
    if (focusedHeroUrl === heroCurr) return;
    if (heroFadeTimerRef.current) clearTimeout(heroFadeTimerRef.current);

    setHeroPrev(heroCurr);
    setHeroCurr(focusedHeroUrl);
    setHeroVisible(false);

    const raf = requestAnimationFrame(() => {
      setHeroVisible(true);
    });

    heroFadeTimerRef.current = setTimeout(() => {
      setHeroPrev(null);
    }, 700);

    return () => cancelAnimationFrame(raf);
  }, [focusedHeroUrl, heroCurr]);

  // Dynamic dominant color extraction for ambient lighting & focus halo
  useEffect(() => {
    let active = true;
    const title = focusedGame?.title || 'GameMode';
    const sampleUrl = focusedHeroUrl || focusedCoverUrl;
    if (!sampleUrl) {
      setAccentRgb(fallbackAccentForTitle(title));
      return;
    }
    void extractAccentFromImageUrl(sampleUrl, title).then((rgb) => {
      if (active) setAccentRgb(rgb);
    });
    return () => {
      active = false;
    };
  }, [focusedCoverUrl, focusedGame?.title, focusedHeroUrl]);

  const getGamePreset = useCallback(
    (exeName: string): GameProfilePreset =>
      appState.settings.gameProfiles.find((p) => p.exeName.toLowerCase() === exeName.toLowerCase())?.preset || 'default',
    [appState.settings.gameProfiles]
  );

  const focusedProfile = useMemo(
    () =>
      focusedGame
        ? appState.settings.gameProfiles.find(
            (p) => p.exeName.toLowerCase() === focusedGame.exeName.toLowerCase()
          ) || null
        : null,
    [appState.settings.gameProfiles, focusedGame]
  );

  const focusedHasOverrides = Boolean(
    focusedProfile &&
      (focusedProfile.gpuPowerLimitW != null ||
        focusedProfile.refreshRateHz != null ||
        focusedProfile.audioDeviceId != null ||
        focusedProfile.timerResolutionMs != null ||
        focusedProfile.autoShowOverlay ||
        (focusedProfile.launchArgs && focusedProfile.launchArgs.trim().length > 0) ||
        (focusedProfile.extraSuspendApps && focusedProfile.extraSuspendApps.length > 0))
  );

  const focusedStats = useMemo(() => {
    if (!focusedGame) return null;
    const lower = focusedGame.exeName.toLowerCase();
    const matches = appState.sessionHistory.filter(
      (s) => s.detectedGame && s.detectedGame.toLowerCase() === lower
    );
    if (matches.length === 0) return null;
    const latest = matches[0];
    const totalPlaytimeSec = matches.reduce((sum, s) => sum + s.durationSec, 0);
    return {
      sessions: matches.length,
      totalPlaytimeSec,
      lastPlayedLabel: formatLastPlayed(latest.endedAt),
      avgFps: latest.avgFps,
      low1Fps: latest.low1PercentFps,
      peakTempC: latest.peakGpuTempC
    };
  }, [appState.sessionHistory, focusedGame]);

  const toggleFavoriteGame = useCallback(
    async (exeName: string) => {
      const lower = exeName.toLowerCase();
      const exists = appState.settings.favoriteGames.some((g) => g.toLowerCase() === lower);
      await onUpdateSettings({
        favoriteGames: exists
          ? appState.settings.favoriteGames.filter((g) => g.toLowerCase() !== lower)
          : [...appState.settings.favoriteGames, exeName]
      });
      playConfirmChime(soundEnabled);
      showToast(exists ? 'Removed from favorites.' : 'Pinned to favorites.');
    },
    [appState.settings.favoriteGames, onUpdateSettings, showToast, soundEnabled]
  );

  const hideGame = useCallback(
    async (exeName: string) => {
      const lower = exeName.toLowerCase();
      if (!appState.settings.hiddenGames.some((g) => g.toLowerCase() === lower)) {
        await onUpdateSettings({ hiddenGames: [...appState.settings.hiddenGames, exeName] });
        playBackTick(soundEnabled);
        showToast('Game hidden (restore in Desktop → Games Hub).');
      }
    },
    [appState.settings.hiddenGames, onUpdateSettings, showToast, soundEnabled]
  );

  const pickCoverForGame = useCallback(
    async (exeName: string) => {
      const res = await window.gameModeApi.pickGameCoverArt(exeName);
      if (res.ok) {
        playConfirmChime(soundEnabled);
        showToast('Custom cover art updated.');
      } else if (res.message) {
        showToast(res.message);
      }
    },
    [showToast, soundEnabled]
  );

  const cycleGamePreset = useCallback(
    async (exeName: string) => {
      const lower = exeName.toLowerCase();
      const existing = appState.settings.gameProfiles.find((p) => p.exeName.toLowerCase() === lower);
      const current = existing?.preset || 'default';
      const next = PRESET_ORDER[(PRESET_ORDER.indexOf(current) + 1) % PRESET_ORDER.length];
      const filtered = appState.settings.gameProfiles.filter((p) => p.exeName.toLowerCase() !== lower);
      const merged: GameProfile = { ...(existing || { exeName }), exeName: existing?.exeName ?? exeName, preset: next };
      const hasOverrides = Boolean(
        merged.gpuPowerLimitW != null ||
          merged.refreshRateHz != null ||
          merged.audioDeviceId != null ||
          merged.timerResolutionMs != null ||
          merged.autoShowOverlay ||
          (merged.launchArgs && merged.launchArgs.trim().length > 0) ||
          (merged.extraSuspendApps && merged.extraSuspendApps.length > 0)
      );
      await onUpdateSettings({
        gameProfiles: next === 'default' && !hasOverrides ? filtered : [...filtered, merged]
      });
      playConfirmChime(soundEnabled);
      triggerRumble(50, 0.14, 0.18);
      showToast(`Profile: ${PRESET_LABELS[next]}`);
    },
    [appState.settings.gameProfiles, onUpdateSettings, showToast, soundEnabled]
  );

  const launchGame = useCallback(
    async (game: LibraryEntry) => {
      if (launchingRef.current) return;
      launchingRef.current = true;
      setLaunchingGame(game);
      setLaunchStep(0);
      playLaunchSwell(soundEnabled);
      triggerRumble(120, 0.3, 0.45);

      const t1 = setTimeout(() => setLaunchStep(1), 320);
      const t2 = setTimeout(() => setLaunchStep(2), 680);
      const t3 = setTimeout(() => setLaunchStep(3), 1020);

      try {
        const [res] = await Promise.all([
          window.gameModeApi.launchGameOptimized({
            exeName: game.exeName,
            launchUri: game.launchUri,
            exePath: game.exePath
          }),
          new Promise((r) => setTimeout(r, 1400))
        ]);
        showToast(res.message);
      } finally {
        clearTimeout(t1);
        clearTimeout(t2);
        clearTimeout(t3);
        setLaunchingGame(null);
        launchingRef.current = false;
      }
    },
    [showToast, soundEnabled]
  );

  const toggleGamingMode = useCallback(async () => {
    playConfirmChime(soundEnabled);
    triggerRumble(90, 0.25, 0.35);
    if (appState.gamingModeActive) {
      await onRestore();
      showToast('System restored.');
    } else {
      await onEngage();
      showToast('Gaming Mode engaged.');
    }
  }, [appState.gamingModeActive, onEngage, onRestore, showToast, soundEnabled]);

  const cycleRefreshRate = useCallback(async () => {
    const rates = appState.supportedRefreshRates;
    if (!rates.length) return showToast('No switchable refresh rates.');
    const cur = appState.healthAudit?.displayRefreshHz;
    const next = rates[((cur ? rates.indexOf(cur) : -1) + 1) % rates.length];
    await onSetRefreshRate(next);
    playConfirmChime(soundEnabled);
    showToast(`Display: ${next} Hz`);
  }, [appState.healthAudit?.displayRefreshHz, appState.supportedRefreshRates, onSetRefreshRate, showToast, soundEnabled]);

  const cycleAudioDevice = useCallback(async () => {
    const devs = appState.audioDevices;
    if (!devs.length) return showToast('No audio devices found.');
    const idx = devs.findIndex((d) => d.id === (appState.settings.gamingAudioDeviceId || ''));
    const next = devs[(idx + 1) % devs.length];
    await onUpdateSettings({ gamingAudioDeviceId: next.id });
    playConfirmChime(soundEnabled);
    showToast(`Audio: ${next.name}`);
  }, [appState.audioDevices, appState.settings.gamingAudioDeviceId, onUpdateSettings, showToast, soundEnabled]);

  const cycleGpuPowerLimit = useCallback(async () => {
    const limits = appState.gpuPowerLimits;
    if (!limits || !limits.minW || !limits.maxW) return;
    const options: (number | null)[] = [null];
    const coolW = Math.max(limits.minW, Math.round((limits.defaultW ?? limits.maxW) * 0.78));
    if (!options.includes(coolW)) options.push(coolW);
    if (limits.defaultW && !options.includes(limits.defaultW)) options.push(limits.defaultW);
    if (!options.includes(limits.maxW)) options.push(limits.maxW);

    const curIdx = options.indexOf(appState.settings.gpuPowerLimitW);
    const next = options[(curIdx + 1) % options.length];
    await onUpdateSettings({ gpuPowerLimitW: next });
    playConfirmChime(soundEnabled);
    showToast(next === null ? 'GPU Cap: Default' : `GPU Cap: ${next} W`);
  }, [appState.gpuPowerLimits, appState.settings.gpuPowerLimitW, onUpdateSettings, showToast, soundEnabled]);

  const perfActions = useMemo(
    () => [
      {
        id: 'toggle',
        label: appState.gamingModeActive ? 'Restore System' : 'Engage Gaming Mode',
        sub: 'Power, memory & latency',
        badge: appState.gamingModeActive ? 'Active' : 'Standby',
        icon: Power,
        run: toggleGamingMode
      },
      {
        id: 'hud',
        label: appState.overlayVisible ? 'Hide HUD' : 'Show HUD',
        sub: 'Click-through overlay',
        badge: appState.overlayVisible ? 'On' : 'Off',
        icon: Monitor,
        run: async () => {
          playConfirmChime(soundEnabled);
          await onToggleOverlay();
        }
      },
      {
        id: 'standby',
        label: 'Purge Standby',
        sub: 'Clear inactive RAM cache',
        badge: 'Cache',
        icon: Layers,
        run: async () => {
          playConfirmChime(soundEnabled);
          showToast((await onPurgeStandby()).message);
        }
      },
      {
        id: 'trim',
        label: 'Trim RAM',
        sub: 'Excludes active games',
        badge: 'Memory',
        icon: Zap,
        run: async () => {
          playConfirmChime(soundEnabled);
          await onTrimRam();
          showToast('RAM trimmed.');
        }
      },
      {
        id: 'shaders',
        label: 'Shader Cache',
        sub: 'Clear DirectX & GPU caches',
        badge: 'Clean',
        icon: Trash2,
        run: async () => {
          playConfirmChime(soundEnabled);
          const r = await onCleanShaders();
          showToast(`Cleaned ${r.filesDeleted} files.`);
        }
      },
      {
        id: 'ping',
        label: 'Ping Test',
        sub: `20 probes → ${appState.settings.pingHost}`,
        badge: appState.settings.enableWindowsDscpQos ? 'DSCP 46' : 'Standard',
        icon: Wifi,
        run: async () => {
          playConfirmChime(soundEnabled);
          const r = await window.gameModeApi.runNetworkBurstTest(appState.settings.pingHost);
          setBurstResult(r);
          showToast(`${r.avgMs ?? '—'}ms · ${r.grade}`);
        }
      }
    ],
    [
      appState.gamingModeActive,
      appState.overlayVisible,
      appState.settings.enableWindowsDscpQos,
      appState.settings.pingHost,
      onCleanShaders,
      onPurgeStandby,
      onToggleOverlay,
      onTrimRam,
      showToast,
      soundEnabled,
      toggleGamingMode
    ]
  );

  const systemCards = useMemo(
    () => [
      {
        label: 'Power plan',
        value: appState.settings.targetPowerPlan === 'ultimate' ? 'Ultimate' : 'High',
        active: appState.settings.targetPowerPlan === 'ultimate',
        run: async () => {
          playConfirmChime(soundEnabled);
          await onUpdateSettings({
            targetPowerPlan: appState.settings.targetPowerPlan === 'high' ? 'ultimate' : 'high'
          });
        }
      },
      {
        label: 'Refresh rate',
        value: appState.healthAudit?.displayRefreshHz ? `${appState.healthAudit.displayRefreshHz} Hz` : 'Default',
        active: (appState.healthAudit?.displayRefreshHz ?? 0) >= 120,
        run: cycleRefreshRate
      },
      {
        label: 'Audio output',
        value: appState.audioDevices.find((d) => d.id === appState.settings.gamingAudioDeviceId)?.name || 'Default',
        active: Boolean(appState.settings.gamingAudioDeviceId),
        run: cycleAudioDevice
      },
      {
        label: 'Timer lock',
        value: appState.settings.timerResolutionMs === 0 ? 'Off' : `${appState.settings.timerResolutionMs} ms`,
        active: appState.settings.timerResolutionMs > 0,
        run: async () => {
          playConfirmChime(soundEnabled);
          const o: TimerResolutionMs[] = [0, 1, 0.5];
          await onUpdateSettings({
            timerResolutionMs: o[(o.indexOf(appState.settings.timerResolutionMs) + 1) % o.length]
          });
        }
      },
      {
        label: 'CPU boost',
        value: appState.settings.cpuBoostMode.replace('_', ' '),
        active: appState.settings.cpuBoostMode !== 'disabled',
        run: async () => {
          playConfirmChime(soundEnabled);
          const o: CpuBoostMode[] = ['default', 'efficient_aggressive', 'aggressive', 'disabled'];
          await onUpdateSettings({
            cpuBoostMode: o[(o.indexOf(appState.settings.cpuBoostMode) + 1) % o.length]
          });
        }
      },
      {
        label: 'Max CPU state',
        value: appState.settings.maxProcessorState === 99 ? '99% (Cool)' : '100%',
        active: appState.settings.maxProcessorState === 100,
        run: async () => {
          playConfirmChime(soundEnabled);
          await onUpdateSettings({
            maxProcessorState: appState.settings.maxProcessorState === 100 ? 99 : 100
          });
        }
      },
      {
        label: 'Background apps',
        value: appState.settings.backgroundAppAction === 'suspend' ? 'Suspend' : 'Close',
        active: true,
        run: async () => {
          playConfirmChime(soundEnabled);
          await onUpdateSettings({
            backgroundAppAction: appState.settings.backgroundAppAction === 'suspend' ? 'close' : 'suspend'
          });
        }
      },
      {
        label: 'DSCP 46 QoS',
        value: appState.settings.enableWindowsDscpQos ? 'Priority On' : 'Off',
        active: appState.settings.enableWindowsDscpQos,
        run: async () => {
          playConfirmChime(soundEnabled);
          await onUpdateSettings({
            enableWindowsDscpQos: !appState.settings.enableWindowsDscpQos
          });
        }
      },
      {
        label: 'Console UI sounds',
        value: appState.settings.consoleSoundEnabled ? 'On' : 'Muted',
        active: appState.settings.consoleSoundEnabled,
        run: async () => {
          const next = !appState.settings.consoleSoundEnabled;
          await onUpdateSettings({ consoleSoundEnabled: next });
          if (next) playConfirmChime(true);
        }
      },
      {
        label: 'Boot intro animation',
        value: appState.settings.bootIntroEnabled ? 'On' : 'Off',
        active: appState.settings.bootIntroEnabled,
        run: async () => {
          playConfirmChime(soundEnabled);
          await onUpdateSettings({
            bootIntroEnabled: !appState.settings.bootIntroEnabled
          });
        }
      },
      {
        label: 'Auto Console Mode',
        value: appState.settings.autoConsoleModeOnController ? 'On connect' : 'Manual',
        active: appState.settings.autoConsoleModeOnController,
        run: async () => {
          playConfirmChime(soundEnabled);
          await onUpdateSettings({
            autoConsoleModeOnController: !appState.settings.autoConsoleModeOnController
          });
        }
      }
    ],
    [
      appState.audioDevices,
      appState.healthAudit?.displayRefreshHz,
      appState.settings,
      cycleAudioDevice,
      cycleRefreshRate,
      onUpdateSettings,
      soundEnabled
    ]
  );

  const drawerActions = useMemo(() => {
    const items: { label: string; badge?: string; run: () => Promise<void> }[] = [
      {
        label: appState.gamingModeActive ? 'Restore System' : 'Engage Gaming Mode',
        badge: appState.gamingModeActive ? 'ON' : 'OFF',
        run: toggleGamingMode
      },
      {
        label: appState.overlayVisible ? 'Hide HUD Overlay' : 'Show HUD Overlay',
        badge: appState.overlayVisible ? 'ON' : 'OFF',
        run: async () => {
          playConfirmChime(soundEnabled);
          await onToggleOverlay();
        }
      },
      {
        label: 'Refresh Rate',
        badge: appState.healthAudit?.displayRefreshHz ? `${appState.healthAudit.displayRefreshHz} Hz` : 'Auto',
        run: cycleRefreshRate
      }
    ];

    if (appState.gpuPowerLimits?.maxW) {
      items.push({
        label: 'GPU Power Cap',
        badge: appState.settings.gpuPowerLimitW === null ? 'Default' : `${appState.settings.gpuPowerLimitW} W`,
        run: cycleGpuPowerLimit
      });
    }

    items.push(
      {
        label: 'DSCP 46 Game QoS',
        badge: appState.settings.enableWindowsDscpQos ? 'ON' : 'OFF',
        run: async () => {
          playConfirmChime(soundEnabled);
          await onUpdateSettings({
            enableWindowsDscpQos: !appState.settings.enableWindowsDscpQos
          });
        }
      },
      {
        label: 'Audio Output',
        badge:
          appState.audioDevices.find((d) => d.id === appState.settings.gamingAudioDeviceId)?.name.split(' ')[0] ||
          'Default',
        run: cycleAudioDevice
      },
      {
        label: 'Purge Standby Cache',
        badge: 'RAM',
        run: async () => {
          playConfirmChime(soundEnabled);
          showToast((await onPurgeStandby()).message);
        }
      },
      {
        label: 'Console UI Sounds',
        badge: appState.settings.consoleSoundEnabled ? 'ON' : 'MUTED',
        run: async () => {
          const next = !appState.settings.consoleSoundEnabled;
          await onUpdateSettings({ consoleSoundEnabled: next });
          if (next) playConfirmChime(true);
        }
      },
      {
        label: 'Boot Intro Animation',
        badge: appState.settings.bootIntroEnabled ? 'ON' : 'OFF',
        run: async () => {
          playConfirmChime(soundEnabled);
          await onUpdateSettings({ bootIntroEnabled: !appState.settings.bootIntroEnabled });
        }
      },
      ...(focusedGame
        ? [
            {
              label: isGameFavorite(focusedGame.exeName) ? 'Unfavorite Game' : 'Favorite Game',
              badge: isGameFavorite(focusedGame.exeName) ? '★' : '☆',
              run: async () => {
                await toggleFavoriteGame(focusedGame.exeName);
              }
            },
            {
              label: 'Set Custom Cover Art',
              badge: 'IMG',
              run: async () => {
                await pickCoverForGame(focusedGame.exeName);
              }
            },
            {
              label: 'Hide Game from Library',
              badge: 'HIDE',
              run: async () => {
                await hideGame(focusedGame.exeName);
              }
            }
          ]
        : []),
      {
        label: 'Return to Desktop',
        run: async () => {
          setDrawerOpen(false);
          exitToDesktop();
        }
      },
      {
        label: 'Restore & Quit',
        run: async () => {
          playBackTick(soundEnabled);
          window.gameModeApi.quitApp();
        }
      }
    );

    return items;
  }, [
    appState.audioDevices,
    appState.gamingModeActive,
    appState.gpuPowerLimits?.maxW,
    appState.healthAudit?.displayRefreshHz,
    appState.overlayVisible,
    appState.settings.bootIntroEnabled,
    appState.settings.consoleSoundEnabled,
    appState.settings.enableWindowsDscpQos,
    appState.settings.gamingAudioDeviceId,
    appState.settings.gpuPowerLimitW,
    cycleAudioDevice,
    cycleGpuPowerLimit,
    cycleRefreshRate,
    exitToDesktop,
    focusedGame,
    hideGame,
    isGameFavorite,
    onPurgeStandby,
    onToggleOverlay,
    onUpdateSettings,
    pickCoverForGame,
    showToast,
    soundEnabled,
    toggleFavoriteGame,
    toggleGamingMode
  ]);

  const handleNavAction = useCallback(
    (action: NavAction) => {
      if (showBoot) {
        if (action === 'confirm' || action === 'back' || action === 'menu') {
          setShowBoot(false);
        }
        return;
      }
      if (launchingRef.current) return;

      if (action === 'menu') {
        setDrawerOpen((p) => {
          const next = !p;
          if (next) playTabWhoosh(soundEnabled);
          else playBackTick(soundEnabled);
          return next;
        });
        setDrawerIdx(0);
        return;
      }

      if (drawerOpen) {
        if (action === 'back') {
          playBackTick(soundEnabled);
          setDrawerOpen(false);
        } else if (action === 'up') {
          playFocusTick(soundEnabled);
          triggerRumble(18, 0.06, 0.08);
          setDrawerIdx((i) => (i - 1 + drawerActions.length) % drawerActions.length);
        } else if (action === 'down') {
          playFocusTick(soundEnabled);
          triggerRumble(18, 0.06, 0.08);
          setDrawerIdx((i) => (i + 1) % drawerActions.length);
        } else if (action === 'confirm') {
          void drawerActions[drawerIdx]?.run();
        }
        return;
      }

      if (action === 'prevTab') {
        playTabWhoosh(soundEnabled);
        triggerRumble(28, 0.1, 0.12);
        setActiveTab(TABS[(TABS.indexOf(activeTab) - 1 + TABS.length) % TABS.length]);
        return;
      }
      if (action === 'nextTab') {
        playTabWhoosh(soundEnabled);
        triggerRumble(28, 0.1, 0.12);
        setActiveTab(TABS[(TABS.indexOf(activeTab) + 1) % TABS.length]);
        return;
      }
      if (action === 'back') {
        exitToDesktop();
        return;
      }
      if (action === 'actionY') {
        void toggleGamingMode();
        return;
      }

      if (activeTab === 'library' && library.length > 0) {
        if (action === 'left') {
          setSelectedGameIdx((i) => {
            const next = Math.max(0, i - 1);
            if (next !== i) {
              setNavDirection('left');
              playFocusTick(soundEnabled);
              triggerRumble(22, 0.08, 0.1);
            }
            return next;
          });
        } else if (action === 'right') {
          setSelectedGameIdx((i) => {
            const next = Math.min(library.length - 1, i + 1);
            if (next !== i) {
              setNavDirection('right');
              playFocusTick(soundEnabled);
              triggerRumble(22, 0.08, 0.1);
            }
            return next;
          });
        } else if (action === 'confirm') {
          void launchGame(library[selectedGameIdx]);
        } else if (action === 'actionX') {
          void cycleGamePreset(library[selectedGameIdx].exeName);
        }
      } else if (activeTab === 'performance') {
        const cols = 3;
        if (action === 'left') {
          playFocusTick(soundEnabled);
          setSelectedPerfIdx((i) => (i - 1 + perfActions.length) % perfActions.length);
        } else if (action === 'right') {
          playFocusTick(soundEnabled);
          setSelectedPerfIdx((i) => (i + 1) % perfActions.length);
        } else if (action === 'up') {
          playFocusTick(soundEnabled);
          setSelectedPerfIdx((i) => (i - cols + perfActions.length) % perfActions.length);
        } else if (action === 'down') {
          playFocusTick(soundEnabled);
          setSelectedPerfIdx((i) => (i + cols) % perfActions.length);
        } else if (action === 'confirm') {
          void perfActions[selectedPerfIdx]?.run();
        }
      } else if (activeTab === 'system') {
        const cols = 2;
        if (action === 'left') {
          playFocusTick(soundEnabled);
          setSelectedSysIdx((i) => (i - 1 + systemCards.length) % systemCards.length);
        } else if (action === 'right') {
          playFocusTick(soundEnabled);
          setSelectedSysIdx((i) => (i + 1) % systemCards.length);
        } else if (action === 'up') {
          playFocusTick(soundEnabled);
          setSelectedSysIdx((i) => (i - cols + systemCards.length) % systemCards.length);
        } else if (action === 'down') {
          playFocusTick(soundEnabled);
          setSelectedSysIdx((i) => (i + cols) % systemCards.length);
        } else if (action === 'confirm') {
          void systemCards[selectedSysIdx]?.run();
        }
      }
    },
    [
      activeTab,
      cycleGamePreset,
      drawerActions,
      drawerIdx,
      drawerOpen,
      exitToDesktop,
      launchGame,
      library,
      perfActions,
      selectedGameIdx,
      selectedPerfIdx,
      selectedSysIdx,
      showBoot,
      soundEnabled,
      systemCards,
      toggleGamingMode
    ]
  );

  const controller = useGamepadNavigation(true, handleNavAction);
  const g = getGlyphsLabels(controller.glyphs);
  const gpu = telemetry?.gpu;
  const net = telemetry?.network;
  const accentCss = rgbStr(accentRgb);
  const activeTabIdx = TABS.indexOf(activeTab);

  const handleHeroImgError = (url: string | null) => {
    if (!focusedGame || !url) return;
    const key = focusedGame.exeName.toLowerCase();
    const cached = artCache[key];
    if (cached?.heroUrl === url) markBroken(`${key}:heroUrl`);
    else if (cached?.coverUrl === url) markBroken(`${key}:coverUrl`);
    if (focusedGame.appId) {
      if (url.includes('library_hero.jpg')) markBroken(`${focusedGame.appId}:hero`);
      else if (url.includes('header.jpg')) markBroken(`${focusedGame.appId}:header`);
    }
  };

  const handleCoverImgError = (game: LibraryEntry, url: string | null) => {
    if (!url) return;
    const key = game.exeName.toLowerCase();
    const cached = artCache[key];
    if (cached?.coverUrl === url) markBroken(`${key}:coverUrl`);
    else if (cached?.heroUrl === url) markBroken(`${key}:heroUrl`);
    if (game.appId) {
      if (url.includes('library_600x900')) markBroken(`${game.appId}:cover`);
      else if (url.includes('header.jpg')) markBroken(`${game.appId}:header`);
    }
  };

  const launchChecklist = [
    `Applying ${focusedGame ? PRESET_LABELS[getGamePreset(focusedGame.exeName)] : 'Gaming'} profile`,
    'Optimizing power plan & standby memory',
    appState.settings.enableWindowsDscpQos ? 'Activating DSCP 46 packet priority' : 'Preparing network stack',
    'Launching game…'
  ];

  const isLibrary = activeTab === 'library';
  const slideAnim = navDirection === 'right' ? 'cinema-slide-right' : 'cinema-slide-left';
  const heroPanAnim = navDirection === 'right' ? 'cinema-hero-pan-right' : 'cinema-hero-pan-left';

  return (
    <div className="relative h-screen w-screen flex flex-col bg-[#09090b] text-zinc-100 select-none overflow-hidden">
      {/* Dual-Layer Full-Bleed Cinema Backdrop + Directional Pan & Ken Burns Drift */}
      <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-[#09090b]">
        {heroPrev && (
          <img
            key={`prev-${heroPrev}`}
            src={heroPrev}
            alt=""
            className={`absolute inset-0 h-full w-full object-cover object-top cinema-ken-burns transition-opacity duration-700 ${
              isLibrary ? (heroVisible ? 'opacity-0' : 'opacity-95') : 'opacity-0'
            }`}
          />
        )}
        {heroCurr && (
          <img
            key={`curr-${heroCurr}`}
            src={heroCurr}
            alt=""
            onError={() => handleHeroImgError(heroCurr)}
            className={`absolute inset-0 h-full w-full object-cover object-top transition-all duration-700 ${
              isLibrary
                ? heroVisible
                  ? heroPanAnim
                  : 'opacity-0'
                : 'opacity-25 blur-sm cinema-ken-burns'
            }`}
          />
        )}

        {/* Drifting Ambient Accent Orbs */}
        <div
          className="cinema-orb-a absolute -left-24 top-[14%] h-[420px] w-[420px] rounded-full blur-[110px] transition-colors duration-700"
          style={{
            backgroundColor: `rgba(${accentCss}, ${isLibrary ? 0.22 : 0.1})`
          }}
        />
        <div
          className="cinema-orb-b absolute right-[4%] -top-24 h-[380px] w-[380px] rounded-full blur-[120px] transition-colors duration-700"
          style={{
            backgroundColor: `rgba(${accentCss}, ${isLibrary ? 0.14 : 0.06})`
          }}
        />

        {/* Dynamic Ambient Accent Glow extracted from focused game art */}
        <div
          className="absolute inset-0 transition-all duration-700"
          style={{
            background: `radial-gradient(ellipse 70% 58% at 22% 48%, rgba(${accentCss}, ${
              isLibrary ? 0.24 : 0.12
            }) 0%, transparent 68%), radial-gradient(ellipse 55% 45% at 80% 18%, rgba(${accentCss}, ${
              isLibrary ? 0.14 : 0.06
            }) 0%, transparent 65%)`
          }}
        />

        {/* Cinema Vignettes — crisp upper stage, dark legible bottom & left edge */}
        <div
          className="absolute inset-0 transition-opacity duration-500"
          style={{
            background: isLibrary
              ? 'linear-gradient(180deg, rgba(9,9,11,0.52) 0%, rgba(9,9,11,0.12) 34%, rgba(9,9,11,0.68) 68%, rgba(9,9,11,0.96) 100%)'
              : 'linear-gradient(180deg, rgba(9,9,11,0.72) 0%, rgba(9,9,11,0.88) 100%)'
          }}
        />
        <div
          className="absolute inset-0"
          style={{
            background: 'linear-gradient(90deg, rgba(9,9,11,0.86) 0%, rgba(9,9,11,0.34) 45%, rgba(9,9,11,0.14) 100%)'
          }}
        />
      </div>

      {/* Minimal Floating Top Bar */}
      <header className="relative z-20 cinema-enter-top app-drag h-[68px] shrink-0 px-10 flex items-center justify-between">
        <div className="app-no-drag flex items-center gap-7">
          <div className="flex items-center gap-2.5 text-sm font-semibold tracking-tight">
            <span
              className="h-2.5 w-2.5 rounded-full transition-colors duration-300"
              style={{
                backgroundColor: appState.gamingModeActive ? '#22c55e' : `rgb(${accentCss})`,
                boxShadow: `0 0 12px rgba(${appState.gamingModeActive ? '34, 197, 94' : accentCss}, 0.8)`
              }}
            />
            <span className="text-white">GameMode</span>
          </div>

          <nav className="relative flex items-center gap-1 rounded-full bg-white/[0.06] border border-white/[0.1] p-1 backdrop-blur-xl text-[13px] font-medium">
            <span className="text-[10px] font-mono text-zinc-400 px-2">{g.prevTab}</span>
            <div className="relative flex items-center">
              <div
                className="absolute top-0 bottom-0 rounded-full bg-white shadow-lg transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
                style={{
                  width: '124px',
                  transform: `translateX(${activeTabIdx * 124}px)`
                }}
              />
              {([
                { id: 'library', label: 'Library', icon: Gamepad2 },
                { id: 'performance', label: 'Performance', icon: Gauge },
                { id: 'system', label: 'System', icon: SlidersHorizontal }
              ] as const).map((t) => {
                const Icon = t.icon;
                const active = activeTab === t.id;
                return (
                  <button
                    key={t.id}
                    onClick={() => {
                      if (!active) {
                        playTabWhoosh(soundEnabled);
                        setActiveTab(t.id);
                      }
                    }}
                    className={`relative z-10 w-[124px] py-1.5 rounded-full inline-flex items-center justify-center gap-1.5 transition-colors duration-200 cursor-pointer ${
                      active ? 'text-zinc-950 font-semibold' : 'text-zinc-300 hover:text-white'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {t.label}
                  </button>
                );
              })}
            </div>
            <span className="text-[10px] font-mono text-zinc-400 px-2">{g.nextTab}</span>
          </nav>
        </div>

        <div className="app-no-drag flex items-center gap-3 text-xs">
          <div className="hidden lg:flex items-center gap-3 rounded-full bg-white/[0.06] border border-white/[0.1] backdrop-blur-xl px-4 py-1.5 font-mono tabular-nums text-zinc-200">
            <span>{telemetry ? `${telemetry.cpuUsagePercent.toFixed(0)}%` : '—'} CPU</span>
            {gpu?.available && gpu.tempC != null && (
              <span className={gpu.thermalThrottling ? 'text-red-400' : 'text-zinc-200'}>
                {Math.round(gpu.tempC)}°C
              </span>
            )}
            <span>{net?.pingMs != null ? `${net.pingMs}ms` : '—'}</span>
          </div>

          <button
            onClick={() => {
              const next = !soundEnabled;
              void onUpdateSettings({ consoleSoundEnabled: next });
              if (next) playConfirmChime(true);
            }}
            className="h-8 w-8 rounded-full bg-white/[0.06] hover:bg-white/[0.14] border border-white/[0.1] backdrop-blur-xl flex items-center justify-center text-zinc-200 transition cursor-pointer"
            title={soundEnabled ? 'Mute Console UI sounds' : 'Enable Console UI sounds'}
          >
            {soundEnabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5 text-zinc-400" />}
          </button>

          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.06] border border-white/[0.1] backdrop-blur-xl px-3.5 py-1.5 font-mono text-zinc-200">
            {appState.onBattery ? (
              <BatteryWarning className="h-3.5 w-3.5 text-amber-400" />
            ) : (
              <BatteryCharging className="h-3.5 w-3.5 text-emerald-400" />
            )}
            {clockText}
          </span>

          <button
            onClick={exitToDesktop}
            className="rounded-full bg-white/[0.1] hover:bg-white/[0.2] border border-white/[0.14] backdrop-blur-xl px-4 py-1.5 text-xs font-medium text-white cursor-pointer transition"
          >
            Desktop
          </button>
        </div>
      </header>

      {/* Main Cinema Canvas */}
      <main className="relative z-10 flex-1 overflow-y-auto px-12 pb-5 flex flex-col">
        {toast && (
          <div className="fixed top-[82px] left-1/2 -translate-x-1/2 z-50 cinema-enter-top rounded-full bg-[#101015]/90 border border-white/20 backdrop-blur-xl px-5 py-2 text-xs font-medium text-white shadow-2xl">
            {toast}
          </div>
        )}

        {activeTab === 'library' && (
          <div className="flex-1 flex flex-col justify-end gap-7 pb-1">
            {/* Hero Stage — directional staggered reveal */}
            {focusedGame ? (
              <div key={focusedGame.exeName} className="space-y-5 max-w-2xl">
                <div
                  className={`${slideAnim} flex flex-wrap items-center gap-2 text-[11px] font-medium`}
                  style={{ animationDelay: '0ms' }}
                >
                  <span
                    className="rounded-full px-3 py-1 uppercase tracking-wider font-semibold text-white border"
                    style={{
                      backgroundColor: `rgba(${accentCss}, 0.2)`,
                      borderColor: `rgba(${accentCss}, 0.48)`
                    }}
                  >
                    {focusedGame.launcher}
                  </span>
                  <span
                    key={getGamePreset(focusedGame.exeName)}
                    className="cinema-pop rounded-full bg-white/[0.08] border border-white/[0.12] backdrop-blur-md px-3 py-1 text-zinc-200"
                  >
                    {PRESET_LABELS[getGamePreset(focusedGame.exeName)]}
                    {focusedHasOverrides ? ' +' : ''}
                  </span>
                  {focusedProfile?.gpuPowerLimitW != null && (
                    <span className="rounded-full bg-white/[0.06] border border-white/[0.1] backdrop-blur-md px-3 py-1 font-mono text-zinc-200">
                      {focusedProfile.gpuPowerLimitW} W
                    </span>
                  )}
                  {focusedProfile?.refreshRateHz != null && (
                    <span className="rounded-full bg-white/[0.06] border border-white/[0.1] backdrop-blur-md px-3 py-1 font-mono text-zinc-200">
                      {focusedProfile.refreshRateHz} Hz target
                    </span>
                  )}
                  {appState.healthAudit?.displayRefreshHz && (
                    <span className="rounded-full bg-white/[0.06] border border-white/[0.1] backdrop-blur-md px-3 py-1 font-mono text-zinc-200">
                      {appState.healthAudit.displayRefreshHz} Hz
                    </span>
                  )}
                  {appState.settings.timerResolutionMs > 0 && (
                    <span className="rounded-full bg-white/[0.06] border border-white/[0.1] backdrop-blur-md px-3 py-1 font-mono text-zinc-200">
                      {appState.settings.timerResolutionMs} ms timer
                    </span>
                  )}
                  {appState.settings.enableWindowsDscpQos && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 border border-emerald-400/30 backdrop-blur-md px-3 py-1 font-mono text-emerald-200">
                      <Shield className="h-3 w-3" />
                      DSCP 46
                    </span>
                  )}
                </div>

                {/* Official Transparent Game Logo Wordmark with Display Fallback */}
                <div
                  className={`${slideAnim} min-h-[84px] flex items-end`}
                  style={{ animationDelay: '70ms' }}
                >
                  {focusedLogoUrl ? (
                    <img
                      src={focusedLogoUrl}
                      alt={focusedGame.title}
                      onError={() => {
                        if (focusedGame.appId) markBroken(`${focusedGame.appId}:logo`);
                        markBroken(`${focusedGame.exeName.toLowerCase()}:logoUrl`);
                      }}
                      className="max-h-28 max-w-md object-contain object-left drop-shadow-[0_12px_32px_rgba(0,0,0,0.88)]"
                    />
                  ) : (
                    <h1 className="font-display text-5xl lg:text-6xl font-bold tracking-tight text-white drop-shadow-[0_8px_28px_rgba(0,0,0,0.85)] leading-tight">
                      {focusedGame.title}
                    </h1>
                  )}
                </div>

                {/* Real Session Stats Strip */}
                {focusedStats && (
                  <div
                    className={`${slideAnim} flex flex-wrap items-center gap-3 text-xs font-mono text-zinc-300`}
                    style={{ animationDelay: '130ms' }}
                  >
                    <span className="inline-flex items-center gap-1.5 rounded-lg bg-black/45 border border-white/10 backdrop-blur-md px-3 py-1.5">
                      <span className="text-zinc-400">PLAYTIME</span>
                      <span className="text-white font-semibold">{formatPlaytime(focusedStats.totalPlaytimeSec)}</span>
                    </span>
                    <span className="inline-flex items-center gap-1.5 rounded-lg bg-black/45 border border-white/10 backdrop-blur-md px-3 py-1.5">
                      <span className="text-zinc-400">LAST</span>
                      <span className="text-white font-semibold">{focusedStats.lastPlayedLabel}</span>
                    </span>
                    {focusedStats.avgFps !== null && (
                      <span className="inline-flex items-center gap-1.5 rounded-lg bg-black/45 border border-white/10 backdrop-blur-md px-3 py-1.5">
                        <span className="text-zinc-400">AVG</span>
                        <span className="text-white font-semibold">{focusedStats.avgFps} FPS</span>
                      </span>
                    )}
                    {focusedStats.peakTempC !== null && (
                      <span className="inline-flex items-center gap-1.5 rounded-lg bg-black/45 border border-white/10 backdrop-blur-md px-3 py-1.5">
                        <span className="text-zinc-400">PEAK</span>
                        <span className="text-white font-semibold">{Math.round(focusedStats.peakTempC)}°C</span>
                      </span>
                    )}
                    <span className="inline-flex items-center gap-1.5 rounded-lg bg-black/45 border border-white/10 backdrop-blur-md px-3 py-1.5">
                      <span className="text-zinc-400">RUNS</span>
                      <span className="text-white font-semibold">{focusedStats.sessions}</span>
                    </span>
                  </div>
                )}

                {/* Primary Hero Actions */}
                <div
                  className={`${slideAnim} flex flex-wrap items-center gap-3 pt-1`}
                  style={{ animationDelay: '180ms' }}
                >
                  <button
                    onClick={() => void launchGame(focusedGame)}
                    className="group relative overflow-hidden inline-flex items-center gap-2.5 rounded-full bg-white hover:bg-zinc-100 active:scale-95 px-9 py-3.5 text-sm font-bold text-zinc-950 transition-all duration-200 ease-[cubic-bezier(0.34,1.56,0.64,1)] cursor-pointer"
                    style={{
                      boxShadow: `0 10px 36px rgba(${accentCss}, 0.42), 0 0 0 1px rgba(255,255,255,0.6)`
                    }}
                  >
                    <span className="cinema-sheen pointer-events-none absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-white/75 to-transparent" />
                    <Play className="relative z-10 h-4 w-4 fill-current transition-transform duration-200 group-hover:scale-110 group-hover:translate-x-0.5" />
                    <span className="relative z-10">Play Now</span>
                  </button>
                  <button
                    onClick={() => void cycleGamePreset(focusedGame.exeName)}
                    className="inline-flex items-center gap-2 rounded-full bg-white/[0.1] hover:bg-white/[0.18] active:scale-95 border border-white/[0.18] px-6 py-3.5 text-sm font-medium text-white transition-all duration-200 ease-[cubic-bezier(0.34,1.56,0.64,1)] cursor-pointer backdrop-blur-xl"
                  >
                    <SlidersHorizontal className="h-3.5 w-3.5 text-zinc-200" />
                    <span key={getGamePreset(focusedGame.exeName)} className="cinema-pop">
                      {PRESET_LABELS[getGamePreset(focusedGame.exeName)]}
                    </span>
                  </button>
                  <button
                    onClick={() => void toggleFavoriteGame(focusedGame.exeName)}
                    className="rounded-full bg-white/[0.08] hover:bg-white/[0.16] active:scale-95 border border-white/[0.14] p-3.5 text-zinc-200 cursor-pointer transition-all duration-200 backdrop-blur-xl"
                    aria-label={isGameFavorite(focusedGame.exeName) ? 'Unfavorite game' : 'Favorite game'}
                    title={isGameFavorite(focusedGame.exeName) ? 'Remove from favorites' : 'Pin to favorites'}
                  >
                    <Star
                      className={`h-4 w-4 ${
                        isGameFavorite(focusedGame.exeName) ? 'fill-amber-400 text-amber-400' : ''
                      }`}
                    />
                  </button>
                  <button
                    onClick={() => void pickCoverForGame(focusedGame.exeName)}
                    className="rounded-full bg-white/[0.08] hover:bg-white/[0.16] active:scale-95 border border-white/[0.14] p-3.5 text-zinc-200 cursor-pointer transition-all duration-200 backdrop-blur-xl"
                    aria-label="Set custom cover art"
                    title="Set custom cover art"
                  >
                    <ImagePlus className="h-4 w-4" />
                  </button>
                  <button
                    onClick={() => void hideGame(focusedGame.exeName)}
                    className="rounded-full bg-white/[0.08] hover:bg-white/[0.16] active:scale-95 border border-white/[0.14] p-3.5 text-zinc-200 cursor-pointer transition-all duration-200 backdrop-blur-xl"
                    aria-label="Hide game"
                    title="Hide from Console library"
                  >
                    <EyeOff className="h-4 w-4" />
                  </button>
                  <button
                    onClick={() => void refreshLibrary()}
                    className="rounded-full bg-white/[0.08] hover:bg-white/[0.16] active:scale-95 border border-white/[0.14] p-3.5 text-zinc-200 cursor-pointer transition-all duration-200 backdrop-blur-xl"
                    aria-label="Rescan library"
                    title="Rescan installed games"
                  >
                    <RefreshCw className={`h-4 w-4 ${scanning ? 'animate-spin' : ''}`} />
                  </button>
                </div>
              </div>
            ) : (
              <div className="py-12 text-zinc-300 text-sm">
                No games found. Press Rescan or add games in Desktop mode.
              </div>
            )}

            {/* Library Filter Pills */}
            <div className="flex items-center gap-2 -mb-3">
              {(
                [
                  { id: 'all', label: 'All Games' },
                  { id: 'favorites', label: `Favorites (${appState.settings.favoriteGames.length})` },
                  { id: 'recent', label: 'Recently Played' }
                ] as const
              ).map((pill) => {
                const active = libraryFilter === pill.id;
                return (
                  <button
                    key={pill.id}
                    onClick={() => {
                      playTabWhoosh(soundEnabled);
                      setLibraryFilter(pill.id);
                      setSelectedGameIdx(0);
                    }}
                    className={`rounded-full px-3.5 py-1 text-[11px] font-medium border transition cursor-pointer backdrop-blur-md ${
                      active
                        ? 'bg-white text-zinc-950 border-white font-semibold'
                        : 'bg-white/[0.06] border-white/[0.1] text-zinc-300 hover:bg-white/[0.12]'
                    }`}
                  >
                    {pill.label}
                  </button>
                );
              })}
            </div>

            {/* Floating Frosted-Glass Poster Cover Rail — spatial depth wave */}
            <div className="cinema-enter-rail rounded-2xl bg-white/[0.045] border border-white/[0.09] backdrop-blur-2xl px-6 py-5 shadow-[0_24px_64px_rgba(0,0,0,0.6)]">
              <div className="flex items-end gap-5 overflow-x-auto py-4 px-3 no-scrollbar">
                {library.map((game, idx) => {
                  const selected = idx === selectedGameIdx;
                  const dist = Math.abs(idx - selectedGameIdx);
                  const coverUrl = resolveCoverUrl(game);
                  const cardAccent = fallbackAccentForTitle(game.title);
                  const fav = isGameFavorite(game.exeName);
                  const depthClasses = selected
                    ? 'scale-[1.14] -translate-y-3 z-20 ring-2 ring-white opacity-100'
                    : dist === 1
                      ? 'scale-[0.98] -translate-y-0.5 z-10 opacity-80 hover:opacity-100 hover:-translate-y-1.5'
                      : 'scale-[0.92] opacity-55 hover:opacity-90 hover:-translate-y-1';

                  return (
                    <div
                      key={`${game.launcher}-${game.exeName}`}
                      className="cinema-stagger-up relative shrink-0"
                      style={{ animationDelay: `${Math.min(idx, 10) * 55}ms` }}
                    >
                      {selected && (
                        <div
                          className="cinema-focus-aura pointer-events-none absolute -inset-2.5 rounded-2xl blur-xl -z-10"
                          style={{
                            background: `rgba(${accentCss}, 0.52)`
                          }}
                        />
                      )}
                      <button
                        ref={(el) => {
                          cardRefs.current[idx] = el;
                        }}
                        onClick={() => {
                          if (!selected) {
                            setNavDirection(idx > selectedGameIdx ? 'right' : 'left');
                            playFocusTick(soundEnabled);
                            triggerRumble(22, 0.08, 0.1);
                            setSelectedGameIdx(idx);
                          } else {
                            void launchGame(game);
                          }
                        }}
                        className={`group relative block w-36 sm:w-40 aspect-[2/3] rounded-xl overflow-hidden text-left transition-all duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] cursor-pointer origin-bottom ${depthClasses}`}
                        style={
                          selected
                            ? {
                                boxShadow: `0 20px 44px rgba(0,0,0,0.78), 0 0 28px rgba(${accentCss}, 0.45)`
                              }
                            : undefined
                        }
                      >
                        {coverUrl ? (
                          <img
                            src={coverUrl}
                            alt={game.title}
                            onError={() => handleCoverImgError(game, coverUrl)}
                            className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-105"
                          />
                        ) : (
                          <div
                            className="absolute inset-0 p-3 flex flex-col justify-between"
                            style={{
                              background: `linear-gradient(155deg, rgba(${rgbStr(cardAccent)}, 0.42) 0%, #141419 55%, #09090b 100%)`
                            }}
                          >
                            <span className="self-start rounded-full bg-white/10 border border-white/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-200">
                              {game.launcher}
                            </span>
                            <div className="text-sm font-bold text-white leading-snug line-clamp-3">
                              {game.title}
                            </div>
                          </div>
                        )}

                        {/* Diagonal specular sheen sweep on focus */}
                        {selected && (
                          <span
                            key={`sheen-${selectedGameIdx}`}
                            className="cinema-sheen pointer-events-none absolute inset-y-0 left-0 w-2/3 bg-gradient-to-r from-transparent via-white/35 to-transparent"
                          />
                        )}

                        {/* Top edge glass specular sheen */}
                        <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/45 to-transparent" />

                        {fav && (
                          <div className="absolute top-2.5 right-2.5 z-10 h-5 w-5 rounded-full bg-black/65 border border-amber-400/40 flex items-center justify-center">
                            <Star className="h-2.5 w-2.5 fill-amber-400 text-amber-400" />
                          </div>
                        )}

                        {/* Bottom scrim for title */}
                        {coverUrl && (
                          <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/10 to-transparent" />
                        )}
                        {coverUrl && (
                          <div className="relative h-full p-3 flex flex-col justify-end">
                            <div className="text-[11px] font-semibold text-white truncate drop-shadow">
                              {game.title}
                            </div>
                            {selected && (
                              <div className="cinema-pop text-[9px] font-mono uppercase tracking-wider text-zinc-200 mt-0.5">
                                {g.confirm} to play
                              </div>
                            )}
                          </div>
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {activeTab === 'performance' && (
          <div className="cinema-view-enter space-y-6 pt-6 max-w-6xl w-full mx-auto">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div
                className="cinema-stagger-up rounded-2xl bg-white/[0.05] border border-white/[0.1] backdrop-blur-xl p-5 space-y-3"
                style={{ animationDelay: '0ms' }}
              >
                <div className="flex items-center justify-between text-xs text-zinc-300">
                  <span className="inline-flex items-center gap-2"><Cpu className="h-3.5 w-3.5" /> CPU</span>
                  <span className="font-mono text-[10px] text-zinc-400">
                    {telemetry?.cpuTempC != null ? `${Math.round(telemetry.cpuTempC)}°C` : 'Load'}
                  </span>
                </div>
                <div className="font-display text-3xl font-bold tabular-nums text-white">
                  {telemetry ? `${telemetry.cpuUsagePercent.toFixed(1)}%` : '—'}
                </div>
                <div className="h-1.5 w-full rounded-full bg-white/[0.08] overflow-hidden">
                  <div
                    className="relative overflow-hidden h-full rounded-full transition-all duration-500"
                    style={{
                      width: `${Math.min(100, telemetry?.cpuUsagePercent ?? 0)}%`,
                      backgroundColor: `rgb(${accentCss})`
                    }}
                  >
                    <span className="cinema-beam absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-white/45 to-transparent" />
                  </div>
                </div>
              </div>

              <div
                className="cinema-stagger-up rounded-2xl bg-white/[0.05] border border-white/[0.1] backdrop-blur-xl p-5 space-y-3"
                style={{ animationDelay: '55ms' }}
              >
                <div className="flex items-center justify-between text-xs text-zinc-300">
                  <span className="inline-flex items-center gap-2"><MemoryStick className="h-3.5 w-3.5" /> Memory</span>
                  <span className="font-mono text-[10px] text-zinc-400">RAM</span>
                </div>
                <div className="font-display text-3xl font-bold tabular-nums text-white">
                  {telemetry ? `${telemetry.ramPercent.toFixed(0)}%` : '—'}
                </div>
                <div className="h-1.5 w-full rounded-full bg-white/[0.08] overflow-hidden">
                  <div
                    className="relative overflow-hidden h-full rounded-full transition-all duration-500"
                    style={{
                      width: `${Math.min(100, telemetry?.ramPercent ?? 0)}%`,
                      backgroundColor: `rgb(${accentCss})`
                    }}
                  >
                    <span className="cinema-beam absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-white/45 to-transparent" />
                  </div>
                </div>
              </div>

              <div
                className="cinema-stagger-up rounded-2xl bg-white/[0.05] border border-white/[0.1] backdrop-blur-xl p-5 space-y-3"
                style={{ animationDelay: '110ms' }}
              >
                <div className="flex items-center justify-between text-xs text-zinc-300">
                  <span className="inline-flex items-center gap-2"><Thermometer className="h-3.5 w-3.5" /> GPU</span>
                  <span className="font-mono text-[10px] text-zinc-400">
                    {gpu?.available && gpu.powerDrawW != null ? `${Math.round(gpu.powerDrawW)} W` : 'Temp'}
                  </span>
                </div>
                <div className="font-display text-3xl font-bold tabular-nums flex items-baseline gap-2 text-white">
                  <span>{gpu?.available && gpu.usagePercent != null ? `${gpu.usagePercent.toFixed(0)}%` : 'N/A'}</span>
                  {gpu?.available && gpu.tempC != null && (
                    <span className={`text-lg ${gpu.thermalThrottling ? 'text-red-400' : 'text-zinc-300'}`}>
                      {Math.round(gpu.tempC)}°C
                    </span>
                  )}
                </div>
                <div className="h-1.5 w-full rounded-full bg-white/[0.08] overflow-hidden">
                  <div
                    className="relative overflow-hidden h-full rounded-full transition-all duration-500"
                    style={{
                      width: `${Math.min(100, gpu?.usagePercent ?? 0)}%`,
                      backgroundColor: gpu?.thermalThrottling ? '#ef4444' : `rgb(${accentCss})`
                    }}
                  >
                    <span className="cinema-beam absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-white/45 to-transparent" />
                  </div>
                </div>
                {gpu?.thermalThrottling && (
                  <div className="inline-flex items-center gap-1 text-[11px] text-red-400">
                    <Flame className="h-3 w-3" /> Thermal throttle
                  </div>
                )}
              </div>

              <div
                className="cinema-stagger-up rounded-2xl bg-white/[0.05] border border-white/[0.1] backdrop-blur-xl p-5 space-y-3"
                style={{ animationDelay: '165ms' }}
              >
                <div className="flex items-center justify-between text-xs text-zinc-300">
                  <span className="inline-flex items-center gap-2"><Activity className="h-3.5 w-3.5" /> Network</span>
                  <span className="font-mono text-[10px] text-zinc-400">
                    {net?.jitterMs != null ? `±${net.jitterMs}ms` : 'Ping'}
                  </span>
                </div>
                <div className="font-display text-3xl font-bold tabular-nums text-white">
                  {net?.pingMs != null ? `${net.pingMs} ms` : '—'}
                </div>
                <div className="text-[11px] font-mono text-zinc-400">
                  {appState.settings.enableWindowsDscpQos ? 'DSCP 46 Priority Ready' : 'Standard Priority'}
                </div>
              </div>
            </div>

            {burstResult && (
              <div className="cinema-pop rounded-2xl bg-white/[0.05] border border-white/[0.12] backdrop-blur-xl px-5 py-3.5 flex flex-wrap items-center justify-between text-xs font-mono">
                <span className="font-semibold text-white">{burstResult.host} · {burstResult.grade}</span>
                <span className="text-zinc-300">
                  min {burstResult.minMs ?? '—'} · avg {burstResult.avgMs ?? '—'} · p99 {burstResult.p99Ms ?? '—'} · loss {burstResult.packetLossPercent}%
                </span>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {perfActions.map((act, idx) => {
                const Icon = act.icon;
                const focused = idx === selectedPerfIdx;
                return (
                  <div
                    key={act.id}
                    className="cinema-stagger-up"
                    style={{ animationDelay: `${140 + idx * 45}ms` }}
                  >
                    <button
                      onClick={() => {
                        setSelectedPerfIdx(idx);
                        void act.run();
                      }}
                      className={`w-full rounded-2xl p-6 text-left transition-all duration-200 ease-[cubic-bezier(0.34,1.56,0.64,1)] cursor-pointer backdrop-blur-xl ${
                        focused
                          ? 'bg-white/[0.14] ring-2 ring-white scale-[1.04] -translate-y-1'
                          : 'bg-white/[0.045] border border-white/[0.09] hover:bg-white/[0.09] hover:-translate-y-0.5'
                      }`}
                      style={
                        focused
                          ? { boxShadow: `0 18px 40px rgba(0,0,0,0.55), 0 0 28px rgba(${accentCss}, 0.34)` }
                          : undefined
                      }
                    >
                      <div className="flex items-center justify-between">
                        <div className="h-10 w-10 rounded-xl bg-white/[0.08] border border-white/[0.1] flex items-center justify-center">
                          <Icon className="h-5 w-5 text-white" />
                        </div>
                        <span
                          key={act.badge}
                          className="cinema-pop rounded-full bg-white/[0.08] border border-white/[0.12] px-2.5 py-0.5 text-[10px] font-mono uppercase tracking-wider text-zinc-200"
                        >
                          {act.badge}
                        </span>
                      </div>
                      <div className="mt-5 text-base font-semibold text-white">{act.label}</div>
                      <div className="mt-0.5 text-xs text-zinc-300">{act.sub}</div>
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {activeTab === 'system' && (
          <div className="cinema-view-enter grid grid-cols-1 md:grid-cols-2 gap-4 pt-6 max-w-5xl w-full mx-auto">
            {systemCards.map((card, idx) => {
              const focused = idx === selectedSysIdx;
              return (
                <div
                  key={card.label}
                  className="cinema-stagger-up"
                  style={{ animationDelay: `${idx * 35}ms` }}
                >
                  <button
                    onClick={() => {
                      setSelectedSysIdx(idx);
                      void card.run();
                    }}
                    className={`w-full rounded-2xl px-6 py-5 flex items-center justify-between text-left transition-all duration-200 ease-[cubic-bezier(0.34,1.56,0.64,1)] cursor-pointer backdrop-blur-xl ${
                      focused
                        ? 'bg-white/[0.14] ring-2 ring-white scale-[1.03] -translate-y-0.5'
                        : 'bg-white/[0.045] border border-white/[0.09] hover:bg-white/[0.09]'
                    }`}
                    style={
                      focused
                        ? { boxShadow: `0 14px 34px rgba(0,0,0,0.48), 0 0 24px rgba(${accentCss}, 0.3)` }
                        : undefined
                    }
                  >
                    <span className="text-sm font-medium text-white">{card.label}</span>
                    <span
                      key={card.value}
                      className={`cinema-pop rounded-full px-3 py-1 text-[11px] font-mono capitalize border ${
                        card.active
                          ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-200'
                          : 'bg-white/[0.06] border-white/[0.1] text-zinc-300'
                      }`}
                    >
                      {card.value}
                    </span>
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {/* Translucent Control Center Slide-Over Drawer */}
        {drawerOpen && (
          <div
            className="cinema-backdrop-fade fixed inset-0 z-40 flex justify-end bg-black/55 backdrop-blur-sm"
            onClick={() => {
              playBackTick(soundEnabled);
              setDrawerOpen(false);
            }}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Control Center"
              className="cinema-drawer-enter w-[360px] h-full bg-[#0a0a0e]/84 backdrop-blur-2xl border-l border-white/12 p-6 flex flex-col justify-between shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="space-y-5 overflow-y-auto no-scrollbar">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-base font-semibold text-white">Control Center</h2>
                    <p className="text-[11px] text-zinc-400">Instant tuning without leaving Console Mode</p>
                  </div>
                  <button
                    onClick={() => {
                      playBackTick(soundEnabled);
                      setDrawerOpen(false);
                    }}
                    className="rounded-full bg-white/[0.08] hover:bg-white/[0.16] active:scale-95 px-3 py-1 text-[11px] font-mono text-zinc-200 cursor-pointer transition"
                  >
                    {g.back} Close
                  </button>
                </div>

                {/* Live Telemetry Mini-Strip */}
                <div className="grid grid-cols-4 gap-2 rounded-xl bg-white/[0.045] border border-white/[0.09] p-3 text-center font-mono tabular-nums">
                  <div>
                    <div className="text-[9px] text-zinc-400 uppercase">CPU</div>
                    <div className="text-xs font-semibold text-white mt-0.5">
                      {telemetry ? `${telemetry.cpuUsagePercent.toFixed(0)}%` : '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[9px] text-zinc-400 uppercase">GPU</div>
                    <div className="text-xs font-semibold text-white mt-0.5">
                      {gpu?.available && gpu.tempC != null ? `${Math.round(gpu.tempC)}°C` : '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[9px] text-zinc-400 uppercase">RAM</div>
                    <div className="text-xs font-semibold text-white mt-0.5">
                      {telemetry ? `${telemetry.ramPercent.toFixed(0)}%` : '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[9px] text-zinc-400 uppercase">Ping</div>
                    <div className="text-xs font-semibold text-white mt-0.5">
                      {net?.pingMs != null ? `${net.pingMs}ms` : '—'}
                    </div>
                  </div>
                </div>

                <div className="space-y-1.5">
                  {drawerActions.map((act, idx) => {
                    const active = idx === drawerIdx;
                    return (
                      <div
                        key={act.label}
                        className="cinema-drawer-item"
                        style={{ animationDelay: `${idx * 28}ms` }}
                      >
                        <button
                          onClick={() => {
                            setDrawerIdx(idx);
                            void act.run();
                          }}
                          className={`w-full rounded-xl px-4 py-3 flex items-center justify-between text-left text-sm font-medium transition-all duration-150 ease-[cubic-bezier(0.34,1.56,0.64,1)] cursor-pointer ${
                            active
                              ? 'bg-white text-zinc-950 scale-[1.02]'
                              : 'text-zinc-200 hover:bg-white/[0.07]'
                          }`}
                        >
                          <span className="truncate pr-2">{act.label}</span>
                          {act.badge && (
                            <span
                              key={act.badge}
                              className={`cinema-pop shrink-0 rounded-full px-2 py-0.5 text-[10px] font-mono ${
                                active ? 'bg-zinc-950/15 text-zinc-900' : 'bg-white/[0.08] text-zinc-300'
                              }`}
                            >
                              {act.badge}
                            </span>
                          )}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="pt-4 border-t border-white/[0.08] flex items-center justify-between text-[11px] text-zinc-400">
                <span>
                  {controller.connected
                    ? controller.glyphs === 'playstation'
                      ? 'DualSense / PlayStation'
                      : 'Gamepad connected'
                    : 'Keyboard & gamepad ready'}
                </span>
                <span className="font-mono">{appState.isAdmin ? 'ADMIN' : 'STD'}</span>
              </div>
            </div>
          </div>
        )}

        {/* Cinematic Game Launch Splash */}
        {launchingGame && (
          <div className="fixed inset-0 z-50 cinema-splash-enter flex items-center justify-center bg-[#09090b]">
            {focusedHeroUrl && (
              <img
                src={focusedHeroUrl}
                alt=""
                className="absolute inset-0 h-full w-full object-cover opacity-45 scale-105 cinema-ken-burns"
              />
            )}
            <div
              className="absolute inset-0"
              style={{
                background: `radial-gradient(circle at center, rgba(${accentCss}, 0.25) 0%, rgba(9,9,11,0.92) 68%)`
              }}
            />

            <div className="relative z-10 max-w-md w-full px-8 text-center space-y-6">
              <div className="relative flex justify-center items-center h-24">
                <div
                  className="cinema-ripple pointer-events-none absolute h-20 w-20 rounded-full border"
                  style={{ borderColor: `rgba(${accentCss}, 0.7)` }}
                />
                <div
                  className="cinema-ripple pointer-events-none absolute h-20 w-20 rounded-full border"
                  style={{ borderColor: `rgba(${accentCss}, 0.45)`, animationDelay: '0.8s' }}
                />
                <div
                  className="relative h-20 w-20 rounded-full flex items-center justify-center border-2 bg-[#09090b]/50 backdrop-blur-md"
                  style={{
                    borderColor: `rgb(${accentCss})`,
                    boxShadow: `0 0 42px rgba(${accentCss}, 0.55)`
                  }}
                >
                  <Play className="h-8 w-8 fill-white text-white ml-1" />
                </div>
              </div>

              <div>
                <div className="text-[11px] font-mono uppercase tracking-[0.2em] text-zinc-300">
                  Optimizing &amp; Launching
                </div>
                <h2 className="font-display mt-1.5 text-3xl font-bold text-white tracking-tight">
                  {launchingGame.title}
                </h2>
                <div className="relative mt-4 h-1 w-48 mx-auto rounded-full bg-white/10 overflow-hidden">
                  <div
                    className="cinema-beam absolute inset-y-0 left-0 w-2/5 rounded-full"
                    style={{
                      background: `linear-gradient(90deg, transparent, rgb(${accentCss}), transparent)`
                    }}
                  />
                </div>
              </div>

              <div className="rounded-2xl bg-black/50 border border-white/12 backdrop-blur-xl p-4 text-left space-y-2.5 text-xs">
                {launchChecklist.map((label, idx) => {
                  const done = launchStep >= idx;
                  return (
                    <div
                      key={label}
                      className={`flex items-center gap-2.5 transition-all duration-300 ${
                        done ? 'text-white opacity-100' : 'text-zinc-500 opacity-50'
                      }`}
                    >
                      <CheckCircle2
                        key={`${label}-${done ? 'on' : 'off'}`}
                        className={`h-4 w-4 shrink-0 ${done ? 'cinema-pop' : ''}`}
                        style={{ color: done ? `rgb(${accentCss})` : undefined }}
                      />
                      <span>{label}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Subtle Floating Button Prompt Bar */}
      <footer className="relative z-20 h-12 shrink-0 px-10 flex items-center justify-between text-xs text-zinc-300 border-t border-white/[0.08] bg-[#09090b]/72 backdrop-blur-xl">
        <div className="flex items-center gap-6">
          <span>
            <kbd className="inline-flex items-center justify-center min-w-[22px] rounded bg-white/12 px-1.5 py-0.5 font-mono text-[11px] text-white mr-2">
              {g.confirm}
            </kbd>
            {activeTab === 'library' ? 'Play' : 'Select'}
          </span>
          {activeTab === 'library' && (
            <span>
              <kbd className="inline-flex items-center justify-center min-w-[22px] rounded bg-white/12 px-1.5 py-0.5 font-mono text-[11px] text-white mr-2">
                {g.actionX}
              </kbd>
              Profile
            </span>
          )}
          <span>
            <kbd className="inline-flex items-center justify-center min-w-[22px] rounded bg-white/12 px-1.5 py-0.5 font-mono text-[11px] text-white mr-2">
              {g.actionY}
            </kbd>
            {appState.gamingModeActive ? 'Restore' : 'Engage'}
          </span>
          <span>
            <kbd className="inline-flex items-center justify-center min-w-[22px] rounded bg-white/12 px-1.5 py-0.5 font-mono text-[11px] text-white mr-2">
              {g.back}
            </kbd>
            {drawerOpen ? 'Close' : 'Desktop'}
          </span>
        </div>
        <span>
          <kbd className="inline-flex items-center justify-center min-w-[22px] rounded bg-white/12 px-1.5 py-0.5 font-mono text-[11px] text-white mr-2">
            {g.menu}
          </kbd>
          Control Center
        </span>
      </footer>

      {showBoot && (
        <BootIntro
          variant="console"
          soundEnabled={soundEnabled}
          onComplete={handleConsoleBootComplete}
        />
      )}
    </div>
  );
};
