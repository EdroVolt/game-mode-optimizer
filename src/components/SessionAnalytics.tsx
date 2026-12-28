import React, { useMemo, useState } from 'react';
import { ArrowLeftRight, X } from 'lucide-react';
import type { GameProfilePreset, SessionSummary, SessionTimelinePoint } from '../../electron/types';

function formatDuration(sec: number): string {
  if (sec < 60) return `${sec}s`;
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  if (m < 60) return `${m}m ${s}s`;
  const h = Math.floor(m / 60);
  return `${h}h ${m % 60}m`;
}

function formatPreset(preset?: GameProfilePreset | null): string {
  if (preset === 'competitive') return 'Competitive FPS';
  if (preset === 'thermal_cool') return 'Cool & Quiet';
  if (preset === 'default') return 'Global Default';
  return '—';
}

type SeriesKey = 'cpu' | 'gpuTemp' | 'watts' | 'fps';

interface SeriesDef {
  key: SeriesKey;
  label: string;
  unit: string;
  color: string;
  getValue: (p: SessionTimelinePoint) => number | null;
}

const SERIES_DEFS: SeriesDef[] = [
  { key: 'cpu', label: 'CPU', unit: '%', color: '#38bdf8', getValue: (p) => p.cpu },
  { key: 'gpuTemp', label: 'GPU Temp', unit: '°C', color: '#fbbf24', getValue: (p) => p.gpuTemp },
  { key: 'watts', label: 'GPU Watts', unit: 'W', color: '#fb7185', getValue: (p) => p.watts },
  { key: 'fps', label: 'FPS', unit: ' FPS', color: '#34d399', getValue: (p) => p.fps }
];

interface SessionTimelineChartProps {
  session: SessionSummary;
  onClose: () => void;
}

