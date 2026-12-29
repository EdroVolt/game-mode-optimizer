import React from 'react';
import { Download, Volume2, VolumeX } from 'lucide-react';
import type { ReleaseInfo } from '../hooks/useLatestRelease';

interface NavbarProps {
  engaged: boolean;
  sfxEnabled: boolean;
  onToggleSfx: () => void;
  release: ReleaseInfo;
}

export const Navbar: React.FC<NavbarProps> = ({ engaged, sfxEnabled, onToggleSfx, release }) => {
  return (
    <header className="sticky top-0 z-50 border-b border-white/[0.075] bg-[#09090b]/80 backdrop-blur-xl">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-5 py-3.5 sm:px-8">
        {/* Brand */}
        <a href="#top" className="flex items-center gap-3 shrink-0 group">
          <div className="h-9 w-9 overflow-hidden rounded-xl border border-white/15 bg-[#131317] shadow-[0_0_24px_rgba(56,189,248,0.18)]">
            <img src="./icon.png" alt="GameMode Optimizer" className="h-full w-full object-cover" />
          </div>
          <div className="flex items-center gap-2">
            <span className="font-display text-lg font-bold tracking-[0.06em] text-[#f4f4f5]">
              GAMEMODE
            </span>
            <span className="hidden sm:inline-block rounded-full border border-[#38bdf8]/35 bg-[#38bdf8]/12 px-2 py-0.5 font-mono text-xs font-semibold text-[#38bdf8]">
              {release.version}
            </span>
          </div>
        </a>

        {/* Anchor Nav */}
        <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#a1a1aa]">
          <a href="#teaser" className="transition hover:text-[#f4f4f5]">
            Teaser
          </a>
          <a href="#console" className="transition hover:text-[#f4f4f5]">
            Console Mode
          </a>
          <a href="#network" className="transition hover:text-[#f4f4f5]">
            Network QoS
          </a>
          <a href="#safety" className="transition hover:text-[#f4f4f5]">
            Safety & Download
          </a>
        </nav>

        {/* Actions */}
        <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
          {/* Live state pill */}
          <div
            className={`hidden sm:flex items-center gap-2 rounded-full border px-3 py-1.5 font-mono text-xs font-medium transition-colors duration-300 ${
              engaged
                ? 'border-[#22c55e]/40 bg-[#22c55e]/12 text-[#22c55e]'
                : 'border-[#f59e0b]/35 bg-[#f59e0b]/10 text-[#f59e0b]'
            }`}
          >
            <span
              className={`h-2 w-2 rounded-full transition-colors duration-300 ${
                engaged ? 'bg-[#22c55e] shadow-[0_0_8px_#22c55e]' : 'bg-[#f59e0b]'
              }`}
            />
            {engaged ? 'ACTIVE' : 'IDLE'}
          </div>

          {/* SFX Toggle */}
          <button
            type="button"
            onClick={onToggleSfx}
            aria-label={sfxEnabled ? 'Mute UI sound effects' : 'Enable UI sound effects'}
            className={`cursor-pointer flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 font-mono text-xs font-medium transition ${
              sfxEnabled
                ? 'border-[#38bdf8]/40 bg-[#38bdf8]/12 text-[#38bdf8]'
                : 'border-white/[0.08] bg-[#131317] text-[#a1a1aa] hover:border-white/20 hover:text-[#f4f4f5]'
            }`}
          >
            {sfxEnabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
            <span className="hidden sm:inline">{sfxEnabled ? 'SFX ON' : 'SFX OFF'}</span>
          </button>

          {/* Download CTA */}
          <a
            href={release.downloadUrl}
            target="_blank"
            rel="noreferrer"
            className={`flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs sm:text-sm font-semibold transition ${
              engaged
                ? 'bg-[#22c55e] text-[#052e16] hover:brightness-110'
                : 'bg-[#38bdf8] text-[#09090b] hover:brightness-110'
            }`}
          >
            <Download className="h-4 w-4" />
            <span>Download</span>
          </a>
        </div>
      </div>
    </header>
  );
};
