import React, { useEffect, useState } from 'react';
import {
  BatteryCharging,
  Cpu,
  Gamepad2,
  Headphones,
  Monitor,
  ShieldCheck,
  SlidersHorizontal,
  Wifi,
  Zap
} from 'lucide-react';
import { playFocusTick, playConfirmChime, playLaunchSwell } from '../utils/sfx';

interface ConsoleSandboxProps {
  sfxEnabled: boolean;
}

const GAMES = [
  {
    title: 'Horizon Zero',
    store: 'STEAM',
    accent: '#f59e0b',
    bg: 'linear-gradient(155deg, #451a03 0%, #78350f 45%, #0d0d10 100%)',
    meta: '144 Hz · High Priority · Local librarycache artwork',
    playtime: '64.2 h',
    preset: 'Competitive'
  },
  {
    title: 'Neon Runner',
    store: 'EPIC',
    accent: '#38bdf8',
    bg: 'linear-gradient(155deg, #082f49 0%, #0369a1 45%, #0d0d10 100%)',
    meta: '0.5 ms Timer · DSCP 46 QoS · Auto-show HUD',
    playtime: '128.5 h',
    preset: 'Esports Ultra'
  },
  {
    title: 'Starfall',
    store: 'XBOX',
    accent: '#34d399',
    bg: 'linear-gradient(155deg, #064e3b 0%, #047857 45%, #0d0d10 100%)',
    meta: 'GPU Cap 115W · Headset Audio Auto-Switch',
    playtime: '42.0 h',
    preset: 'Thermal Guard'
  },
  {
    title: 'Valkyrie',
    store: 'GOG',
    accent: '#fb7185',
    bg: 'linear-gradient(155deg, #4c0519 0%, #9f1239 45%, #0d0d10 100%)',
    meta: 'P-Cores Pinned · Background Apps Suspended',
    playtime: '89.7 h',
    preset: 'Max Performance'
  }
];

