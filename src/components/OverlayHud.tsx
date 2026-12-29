import React, { useEffect, useState } from 'react';
import { Flame } from 'lucide-react';
import type { AppState, TelemetrySnapshot } from '../../electron/types';

export const OverlayHud: React.FC = () => {
  const [appState, setAppState] = useState<AppState | null>(null);
  const [telemetry, setTelemetry] = useState<TelemetrySnapshot | null>(null);
  const [fpsHistory, setFpsHistory] = useState<number[]>([]);
  const [clockText, setClockText] = useState<string>(() =>
    new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  );

  useEffect(() => {
    document.documentElement.style.background = 'transparent';
    document.body.style.background = 'transparent';

    void window.gameModeApi.getState().then(setAppState);
    void window.gameModeApi.refreshTelemetry().then((snap) => {
      setTelemetry(snap);
      const val = snap.fps?.available && snap.fps.fps !== null ? snap.fps.fps : snap.cpuUsagePercent;
      setFpsHistory([val]);
    });

    const unsubState = window.gameModeApi.onStateChange(setAppState);
    let lastHadFps: boolean | null = null;
    const unsubTelemetry = window.gameModeApi.onTelemetry((snap) => {
      setTelemetry(snap);
      const nextHasFps = Boolean(snap.fps?.available && snap.fps.fps !== null);
      const val = nextHasFps ? snap.fps!.fps! : snap.cpuUsagePercent;
      if (lastHadFps !== null && lastHadFps !== nextHasFps) {
        setFpsHistory([val]);
      } else {
        setFpsHistory((prev) => [...prev.slice(-35), val]);
      }
      lastHadFps = nextHasFps;
    });
    const clockTimer = setInterval(() => {
      setClockText(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
    }, 15_000);

    return () => {
      unsubState();
      unsubTelemetry();
      clearInterval(clockTimer);
    };
  }, []);

  const active = appState?.gamingModeActive ?? false;
  const unlocked = appState?.overlayUnlocked ?? false;
  const detailed = appState?.settings.overlayLayout === 'detailed';
  const opacity = Math.min(100, Math.max(40, appState?.settings.overlayOpacity ?? 88)) / 100;
  const m = appState?.settings.overlayMetrics ?? {
    cpu: true, ram: true, gpu: true, vram: false, temp: true, watts: true, ping: true, fps: true, clock: false
  };

  const gpu = telemetry?.gpu;
  const net = telemetry?.network;
  const fps = telemetry?.fps;
  const hasFps = Boolean(fps?.available && fps.fps !== null);
  const bench = appState?.benchmark;
  const maxSample = Math.max(hasFps ? 165 : 100, ...fpsHistory, 1);
  const avgSample = fpsHistory.length > 0 ? fpsHistory.reduce((a, b) => a + b, 0) / fpsHistory.length : 0;
  const graphW = 112;
  const graphH = 18;
  const graphLine = fpsHistory
    .map((val, idx) => {
      const x = (idx / Math.max(1, fpsHistory.length - 1)) * graphW;
      const y = graphH - 1 - (Math.min(maxSample, Math.max(0, val)) / maxSample) * (graphH - 3);
      return `${idx === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join(' ');
  const graphArea = graphLine ? `${graphLine} L ${graphW} ${graphH} L 0 ${graphH} Z` : '';
  const latestStutter = Boolean(hasFps && fps?.stutterCount && fps.stutterCount > 0);

  return (
    <div className={`h-screen w-screen flex items-center justify-center bg-transparent select-none overflow-hidden ${unlocked ? 'app-drag' : 'pointer-events-none'}`}>
      <div
        style={{ backgroundColor: `rgba(10, 10, 12, ${opacity})` }}
        className={`flex flex-col items-center justify-center rounded-xl backdrop-blur-md px-3.5 py-2 text-[11px] font-mono tabular-nums ${
          unlocked ? 'border-2 border-dashed border-white cursor-move' : 'border border-white/12 shadow-lg'
        }`}
      >
        <div className="inline-flex items-center gap-3.5">
          <span
            className="h-1.5 w-1.5 rounded-full shrink-0"
            style={{ backgroundColor: active ? '#22c55e' : '#71717a' }}
          />
          {bench?.running && (
            <span className="rounded bg-amber-500/20 border border-amber-400/35 px-1.5 py-0.5 text-[9px] font-semibold text-amber-300 animate-pulse">
              BENCH {bench.elapsedSec}/{bench.durationSec}s
            </span>
          )}
          {m.fps && hasFps && (
            <span className="font-display text-[14px] font-bold text-zinc-100 leading-none">
              {Math.round(fps!.fps!)} <span className="font-mono text-[10px] text-zinc-400 font-normal">FPS</span>
            </span>
          )}
          {m.cpu && (
            <span className="inline-flex items-center gap-1.5 text-zinc-100">
              <span>
                <span className="text-zinc-500">CPU</span> {telemetry ? `${telemetry.cpuUsagePercent.toFixed(0)}%` : '—'}
              </span>
              {m.temp && telemetry?.cpuTempC != null && (
                <span className="text-zinc-300">{Math.round(telemetry.cpuTempC)}°</span>
              )}
            </span>
          )}
          {m.ram && (
            <span className="text-zinc-100">
              <span className="text-zinc-500">RAM</span> {telemetry ? `${telemetry.ramPercent.toFixed(0)}%` : '—'}
            </span>
          )}
          {m.gpu && gpu?.available && (
            <span className="inline-flex items-center gap-1.5 text-zinc-100">
              <span>
                <span className="text-zinc-500">GPU</span> {gpu.usagePercent !== null ? `${gpu.usagePercent.toFixed(0)}%` : '—'}
              </span>
              {m.temp && gpu.tempC !== null && (
                <span className={gpu.thermalThrottling ? 'inline-flex items-center gap-0.5 text-red-400 font-semibold' : 'text-zinc-300'}>
                  {gpu.thermalThrottling && <Flame className="h-3 w-3" />}
                  {Math.round(gpu.tempC)}°
                </span>
              )}
              {m.watts && gpu.powerDrawW !== null && <span className="text-zinc-400">{gpu.powerDrawW.toFixed(0)}W</span>}
            </span>
          )}
          {m.ping && (
            <span className="border-l border-white/10 pl-3 text-zinc-100">
              <span className="text-zinc-500">PING</span> {net?.pingMs != null ? `${net.pingMs}` : '—'}
            </span>
          )}
          {m.clock && <span className="text-zinc-400">{clockText}</span>}
        </div>

        {(detailed || unlocked) && (
          <div className="mt-1.5 w-full flex items-center justify-between gap-3 text-[10px] text-zinc-400">
            <div className="flex items-center gap-3">
              {detailed && m.fps && hasFps && fps?.low1PercentFps != null && (
                <span>1% <strong className="text-zinc-200">{Math.round(fps.low1PercentFps)}</strong></span>
              )}
              {detailed && m.fps && hasFps && fps?.frametimeMs != null && (
                <span className={latestStutter ? 'text-amber-300' : ''}>{fps.frametimeMs.toFixed(1)}ms</span>
              )}
              {detailed && m.vram && gpu?.available && gpu.vramUsedMB !== null && gpu.vramTotalMB !== null && (
                <span>VRAM {(gpu.vramUsedMB / 1024).toFixed(1)}/{(gpu.vramTotalMB / 1024).toFixed(1)} GB</span>
              )}
              {detailed && gpu?.available && gpu.clockMHz !== null && <span>{Math.round(gpu.clockMHz)} MHz</span>}
              {unlocked && <span className="text-white font-medium">Drag to position · Lock in Settings</span>}
            </div>
            {detailed && fpsHistory.length >= 2 && (
              <svg width={graphW} height={graphH} viewBox={`0 0 ${graphW} ${graphH}`} className="shrink-0" aria-hidden="true">
                <path d={graphArea} fill={hasFps ? '#22c55e' : '#38bdf8'} opacity="0.18" />
                <path
                  d={graphLine}
                  fill="none"
                  stroke={latestStutter ? '#f59e0b' : hasFps ? '#22c55e' : '#38bdf8'}
                  strokeWidth="1.4"
                  strokeLinejoin="round"
                />
                {fpsHistory.map((val, idx) => {
                  const isDip = hasFps && avgSample > 0 && val < avgSample * 0.55;
                  if (!isDip) return null;
                  const x = (idx / Math.max(1, fpsHistory.length - 1)) * graphW;
                  const y = graphH - 1 - (Math.min(maxSample, Math.max(0, val)) / maxSample) * (graphH - 3);
                  return <circle key={idx} cx={x} cy={y} r="1.8" fill="#ef4444" />;
                })}
              </svg>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
