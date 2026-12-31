import React from 'react';
import type { SessionSnapshot, TelemetrySnapshot } from '../../../electron/types';
import type { DrawerActionItem } from './types';

interface ControlCenterDrawerProps {
  telemetry: TelemetrySnapshot | null;
  snapshot?: SessionSnapshot | null;
  drawerActions: DrawerActionItem[];
  drawerIdx: number;
  backLabel: string;
  controllerConnected: boolean;
  controllerGlyphs: string;
  isAdmin: boolean;
  onSelectIdx: (idx: number) => void;
  onResumeSuspended?: (exe: string) => void;
  onClose: () => void;
}

export const ControlCenterDrawer: React.FC<ControlCenterDrawerProps> = ({
  telemetry,
  snapshot,
  drawerActions,
  drawerIdx,
  backLabel,
  controllerConnected,
  controllerGlyphs,
  isAdmin,
  onSelectIdx,
  onResumeSuspended,
  onClose
}) => {
  const gpu = telemetry?.gpu;
  const net = telemetry?.network;

  return (
    <div
      className="cinema-backdrop-fade fixed inset-0 z-40 flex justify-end p-4 sm:p-5 bg-black/55 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Control Center"
        className="cinema-drawer-enter w-[390px] max-w-[92vw] h-full rounded-3xl bg-[#131317]/88 backdrop-blur-2xl border border-white/[0.14] p-6 flex flex-col justify-between shadow-[-24px_0_80px_rgba(0,0,0,0.65),inset_0_1px_0_rgba(255,255,255,0.08)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="space-y-5 overflow-y-auto no-scrollbar pr-0.5">
          {/* Header */}
          <div className="flex items-start justify-between gap-3 pb-4 border-b border-white/[0.08]">
            <div>
              <div className="font-mono text-[10px] tracking-[0.14em] text-zinc-500 uppercase">
                Quick Overlay · Menu
              </div>
              <h2 className="font-display text-2xl font-bold text-white leading-tight mt-0.5">
                Control Center
              </h2>
            </div>
            <div className="flex items-center gap-2 shrink-0 pt-1">
              <span className="rounded-full border border-emerald-500/35 bg-emerald-500/12 px-2.5 py-0.5 font-mono text-[10px] font-semibold tracking-wider text-emerald-400">
                LIVE
              </span>
              <button
                onClick={onClose}
                className="rounded-full border border-white/[0.12] bg-white/[0.06] hover:bg-white/[0.14] active:scale-95 px-2.5 py-0.5 text-[11px] font-mono text-zinc-200 cursor-pointer transition"
              >
                {backLabel}
              </button>
            </div>
          </div>

          {/* 2×2 Color-Coded Telemetry Grid */}
          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-xl bg-[#09090b]/55 border border-white/[0.075] p-3">
              <div className="font-mono text-[10px] tracking-wider text-zinc-500 uppercase">
                CPU
              </div>
              <div className="font-mono text-lg font-semibold tabular-nums text-sky-400 mt-0.5">
                {telemetry ? `${telemetry.cpuUsagePercent.toFixed(0)}%` : '—'}
              </div>
            </div>
            <div className="rounded-xl bg-[#09090b]/55 border border-white/[0.075] p-3">
              <div className="font-mono text-[10px] tracking-wider text-zinc-500 uppercase">
                GPU
              </div>
              <div
                className={`font-mono text-lg font-semibold tabular-nums mt-0.5 ${
                  gpu?.thermalThrottling ? 'text-red-400' : 'text-emerald-400'
                }`}
              >
                {gpu?.available && gpu.tempC != null ? `${Math.round(gpu.tempC)}°C` : '—'}
              </div>
            </div>
            <div className="rounded-xl bg-[#09090b]/55 border border-white/[0.075] p-3">
              <div className="font-mono text-[10px] tracking-wider text-zinc-500 uppercase">
                RAM
              </div>
              <div className="font-mono text-lg font-semibold tabular-nums text-zinc-100 mt-0.5">
                {telemetry ? `${telemetry.ramPercent.toFixed(0)}%` : '—'}
              </div>
            </div>
            <div className="rounded-xl bg-[#09090b]/55 border border-white/[0.075] p-3">
              <div className="font-mono text-[10px] tracking-wider text-zinc-500 uppercase">
                Ping
              </div>
              <div className="font-mono text-lg font-semibold tabular-nums text-emerald-400 mt-0.5">
                {net?.pingMs != null ? `${net.pingMs} ms` : '—'}
              </div>
            </div>
          </div>

          {/* Active Session Tweaks Summary */}
          {snapshot?.active &&
            (snapshot.timerResolutionActiveMs > 0 ||
              (snapshot.appliedDscpPolicies?.length ?? 0) > 0 ||
              (snapshot.stoppedServices?.length ?? 0) > 0 ||
              (snapshot.suspendedProcesses?.length ?? 0) > 0) && (
              <div className="rounded-xl bg-[#09090b]/55 border border-white/[0.08] p-3 space-y-2">
                <div className="font-mono text-[10px] tracking-wider text-emerald-400 uppercase">
                  Active Tweaks
                </div>
                <div className="flex flex-wrap gap-1.5 text-[10px] font-mono text-zinc-300">
                  {snapshot.timerResolutionActiveMs > 0 && (
                    <span className="rounded bg-white/[0.06] px-2 py-0.5">
                      {snapshot.timerResolutionActiveMs}ms timer
                    </span>
                  )}
                  {(snapshot.appliedDscpPolicies?.length ?? 0) > 0 && (
                    <span className="rounded bg-white/[0.06] px-2 py-0.5">
                      DSCP 46 ({snapshot.appliedDscpPolicies.length})
                    </span>
                  )}
                  {(snapshot.stoppedServices?.length ?? 0) > 0 && (
                    <span className="rounded bg-white/[0.06] px-2 py-0.5">
                      {snapshot.stoppedServices.length} svc paused
                    </span>
                  )}
                </div>
                {snapshot.suspendedProcesses?.length > 0 && onResumeSuspended && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {snapshot.suspendedProcesses.map((exe) => (
                      <button
                        key={exe}
                        type="button"
                        onClick={() => onResumeSuspended(exe)}
                        className="rounded-md border border-emerald-500/30 bg-emerald-500/10 hover:bg-emerald-500/20 px-2 py-0.5 font-mono text-[10px] text-emerald-300 cursor-pointer transition"
                      >
                        Resume {exe}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

          {/* Action Rows */}
          <div className="space-y-1.5">
            {drawerActions.map((act, idx) => {
              const active = idx === drawerIdx;
              const isEnabled = Boolean(act.enabled);
              const Icon = act.icon;
              return (
                <div
                  key={act.label}
                  className="cinema-drawer-item"
                  style={{ animationDelay: `${idx * 24}ms` }}
                >
                  <button
                    onClick={() => {
                      onSelectIdx(idx);
                      void act.run();
                    }}
                    className={`w-full rounded-xl px-3.5 py-2.5 flex items-center justify-between text-left text-sm font-medium transition-all duration-150 ease-[cubic-bezier(0.34,1.56,0.64,1)] cursor-pointer border ${
                      active
                        ? 'bg-[#38bdf8]/15 border-[#38bdf8]/55 text-white scale-[1.015] shadow-[0_0_24px_rgba(56,189,248,0.16)]'
                        : isEnabled
                          ? 'bg-[#38bdf8]/[0.07] border-[#38bdf8]/25 text-zinc-100 hover:bg-[#38bdf8]/[0.12]'
                          : 'bg-[#1b1b21]/55 border-white/[0.07] text-zinc-200 hover:bg-white/[0.08] hover:border-white/[0.14]'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 truncate pr-2">
                      {Icon && (
                        <Icon
                          className={`h-4 w-4 shrink-0 ${
                            active || isEnabled ? 'text-sky-400' : 'text-zinc-400'
                          }`}
                        />
                      )}
                      <span className="truncate">{act.label}</span>
                    </span>
                    {act.badge && (
                      <span
                        key={act.badge}
                        className={`cinema-pop shrink-0 rounded-full px-2 py-0.5 text-[10px] font-mono font-semibold ${
                          isEnabled
                            ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/25'
                            : active
                              ? 'bg-sky-500/20 text-sky-300 border border-sky-400/30'
                              : 'bg-white/[0.07] text-zinc-300'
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

        {/* Footer */}
        <div className="pt-4 mt-3 border-t border-white/[0.08] space-y-1.5 text-[11px] text-zinc-400">
          <div className="flex items-center justify-between">
            <span>
              {controllerConnected
                ? controllerGlyphs === 'playstation'
                  ? 'DualSense / PlayStation'
                  : 'Gamepad connected'
                : 'Keyboard & gamepad ready'}
            </span>
            <span className="font-mono text-zinc-300">{isAdmin ? 'ADMIN' : 'STD'}</span>
          </div>
          <div className="text-center font-mono text-[10px] text-zinc-500">
            LB + RB + START to summon anywhere
          </div>
        </div>
      </div>
    </div>
  );
};
