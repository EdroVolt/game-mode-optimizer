import React from 'react';
import type { TelemetrySnapshot } from '../../../electron/types';
import type { DrawerActionItem } from './types';

interface ControlCenterDrawerProps {
  telemetry: TelemetrySnapshot | null;
  drawerActions: DrawerActionItem[];
  drawerIdx: number;
  backLabel: string;
  controllerConnected: boolean;
  controllerGlyphs: string;
  isAdmin: boolean;
  onSelectIdx: (idx: number) => void;
  onClose: () => void;
}

export const ControlCenterDrawer: React.FC<ControlCenterDrawerProps> = ({
  telemetry,
  drawerActions,
  drawerIdx,
  backLabel,
  controllerConnected,
  controllerGlyphs,
  isAdmin,
  onSelectIdx,
  onClose
}) => {
  const gpu = telemetry?.gpu;
  const net = telemetry?.network;

  return (
    <div
      className="cinema-backdrop-fade fixed inset-0 z-40 flex justify-end bg-black/55 backdrop-blur-sm"
      onClick={onClose}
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
              onClick={onClose}
              className="rounded-full bg-white/[0.08] hover:bg-white/[0.16] active:scale-95 px-3 py-1 text-[11px] font-mono text-zinc-200 cursor-pointer transition"
            >
              {backLabel} Close
            </button>
          </div>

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
                      onSelectIdx(idx);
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
            {controllerConnected
              ? controllerGlyphs === 'playstation'
                ? 'DualSense / PlayStation'
                : 'Gamepad connected'
              : 'Keyboard & gamepad ready'}
          </span>
          <span className="font-mono">{isAdmin ? 'ADMIN' : 'STD'}</span>
        </div>
      </div>
    </div>
  );
};
