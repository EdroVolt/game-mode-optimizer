import React, { useEffect, useState } from 'react';
import {
  Cpu,
  Download,
  Layers,
  Pause,
  Power,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Zap
} from 'lucide-react';
import type { ReleaseInfo } from '../hooks/useLatestRelease';

interface HeroIgnitionProps {
  engaged: boolean;
  onToggleEngage: () => void;
  release: ReleaseInfo;
}

const APPS = [
  { name: 'Chrome', detailIdle: '14 tabs · 2.6 GB', detailActive: 'Tabs preserved', cpuIdle: '18%' },
  { name: 'OneDrive', detailIdle: 'Syncing · 0.9 GB', detailActive: 'Sync frozen', cpuIdle: '9%' },
  { name: 'Teams', detailIdle: 'Idle poll · 1.3 GB', detailActive: 'Chat paused', cpuIdle: '12%' },
  { name: 'Spotify', detailIdle: 'Renderer · 0.6 GB', detailActive: 'Queue kept', cpuIdle: '5%' }
];

const CHOPPY_PATH =
  'M0,56 L22,42 L44,74 L66,34 L88,62 L110,82 L132,38 L154,60 L176,30 L198,76 L220,44 L242,78 L264,36 L286,58 L308,32 L330,72 L360,46 L382,66 L404,34 L426,56 L450,44';
const FLAT_PATH =
  'M0,18 L30,17 L60,18 L90,17 L120,18 L150,17 L180,18 L210,18 L240,17 L270,18 L300,17 L330,18 L360,17 L390,18 L420,18 L450,18';

function useAnimatedValue(target: number, durationMs = 460): number {
  const [val, setVal] = useState(target);

  useEffect(() => {
    const startVal = val;
    const diff = target - startVal;
    if (Math.abs(diff) < 0.05) return;
    const start = performance.now();
    let raf = 0;

    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / durationMs);
      const eased = 1 - Math.pow(1 - t, 3);
      setVal(startVal + diff * eased);
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target, durationMs]);

  return val;
}

