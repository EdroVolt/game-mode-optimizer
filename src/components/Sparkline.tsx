import React, { useId, useState } from 'react';

interface SparklineProps {
  data: number[];
  color?: string;
  max?: number;
  height?: number;
  unit?: string;
  anomalyThreshold?: number;
  thresholdLine?: number;
  interactive?: boolean;
  showLiveDot?: boolean;
  ariaLabel?: string;
}

export const Sparkline: React.FC<SparklineProps> = ({
  data,
  color = 'var(--accent)',
  max = 100,
  height = 44,
  unit = '',
  anomalyThreshold,
  thresholdLine,
  interactive = true,
  showLiveDot = true,
  ariaLabel
}) => {
  const gradientId = useId();
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const width = 200;

  if (data.length < 2) {
    return (
      <div
        style={{ height }}
        className="w-full rounded-md bg-white/[0.02] border border-[var(--border-hairline)] flex items-center justify-center text-[10px] font-mono text-[var(--text-muted)]"
      >
        —
      </div>
    );
  }

  const safeMax = Math.max(max, 1);
  const stepX = width / Math.max(data.length - 1, 1);

  const points = data.map((value, idx) => {
    const clamped = Math.min(safeMax, Math.max(0, value));
    const x = idx * stepX;
    const y = height - 4 - (clamped / safeMax) * (height - 8);
    return { x, y, value };
  });

  // Smooth cubic midpoint curve
  let linePath = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  for (let i = 1; i < points.length; i++) {
    const prev = points[i - 1];
    const curr = points[i];
    const midX = (prev.x + curr.x) / 2;
    linePath += ` C ${midX.toFixed(1)} ${prev.y.toFixed(1)}, ${midX.toFixed(1)} ${curr.y.toFixed(1)}, ${curr.x.toFixed(1)} ${curr.y.toFixed(1)}`;
  }

  const areaPath = `${linePath} L ${width} ${height} L 0 ${height} Z`;
  const last = points[points.length - 1];
  const thresholdY =
    thresholdLine !== undefined && thresholdLine >= 0 && thresholdLine <= safeMax
      ? height - 4 - (thresholdLine / safeMax) * (height - 8)
      : null;

  const activePoint = hoverIdx !== null && points[hoverIdx] ? points[hoverIdx] : null;
  const activePct = activePoint ? (activePoint.x / width) * 100 : 0;

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!interactive) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    setHoverIdx(Math.round(ratio * (points.length - 1)));
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!interactive) return;
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      setHoverIdx((prev) => Math.max(0, (prev ?? points.length - 1) - 1));
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      setHoverIdx((prev) => Math.min(points.length - 1, (prev ?? points.length - 1) + 1));
    } else if (e.key === 'Escape') {
      setHoverIdx(null);
    }
  };

  return (
    <div
      className="relative w-full focus-visible:outline-2 focus-visible:outline-[var(--accent)] rounded"
      style={{ height }}
      tabIndex={interactive ? 0 : undefined}
      role={interactive ? 'img' : undefined}
      aria-label={ariaLabel}
      onPointerMove={handlePointerMove}
      onPointerLeave={() => setHoverIdx(null)}
      onBlur={() => setHoverIdx(null)}
      onKeyDown={handleKeyDown}
    >
      <svg
        viewBox={`0 0 ${width} ${height}`}
        preserveAspectRatio="none"
        className="w-full h-full overflow-visible"
      >
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity="0.28" />
            <stop offset="100%" stopColor={color} stopOpacity="0.0" />
          </linearGradient>
        </defs>

        {thresholdY !== null && (
          <line
            x1="0"
            x2={width}
            y1={thresholdY}
            y2={thresholdY}
            stroke="rgba(255,255,255,0.18)"
            strokeWidth="1"
            strokeDasharray="3 3"
          />
        )}

        <path d={areaPath} fill={`url(#${gradientId})`} />
        <path
          d={linePath}
          fill="none"
          stroke={color}
          strokeWidth="1.75"
          strokeLinejoin="round"
          strokeLinecap="round"
        />

        {anomalyThreshold !== undefined &&
          points.map((pt, idx) =>
            pt.value >= anomalyThreshold ? (
              <circle
                key={idx}
                cx={pt.x}
                cy={pt.y}
                r="2.4"
                fill="var(--status-danger)"
                stroke="#09090b"
                strokeWidth="0.9"
              />
            ) : null
          )}

        {activePoint && (
          <>
            <line
              x1={activePoint.x}
              x2={activePoint.x}
              y1="0"
              y2={height}
              stroke="rgba(255,255,255,0.28)"
              strokeWidth="1"
            />
            <circle
              cx={activePoint.x}
              cy={activePoint.y}
              r="3"
              fill={color}
              stroke="#09090b"
              strokeWidth="1.2"
            />
          </>
        )}

        {showLiveDot && !activePoint && (
          <>
            <circle
              cx={last.x}
              cy={last.y}
              r="3.2"
              fill={color}
              className="telemetry-pulse"
            />
            <circle
              cx={last.x}
              cy={last.y}
              r="2.6"
              fill={color}
              stroke="#09090b"
              strokeWidth="1"
            />
          </>
        )}
      </svg>

      {activePoint && (
        <div
          className="pointer-events-none absolute -top-6 z-10 -translate-x-1/2 rounded bg-[#09090b]/95 border border-[var(--border-strong)] px-1.5 py-0.5 text-[10px] font-mono tabular-nums text-[var(--text-primary)] whitespace-nowrap shadow-lg"
          style={{ left: `${Math.min(90, Math.max(10, activePct))}%` }}
        >
          {Number.isInteger(activePoint.value) ? activePoint.value : activePoint.value.toFixed(1)}
          {unit}
        </div>
      )}
    </div>
  );
};
