import React, { useCallback, useEffect, useRef, useState } from 'react';
import { triggerRumble } from '../hooks/useGamepadNavigation';
import { playBootChime } from '../utils/consoleSounds';

interface BootIntroProps {
  variant: 'desktop' | 'console';
  soundEnabled?: boolean;
  onComplete: () => void;
}

export const BootIntro: React.FC<BootIntroProps> = ({
  variant,
  soundEnabled = false,
  onComplete
}) => {
  const [exiting, setExiting] = useState(false);
  const doneRef = useRef(false);
  const timersRef = useRef<ReturnType<typeof setTimeout>[]>([]);

  const finish = useCallback(() => {
    if (doneRef.current) return;
    doneRef.current = true;
    for (const t of timersRef.current) clearTimeout(t);
    timersRef.current = [];
    onComplete();
  }, [onComplete]);

  const skip = useCallback(() => {
    if (doneRef.current) return;
    setExiting(true);
    const t = setTimeout(finish, 260);
    timersRef.current.push(t);
  }, [finish]);

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced) {
      const t = setTimeout(finish, 200);
      timersRef.current.push(t);
      return () => {
        for (const id of timersRef.current) clearTimeout(id);
      };
    }

    if (variant === 'console') {
      playBootChime(Boolean(soundEnabled));
      triggerRumble(45, 0.12, 0.18);
      timersRef.current.push(
        setTimeout(() => {
          triggerRumble(70, 0.22, 0.3);
        }, 220)
      );
    }

    const totalMs = variant === 'console' ? 1550 : 1050;
    const exitStartMs = variant === 'console' ? 1200 : 740;

    timersRef.current.push(setTimeout(() => setExiting(true), exitStartMs));
    timersRef.current.push(setTimeout(finish, totalMs));

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ' || e.key.length === 1) {
        skip();
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      for (const id of timersRef.current) clearTimeout(id);
      timersRef.current = [];
    };
  }, [finish, skip, soundEnabled, variant]);

  const isConsole = variant === 'console';

  return (
    <div
      onClick={skip}
      role="status"
      aria-label="GameMode Optimizer starting"
      className={`fixed inset-0 z-[100] flex flex-col items-center justify-center bg-[#050507] select-none cursor-pointer overflow-hidden ${
        exiting ? 'boot-exit' : ''
      }`}
    >
      {/* Ambient Radial Aura */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at center, var(--accent-soft) 0%, rgba(56,189,248,0.04) 30%, transparent 62%)'
        }}
      />

      {/* Expanding subtle shockwave ring */}
      <div
        className="cinema-ripple pointer-events-none absolute h-40 w-40 rounded-full border"
        style={{ borderColor: 'var(--accent-border)' }}
      />

      {/* Steam-style Orbital Emblem */}
      <div className="relative flex flex-col items-center">
        <div className="relative h-28 w-28 flex items-center justify-center">
          <svg
            viewBox="0 0 120 120"
            className="h-28 w-28 overflow-visible"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id="bootRingGrad" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="var(--accent)" stopOpacity="1" />
                <stop offset="100%" stopColor="#ffffff" stopOpacity="0.85" />
              </linearGradient>
              <radialGradient id="bootCoreGrad" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#ffffff" stopOpacity="1" />
                <stop offset="45%" stopColor="var(--accent)" stopOpacity="0.95" />
                <stop offset="100%" stopColor="var(--accent)" stopOpacity="0" />
              </radialGradient>
            </defs>

            {/* Outer segmented orbital ring */}
            <g className="boot-ring-outer">
              <circle
                cx="60"
                cy="60"
                r="52"
                fill="none"
                stroke="url(#bootRingGrad)"
                strokeWidth="3"
                strokeLinecap="round"
                strokeDasharray="110 34 64 26 70 22"
              />
              <circle cx="60" cy="8" r="3" fill="#ffffff" />
            </g>

            {/* Inner counter-rotating ring */}
            <g className="boot-ring-inner">
              <circle
                cx="60"
                cy="60"
                r="36"
                fill="none"
                stroke="rgba(255,255,255,0.45)"
                strokeWidth="2"
                strokeLinecap="round"
                strokeDasharray="68 24 58 22"
              />
            </g>

            {/* Glowing core emblem */}
            <g className="boot-core">
              <circle cx="60" cy="60" r="24" fill="url(#bootCoreGrad)" opacity="0.45" />
              <circle cx="60" cy="60" r="14" fill="var(--accent)" />
              <path d="M56 52 L69 60 L56 68 Z" fill="#050507" />
            </g>
          </svg>
        </div>

        {/* Horizontal optical lens flare */}
        <div
          className="boot-flare mt-4 h-[2px] w-72 rounded-full"
          style={{
            background:
              'linear-gradient(90deg, transparent 0%, var(--accent) 45%, #ffffff 50%, var(--accent) 55%, transparent 100%)',
            boxShadow: '0 0 18px var(--accent)'
          }}
        />

        {/* Wordmark */}
        <div className="boot-wordmark mt-5 text-center">
          <div className="font-display text-3xl sm:text-4xl font-bold text-white uppercase tracking-[0.18em]">
            GameMode
          </div>
          <div className="mt-1.5 font-mono text-[10px] uppercase tracking-[0.32em] text-zinc-400">
            {isConsole ? 'Console Stage' : 'Performance Engine'}
          </div>
        </div>

        {/* Subtle progress beam */}
        <div className="relative mt-6 h-[2px] w-44 rounded-full bg-white/10 overflow-hidden">
          <div
            className="cinema-beam absolute inset-y-0 left-0 w-2/5 rounded-full"
            style={{
              background: 'linear-gradient(90deg, transparent, var(--accent), transparent)'
            }}
          />
        </div>
      </div>

      {isConsole && (
        <div className="absolute bottom-8 text-[11px] font-mono text-zinc-500 tracking-wider">
          Press any key or button to skip
        </div>
      )}
    </div>
  );
};
