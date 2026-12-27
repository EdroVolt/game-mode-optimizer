import React, { useId } from 'react';

interface SparklineProps {
  data: number[];
  color?: string;
  max?: number;
  height?: number;
}

export const Sparkline: React.FC<SparklineProps> = ({
  data,
  color = 'var(--accent)',
  max = 100,
  height = 40
}) => {
  const gradientId = useId();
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
    const y = height - 3 - (clamped / safeMax) * (height - 6);
    return { x, y };
  });

  const linePath = points
    .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
    .join(' ');

  const areaPath = `${linePath} L ${width} ${height} L 0 ${height} Z`;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      className="w-full overflow-visible"
      style={{ height }}
    >
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.18" />
          <stop offset="100%" stopColor={color} stopOpacity="0.0" />
        </linearGradient>
      </defs>
      <path d={areaPath} fill={`url(#${gradientId})`} />
      <path
        d={linePath}
        fill="none"
        stroke={color}
        strokeWidth="1.5"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </svg>
  );
};
