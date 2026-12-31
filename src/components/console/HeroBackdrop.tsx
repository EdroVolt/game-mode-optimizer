import React from 'react';

interface HeroBackdropProps {
  heroPrev: string | null;
  heroCurr: string | null;
  isLibrary: boolean;
  heroPanAnim: string;
  accentCss: string;
  onHeroError: (url: string) => void;
}

export const HeroBackdrop: React.FC<HeroBackdropProps> = ({
  heroPrev,
  heroCurr,
  isLibrary,
  heroPanAnim,
  accentCss,
  onHeroError
}) => {
  return (
    <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-[#09090b]">
      {heroPrev && (
        <img
          key={`prev-${heroPrev}`}
          src={heroPrev}
          alt=""
          className="absolute inset-0 h-full w-full object-cover object-[50%_22%] cinema-ken-burns transition-opacity duration-700 opacity-0"
        />
      )}
      {heroCurr && (
        <img
          key={`curr-${heroCurr}`}
          src={heroCurr}
          alt=""
          onError={() => onHeroError(heroCurr)}
          className={`absolute inset-0 h-full w-full object-cover object-[50%_22%] transition-opacity duration-700 ${
            isLibrary ? heroPanAnim : 'opacity-25 blur-sm cinema-ken-burns'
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
          background:
            'linear-gradient(90deg, rgba(9,9,11,0.86) 0%, rgba(9,9,11,0.34) 45%, rgba(9,9,11,0.14) 100%)'
        }}
      />
    </div>
  );
};