export const ConsoleSandbox: React.FC<ConsoleSandboxProps> = ({ sfxEnabled }) => {
  const [selected, setSelected] = useState(1);
  const [drawerOpen, setDrawerOpen] = useState(true);
  const [sheenKey, setSheenKey] = useState(0);
  const [gamepadConnected, setGamepadConnected] = useState(false);
  const [toggles, setToggles] = useState({
    gamingMode: true,
    dscp: true,
    gpuCap: true,
    refresh144: true
  });

  const activeGame = GAMES[selected];

  const selectGame = (idx: number) => {
    const next = (idx + GAMES.length) % GAMES.length;
    if (next === selected) return;
    setSelected(next);
    setSheenKey((k) => k + 1);
    playFocusTick(sfxEnabled);
  };

  // Real browser Gamepad API support for Xbox/DualSense navigation
  useEffect(() => {
    const refreshPads = () => {
      const pads = navigator.getGamepads?.() || [];
      setGamepadConnected(pads.some((p) => Boolean(p && p.connected)));
    };
    refreshPads();
    const onConnect = () => setGamepadConnected(true);
    const onDisconnect = () => refreshPads();
    window.addEventListener('gamepadconnected', onConnect);
    window.addEventListener('gamepaddisconnected', onDisconnect);
    return () => {
      window.removeEventListener('gamepadconnected', onConnect);
      window.removeEventListener('gamepaddisconnected', onDisconnect);
    };
  }, []);

  useEffect(() => {
    if (!gamepadConnected) return;
    let raf = 0;
    let lastMove = 0;

    const poll = (now: number) => {
      const pads = navigator.getGamepads?.() || [];
      const pad = pads.find((p) => p && p.connected);
      if (pad && now - lastMove > 220) {
        const left = pad.buttons[14]?.pressed || (pad.axes[0] ?? 0) < -0.55;
        const right = pad.buttons[15]?.pressed || (pad.axes[0] ?? 0) > 0.55;
        const menu = pad.buttons[9]?.pressed;
        if (left) {
          setSelected((prev) => (prev - 1 + GAMES.length) % GAMES.length);
          setSheenKey((k) => k + 1);
          lastMove = now;
        } else if (right) {
          setSelected((prev) => (prev + 1) % GAMES.length);
          setSheenKey((k) => k + 1);
          lastMove = now;
        } else if (menu) {
          setDrawerOpen((o) => !o);
          lastMove = now;
        }
      }
      raf = requestAnimationFrame(poll);
    };
    raf = requestAnimationFrame(poll);

    return () => cancelAnimationFrame(raf);
  }, [gamepadConnected]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      selectGame(selected + 1);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      selectGame(selected - 1);
    } else if (e.key === 'Tab' || e.key.toLowerCase() === 'm') {
      e.preventDefault();
      setDrawerOpen((o) => !o);
      playConfirmChime(sfxEnabled);
    }
  };

  return (
    <section
      id="console"
      tabIndex={0}
      onKeyDown={handleKeyDown}
      className="relative py-20 sm:py-24 border-t border-white/[0.06] outline-none"
    >
      <div className="mx-auto max-w-7xl px-5 sm:px-8 space-y-8">
        {/* Heading */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-2.5">
            <div
              className="inline-flex items-center gap-2 font-mono text-xs tracking-[0.18em] transition-colors duration-300"
              style={{ color: activeGame.accent }}
            >
              <Gamepad2 className="h-3.5 w-3.5" />
              PS5 CINEMA STAGE · INTERACTIVE SANDBOX
            </div>
            <h2 className="font-display text-3xl sm:text-5xl font-bold tracking-tight text-[#f4f4f5]">
              10-Foot Console Mode.
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {gamepadConnected && (
              <span className="rounded-full border border-[#22c55e]/40 bg-[#22c55e]/12 px-3 py-1 font-mono text-xs text-[#22c55e]">
                Controller Connected
              </span>
            )}
            <button
              type="button"
              onClick={() => {
                setDrawerOpen((o) => !o);
                playLaunchSwell(sfxEnabled);
              }}
              className="cursor-pointer flex items-center gap-2 rounded-lg border border-white/[0.12] bg-[#131317] px-3.5 py-2 font-mono text-xs font-medium text-[#f4f4f5] transition hover:border-white/25 hover:bg-[#1b1b21]"
            >
              <SlidersHorizontal className="h-3.5 w-3.5 text-[#38bdf8]" />
              {drawerOpen ? 'Hide Control Center' : 'Open Control Center'}
            </button>
          </div>
        </div>

        {/* Cinema Stage Card */}
        <div
          className="relative overflow-hidden rounded-3xl border border-white/[0.12] bg-[#0d0d10] p-5 sm:p-8 shadow-[0_32px_90px_rgba(0,0,0,0.65)] transition-all duration-500"
        >
          {/* Drifting Ambient Color Orb */}
          <div
            className="pointer-events-none absolute -top-32 -left-20 h-[440px] w-[440px] rounded-full opacity-25 blur-[96px] transition-all duration-700"
            style={{ backgroundColor: activeGame.accent }}
          />
          <div
            className="pointer-events-none absolute -bottom-32 right-0 h-[360px] w-[360px] rounded-full opacity-15 blur-[96px] transition-all duration-700"
            style={{ backgroundColor: activeGame.accent }}
          />

          {/* Top Bar */}
          <div className="relative z-10 flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-white/[0.08]">
            <div className="flex items-center gap-6 text-sm font-semibold">
              <span
                className="pb-1.5 text-[#f4f4f5] border-b-2 transition-colors duration-300"
                style={{ borderColor: activeGame.accent }}
              >
                Library
              </span>
              <span className="pb-1.5 text-[#71717a]">Performance</span>
              <span className="pb-1.5 text-[#71717a]">System</span>
            </div>

            <div className="flex items-center gap-4 font-mono text-xs text-[#a1a1aa]">
              <span className="hidden sm:inline">Click posters or press ← →</span>
              <Wifi className="h-4 w-4 text-[#22c55e]" />
              <BatteryCharging className="h-4 w-4 text-[#22c55e]" />
              <span>144 Hz</span>
            </div>
          </div>

          {/* Main Grid */}
          <div className="relative z-10 mt-7 grid grid-cols-1 gap-7 lg:grid-cols-12 items-start">
            <div className={`${drawerOpen ? 'lg:col-span-8' : 'lg:col-span-12'} space-y-6 transition-all`}>
              {/* Active Game Header */}
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <div className="font-mono text-xs text-[#a1a1aa]">
                    {activeGame.store} · PRESET:{' '}
                    <span style={{ color: activeGame.accent }}>{activeGame.preset.toUpperCase()}</span>
                  </div>
                  <h3 className="font-display text-3xl sm:text-4xl font-bold text-[#f4f4f5] mt-1">
                    {activeGame.title}
                  </h3>
                  <p className="mt-1 font-mono text-xs text-[#a1a1aa]">{activeGame.meta}</p>
                </div>
                <span className="rounded-full border border-white/[0.12] bg-[#09090b]/60 px-3 py-1 font-mono text-xs text-[#f4f4f5]">
                  {activeGame.playtime} played
                </span>
              </div>

              {/* Poster Rail */}
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-4 pt-2">
                {GAMES.map((game, idx) => {
                  const isFocused = idx === selected;
                  return (
                    <button
                      key={game.title}
                      type="button"
                      onClick={() => selectGame(idx)}
                      className={`cursor-pointer group relative h-52 sm:h-64 overflow-hidden rounded-2xl p-4 text-left flex flex-col justify-between transition-all duration-300 ${
                        isFocused ? 'scale-[1.06] opacity-100 z-10' : 'opacity-60 hover:opacity-90'
                      }`}
                      style={{
                        background: game.bg,
                        border: isFocused
                          ? `2px solid ${game.accent}`
                          : '1px solid rgba(255,255,255,0.08)',
                        boxShadow: isFocused
                          ? `0 20px 50px rgba(0,0,0,0.6), 0 0 36px ${game.accent}44`
                          : '0 10px 28px rgba(0,0,0,0.4)'
                      }}
                    >
                      {/* Sheen sweep on focus change */}
                      {isFocused && (
                        <div
                          key={sheenKey}
                          className="poster-sheen pointer-events-none absolute -inset-y-8 left-0 w-16 bg-gradient-to-r from-transparent via-white/25 to-transparent"
                        />
                      )}

                      <div className="relative flex items-center justify-between">
                        <span
                          className="rounded-full border px-2 py-0.5 font-mono text-[11px] font-semibold bg-[#09090b]/65"
                          style={{ color: game.accent, borderColor: `${game.accent}66` }}
                        >
                          {game.store}
                        </span>
                        <span className="font-mono text-[11px] text-[#f4f4f5]/80">
                          {game.playtime}
                        </span>
                      </div>

                      <div className="relative">
                        <div className="font-display text-xl font-bold leading-tight text-[#f4f4f5]">
                          {game.title}
                        </div>
                        <div
                          className="mt-1 font-mono text-[11px]"
                          style={{ color: isFocused ? game.accent : '#a1a1aa' }}
                        >
                          {game.preset}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Controller Prompt Strip */}
              <div className="flex flex-wrap items-center gap-x-6 gap-y-2 pt-3 font-mono text-xs text-[#a1a1aa]">
                {[
                  { btn: 'A', label: 'Launch Game' },
                  { btn: 'X', label: 'Cycle Preset' },
                  { btn: 'Y', label: 'Toggle Gaming Mode' },
                  { btn: 'LB+RB+Start', label: 'Summon Anywhere' }
                ].map((p) => (
                  <div key={p.btn} className="flex items-center gap-2">
                    <span className="rounded-full bg-[#f4f4f5] px-2 py-0.5 text-[11px] font-bold text-[#09090b]">
                      {p.btn}
                    </span>
                    <span>{p.label}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Frosted Glass Control Center Drawer */}
            {drawerOpen && (
              <div className="lg:col-span-4 rounded-2xl border border-white/[0.14] bg-[#131317]/80 p-5 backdrop-blur-xl shadow-[-16px_0_48px_rgba(0,0,0,0.45)] space-y-4">
                <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
                  <div>
                    <div className="font-mono text-[11px] text-[#71717a]">MENU · OVERLAY</div>
                    <div className="font-display text-xl font-bold text-[#f4f4f5]">
                      Control Center
                    </div>
                  </div>
                  <span className="rounded-full border border-[#22c55e]/40 bg-[#22c55e]/15 px-2.5 py-0.5 font-mono text-xs font-semibold text-[#22c55e]">
                    LIVE
                  </span>
                </div>

                {/* Live Mini Stats */}
                <div className="grid grid-cols-2 gap-2.5 font-mono text-xs">
                  <div className="rounded-xl border border-white/[0.075] bg-[#09090b]/60 p-3">
                    <div className="text-[#71717a]">CPU</div>
                    <div className="mt-0.5 text-lg font-semibold text-[#38bdf8]">34%</div>
                  </div>
                  <div className="rounded-xl border border-white/[0.075] bg-[#09090b]/60 p-3">
                    <div className="text-[#71717a]">GPU</div>
                    <div className="mt-0.5 text-lg font-semibold text-[#22c55e]">66°C</div>
                  </div>
                </div>

                {/* Interactive Quick Toggles */}
                <div className="space-y-2">
                  {[
                    { key: 'gamingMode' as const, icon: Zap, label: 'Gaming Mode', onVal: 'ON', offVal: 'OFF' },
                    { key: 'dscp' as const, icon: Wifi, label: 'DSCP 46 QoS', onVal: 'ACTIVE', offVal: 'OFF' },
                    { key: 'gpuCap' as const, icon: Cpu, label: 'GPU Watt Cap', onVal: '115W', offVal: 'AUTO' },
                    { key: 'refresh144' as const, icon: Monitor, label: 'Refresh Rate', onVal: '144 Hz', offVal: '60 Hz' }
                  ].map((item) => {
                    const Icon = item.icon;
                    const isOn = toggles[item.key];
                    return (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() => {
                          setToggles((t) => ({ ...t, [item.key]: !t[item.key] }));
                          playConfirmChime(sfxEnabled);
                        }}
                        className={`cursor-pointer flex w-full items-center justify-between rounded-xl border px-3.5 py-2.5 text-sm font-medium transition ${
                          isOn
                            ? 'border-[#38bdf8]/40 bg-[#38bdf8]/10 text-[#f4f4f5]'
                            : 'border-white/[0.075] bg-[#1b1b21]/70 text-[#a1a1aa] hover:border-white/20'
                        }`}
                      >
                        <span className="flex items-center gap-2.5">
                          <Icon className={`h-4 w-4 ${isOn ? 'text-[#38bdf8]' : 'text-[#71717a]'}`} />
                          {item.label}
                        </span>
                        <span
                          className={`font-mono text-xs font-semibold ${
                            isOn ? 'text-[#22c55e]' : 'text-[#71717a]'
                          }`}
                        >
                          {isOn ? item.onVal : item.offVal}
                        </span>
                      </button>
                    );
                  })}

                  <div className="flex items-center justify-between rounded-xl border border-white/[0.075] bg-[#1b1b21]/50 px-3.5 py-2.5 text-sm text-[#a1a1aa]">
                    <span className="flex items-center gap-2.5">
                      <ShieldCheck className="h-4 w-4 text-[#71717a]" />
                      Standby Purge
                    </span>
                    <span className="font-mono text-xs">READY</span>
                  </div>
                  <div className="flex items-center justify-between rounded-xl border border-white/[0.075] bg-[#1b1b21]/50 px-3.5 py-2.5 text-sm text-[#a1a1aa]">
                    <span className="flex items-center gap-2.5">
                      <Headphones className="h-4 w-4 text-[#71717a]" />
                      Audio Output
                    </span>
                    <span className="font-mono text-xs">Headset</span>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
