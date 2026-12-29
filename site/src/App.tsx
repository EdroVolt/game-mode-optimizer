import React, { useCallback, useEffect, useState } from 'react';
import { Navbar } from './components/Navbar';
import { HeroIgnition } from './components/HeroIgnition';
import { TeaserStage } from './components/TeaserStage';
import { ConsoleSandbox } from './components/ConsoleSandbox';
import { NetworkLab } from './components/NetworkLab';
import { TrustAndDownload } from './components/TrustAndDownload';
import { useLatestRelease } from './hooks/useLatestRelease';
import { playBackTick, playConfirmChime } from './utils/sfx';

export const App: React.FC = () => {
  const [engaged, setEngaged] = useState(false);
  const [sfxEnabled, setSfxEnabled] = useState(false);
  const release = useLatestRelease();

  const toggleEngage = useCallback(() => {
    setEngaged((prev) => {
      const next = !prev;
      if (next) {
        playConfirmChime(sfxEnabled);
      } else {
        playBackTick(sfxEnabled);
      }
      return next;
    });
  }, [sfxEnabled]);

  const toggleSfx = useCallback(() => {
    setSfxEnabled((prev) => {
      const next = !prev;
      if (next) playConfirmChime(true);
      return next;
    });
  }, []);

  // Global Ctrl+Shift+G shortcut mirrors the real desktop app!
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'g') {
        e.preventDefault();
        toggleEngage();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [toggleEngage]);

  return (
    <div className="relative min-h-screen bg-[#09090b] text-[#f4f4f5]">
      {/* Subtle fixed carbon grid + reactive top ambient glow */}
      <div className="carbon-grid pointer-events-none fixed inset-0 z-0" />
      <div
        className="pointer-events-none fixed -top-40 left-1/2 z-0 h-[560px] w-[1100px] -translate-x-1/2 rounded-full opacity-[0.16] blur-[120px] transition-colors duration-700"
        style={{ backgroundColor: engaged ? '#22c55e' : '#38bdf8' }}
      />

      <div className="relative z-10">
        <Navbar
          engaged={engaged}
          sfxEnabled={sfxEnabled}
          onToggleSfx={toggleSfx}
          release={release}
        />
        <main>
          <HeroIgnition engaged={engaged} onToggleEngage={toggleEngage} release={release} />
          <TeaserStage />
          <ConsoleSandbox sfxEnabled={sfxEnabled} />
          <NetworkLab sfxEnabled={sfxEnabled} />
          <TrustAndDownload release={release} />
        </main>
      </div>
    </div>
  );
};

export default App;