export const SessionTimelineChart: React.FC<SessionTimelineChartProps> = ({ session, onClose }) => {
  const points = useMemo(() => session.timeline ?? [], [session.timeline]);
  const availableKeys = useMemo<SeriesKey[]>(() => {
    return SERIES_DEFS.filter((def) =>
      points.some((p) => {
        const v = def.getValue(p);
        return v !== null && v !== undefined && Number.isFinite(v);
      })
    ).map((d) => d.key);
  }, [points]);

  const [enabled, setEnabled] = useState<Record<SeriesKey, boolean>>({
    cpu: true,
    gpuTemp: true,
    watts: true,
    fps: true
  });
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  if (points.length < 2) return null;

  const width = 520;
  const height = 148;
  const padX = 10;
  const padY = 12;
  const innerW = width - padX * 2;
  const innerH = height - padY * 2;
  const maxT = Math.max(1, points[points.length - 1].tSec);

  const activeDefs = SERIES_DEFS.filter((d) => availableKeys.includes(d.key) && enabled[d.key]);

  const seriesMeta = activeDefs.map((def) => {
    const vals = points
      .map((p) => def.getValue(p))
      .filter((v): v is number => v !== null && Number.isFinite(v));
    const rawMin = vals.length > 0 ? Math.min(...vals) : 0;
    const rawMax = vals.length > 0 ? Math.max(...vals) : 100;
    const min = def.key === 'cpu' ? 0 : Math.max(0, Math.floor(rawMin * 0.9));
    const max = def.key === 'cpu' ? 100 : Math.max(min + 10, Math.ceil(rawMax * 1.08));

    const pathD = points
      .map((p, idx) => {
        const v = def.getValue(p);
        if (v === null || !Number.isFinite(v)) return null;
        const x = padX + (idx / Math.max(1, points.length - 1)) * innerW;
        const norm = (v - min) / Math.max(1, max - min);
        const y = padY + innerH - Math.min(1, Math.max(0, norm)) * innerH;
        return { x, y };
      })
      .reduce<string>((acc, pt) => {
        if (!pt) return acc;
        return acc ? `${acc} L ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}` : `M ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`;
      }, '');

    return { def, min, max, pathD };
  });

  const handleMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    const idx = Math.round(relX * (points.length - 1));
    setHoverIdx(idx);
  };

  const hovered = hoverIdx !== null ? points[hoverIdx] : null;
  const hoverX = hoverIdx !== null ? padX + (hoverIdx / Math.max(1, points.length - 1)) * innerW : 0;

  return (
    <div className="border-t border-[var(--border-hairline)] bg-white/[0.02] px-5 py-4 space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-semibold text-[var(--text-primary)]">
              {session.detectedGame || 'Manual session'}
            </span>
            {session.appliedProfilePreset && (
              <span className="rounded-full bg-white/[0.07] border border-[var(--border-hairline)] px-2 py-0.5 text-[10px] font-mono text-[var(--text-secondary)]">
                {formatPreset(session.appliedProfilePreset)}
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono text-[var(--text-muted)] tabular-nums">
            <span>{formatDuration(session.durationSec)}</span>
            {session.avgFps != null && (
              <span>
                {Math.round(session.avgFps)} FPS avg
                {session.low1PercentFps != null ? ` (${Math.round(session.low1PercentFps)} 1%` : ''}
                {session.low01PercentFps != null ? ` / ${Math.round(session.low01PercentFps)} 0.1%)` : session.low1PercentFps != null ? ')' : ''}
              </span>
            )}
            {session.stutterCount != null && session.stutterCount > 0 && (
              <span className="text-amber-300">{session.stutterCount} stutters</span>
            )}
            {session.peakGpuTempC != null && <span>Peak {Math.round(session.peakGpuTempC)}°C</span>}
            <span>{session.throttleEvents ?? 0} throttles</span>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="text-[var(--text-muted)] hover:text-[var(--text-primary)] p-1 rounded cursor-pointer"
          aria-label="Close timeline"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Series Toggle Pills */}
      <div className="flex flex-wrap items-center gap-1.5">
        {SERIES_DEFS.filter((d) => availableKeys.includes(d.key)).map((def) => {
          const on = enabled[def.key];
          return (
            <button
              key={def.key}
              type="button"
              onClick={() => setEnabled((prev) => ({ ...prev, [def.key]: !prev[def.key] }))}
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-medium border transition cursor-pointer ${
                on
                  ? 'bg-white/[0.08] border-white/20 text-[var(--text-primary)]'
                  : 'bg-transparent border-[var(--border-hairline)] text-[var(--text-muted)] opacity-60'
              }`}
            >
              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: def.color }} />
              {def.label}
            </button>
          );
        })}
      </div>

      {/* Interactive SVG Multi-Series Chart */}
      <div className="relative rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] p-2">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-[148px] block cursor-crosshair"
          onMouseMove={handleMove}
          onMouseLeave={() => setHoverIdx(null)}
        >
          {[0.25, 0.5, 0.75].map((frac) => {
            const y = padY + innerH * frac;
            return (
              <line
                key={frac}
                x1={padX}
                y1={y}
                x2={width - padX}
                y2={y}
                stroke="rgba(255,255,255,0.06)"
                strokeDasharray="3 4"
              />
            );
          })}

          {seriesMeta.map(({ def, pathD }) =>
            pathD ? (
              <path
                key={def.key}
                d={pathD}
                fill="none"
                stroke={def.color}
                strokeWidth="2"
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            ) : null
          )}

          {hovered && (
            <>
              <line
                x1={hoverX}
                y1={padY}
                x2={hoverX}
                y2={height - padY}
                stroke="rgba(255,255,255,0.35)"
                strokeWidth="1"
              />
              {seriesMeta.map(({ def, min, max }) => {
                const v = def.getValue(hovered);
                if (v === null || !Number.isFinite(v)) return null;
                const norm = (v - min) / Math.max(1, max - min);
                const y = padY + innerH - Math.min(1, Math.max(0, norm)) * innerH;
                return (
                  <circle
                    key={def.key}
                    cx={hoverX}
                    cy={y}
                    r="3.2"
                    fill={def.color}
                    stroke="#09090b"
                    strokeWidth="1.5"
                  />
                );
              })}
            </>
          )}
        </svg>

        {hovered && (
          <div className="pointer-events-none absolute top-2 right-2 rounded-lg bg-[#0a0a0e]/92 border border-white/15 px-2.5 py-1.5 text-[10px] font-mono tabular-nums space-y-0.5 shadow-lg">
            <div className="text-[var(--text-muted)]">{formatDuration(hovered.tSec)}</div>
            {seriesMeta.map(({ def }) => {
              const v = def.getValue(hovered);
              if (v === null) return null;
              return (
                <div key={def.key} className="flex items-center justify-between gap-3">
                  <span className="inline-flex items-center gap-1 text-[var(--text-secondary)]">
                    <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: def.color }} />
                    {def.label}
                  </span>
                  <span className="text-white font-semibold">
                    {Math.round(v)}
                    {def.unit}
                  </span>
                </div>
              );
            })}
          </div>
        )}

        <div className="mt-1 flex items-center justify-between px-1 text-[10px] font-mono text-[var(--text-muted)] tabular-nums">
          <span>0s</span>
          <span>{formatDuration(Math.round(maxT / 2))}</span>
          <span>{formatDuration(maxT)}</span>
        </div>
      </div>
    </div>
  );
};

interface SessionComparePanelProps {
  sessionA: SessionSummary;
  sessionB: SessionSummary;
  onSwap: () => void;
  onClear: () => void;
}

export const SessionComparePanel: React.FC<SessionComparePanelProps> = ({
  sessionA,
  sessionB,
  onSwap,
  onClear
}) => {
  const renderDelta = (
    a: number | null | undefined,
    b: number | null | undefined,
    unit: string,
    higherIsBetter: boolean
  ) => {
    if (a == null || b == null || !Number.isFinite(a) || !Number.isFinite(b)) {
      return <span className="text-[var(--text-muted)]">—</span>;
    }
    const diff = Math.round((b - a) * 10) / 10;
    if (diff === 0) return <span className="text-[var(--text-muted)]">0{unit}</span>;
    const improved = higherIsBetter ? diff > 0 : diff < 0;
    return (
      <span className={improved ? 'text-emerald-400 font-semibold' : 'text-amber-400 font-semibold'}>
        {diff > 0 ? `+${diff}` : diff}
        {unit}
      </span>
    );
  };

  return (
    <div className="border-t border-[var(--border-hairline)] bg-white/[0.02] px-5 py-3.5 space-y-2.5 text-[11px]">
      <div className="flex items-center justify-between">
        <span className="font-semibold text-[var(--text-primary)]">Preset / session comparison</span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onSwap}
            className="inline-flex items-center gap-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <ArrowLeftRight className="h-3 w-3" /> Swap
          </button>
          <button
            type="button"
            onClick={onClear}
            className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            Clear
          </button>
        </div>
      </div>

      <div className="overflow-x-auto">
        <div className="min-w-[340px] divide-y divide-[var(--border-hairline)] font-mono tabular-nums">
          <div className="grid grid-cols-4 gap-2 pb-1.5 text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
            <span>Metric</span>
            <span className="truncate text-[var(--text-primary)] normal-case font-sans">
              {sessionA.detectedGame || 'Run A'}
            </span>
            <span className="truncate text-[var(--text-primary)] normal-case font-sans">
              {sessionB.detectedGame || 'Run B'}
            </span>
            <span className="text-right">Delta (B vs A)</span>
          </div>

          <div className="grid grid-cols-4 gap-2 py-1.5">
            <span className="text-[var(--text-muted)]">Preset</span>
            <span className="truncate">{formatPreset(sessionA.appliedProfilePreset)}</span>
            <span className="truncate">{formatPreset(sessionB.appliedProfilePreset)}</span>
            <span className="text-right text-[var(--text-muted)]">—</span>
          </div>

          <div className="grid grid-cols-4 gap-2 py-1.5">
            <span className="text-[var(--text-muted)]">Duration</span>
            <span>{formatDuration(sessionA.durationSec)}</span>
            <span>{formatDuration(sessionB.durationSec)}</span>
            <span className="text-right text-[var(--text-muted)]">—</span>
          </div>

          <div className="grid grid-cols-4 gap-2 py-1.5">
            <span className="text-[var(--text-muted)]">Avg FPS</span>
            <span>{sessionA.avgFps != null ? Math.round(sessionA.avgFps) : '—'}</span>
            <span>{sessionB.avgFps != null ? Math.round(sessionB.avgFps) : '—'}</span>
            <span className="text-right">
              {renderDelta(sessionA.avgFps, sessionB.avgFps, '', true)}
            </span>
          </div>

          <div className="grid grid-cols-4 gap-2 py-1.5">
            <span className="text-[var(--text-muted)]">1% Low</span>
            <span>{sessionA.low1PercentFps != null ? Math.round(sessionA.low1PercentFps) : '—'}</span>
            <span>{sessionB.low1PercentFps != null ? Math.round(sessionB.low1PercentFps) : '—'}</span>
            <span className="text-right">
              {renderDelta(sessionA.low1PercentFps, sessionB.low1PercentFps, '', true)}
            </span>
          </div>

          <div className="grid grid-cols-4 gap-2 py-1.5">
            <span className="text-[var(--text-muted)]">0.1% Low</span>
            <span>{sessionA.low01PercentFps != null ? Math.round(sessionA.low01PercentFps) : '—'}</span>
            <span>{sessionB.low01PercentFps != null ? Math.round(sessionB.low01PercentFps) : '—'}</span>
            <span className="text-right">
              {renderDelta(sessionA.low01PercentFps, sessionB.low01PercentFps, '', true)}
            </span>
          </div>

          <div className="grid grid-cols-4 gap-2 py-1.5">
            <span className="text-[var(--text-muted)]">Stutters</span>
            <span>{sessionA.stutterCount ?? '—'}</span>
            <span>{sessionB.stutterCount ?? '—'}</span>
            <span className="text-right">
              {renderDelta(sessionA.stutterCount, sessionB.stutterCount, '', false)}
            </span>
          </div>

          <div className="grid grid-cols-4 gap-2 py-1.5">
            <span className="text-[var(--text-muted)]">Peak GPU</span>
            <span>{sessionA.peakGpuTempC != null ? `${Math.round(sessionA.peakGpuTempC)}°C` : '—'}</span>
            <span>{sessionB.peakGpuTempC != null ? `${Math.round(sessionB.peakGpuTempC)}°C` : '—'}</span>
            <span className="text-right">
              {renderDelta(sessionA.peakGpuTempC, sessionB.peakGpuTempC, '°C', false)}
            </span>
          </div>

          <div className="grid grid-cols-4 gap-2 py-1.5">
            <span className="text-[var(--text-muted)]">CPU avg/pk</span>
            <span>{sessionA.avgCpuPercent}/{sessionA.peakCpuPercent}%</span>
            <span>{sessionB.avgCpuPercent}/{sessionB.peakCpuPercent}%</span>
            <span className="text-right">
              {renderDelta(sessionA.avgCpuPercent, sessionB.avgCpuPercent, '%', false)}
            </span>
          </div>

          <div className="grid grid-cols-4 gap-2 py-1.5">
            <span className="text-[var(--text-muted)]">Throttles</span>
            <span>{sessionA.throttleEvents ?? 0}</span>
            <span>{sessionB.throttleEvents ?? 0}</span>
            <span className="text-right">
              {renderDelta(sessionA.throttleEvents ?? 0, sessionB.throttleEvents ?? 0, '', false)}
            </span>
          </div>

          <div className="grid grid-cols-4 gap-2 py-1.5">
            <span className="text-[var(--text-muted)]">RAM freed</span>
            <span>+{sessionA.ramFreedMB}MB ({sessionA.standbyPurges}p)</span>
            <span>+{sessionB.ramFreedMB}MB ({sessionB.standbyPurges}p)</span>
            <span className="text-right">
              {renderDelta(sessionA.ramFreedMB, sessionB.ramFreedMB, 'MB', true)}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
