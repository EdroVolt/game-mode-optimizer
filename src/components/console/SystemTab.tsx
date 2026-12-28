import React from 'react';
import type { SystemCardItem } from './types';

interface SystemTabProps {
  systemCards: SystemCardItem[];
  selectedSysIdx: number;
  accentCss: string;
  onSelectSys: (idx: number) => void;
}

export const SystemTab: React.FC<SystemTabProps> = ({
  systemCards,
  selectedSysIdx,
  accentCss,
  onSelectSys
}) => (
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
              onSelectSys(idx);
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
);
