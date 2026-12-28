import React from 'react';
import { Activity, Cpu, Flame, MemoryStick, Thermometer } from 'lucide-react';
import type { NetworkBurstResult, TelemetrySnapshot } from '../../../electron/types';
import type { PerfActionItem } from './types';

interface PerformanceTabProps {
  telemetry: TelemetrySnapshot | null;
  accentCss: string;
  dscpEnabled: boolean;
  burstResult: NetworkBurstResult | null;
  perfActions: PerfActionItem[];
  selectedPerfIdx: number;
  onSelectPerf: (idx: number) => void;
}

export const PerformanceTab: React.FC<PerformanceTabProps> = ({
  telemetry,
  accentCss,
  dscpEnabled,
  burstResult,
  perfActions,
  selectedPerfIdx,
  onSelectPerf
}) => {
  const gpu = telemetry?.gpu;
  const net = telemetry?.network;

  return (
    <div className="cinema-view-enter space-y-6 pt-6 max-w-6xl w-full mx-auto">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div
          className="cinema-stagger-up rounded-2xl bg-white/[0.05] border border-white/[0.1] backdrop-blur-xl p-5 space-y-3"
          style={{ animationDelay: '0ms' }}
        >
          <div className="flex items-center justify-between text-xs text-zinc-300">
            <span className="inline-flex items-center gap-2"><Cpu className="h-3.5 w-3.5" /> CPU</span>
            <span className="font-mono text-[10px] text-zinc-400">
              {telemetry?.cpuTempC != null ? `${Math.round(telemetry.cpuTempC)}°C` : 'Load'}
            </span>
          </div>
          <div className="font-display text-3xl font-bold tabular-nums text-white">
            {telemetry ? `${telemetry.cpuUsagePercent.toFixed(1)}%` : '—'}
          </div>
          <div className="h-1.5 w-full rounded-full bg-white/[0.08] overflow-hidden">
            <div
              className="relative overflow-hidden h-full rounded-full transition-all duration-500"
              style={{
                width: `${Math.min(100, telemetry?.cpuUsagePercent ?? 0)}%`,
                backgroundColor: `rgb(${accentCss})`
              }}
            >
              <span className="cinema-beam absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-white/45 to-transparent" />
            </div>
          </div>
        </div>

        <div
          className="cinema-stagger-up rounded-2xl bg-white/[0.05] border border-white/[0.1] backdrop-blur-xl p-5 space-y-3"
          style={{ animationDelay: '55ms' }}
        >
          <div className="flex items-center justify-between text-xs text-zinc-300">
            <span className="inline-flex items-center gap-2"><MemoryStick className="h-3.5 w-3.5" /> Memory</span>
            <span className="font-mono text-[10px] text-zinc-400">RAM</span>
          </div>
          <div className="font-display text-3xl font-bold tabular-nums text-white">
            {telemetry ? `${telemetry.ramPercent.toFixed(0)}%` : '—'}
          </div>
          <div className="h-1.5 w-full rounded-full bg-white/[0.08] overflow-hidden">
            <div
              className="relative overflow-hidden h-full rounded-full transition-all duration-500"
              style={{
                width: `${Math.min(100, telemetry?.ramPercent ?? 0)}%`,
                backgroundColor: `rgb(${accentCss})`
              }}
            >
              <span className="cinema-beam absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-white/45 to-transparent" />
            </div>
          </div>
        </div>

        <div
          className="cinema-stagger-up rounded-2xl bg-white/[0.05] border border-white/[0.1] backdrop-blur-xl p-5 space-y-3"
          style={{ animationDelay: '110ms' }}
        >
          <div className="flex items-center justify-between text-xs text-zinc-300">
            <span className="inline-flex items-center gap-2"><Thermometer className="h-3.5 w-3.5" /> GPU</span>
            <span className="font-mono text-[10px] text-zinc-400">
              {gpu?.available && gpu.powerDrawW != null ? `${Math.round(gpu.powerDrawW)} W` : 'Temp'}
            </span>
          </div>
          <div className="font-display text-3xl font-bold tabular-nums flex items-baseline gap-2 text-white">
            <span>{gpu?.available && gpu.usagePercent != null ? `${gpu.usagePercent.toFixed(0)}%` : 'N/A'}</span>
            {gpu?.available && gpu.tempC != null && (
              <span className={`text-lg ${gpu.thermalThrottling ? 'text-red-400' : 'text-zinc-300'}`}>
                {Math.round(gpu.tempC)}°C
              </span>
            )}
          </div>
          <div className="h-1.5 w-full rounded-full bg-white/[0.08] overflow-hidden">
            <div
              className="relative overflow-hidden h-full rounded-full transition-all duration-500"
              style={{
                width: `${Math.min(100, gpu?.usagePercent ?? 0)}%`,
                backgroundColor: gpu?.thermalThrottling ? '#ef4444' : `rgb(${accentCss})`
              }}
            >
              <span className="cinema-beam absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-white/45 to-transparent" />
            </div>
          </div>
          {gpu?.thermalThrottling && (
            <div className="inline-flex items-center gap-1 text-[11px] text-red-400">
              <Flame className="h-3 w-3" /> Thermal throttle
            </div>
          )}
        </div>

        <div
          className="cinema-stagger-up rounded-2xl bg-white/[0.05] border border-white/[0.1] backdrop-blur-xl p-5 space-y-3"
          style={{ animationDelay: '165ms' }}
        >
          <div className="flex items-center justify-between text-xs text-zinc-300">
            <span className="inline-flex items-center gap-2"><Activity className="h-3.5 w-3.5" /> Network</span>
            <span className="font-mono text-[10px] text-zinc-400">
              {net?.jitterMs != null ? `±${net.jitterMs}ms` : 'Ping'}
            </span>
          </div>
          <div className="font-display text-3xl font-bold tabular-nums text-white">
            {net?.pingMs != null ? `${net.pingMs} ms` : '—'}
          </div>
          <div className="text-[11px] font-mono text-zinc-400">
            {dscpEnabled ? 'DSCP 46 Priority Ready' : 'Standard Priority'}
          </div>
        </div>
      </div>

      {burstResult && (
        <div className="cinema-pop rounded-2xl bg-white/[0.05] border border-white/[0.12] backdrop-blur-xl px-5 py-3.5 flex flex-wrap items-center justify-between text-xs font-mono">
          <span className="font-semibold text-white">{burstResult.host} · {burstResult.grade}</span>
          <span className="text-zinc-300">
            min {burstResult.minMs ?? '—'} · avg {burstResult.avgMs ?? '—'} · p99 {burstResult.p99Ms ?? '—'} · loss {burstResult.packetLossPercent}%
          </span>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {perfActions.map((act, idx) => {
          const Icon = act.icon;
          const focused = idx === selectedPerfIdx;
          return (
            <div
              key={act.id}
              className="cinema-stagger-up"
              style={{ animationDelay: `${140 + idx * 45}ms` }}
            >
              <button
                onClick={() => {
                  onSelectPerf(idx);
                  void act.run();
                }}
                className={`w-full rounded-2xl p-6 text-left transition-all duration-200 ease-[cubic-bezier(0.34,1.56,0.64,1)] cursor-pointer backdrop-blur-xl ${
                  focused
                    ? 'bg-white/[0.14] ring-2 ring-white scale-[1.04] -translate-y-1'
                    : 'bg-white/[0.045] border border-white/[0.09] hover:bg-white/[0.09] hover:-translate-y-0.5'
                }`}
                style={
                  focused
                    ? { boxShadow: `0 18px 40px rgba(0,0,0,0.55), 0 0 28px rgba(${accentCss}, 0.34)` }
                    : undefined
                }
              >
                <div className="flex items-center justify-between">
                  <div className="h-10 w-10 rounded-xl bg-white/[0.08] border border-white/[0.1] flex items-center justify-center">
                    <Icon className="h-5 w-5 text-white" />
                  </div>
                  <span
                    key={act.badge}
                    className="cinema-pop rounded-full bg-white/[0.08] border border-white/[0.12] px-2.5 py-0.5 text-[10px] font-mono uppercase tracking-wider text-zinc-200"
                  >
                    {act.badge}
                  </span>
                </div>
                <div className="mt-5 text-base font-semibold text-white">{act.label}</div>
                <div className="mt-0.5 text-xs text-zinc-300">{act.sub}</div>
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
};
