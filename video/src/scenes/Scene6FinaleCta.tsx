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
import { ArrowRight, Github } from 'lucide-react';
import { BackgroundStage, COLORS, FONTS } from '../theme';

export const Scene6FinaleCta: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const iconSpring = spring({ frame: frame - 4, fps, config: { damping: 14, stiffness: 135 } });
  const textSpring = spring({ frame: frame - 14, fps, config: { damping: 16, stiffness: 120 } });
  const ctaSpring = spring({ frame: frame - 28, fps, config: { damping: 16, stiffness: 125 } });

  const floatY = Math.sin(frame * 0.08) * 6;
  const sheenX = interpolate(frame, [40, 82], [-100, 220], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.inOut(Easing.cubic)
  });

  // Graceful end fade (very subtle, keeps end card visible until 29.6s)
  const endFade = interpolate(frame, [120, 137], [1, 0.25], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp'
  });

  return (
    <BackgroundStage accentColor={COLORS.accent} glowX={50} glowY={46} glowOpacity={0.28}>
      <AbsoluteFill
        style={{
          alignItems: 'center',
          justifyContent: 'center',
          opacity: endFade
        }}
      >
        {/* Subtle concentric orbital rings */}
        <svg
          width={1920}
          height={1080}
          style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}
        >
          {[280, 440, 620].map((r, i) => (
            <circle
              key={r}
              cx={960}
              cy={500}
              r={r}
              fill="none"
              stroke={i === 0 ? COLORS.accent : 'rgba(255,255,255,0.06)'}
              strokeWidth={i === 0 ? 1.5 : 1}
              opacity={i === 0 ? 0.25 : 0.7}
              strokeDasharray={i === 1 ? '8 14' : undefined}
            />
          ))}
        </svg>

        {/* Icon */}
        <div
          style={{
            width: 132,
            height: 132,
            borderRadius: 32,
            overflow: 'hidden',
            border: `1.5px solid ${COLORS.accentBorder}`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            transform: `translateY(${floatY}px) scale(${interpolate(iconSpring, [0, 1], [0.6, 1])})`,
            opacity: interpolate(frame, [0, 16], [0, 1], { extrapolateRight: 'clamp' }),
            boxShadow:
              '0 0 70px rgba(56, 189, 248, 0.36), 0 24px 60px rgba(0,0,0,0.65)',
            marginBottom: 34
          }}
        >
          <Img
            src={staticFile('icon.png')}
            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
          />
        </div>

        {/* Wordmark */}
        <div
          style={{
            transform: `translateY(${interpolate(textSpring, [0, 1], [24, 0])}px)`,
            opacity: interpolate(frame, [10, 26], [0, 1], { extrapolateRight: 'clamp' }),
            textAlign: 'center'
          }}
        >
          <div
            style={{
              fontFamily: FONTS.display,
              fontSize: 84,
              fontWeight: 700,
              letterSpacing: '0.06em',
              lineHeight: 1.0,
              color: COLORS.textPrimary
            }}
          >
            GAMEMODE{' '}
            <span style={{ color: COLORS.accent }}>OPTIMIZER</span>
          </div>

          <div
            style={{
              marginTop: 24,
              fontSize: 34,
              fontWeight: 500,
              color: COLORS.textSecondary,
              letterSpacing: '-0.02em'
            }}
          >
            One Click to <span style={{ color: COLORS.textPrimary, fontWeight: 700 }}>Peak Performance.</span>
          </div>

          {/* Spec row */}
          <div
            style={{
              marginTop: 32,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 20,
              fontFamily: FONTS.mono,
              fontSize: 16,
              color: COLORS.textMuted
            }}
          >
            <span style={{ color: COLORS.textSecondary }}>Windows 10/11</span>
            <span>·</span>
            <span style={{ color: COLORS.active }}>Open Source (MIT)</span>
            <span>·</span>
            <span style={{ color: COLORS.textSecondary }}>Zero Native Addons</span>
          </div>
        </div>

        {/* Glowing CTA pill */}
        <div
          style={{
            marginTop: 48,
            transform: `scale(${interpolate(ctaSpring, [0, 1], [0.85, 1])})`,
            opacity: interpolate(frame, [26, 42], [0, 1], { extrapolateRight: 'clamp' }),
            position: 'relative',
            overflow: 'hidden',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 16,
            padding: '20px 38px',
            borderRadius: 999,
            backgroundColor: COLORS.accent,
            color: COLORS.accentFg,
            fontFamily: FONTS.mono,
            fontSize: 22,
            fontWeight: 600,
            boxShadow: '0 0 56px rgba(56, 189, 248, 0.45), 0 18px 44px rgba(0, 0, 0, 0.5)'
          }}
        >
          {/* Sheen sweep */}
          <div
            style={{
              position: 'absolute',
              top: -20,
              bottom: -20,
              left: `${sheenX}%`,
              width: 80,
              transform: 'rotate(20deg)',
              background:
                'linear-gradient(90deg, transparent, rgba(255,255,255,0.55), transparent)',
              pointerEvents: 'none'
            }}
          />
          <Github size={26} color={COLORS.accentFg} />
          <span>github.com/EdroVolt/game-mode-optimizer</span>
          <ArrowRight size={24} color={COLORS.accentFg} />
        </div>
      </AbsoluteFill>
    </BackgroundStage>
  );
};
