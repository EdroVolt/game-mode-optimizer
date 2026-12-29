import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BatteryCharging,
  BatteryWarning,
  Cpu,
  EyeOff,
  Gamepad2,
  Headphones,
  ImagePlus,
  Layers,
  Monitor,
  Play,
  Power,
  RefreshCw,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Star,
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
import { ControlCenterDrawer } from './console/ControlCenterDrawer';
import { LaunchSplash } from './console/LaunchSplash';
import { PerformanceTab } from './console/PerformanceTab';
import { SystemTab } from './console/SystemTab';
import {
  type ConsoleTab,
  type DrawerActionItem,
  formatLastPlayed,
  formatPlaytime,
  getGlyphsLabels,
  type LibraryEntry,
  type LibraryFilter,
  PRESET_LABELS,
  PRESET_ORDER,
  rgbStr,
  TABS
} from './console/types';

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
  const mountedRef = useRef(true);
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
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      if (heroFadeTimerRef.current) clearTimeout(heroFadeTimerRef.current);
    };
  }, []);

  const refreshLibrary = useCallback(async () => {
    setScanning(true);
    try {
      const games = await window.gameModeApi.scanInstalledGames();
      if (!mountedRef.current) return;
      setDiscovered(games);

      // Resolve artwork progressively in batches of 6 for ALL games (Steam & non-Steam)
      const BATCH_SIZE = 6;
      for (let i = 0; i < games.length; i += BATCH_SIZE) {
        if (!mountedRef.current) return;
        const batch = games.slice(i, i + BATCH_SIZE);
        const results = await Promise.all(
          batch.map(async (g) => ({
            key: g.exeName.toLowerCase(),
            assets: await window.gameModeApi.resolveGameArtwork(g.title, g.appId)
          }))
        );
        if (!mountedRef.current) return;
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
      if (mountedRef.current) setScanning(false);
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

      const extractedId =
        game.appId ||
        resolved?.heroUrl?.match(/\/steam\/apps\/(\d+)\//)?.[1] ||
        resolved?.coverUrl?.match(/\/steam\/apps\/(\d+)\//)?.[1] ||
        null;
      if (!extractedId) return null;
      const heroCdnKey = `${extractedId}:hero`;
      if (!brokenAssets[heroCdnKey]) {
        return `https://cdn.cloudflare.steamstatic.com/steam/apps/${extractedId}/library_hero.jpg`;
      }
      const headerCdnKey = `${extractedId}:header`;
      if (!brokenAssets[headerCdnKey]) {
        return `https://cdn.cloudflare.steamstatic.com/steam/apps/${extractedId}/header.jpg`;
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

      const extractedId =
        game.appId ||
        resolved?.coverUrl?.match(/\/steam\/apps\/(\d+)\//)?.[1] ||
        resolved?.heroUrl?.match(/\/steam\/apps\/(\d+)\//)?.[1] ||
        null;
      if (!extractedId) return null;
      const coverCdnKey = `${extractedId}:cover`;
      if (!brokenAssets[coverCdnKey]) {
        return `https://cdn.cloudflare.steamstatic.com/steam/apps/${extractedId}/library_600x900_2x.jpg`;
      }
      const headerCdnKey = `${extractedId}:header`;
      if (!brokenAssets[headerCdnKey]) {
        return `https://cdn.cloudflare.steamstatic.com/steam/apps/${extractedId}/header.jpg`;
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

  const gameStatsByExe = useMemo(() => {
    const map = new Map<string, { totalPlaytimeSec: number }>();
    for (const s of appState.sessionHistory) {
      if (!s.detectedGame) continue;
      const key = s.detectedGame.toLowerCase();
      const prev = map.get(key);
      map.set(key, { totalPlaytimeSec: (prev?.totalPlaytimeSec ?? 0) + s.durationSec });
    }
    return map;
  }, [appState.sessionHistory]);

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
    const items: DrawerActionItem[] = [
      {
        label: appState.gamingModeActive ? 'Restore System' : 'Engage Gaming Mode',
        badge: appState.gamingModeActive ? 'ON' : 'OFF',
        icon: Zap,
        enabled: appState.gamingModeActive,
        run: toggleGamingMode
      },
      {
        label: appState.overlayVisible ? 'Hide HUD Overlay' : 'Show HUD Overlay',
        badge: appState.overlayVisible ? 'ON' : 'OFF',
        icon: Layers,
        enabled: appState.overlayVisible,
        run: async () => {
          playConfirmChime(soundEnabled);
          await onToggleOverlay();
        }
      },
      {
        label: 'Refresh Rate',
        badge: appState.healthAudit?.displayRefreshHz ? `${appState.healthAudit.displayRefreshHz} Hz` : 'Auto',
        icon: Monitor,
        enabled: Boolean(appState.healthAudit?.displayRefreshHz && appState.healthAudit.displayRefreshHz > 60),
        run: cycleRefreshRate
      }
    ];

    if (appState.gpuPowerLimits?.maxW) {
      items.push({
        label: 'GPU Power Cap',
        badge: appState.settings.gpuPowerLimitW === null ? 'Default' : `${appState.settings.gpuPowerLimitW} W`,
        icon: Cpu,
        enabled: appState.settings.gpuPowerLimitW !== null,
        run: cycleGpuPowerLimit
      });
    }

    items.push(
      {
        label: 'DSCP 46 Game QoS',
        badge: appState.settings.enableWindowsDscpQos ? 'ACTIVE' : 'OFF',
        icon: Wifi,
        enabled: appState.settings.enableWindowsDscpQos,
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
        icon: Headphones,
        enabled: Boolean(appState.settings.gamingAudioDeviceId),
        run: cycleAudioDevice
      },
      {
        label: 'Purge Standby Cache',
        badge: 'READY',
        icon: Shield,
        run: async () => {
          playConfirmChime(soundEnabled);
          showToast((await onPurgeStandby()).message);
        }
      },
      {
        label: 'Console UI Sounds',
        badge: appState.settings.consoleSoundEnabled ? 'ON' : 'MUTED',
        icon: appState.settings.consoleSoundEnabled ? Volume2 : VolumeX,
        enabled: appState.settings.consoleSoundEnabled,
        run: async () => {
          const next = !appState.settings.consoleSoundEnabled;
          await onUpdateSettings({ consoleSoundEnabled: next });
          if (next) playConfirmChime(true);
        }
      },
      {
        label: 'Boot Intro Animation',
        badge: appState.settings.bootIntroEnabled ? 'ON' : 'OFF',
        icon: Sparkles,
        enabled: appState.settings.bootIntroEnabled,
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
              icon: Star,
              enabled: isGameFavorite(focusedGame.exeName),
              run: async () => {
                await toggleFavoriteGame(focusedGame.exeName);
              }
            },
            {
              label: 'Set Custom Cover Art',
              badge: 'IMG',
              icon: ImagePlus,
              run: async () => {
                await pickCoverForGame(focusedGame.exeName);
              }
            },
            {
              label: 'Hide Game from Library',
              badge: 'HIDE',
              icon: EyeOff,
              run: async () => {
                await hideGame(focusedGame.exeName);
              }
            }
          ]
        : []),
      {
        label: 'Return to Desktop',
        icon: Monitor,
        run: async () => {
          setDrawerOpen(false);
          exitToDesktop();
        }
      },
      {
        label: 'Restore & Quit',
        icon: Power,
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
          const target = library[selectedGameIdx];
          if (target) void launchGame(target);
        } else if (action === 'actionX') {
          const target = library[selectedGameIdx];
          if (target) void cycleGamePreset(target.exeName);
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
            className={`absolute inset-0 h-full w-full object-cover object-[50%_22%] cinema-ken-burns transition-opacity duration-700 ${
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
            className={`absolute inset-0 h-full w-full object-cover object-[50%_22%] transition-all duration-700 ${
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
          className="cinema-orb-a absolute -left-24 top-[10%] h-[460px] w-[460px] rounded-full blur-[110px] transition-colors duration-700"
          style={{
            backgroundColor: `rgba(${accentCss}, ${isLibrary ? 0.32 : 0.12})`
          }}
        />
        <div
          className="cinema-orb-b absolute right-[4%] -top-20 h-[420px] w-[420px] rounded-full blur-[120px] transition-colors duration-700"
          style={{
            backgroundColor: `rgba(${accentCss}, ${isLibrary ? 0.2 : 0.08})`
          }}
        />

        {/* Dynamic Ambient Accent Glow extracted from focused game art */}
        <div
          className="absolute inset-0 transition-all duration-700"
          style={{
            background: `radial-gradient(ellipse 70% 58% at 22% 40%, rgba(${accentCss}, ${
              isLibrary ? 0.3 : 0.14
            }) 0%, transparent 68%), radial-gradient(ellipse 55% 45% at 80% 22%, rgba(${accentCss}, ${
              isLibrary ? 0.18 : 0.07
            }) 0%, transparent 65%)`
          }}
        />

        {/* Cinema Vignettes — crisp upper stage, dark legible bottom & left edge */}
        <div
          className="absolute inset-0 transition-opacity duration-500"
          style={{
            background: isLibrary
              ? 'linear-gradient(180deg, rgba(9,9,11,0.34) 0%, rgba(9,9,11,0.08) 34%, rgba(9,9,11,0.72) 72%, rgba(9,9,11,0.97) 100%)'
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

      {/* Minimal Editorial Top Bar */}
      <header className="relative z-20 cinema-enter-top app-drag h-[72px] shrink-0 px-10 lg:px-12 flex items-center justify-between">
        <div className="app-no-drag flex items-center gap-8">
          <div className="flex items-center gap-2.5">
            <Gamepad2
              className="h-5 w-5 transition-colors duration-300"
              style={{
                color: appState.gamingModeActive ? '#22c55e' : `rgb(${accentCss})`
              }}
            />
            <span className="font-display text-base font-bold tracking-[0.08em] text-zinc-100 uppercase">
              Console Mode
            </span>
            <span
              className="h-2 w-2 rounded-full transition-colors duration-300"
              style={{
                backgroundColor: appState.gamingModeActive ? '#22c55e' : `rgb(${accentCss})`,
                boxShadow: `0 0 10px rgba(${appState.gamingModeActive ? '34, 197, 94' : accentCss}, 0.8)`
              }}
            />
          </div>

          <nav className="flex items-center gap-6 text-[15px] font-semibold">
            <span className="text-[10px] font-mono text-zinc-500 uppercase">{g.prevTab}</span>
            {([
              { id: 'library', label: 'Library' },
              { id: 'performance', label: 'Performance' },
              { id: 'system', label: 'System' }
            ] as const).map((t) => {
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
                  className={`pb-1.5 border-b-2 transition-all duration-200 cursor-pointer ${
                    active ? 'text-white' : 'text-zinc-500 border-transparent hover:text-zinc-200'
                  }`}
                  style={active ? { borderColor: `rgb(${accentCss})` } : undefined}
                >
                  {t.label}
                </button>
              );
            })}
            <span className="text-[10px] font-mono text-zinc-500 uppercase">{g.nextTab}</span>
          </nav>
        </div>

        <div className="app-no-drag flex items-center gap-4 text-xs font-mono text-zinc-300">
          <div className="hidden lg:flex items-center gap-3 tabular-nums text-zinc-400">
            <span>{telemetry ? `${telemetry.cpuUsagePercent.toFixed(0)}% CPU` : '—'}</span>
            {gpu?.available && gpu.tempC != null && (
              <span className={gpu.thermalThrottling ? 'text-red-400' : 'text-zinc-300'}>
                {Math.round(gpu.tempC)}°C
              </span>
            )}
            <span>{net?.pingMs != null ? `${net.pingMs} ms` : '—'}</span>
          </div>

          <button
            onClick={() => {
              const next = !soundEnabled;
              void onUpdateSettings({ consoleSoundEnabled: next });
              if (next) playConfirmChime(true);
            }}
            className="p-1.5 text-zinc-300 hover:text-white transition cursor-pointer"
            title={soundEnabled ? 'Mute Console UI sounds' : 'Enable Console UI sounds'}
          >
            {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4 text-zinc-500" />}
          </button>

          <Wifi className={`h-4 w-4 ${net?.pingMs != null ? 'text-emerald-400' : 'text-zinc-500'}`} />

          <span className="inline-flex items-center gap-1.5 tabular-nums text-zinc-300">
            {appState.onBattery ? (
              <BatteryWarning className="h-4 w-4 text-amber-400" />
            ) : (
              <BatteryCharging className="h-4 w-4 text-emerald-400" />
            )}
            {appState.healthAudit?.displayRefreshHz ? `${appState.healthAudit.displayRefreshHz} Hz · ` : ''}
            {clockText}
          </span>

          <button
            onClick={exitToDesktop}
            className="rounded-full bg-white/[0.08] hover:bg-white/[0.16] border border-white/[0.12] px-4 py-1.5 text-xs font-sans font-medium text-white cursor-pointer transition backdrop-blur-xl"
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
          <div className="flex-1 flex flex-col justify-between gap-6 pt-8 lg:pt-12 pb-1">
            {/* Hero Stage Row — game focus on left, live telemetry glass card on right */}
            <div className="flex items-start justify-between gap-10">
            {focusedGame ? (
              <div key={focusedGame.exeName} className="space-y-5 max-w-2xl flex-1 min-w-0">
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
                  <div className="inline-flex items-center gap-0.5 rounded-full bg-white/[0.06] border border-white/[0.1] p-1 backdrop-blur-xl">
                    <button
                      onClick={() => void toggleFavoriteGame(focusedGame.exeName)}
                      className="rounded-full hover:bg-white/[0.12] active:scale-95 p-2.5 text-zinc-200 cursor-pointer transition"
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
                      className="rounded-full hover:bg-white/[0.12] active:scale-95 p-2.5 text-zinc-200 cursor-pointer transition"
                      aria-label="Set custom cover art"
                      title="Set custom cover art"
                    >
                      <ImagePlus className="h-4 w-4" />
                    </button>
                    <button
                      onClick={() => void hideGame(focusedGame.exeName)}
                      className="rounded-full hover:bg-white/[0.12] active:scale-95 p-2.5 text-zinc-200 cursor-pointer transition"
                      aria-label="Hide game"
                      title="Hide from Console library"
                    >
                      <EyeOff className="h-4 w-4" />
                    </button>
                    <button
                      onClick={() => void refreshLibrary()}
                      className="rounded-full hover:bg-white/[0.12] active:scale-95 p-2.5 text-zinc-200 cursor-pointer transition"
                      aria-label="Rescan library"
                      title="Rescan installed games"
                    >
                      <RefreshCw className={`h-4 w-4 ${scanning ? 'animate-spin' : ''}`} />
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="py-12 text-zinc-300 text-sm flex-1">
                No games found. Press Rescan or add games in Desktop mode.
              </div>
            )}

              {/* Live Telemetry & Session Glass Card — balances 16:9 upper stage */}
              <aside className="hidden lg:flex w-[320px] xl:w-[350px] shrink-0 flex-col gap-4 rounded-2xl bg-[#131317]/65 border border-white/[0.11] backdrop-blur-2xl p-5 shadow-[0_24px_64px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(255,255,255,0.06)]">
                <div className="flex items-center justify-between gap-2 pb-3 border-b border-white/[0.08]">
                  <div className="flex items-center gap-2">
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{
                        backgroundColor: appState.gamingModeActive ? '#22c55e' : `rgb(${accentCss})`,
                        boxShadow: `0 0 10px rgba(${appState.gamingModeActive ? '34, 197, 94' : accentCss}, 0.8)`
                      }}
                    />
                    <span className="font-mono text-[11px] font-semibold tracking-wider uppercase text-zinc-200">
                      {appState.gamingModeActive ? 'Session Active' : 'Session Ready'}
                    </span>
                  </div>
                  <button
                    onClick={() => void toggleGamingMode()}
                    className={`rounded-full px-3 py-1 font-mono text-[10px] font-semibold uppercase tracking-wider border transition cursor-pointer ${
                      appState.gamingModeActive
                        ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
                        : 'border-white/[0.14] bg-white/[0.08] text-white hover:bg-white/[0.16]'
                    }`}
                  >
                    {appState.gamingModeActive ? 'Restore · Y' : 'Engage · Y'}
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div className="rounded-xl bg-[#09090b]/55 border border-white/[0.07] p-3">
                    <div className="font-mono text-[10px] text-zinc-500 uppercase">CPU</div>
                    <div className="font-mono text-lg font-semibold tabular-nums text-sky-400 mt-0.5">
                      {telemetry ? `${telemetry.cpuUsagePercent.toFixed(0)}%` : '—'}
                    </div>
                  </div>
                  <div className="rounded-xl bg-[#09090b]/55 border border-white/[0.07] p-3">
                    <div className="font-mono text-[10px] text-zinc-500 uppercase">GPU</div>
                    <div
                      className={`font-mono text-lg font-semibold tabular-nums mt-0.5 ${
                        gpu?.thermalThrottling ? 'text-red-400' : 'text-emerald-400'
                      }`}
                    >
                      {gpu?.available && gpu.tempC != null ? `${Math.round(gpu.tempC)}°C` : '—'}
                    </div>
                  </div>
                  <div className="rounded-xl bg-[#09090b]/55 border border-white/[0.07] p-3">
                    <div className="font-mono text-[10px] text-zinc-500 uppercase">RAM</div>
                    <div className="font-mono text-lg font-semibold tabular-nums text-zinc-100 mt-0.5">
                      {telemetry ? `${telemetry.ramPercent.toFixed(0)}%` : '—'}
                    </div>
                  </div>
                  <div className="rounded-xl bg-[#09090b]/55 border border-white/[0.07] p-3">
                    <div className="font-mono text-[10px] text-zinc-500 uppercase">Ping</div>
                    <div className="font-mono text-lg font-semibold tabular-nums text-emerald-400 mt-0.5">
                      {net?.pingMs != null ? `${net.pingMs} ms` : '—'}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap gap-1.5 font-mono text-[10px]">
                  <span className="rounded-full bg-white/[0.06] border border-white/[0.1] px-2.5 py-1 text-zinc-200">
                    {appState.healthAudit?.displayRefreshHz ? `${appState.healthAudit.displayRefreshHz} Hz` : 'Display Auto'}
                  </span>
                  <span className="rounded-full bg-white/[0.06] border border-white/[0.1] px-2.5 py-1 text-zinc-200">
                    {appState.settings.timerResolutionMs > 0
                      ? `${appState.settings.timerResolutionMs} ms timer`
                      : 'Timer Auto'}
                  </span>
                  {appState.settings.enableWindowsDscpQos && (
                    <span className="rounded-full bg-emerald-500/15 border border-emerald-400/30 px-2.5 py-1 text-emerald-300">
                      DSCP 46
                    </span>
                  )}
                </div>

                <button
                  onClick={() => {
                    playTabWhoosh(soundEnabled);
                    setDrawerIdx(0);
                    setDrawerOpen(true);
                  }}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-white/[0.12] bg-white/[0.07] hover:bg-white/[0.14] py-2.5 font-mono text-[11px] font-semibold text-white transition cursor-pointer"
                >
                  <SlidersHorizontal className="h-3.5 w-3.5 text-sky-400" />
                  {g.menu} · Control Center
                </button>
              </aside>
            </div>

            <div className="space-y-2">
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

            {/* Free-Floating Poster Cover Rail — spatial depth wave */}
            <div className="cinema-enter-rail -mx-3">
              <div className="flex items-end gap-6 overflow-x-auto pt-8 pb-6 px-3 no-scrollbar">
                {library.map((game, idx) => {
                  const selected = idx === selectedGameIdx;
                  const dist = Math.abs(idx - selectedGameIdx);
                  const coverUrl = resolveCoverUrl(game);
                  const cardAccent = fallbackAccentForTitle(game.title);
                  const cardAccentCss = rgbStr(cardAccent);
                  const fav = isGameFavorite(game.exeName);
                  const stats = gameStatsByExe.get(game.exeName.toLowerCase());
                  const depthClasses = selected
                    ? 'scale-[1.12] -translate-y-3 z-20 opacity-100'
                    : dist === 1
                      ? 'scale-[0.97] -translate-y-0.5 z-10 opacity-75 hover:opacity-100 hover:-translate-y-1.5'
                      : 'scale-[0.93] opacity-55 hover:opacity-90 hover:-translate-y-1';

                  return (
                    <div
                      key={`${game.launcher}-${game.exeName}`}
                      className="cinema-stagger-up relative shrink-0"
                      style={{ animationDelay: `${Math.min(idx, 10) * 55}ms` }}
                    >
                      {selected && (
                        <div
                          className="cinema-focus-aura pointer-events-none absolute -inset-3 rounded-3xl blur-2xl -z-10"
                          style={{
                            background: `rgba(${accentCss}, 0.42)`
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
                        className={`group relative block w-44 sm:w-48 aspect-[2/3] rounded-2xl overflow-hidden text-left transition-all duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] cursor-pointer origin-bottom ${depthClasses}`}
                        style={{
                          border: selected
                            ? `2px solid rgb(${accentCss})`
                            : '1px solid rgba(255,255,255,0.08)',
                          boxShadow: selected
                            ? `0 24px 56px rgba(0,0,0,0.72), 0 0 38px rgba(${accentCss}, 0.38)`
                            : '0 14px 36px rgba(0,0,0,0.48)'
                        }}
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
                            className="absolute inset-0"
                            style={{
                              background: `linear-gradient(155deg, rgba(${cardAccentCss}, 0.42) 0%, rgba(${cardAccentCss}, 0.16) 44%, #0d0d10 100%)`
                            }}
                          >
                            {/* Layered geometric shapes matching teaser aesthetic */}
                            <div
                              className="pointer-events-none absolute -right-10 -top-10 h-36 w-36 rounded-full"
                              style={{ border: `20px solid rgba(${cardAccentCss}, 0.18)` }}
                            />
                            <div
                              className="pointer-events-none absolute -left-6 bottom-12 h-24 w-24 rounded-2xl rotate-[24deg]"
                              style={{
                                background: `linear-gradient(135deg, rgba(${cardAccentCss}, 0.2), transparent)`
                              }}
                            />
                          </div>
                        )}

                        {/* Diagonal specular sheen sweep on focus */}
                        {selected && (
                          <span
                            key={`sheen-${selectedGameIdx}`}
                            className="cinema-sheen pointer-events-none absolute inset-y-0 left-0 w-2/3 bg-gradient-to-r from-transparent via-white/30 to-transparent"
                          />
                        )}

                        {/* Top edge glass specular sheen */}
                        <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/40 to-transparent" />

                        {/* Clean overlay for cover art vs. geometric fallback */}
                        {coverUrl ? (
                          <>
                            <div
                              className={`absolute inset-0 transition-opacity duration-300 ${
                                selected
                                  ? 'bg-gradient-to-t from-black/75 via-transparent to-black/35 opacity-100'
                                  : 'bg-gradient-to-t from-black/35 via-transparent to-black/25 opacity-0 group-hover:opacity-100'
                              }`}
                            />
                            <div className="relative h-full p-3 flex flex-col justify-between">
                              <div className="flex items-center justify-between gap-2">
                                <span
                                  className={`rounded-full bg-[#09090b]/70 backdrop-blur-md px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider transition-opacity duration-200 ${
                                    selected ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                                  }`}
                                  style={{
                                    color: selected ? `rgb(${accentCss})` : `rgb(${cardAccentCss})`,
                                    border: `1px solid rgba(${selected ? accentCss : cardAccentCss}, 0.5)`
                                  }}
                                >
                                  {game.launcher}
                                </span>
                                {fav && (
                                  <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400 drop-shadow" />
                                )}
                              </div>
                              {selected && (
                                <div className="cinema-pop self-start rounded-full bg-[#09090b]/75 backdrop-blur-md border border-white/15 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-white">
                                  {g.confirm} to play
                                </div>
                              )}
                            </div>
                          </>
                        ) : (
                          <div className="relative h-full p-4 flex flex-col justify-between">
                            <div className="flex items-center justify-between gap-2">
                              <span
                                className="rounded-full bg-[#09090b]/65 backdrop-blur-md px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider"
                                style={{
                                  color: selected ? `rgb(${accentCss})` : `rgb(${cardAccentCss})`,
                                  border: `1px solid rgba(${selected ? accentCss : cardAccentCss}, 0.45)`
                                }}
                              >
                                {game.launcher}
                              </span>
                              <div className="flex items-center gap-1.5">
                                {stats && stats.totalPlaytimeSec > 0 && (
                                  <span className="font-mono text-[10px] text-zinc-200/90 drop-shadow">
                                    {formatPlaytime(stats.totalPlaytimeSec)}
                                  </span>
                                )}
                                {fav && (
                                  <Star className="h-3 w-3 fill-amber-400 text-amber-400 drop-shadow" />
                                )}
                              </div>
                            </div>

                            <div>
                              <div className="font-display text-xl font-bold leading-[1.08] tracking-wide text-white drop-shadow-[0_4px_14px_rgba(0,0,0,0.8)] line-clamp-2">
                                {game.title}
                              </div>
                              <div
                                className="mt-1.5 font-mono text-[10px] tracking-wide"
                                style={{
                                  color: selected ? `rgb(${accentCss})` : 'rgba(212,212,216,0.8)'
                                }}
                              >
                                {selected
                                  ? `${g.confirm} to play`
                                  : PRESET_LABELS[getGamePreset(game.exeName)]}
                              </div>
                            </div>
                          </div>
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
            </div>
          </div>
        )}

        {activeTab === 'performance' && (
          <PerformanceTab
            telemetry={telemetry}
            accentCss={accentCss}
            dscpEnabled={appState.settings.enableWindowsDscpQos}
            burstResult={burstResult}
            perfActions={perfActions}
            selectedPerfIdx={selectedPerfIdx}
            onSelectPerf={setSelectedPerfIdx}
          />
        )}

        {activeTab === 'system' && (
          <SystemTab
            systemCards={systemCards}
            selectedSysIdx={selectedSysIdx}
            accentCss={accentCss}
            onSelectSys={setSelectedSysIdx}
          />
        )}

        {drawerOpen && (
          <ControlCenterDrawer
            telemetry={telemetry}
            drawerActions={drawerActions}
            drawerIdx={drawerIdx}
            backLabel={g.back}
            controllerConnected={controller.connected}
            controllerGlyphs={controller.glyphs}
            isAdmin={appState.isAdmin}
            onSelectIdx={setDrawerIdx}
            onClose={() => {
              playBackTick(soundEnabled);
              setDrawerOpen(false);
            }}
          />
        )}

        {launchingGame && (
          <LaunchSplash
            game={launchingGame}
            heroUrl={focusedHeroUrl}
            accentCss={accentCss}
            checklist={launchChecklist}
            launchStep={launchStep}
          />
        )}
      </main>

      {/* High-Contrast Floating Controller Prompt Bar */}
      <footer className="relative z-20 h-14 shrink-0 px-10 lg:px-12 flex items-center justify-between text-[13px] text-zinc-300 bg-gradient-to-t from-[#09090b]/95 via-[#09090b]/65 to-transparent">
        <div className="flex items-center gap-6">
          <span className="inline-flex items-center gap-2">
            <kbd className="inline-flex items-center justify-center rounded-full bg-[#f4f4f5] px-2.5 py-0.5 font-mono text-[11px] font-bold text-[#09090b]">
              {g.confirm}
            </kbd>
            {activeTab === 'library' ? 'Launch' : 'Select'}
          </span>
          {activeTab === 'library' && (
            <span className="inline-flex items-center gap-2">
              <kbd className="inline-flex items-center justify-center rounded-full bg-[#f4f4f5] px-2.5 py-0.5 font-mono text-[11px] font-bold text-[#09090b]">
                {g.actionX}
              </kbd>
              Cycle Preset
            </span>
          )}
          <span className="inline-flex items-center gap-2">
            <kbd className="inline-flex items-center justify-center rounded-full bg-[#f4f4f5] px-2.5 py-0.5 font-mono text-[11px] font-bold text-[#09090b]">
              {g.actionY}
            </kbd>
            {appState.gamingModeActive ? 'Restore System' : 'Toggle Gaming Mode'}
          </span>
          <span className="inline-flex items-center gap-2">
            <kbd className="inline-flex items-center justify-center rounded-full bg-[#f4f4f5] px-2.5 py-0.5 font-mono text-[11px] font-bold text-[#09090b]">
              {g.back}
            </kbd>
            {drawerOpen ? 'Close' : 'Desktop'}
          </span>
        </div>
        <span className="inline-flex items-center gap-2">
          <kbd className="inline-flex items-center justify-center rounded-full bg-[#f4f4f5] px-2.5 py-0.5 font-mono text-[11px] font-bold text-[#09090b] uppercase">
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
