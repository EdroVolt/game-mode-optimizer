import React from 'react';
import { CheckCircle2, Play } from 'lucide-react';
import type { LibraryEntry } from './types';

interface LaunchSplashProps {
  game: LibraryEntry;
  heroUrl: string | null;
  accentCss: string;
  checklist: string[];
  launchStep: number;
}

export const LaunchSplash: React.FC<LaunchSplashProps> = ({
  game,
  heroUrl,
  accentCss,
  checklist,
  launchStep
}) => (
  <div className="fixed inset-0 z-50 cinema-splash-enter flex items-center justify-center bg-[#09090b]">
    {heroUrl && (
      <img
        src={heroUrl}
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
          {game.title}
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
        {checklist.map((label, idx) => {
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
);
