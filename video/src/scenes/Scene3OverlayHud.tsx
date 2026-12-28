import React from 'react';
import { AbsoluteFill, Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { Activity, Cpu, Gauge, Shield, Thermometer, Wifi } from 'lucide-react';
import { BackgroundStage, cardStyle, COLORS, FONTS } from '../theme';

function hash(n: number): number {
  const x = Math.sin(n * 12.9898) * 43758.5453;
  return x - Math.floor(x);
}

export const Scene3OverlayHud: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  // Transition from choppy (frame 0..64) to locked 144 FPS (frame 78..180)
  const smoothFactor = interpolate(frame, [42, 92], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.inOut(Easing.cubic)
  });

  const leftSpring = spring({ frame, fps, config: { damping: 18, stiffness: 120 } });
  const hudSpring = spring({ frame: frame - 8, fps, config: { damping: 17, stiffness: 110 } });

  const displayFps = Math.round(
    interpolate(smoothFactor, [0, 1], [94 + Math.sin(frame * 0.45) * 9, 144])
  );
  const low1 = Math.round(interpolate(smoothFactor, [0, 1], [62, 138]));
  const low01 = Math.round(interpolate(smoothFactor, [0, 1], [44, 131]));
  const frametimeMs = interpolate(smoothFactor, [0, 1], [10.8 + Math.sin(frame * 0.5) * 1.4, 6.9]);

  // Build scrolling SVG sparkline (64 samples)
  const W = 740;
  const H = 190;
  const samples = 64;
  const scrollOffset = frame * 0.35;

  const points: { x: number; y: number; fpsVal: number; spike: boolean }[] = [];
  for (let i = 0; i < samples; i++) {
    const u = i / (samples - 1);
    const x = u * W;
    // Left part of graph shows choppy baseline; right part sweeps into smooth 144 FPS
    const wavePos = u + (frame - 86) * 0.014;
    const isOptimizedPoint = wavePos > 0.45;
    const noise = hash(Math.floor(i + scrollOffset)) - 0.5;
    const hasSpike = !isOptimizedPoint && (i + Math.floor(scrollOffset)) % 9 === 0;
    const rawFps = isOptimizedPoint
      ? 143.2 + noise * 2.1
      : 92 + noise * 22 - (hasSpike ? 26 : 0);
    const clamped = Math.max(48, Math.min(156, rawFps));
    const y = interpolate(clamped, [48, 156], [H - 18, 20]);
    points.push({ x, y, fpsVal: clamped, spike: hasSpike });
  }

  const linePath = points
    .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(' ');
  const areaPath = `${linePath} L ${W} ${H} L 0 ${H} Z`;

  // Split divider line position sweeping right-to-left as optimization takes over
  const splitX = interpolate(frame, [28, 92], [W * 0.96, -24], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.inOut(Easing.cubic)
  });

  const isLocked = frame >= 88;
  const badges = [
    { icon: Activity, label: 'Intel PresentMon' },
    { icon: Gauge, label: '60s Benchmark' },
    { icon: Thermometer, label: 'Thermal Guard' },
    { icon: Shield, label: 'NVIDIA Watt Cap' }
  ];

  return (
    <BackgroundStage
      accentColor={isLocked ? COLORS.active : COLORS.accent}
      glowX={64}
      glowY={50}
      glowOpacity={0.2}
    >
      <AbsoluteFill
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          padding: '72px 96px',
          gap: 64
        }}
      >
        {/* Left Callout */}
        <div
          style={{
            flex: '0 0 38%',
            transform: `translateY(${interpolate(leftSpring, [0, 1], [28, 0])}px)`,
            opacity: interpolate(frame, [0, 18], [0, 1], { extrapolateRight: 'clamp' })
          }}
        >
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 10,
              fontFamily: FONTS.mono,
              fontSize: 14,
              letterSpacing: '0.16em',
              color: COLORS.accent,
              padding: '7px 16px',
              borderRadius: 999,
              backgroundColor: COLORS.accentSoft,
              border: `1px solid ${COLORS.accentBorder}`,
              marginBottom: 28
            }}
          >
            <Activity size={16} />
            CLICK-THROUGH HUD · CTRL+SHIFT+O
          </div>

          <h1
            style={{
              margin: 0,
              fontFamily: FONTS.display,
              fontSize: 60,
              fontWeight: 700,
              lineHeight: 1.06,
              letterSpacing: '-0.02em'
            }}
          >
            Smooth Frame Pacing.
            <br />
            <span style={{ color: isLocked ? COLORS.active : COLORS.accent }}>
              Real Telemetry.
            </span>
          </h1>

          <p
            style={{
              marginTop: 26,
              marginBottom: 38,
              fontSize: 23,
              lineHeight: 1.5,
              color: COLORS.textSecondary
            }}
          >
            Live frametime graph, 1% / 0.1% lows, stutter markers, GPU wattage, and ping — pinned
            cleanly over any fullscreen game.
          </p>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
            {badges.map((b, i) => {
              const Icon = b.icon;
              const o = interpolate(frame, [16 + i * 6, 30 + i * 6], [0, 1], {
                extrapolateLeft: 'clamp',
                extrapolateRight: 'clamp'
              });
              return (
                <div
                  key={b.label}
                  style={{
                    opacity: o,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                    padding: '13px 16px',
                    borderRadius: 12,
                    backgroundColor: 'rgba(19, 19, 23, 0.9)',
                    border: `1px solid ${COLORS.borderHairline}`,
                    fontSize: 16,
                    fontWeight: 600
                  }}
                >
                  <Icon size={19} color={isLocked ? COLORS.active : COLORS.accent} />
                  {b.label}
                </div>
              );
            })}
          </div>
        </div>

        {/* Right Hero Overlay HUD */}
        <div
          style={{
            flex: 1,
            transform: `translateY(${interpolate(hudSpring, [0, 1], [34, 0])}px) scale(${interpolate(
              hudSpring,
              [0, 1],
              [0.95, 1]
            )})`,
            opacity: interpolate(frame, [6, 24], [0, 1], { extrapolateRight: 'clamp' })
          }}
        >
          <div
            style={{
              ...cardStyle,
              padding: 34,
              backgroundColor: 'rgba(13, 13, 16, 0.92)',
              borderColor: isLocked ? COLORS.activeBorder : COLORS.accentBorder,
              boxShadow: isLocked
                ? '0 0 80px rgba(34, 197, 94, 0.16), 0 32px 90px rgba(0, 0, 0, 0.7)'
                : '0 0 80px rgba(56, 189, 248, 0.16), 0 32px 90px rgba(0, 0, 0, 0.7)',
              position: 'relative',
              overflow: 'hidden'
            }}
          >
            {/* Subtle top highlight line */}
            <div
              style={{
                position: 'absolute',
                top: 0,
                left: 0,
                right: 0,
                height: 2,
                background: isLocked
                  ? 'linear-gradient(90deg, transparent, #22c55e, transparent)'
                  : 'linear-gradient(90deg, transparent, #38bdf8, transparent)'
              }}
            />

            {/* Header strip */}
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: 26
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <div
                  style={{
                    width: 10,
                    height: 10,
                    borderRadius: '50%',
                    backgroundColor: isLocked ? COLORS.active : COLORS.warn,
                    boxShadow: `0 0 12px ${isLocked ? COLORS.active : COLORS.warn}`
                  }}
                />
                <span
                  style={{
                    fontFamily: FONTS.mono,
                    fontSize: 14,
                    letterSpacing: '0.14em',
                    color: COLORS.textSecondary
                  }}
                >
                  OVERLAY HUD · PRESENTMON LIVE
                </span>
              </div>

              <span
                style={{
                  fontFamily: FONTS.mono,
                  fontSize: 13,
                  fontWeight: 600,
                  padding: '6px 14px',
                  borderRadius: 999,
                  color: isLocked ? COLORS.active : COLORS.warn,
                  backgroundColor: isLocked ? COLORS.activeSoft : COLORS.warnSoft,
                  border: `1px solid ${isLocked ? COLORS.activeBorder : 'rgba(245,158,11,0.34)'}`
                }}
              >
                {isLocked ? 'LOCKED · 144 HZ' : 'STABILIZING…'}
              </span>
            </div>

            {/* Primary FPS KPI row */}
            <div
              style={{
                display: 'flex',
                alignItems: 'flex-end',
                justifyContent: 'space-between',
                marginBottom: 28
              }}
            >
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 14 }}>
                <span
                  style={{
                    fontFamily: FONTS.display,
                    fontSize: 112,
                    fontWeight: 700,
                    lineHeight: 0.9,
                    color: isLocked ? COLORS.active : COLORS.textPrimary,
                    fontVariantNumeric: 'tabular-nums',
                    textShadow: isLocked ? '0 0 36px rgba(34,197,94,0.35)' : 'none'
                  }}
                >
                  {displayFps}
                </span>
                <span
                  style={{
                    fontFamily: FONTS.mono,
                    fontSize: 28,
                    fontWeight: 600,
                    color: COLORS.textMuted
                  }}
                >
                  FPS
                </span>
              </div>

              <div style={{ display: 'flex', gap: 22 }}>
                {[
                  { label: '1% LOW', val: `${low1}`, color: isLocked ? COLORS.accent : COLORS.warn },
                  {
                    label: '0.1% LOW',
                    val: `${low01}`,
                    color: isLocked ? COLORS.accent : COLORS.danger
                  },
                  {
                    label: 'FRAMETIME',
                    val: `${frametimeMs.toFixed(1)} ms`,
                    color: COLORS.textPrimary
                  }
                ].map((m) => (
                  <div
                    key={m.label}
                    style={{
                      padding: '12px 18px',
                      borderRadius: 12,
                      backgroundColor: COLORS.elevated,
                      border: `1px solid ${COLORS.borderHairline}`,
                      minWidth: 120
                    }}
                  >
                    <div
                      style={{
                        fontFamily: FONTS.mono,
                        fontSize: 11,
                        letterSpacing: '0.1em',
                        color: COLORS.textMuted
                      }}
                    >
                      {m.label}
                    </div>
                    <div
                      style={{
                        fontFamily: FONTS.mono,
                        fontSize: 26,
                        fontWeight: 600,
                        marginTop: 4,
                        color: m.color,
                        fontVariantNumeric: 'tabular-nums'
                      }}
                    >
                      {m.val}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Live Frametime / FPS Graph */}
            <div
              style={{
                borderRadius: 14,
                backgroundColor: COLORS.canvas,
                border: `1px solid ${COLORS.borderHairline}`,
                padding: '18px 20px',
                position: 'relative',
                overflow: 'hidden'
              }}
            >
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  fontFamily: FONTS.mono,
                  fontSize: 12,
                  color: COLORS.textMuted,
                  marginBottom: 8
                }}
              >
                <span>FRAME PACING TIMELINE (144 TARGET)</span>
                <span style={{ color: isLocked ? COLORS.active : COLORS.warn }}>
                  {isLocked ? '0 STUTTERS' : 'STUTTERS DETECTED'}
                </span>
              </div>

              <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 190 }}>
                <defs>
                  <linearGradient id="fpsArea" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={isLocked ? '#22c55e' : '#38bdf8'} stopOpacity="0.32" />
                    <stop offset="100%" stopColor={isLocked ? '#22c55e' : '#38bdf8'} stopOpacity="0" />
                  </linearGradient>
                </defs>

                {/* Reference target line 144 FPS */}
                <line
                  x1={0}
                  y1={36}
                  x2={W}
                  y2={36}
                  stroke="rgba(34,197,94,0.35)"
                  strokeWidth={1.5}
                  strokeDasharray="6 6"
                />
                <text x={8} y={28} fill="rgba(34,197,94,0.75)" fontSize={12} fontFamily={FONTS.mono}>
                  144 FPS
                </text>

                <line
                  x1={0}
                  y1={115}
                  x2={W}
                  y2={115}
                  stroke="rgba(255,255,255,0.06)"
                  strokeWidth={1}
                />

                {/* Area & crisp sparkline */}
                <path d={areaPath} fill="url(#fpsArea)" />
                <path
                  d={linePath}
                  fill="none"
                  stroke={isLocked ? COLORS.active : COLORS.accent}
                  strokeWidth={3.5}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />

                {/* Stutter markers on choppy spikes */}
                {points.map(
                  (p, i) =>
                    p.spike && (
                      <circle key={i} cx={p.x} cy={p.y} r={5} fill={COLORS.danger} opacity={0.9} />
                    )
                )}

                {/* Sweeping optimization boundary */}
                {splitX > 0 && splitX < W && (
                  <g>
                    <line
                      x1={splitX}
                      y1={0}
                      x2={splitX}
                      y2={H}
                      stroke={COLORS.active}
                      strokeWidth={2}
                      strokeDasharray="4 4"
                    />
                    <rect
                      x={splitX + 6}
                      y={6}
                      width={98}
                      height={22}
                      rx={6}
                      fill={COLORS.active}
                    />
                    <text
                      x={splitX + 55}
                      y={21}
                      textAnchor="middle"
                      fill="#052e16"
                      fontSize={11}
                      fontWeight={700}
                      fontFamily={FONTS.mono}
                    >
                      OPTIMIZED
                    </text>
                  </g>
                )}
              </svg>
            </div>

            {/* Bottom telemetry strip */}
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                marginTop: 22,
                paddingTop: 18,
                borderTop: `1px solid ${COLORS.borderHairline}`,
                fontFamily: FONTS.mono,
                fontSize: 16
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <Cpu size={18} color={COLORS.accent} />
                <span style={{ color: COLORS.textSecondary }}>CPU</span>
                <span style={{ color: COLORS.textPrimary, fontWeight: 600 }}>36% · 61°C</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <Thermometer size={18} color={COLORS.active} />
                <span style={{ color: COLORS.textSecondary }}>GPU</span>
                <span style={{ color: COLORS.textPrimary, fontWeight: 600 }}>
                  97% · 66°C · 115W
                </span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <Wifi size={18} color={COLORS.accent} />
                <span style={{ color: COLORS.textSecondary }}>PING</span>
                <span style={{ color: COLORS.active, fontWeight: 600 }}>14 ms</span>
              </div>
            </div>
          </div>
        </div>
      </AbsoluteFill>
    </BackgroundStage>
  );
};