export const HeroIgnition: React.FC<HeroIgnitionProps> = ({ engaged, onToggleEngage, release }) => {
  const fps = Math.round(useAnimatedValue(engaged ? 144 : 88));
  const low1 = Math.round(useAnimatedValue(engaged ? 138 : 62));
  const ft = useAnimatedValue(engaged ? 6.9 : 11.4);
  const cpu = Math.round(useAnimatedValue(engaged ? 34 : 78));
  const ram = useAnimatedValue(engaged ? 8.4 : 13.8);

  return (
    <section id="top" className="relative pt-14 pb-20 sm:pt-20 sm:pb-28">
      <div className="mx-auto grid max-w-7xl grid-cols-1 items-center gap-12 px-5 sm:px-8 lg:grid-cols-12 lg:gap-14">
        {/* Left: Copy & Ignition Controls */}
        <div className="lg:col-span-6 space-y-7">
          <div
            className={`inline-flex items-center gap-2.5 rounded-full border px-3.5 py-1.5 font-mono text-xs font-medium tracking-wider transition-colors duration-300 ${
              engaged
                ? 'border-[#22c55e]/40 bg-[#22c55e]/12 text-[#22c55e]'
                : 'border-[#f59e0b]/35 bg-[#f59e0b]/10 text-[#f59e0b]'
            }`}
          >
            <span
              className={`h-2 w-2 rounded-full ${
                engaged ? 'bg-[#22c55e] shadow-[0_0_10px_#22c55e]' : 'bg-[#f59e0b]'
              }`}
            />
            {engaged
              ? 'GAMING MODE ACTIVE · +5.4 GB RAM FREED'
              : 'IDLE · TRY THE LIVE IGNITION SWITCH'}
          </div>

          <h1 className="font-display text-5xl font-bold leading-[1.02] tracking-[-0.025em] text-[#f4f4f5] sm:text-6xl lg:text-[68px]">
            Peak FPS in One Click.{' '}
            <span
              className={`transition-colors duration-300 ${
                engaged ? 'text-[#22c55e]' : 'text-[#38bdf8]'
              }`}
            >
              Zero Leftovers.
            </span>
          </h1>

          <p className="max-w-xl text-base leading-relaxed text-[#a1a1aa] sm:text-lg">
            A modern, reversible Windows laptop optimizer and PS5-inspired console launcher. Freeze
            background bloat at{' '}
            <span className="font-mono text-[#f4f4f5]">0% CPU</span> without losing open tabs,
            stabilize frame pacing, prioritize game packets, and restore every setting on exit.
          </p>

          {/* Primary Actions */}
          <div className="flex flex-wrap items-center gap-3.5 pt-1">
            <button
              type="button"
              onClick={onToggleEngage}
              className={`cursor-pointer group relative flex items-center gap-3 rounded-xl px-6 py-3.5 font-display text-base font-bold tracking-wide transition-all duration-200 active:scale-[0.98] ${
                engaged
                  ? 'bg-[#22c55e] text-[#052e16] shadow-[0_0_40px_rgba(34,197,94,0.34)] hover:brightness-110'
                  : 'bg-[#38bdf8] text-[#09090b] shadow-[0_0_40px_rgba(56,189,248,0.28)] hover:brightness-110'
              }`}
            >
              {engaged ? <RotateCcw className="h-5 w-5" /> : <Power className="h-5 w-5" />}
              <span>{engaged ? 'Restore Previous State' : 'Engage Gaming Mode'}</span>
              <span className="hidden sm:inline-block rounded border border-current/30 px-1.5 py-0.5 font-mono text-[11px] opacity-80">
                Ctrl+Shift+G
              </span>
            </button>

            <a
              href={release.downloadUrl}
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-2.5 rounded-xl border border-white/[0.12] bg-[#131317] px-5 py-3.5 text-sm font-semibold text-[#f4f4f5] transition hover:border-white/25 hover:bg-[#1b1b21]"
            >
              <Download className="h-4 w-4 text-[#38bdf8]" />
              <span>Download {release.version} for Windows</span>
            </a>
          </div>

          {/* Snapshot Safety Indicator */}
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 pt-1 font-mono text-xs text-[#71717a]">
            <div className="flex items-center gap-2">
              <ShieldCheck
                className={`h-4 w-4 transition-colors duration-300 ${
                  engaged ? 'text-[#22c55e]' : 'text-[#71717a]'
                }`}
              />
              <span className={engaged ? 'text-[#f4f4f5]' : 'text-[#a1a1aa]'}>
                {engaged
                  ? 'session-snapshot.json saved · 1-click rollback ready'
                  : 'session-snapshot.json armed before every tweak'}
              </span>
            </div>
            <span className="hidden sm:inline text-white/20">·</span>
            <span>Windows 10/11 x64</span>
            {release.stars !== null && (
              <>
                <span className="hidden sm:inline text-white/20">·</span>
                <span className="flex items-center gap-1 text-[#a1a1aa]">
                  <Sparkles className="h-3.5 w-3.5 text-[#38bdf8]" />
                  {release.stars.toLocaleString()} GitHub stars
                </span>
              </>
            )}
          </div>
        </div>

        {/* Right: Live Interactive Telemetry Sandbox */}
        <div className="lg:col-span-6">
          <div
            className={`card-surface relative overflow-hidden rounded-2xl p-5 sm:p-7 transition-all duration-500 ${
              engaged
                ? 'border-[#22c55e]/45 shadow-[0_0_80px_rgba(34,197,94,0.14),0_28px_80px_rgba(0,0,0,0.6)]'
                : 'border-white/[0.12] shadow-[0_28px_80px_rgba(0,0,0,0.6)]'
            }`}
          >
            {/* Top accent hairline */}
            <div
              className={`absolute inset-x-0 top-0 h-[2px] transition-all duration-500 ${
                engaged
                  ? 'bg-gradient-to-r from-transparent via-[#22c55e] to-transparent'
                  : 'bg-gradient-to-r from-transparent via-[#f59e0b]/70 to-transparent'
              }`}
            />

            {/* Header */}
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/[0.075] pb-4">
              <div>
                <div className="font-mono text-xs tracking-[0.14em] text-[#71717a]">
                  LIVE SIMULATION · PRESENTMON HUD
                </div>
                <div className="mt-1 flex items-baseline gap-2.5">
                  <span
                    className={`font-display text-5xl font-bold tabular-nums leading-none transition-colors duration-300 ${
                      engaged ? 'text-[#22c55e]' : 'text-[#f59e0b]'
                    }`}
                  >
                    {fps}
                  </span>
                  <span className="font-mono text-sm font-medium text-[#71717a]">FPS</span>
                  <span className="ml-2 rounded-md border border-white/[0.08] bg-[#1b1b21] px-2 py-0.5 font-mono text-xs text-[#a1a1aa]">
                    1% Low: <strong className="text-[#f4f4f5]">{low1}</strong>
                  </span>
                </div>
              </div>

              <div className="text-right font-mono text-xs space-y-1">
                <div className="text-[#71717a]">
                  FRAMETIME{' '}
                  <strong className="text-sm text-[#f4f4f5] tabular-nums">
                    {ft.toFixed(1)} ms
                  </strong>
                </div>
                <div
                  className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 ${
                    engaged
                      ? 'bg-[#22c55e]/15 text-[#22c55e]'
                      : 'bg-[#ef4444]/15 text-[#ef4444]'
                  }`}
                >
                  <Zap className="h-3 w-3" />
                  {engaged ? '0 STUTTERS · LOCKED' : 'STUTTERS DETECTED'}
                </div>
              </div>
            </div>

            {/* SVG Frametime Timeline */}
            <div className="mt-4 rounded-xl border border-white/[0.075] bg-[#09090b] p-3.5">
              <div className="mb-1.5 flex items-center justify-between font-mono text-xs text-[#71717a]">
                <span>FRAME PACING TIMELINE (144 HZ TARGET)</span>
                <span className={engaged ? 'text-[#22c55e]' : 'text-[#f59e0b]'}>
                  {engaged ? 'SMOOTH' : 'CHOPPY'}
                </span>
              </div>
              <svg viewBox="0 0 450 96" className="h-24 w-full">
                <line
                  x1="0"
                  y1="18"
                  x2="450"
                  y2="18"
                  stroke={engaged ? 'rgba(34,197,94,0.35)' : 'rgba(255,255,255,0.12)'}
                  strokeWidth="1"
                  strokeDasharray="5 5"
                />
                <path
                  d={engaged ? FLAT_PATH : CHOPPY_PATH}
                  fill="none"
                  stroke={engaged ? '#22c55e' : '#f59e0b'}
                  strokeWidth="2.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="transition-all duration-500"
                />
                {!engaged && (
                  <>
                    <circle cx="110" cy="82" r="4" fill="#ef4444" />
                    <circle cx="242" cy="78" r="4" fill="#ef4444" />
                    <circle cx="330" cy="72" r="4" fill="#ef4444" />
                  </>
                )}
              </svg>
            </div>

            {/* CPU / RAM Bars */}
            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-white/[0.075] bg-[#1b1b21] p-3.5">
                <div className="flex items-center justify-between font-mono text-xs">
                  <span className="flex items-center gap-1.5 text-[#a1a1aa]">
                    <Cpu className="h-3.5 w-3.5" /> CPU LOAD
                  </span>
                  <span
                    className={`text-lg font-semibold tabular-nums ${
                      engaged ? 'text-[#22c55e]' : 'text-[#f59e0b]'
                    }`}
                  >
                    {cpu}%
                  </span>
                </div>
                <div className="mt-2.5 h-2 overflow-hidden rounded-full bg-[#09090b]">
                  <div
                    className="h-full rounded-full transition-all duration-500"
                    style={{
                      width: `${cpu}%`,
                      backgroundColor: engaged ? '#22c55e' : '#f59e0b'
                    }}
                  />
                </div>
              </div>

              <div className="rounded-xl border border-white/[0.075] bg-[#1b1b21] p-3.5">
                <div className="flex items-center justify-between font-mono text-xs">
                  <span className="flex items-center gap-1.5 text-[#a1a1aa]">
                    <Layers className="h-3.5 w-3.5" /> RAM USED
                  </span>
                  <span
                    className={`text-lg font-semibold tabular-nums ${
                      engaged ? 'text-[#38bdf8]' : 'text-[#f4f4f5]'
                    }`}
                  >
                    {ram.toFixed(1)} GB
                  </span>
                </div>
                <div className="mt-2.5 h-2 overflow-hidden rounded-full bg-[#09090b]">
                  <div
                    className="h-full rounded-full transition-all duration-500"
                    style={{
                      width: `${(ram / 16) * 100}%`,
                      backgroundColor: engaged ? '#38bdf8' : '#f59e0b'
                    }}
                  />
                </div>
              </div>
            </div>

            {/* Background Apps */}
            <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
              {APPS.map((app) => (
                <div
                  key={app.name}
                  className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 transition-all duration-300 ${
                    engaged
                      ? 'border-[#22c55e]/35 bg-[#22c55e]/[0.07]'
                      : 'border-white/[0.075] bg-[#1b1b21]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-sm font-semibold text-[#f4f4f5]">
                      {engaged ? (
                        <Pause className="h-3.5 w-3.5 text-[#22c55e]" />
                      ) : (
                        <span className="h-2 w-2 rounded-full bg-[#f59e0b]" />
                      )}
                      {app.name}
                    </div>
                    <div className="truncate font-mono text-xs text-[#71717a]">
                      {engaged ? app.detailActive : app.detailIdle}
                    </div>
                  </div>
                  <span
                    className={`ml-2 shrink-0 rounded-md px-2 py-1 font-mono text-xs font-semibold ${
                      engaged
                        ? 'bg-[#22c55e]/15 text-[#22c55e]'
                        : 'bg-[#f59e0b]/15 text-[#f59e0b]'
                    }`}
                  >
                    {engaged ? '0% CPU' : app.cpuIdle}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
