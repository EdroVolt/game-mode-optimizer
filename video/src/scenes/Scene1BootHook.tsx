import React from 'react';
import {
  AbsoluteFill,
  Easing,
  Img,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig
} from 'remotion';
import { BackgroundStage, COLORS, FONTS } from '../theme';

const WORDMARK = 'GAMEMODE'.split('');

function pr(seed: number): number {
  const x = Math.sin(seed * 91.7 + 13.3) * 43758.5453;
  return x - Math.floor(x);
}

export const Scene1BootHook: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const cx = 960;
  const cy = 415;

  // Emblem lock spring
  const iconSpring = spring({
    frame: frame - 16,
    fps,
    config: { damping: 13, stiffness: 150, mass: 0.9 }
  });
  const iconScale = interpolate(iconSpring, [0, 1], [0.4, 1]);
  const iconOpacity = interpolate(frame, [14, 24], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp'
  });

  // Expanding shockwave ring on emblem lock (frame 22 -> 64)
  const ringProgress = interpolate(frame, [22, 66], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.out(Easing.cubic)
  });
  const ringRadius = interpolate(ringProgress, [0, 1], [54, 520]);
  const ringOpacity = interpolate(ringProgress, [0, 0.18, 1], [0, 0.72, 0]);

  // Second subtle shockwave
  const ring2Progress = interpolate(frame, [28, 76], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.out(Easing.cubic)
  });
  const ring2Radius = interpolate(ring2Progress, [0, 1], [40, 390]);
  const ring2Opacity = interpolate(ring2Progress, [0, 0.2, 1], [0, 0.35, 0]);

  // Emblem lock center flash
  const flashOpacity = interpolate(frame, [20, 25, 44], [0, 0.42, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp'
  });

  // Converging volumetric streaks
  const streaks = Array.from({ length: 48 }, (_, i) => {
    const angle = (Math.PI * 2 * i) / 48 + (pr(i * 2.1) - 0.5) * 0.18;
    const startDist = 520 + pr(i * 5.3) * 560;
    const delay = pr(i * 7.7) * 8;
    const p = interpolate(frame - delay, [0, 22], [0, 1], {
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
      easing: Easing.in(Easing.cubic)
    });
    const distHead = interpolate(p, [0, 1], [startDist, 28]);
    const distTail = distHead + interpolate(p, [0, 0.6, 1], [40, 130, 12]);
    const alpha = interpolate(frame - delay, [0, 5, 20, 26], [0, 0.75, 0.65, 0], {
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp'
    });
    return {
      x1: cx + Math.cos(angle) * distTail,
      y1: cy + Math.sin(angle) * distTail,
      x2: cx + Math.cos(angle) * distHead,
      y2: cy + Math.sin(angle) * distHead,
      alpha,
      isAccent: i % 2 === 0,
      width: i % 4 === 0 ? 2.6 : 1.5
    };
  });

  // Subtitle & pills
  const kickerOpacity = interpolate(frame, [8, 22], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp'
  });
  const optOpacity = interpolate(frame, [40, 56], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp'
  });
  const optY = interpolate(frame, [40, 58], [16, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.out(Easing.cubic)
  });

  const hookOpacity = interpolate(frame, [56, 74], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp'
  });
  const hookY = interpolate(frame, [56, 76], [22, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.out(Easing.cubic)
  });

  const glowIntensity = interpolate(frame, [16, 26, 56, 120], [0.1, 0.36, 0.22, 0.2], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp'
  });

  return (
    <BackgroundStage accentColor={COLORS.accent} glowX={50} glowY={40} glowOpacity={glowIntensity}>
      {/* Converging particles & shockwave rings */}
      <svg width={1920} height={1080} style={{ position: 'absolute', inset: 0 }}>
        {streaks.map((s, i) => (
          <line
            key={i}
            x1={s.x1}
            y1={s.y1}
            x2={s.x2}
            y2={s.y2}
            stroke={s.isAccent ? COLORS.accent : '#f4f4f5'}
            strokeWidth={s.width}
            strokeLinecap="round"
            opacity={s.alpha}
          />
        ))}
        {ringOpacity > 0.01 && (
          <circle
            cx={cx}
            cy={cy}
            r={ringRadius}
            fill="none"
            stroke={COLORS.accent}
            strokeWidth={2.5}
            opacity={ringOpacity}
          />
        )}
        {ring2Opacity > 0.01 && (
          <circle
            cx={cx}
            cy={cy}
            r={ring2Radius}
            fill="none"
            stroke="#f4f4f5"
            strokeWidth={1.2}
            opacity={ring2Opacity}
          />
        )}
      </svg>

      {/* Center flash */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background:
            'radial-gradient(circle 420px at 50% 38.5%, rgba(56, 189, 248, 0.85), transparent 72%)',
          opacity: flashOpacity,
          pointerEvents: 'none'
        }}
      />

      <AbsoluteFill
        style={{
          alignItems: 'center',
          justifyContent: 'center',
          paddingTop: 10
        }}
      >
        {/* Top platform kicker */}
        <div
          style={{
            opacity: kickerOpacity,
            fontFamily: FONTS.mono,
            fontSize: 16,
            letterSpacing: '0.26em',
            color: COLORS.textSecondary,
            padding: '8px 20px',
            borderRadius: 999,
            border: `1px solid ${COLORS.borderHairline}`,
            backgroundColor: 'rgba(19, 19, 23, 0.72)',
            marginBottom: 42
          }}
        >
          WINDOWS 10 / 11 · X64
        </div>

        {/* App icon squircle */}
        <div
          style={{
            width: 140,
            height: 140,
            borderRadius: 34,
            overflow: 'hidden',
            border: `1.5px solid ${COLORS.accentBorder}`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            transform: `scale(${iconScale})`,
            opacity: iconOpacity,
            boxShadow:
              '0 0 64px rgba(56, 189, 248, 0.36), 0 24px 60px rgba(0, 0, 0, 0.65)',
            marginBottom: 38
          }}
        >
          <Img
            src={staticFile('icon.png')}
            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
          />
        </div>

        {/* Staggered GAMEMODE wordmark */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            fontFamily: FONTS.display,
            fontSize: 112,
            fontWeight: 700,
            lineHeight: 0.95,
            letterSpacing: '0.06em',
            color: COLORS.textPrimary
          }}
        >
          {WORDMARK.map((ch, idx) => {
            const charSpring = spring({
              frame: frame - (24 + idx * 2.2),
              fps,
              config: { damping: 16, stiffness: 180 }
            });
            const y = interpolate(charSpring, [0, 1], [34, 0]);
            const o = interpolate(frame - (24 + idx * 2.2), [0, 8], [0, 1], {
              extrapolateLeft: 'clamp',
              extrapolateRight: 'clamp'
            });
            return (
              <span
                key={idx}
                style={{
                  display: 'inline-block',
                  transform: `translateY(${y}px)`,
                  opacity: o,
                  textShadow: '0 8px 36px rgba(56, 189, 248, 0.2)'
                }}
              >
                {ch}
              </span>
            );
          })}
        </div>

        {/* OPTIMIZER v8 row */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 18,
            marginTop: 18,
            opacity: optOpacity,
            transform: `translateY(${optY}px)`
          }}
        >
          <span
            style={{
              fontFamily: FONTS.display,
              fontSize: 34,
              fontWeight: 600,
              letterSpacing: '0.38em',
              color: COLORS.accent
            }}
          >
            OPTIMIZER
          </span>
          <span
            style={{
              fontFamily: FONTS.mono,
              fontSize: 18,
              fontWeight: 600,
              color: COLORS.accentFg,
              backgroundColor: COLORS.accent,
              padding: '5px 14px',
              borderRadius: 999,
              letterSpacing: '0.06em'
            }}
          >
            v8
          </span>
        </div>

        {/* Hook subtitle */}
        <div
          style={{
            marginTop: 48,
            opacity: hookOpacity,
            transform: `translateY(${hookY}px)`,
            fontFamily: FONTS.sans,
            fontSize: 36,
            fontWeight: 500,
            color: COLORS.textSecondary,
            letterSpacing: '-0.02em'
          }}
        >
          Peak FPS in <span style={{ color: COLORS.textPrimary, fontWeight: 700 }}>One Click.</span>{' '}
          Zero Leftovers.
        </div>
      </AbsoluteFill>
    </BackgroundStage>
  );
};
