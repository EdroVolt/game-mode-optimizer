import React from 'react';
import { AbsoluteFill, interpolate, useCurrentFrame } from 'remotion';
import { loadFont as loadChakraPetch } from '@remotion/google-fonts/ChakraPetch';
import { loadFont as loadPlusJakartaSans } from '@remotion/google-fonts/PlusJakartaSans';
import { loadFont as loadJetBrainsMono } from '@remotion/google-fonts/JetBrainsMono';

const chakra = loadChakraPetch('normal', {
  weights: ['500', '600', '700'],
  subsets: ['latin']
});

const jakarta = loadPlusJakartaSans('normal', {
  weights: ['400', '500', '600', '700'],
  subsets: ['latin']
});

const jetbrains = loadJetBrainsMono('normal', {
  weights: ['400', '500', '600'],
  subsets: ['latin']
});

export const FONTS = {
  display: chakra.fontFamily,
  sans: jakarta.fontFamily,
  mono: jetbrains.fontFamily
} as const;

export const COLORS = {
  canvas: '#09090b',
  sidebar: '#0d0d10',
  surface: '#131317',
  elevated: '#1b1b21',
  hover: '#22222a',
  borderHairline: 'rgba(255, 255, 255, 0.075)',
  borderStrong: 'rgba(255, 255, 255, 0.14)',
  textPrimary: '#f4f4f5',
  textSecondary: '#a1a1aa',
  textMuted: '#71717a',
  active: '#22c55e',
  activeSoft: 'rgba(34, 197, 94, 0.14)',
  activeBorder: 'rgba(34, 197, 94, 0.38)',
  warn: '#f59e0b',
  warnSoft: 'rgba(245, 158, 11, 0.14)',
  danger: '#ef4444',
  dangerSoft: 'rgba(239, 68, 68, 0.14)',
  accent: '#38bdf8',
  accentSoft: 'rgba(56, 189, 248, 0.12)',
  accentBorder: 'rgba(56, 189, 248, 0.34)',
  accentFg: '#09090b'
} as const;

export const cardStyle: React.CSSProperties = {
  backgroundColor: COLORS.surface,
  border: `1px solid ${COLORS.borderHairline}`,
  borderRadius: 18,
  boxShadow: 'inset 0 1px 0 rgba(255, 255, 255, 0.05), 0 28px 80px rgba(0, 0, 0, 0.55)'
};

function pseudoRandom(seed: number): number {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

interface BackgroundStageProps {
  accentColor?: string;
  glowX?: number; // percentage 0-100
  glowY?: number; // percentage 0-100
  glowOpacity?: number;
  showGrid?: boolean;
  particleCount?: number;
  children?: React.ReactNode;
}

export const BackgroundStage: React.FC<BackgroundStageProps> = ({
  accentColor = COLORS.accent,
  glowX = 50,
  glowY = 46,
  glowOpacity = 0.2,
  showGrid = true,
  particleCount = 24,
  children
}) => {
  const frame = useCurrentFrame();

  const driftX = Math.sin(frame * 0.012) * 3.5;
  const driftY = Math.cos(frame * 0.01) * 2.5;

  const particles = Array.from({ length: particleCount }, (_, i) => {
    const baseX = pseudoRandom(i * 3.1 + 1) * 1920;
    const baseY = pseudoRandom(i * 7.3 + 2) * 1080;
    const speedY = 0.35 + pseudoRandom(i * 11.7 + 3) * 0.65;
    const size = 1.8 + pseudoRandom(i * 13.1 + 4) * 2.4;
    const isAccent = i % 3 === 0;
    const y = ((baseY - frame * speedY) % 1120 + 1120) % 1120 - 20;
    const x = baseX + Math.sin(frame * 0.02 + i) * 14;
    const twinkle = interpolate(
      Math.sin(frame * 0.06 + i * 1.9),
      [-1, 1],
      [0.12, isAccent ? 0.52 : 0.28]
    );
    return { x, y, size, isAccent, twinkle };
  });

  return (
    <AbsoluteFill
      style={{
        backgroundColor: COLORS.canvas,
        fontFamily: FONTS.sans,
        color: COLORS.textPrimary,
        overflow: 'hidden'
      }}
    >
      {/* Subtle carbon grid */}
      {showGrid && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            backgroundImage: `
              linear-gradient(to right, rgba(255, 255, 255, 0.028) 1px, transparent 1px),
              linear-gradient(to bottom, rgba(255, 255, 255, 0.028) 1px, transparent 1px)
            `,
            backgroundSize: '72px 72px',
            maskImage: 'radial-gradient(ellipse 80% 75% at 50% 50%, black 35%, transparent 100%)'
          }}
        />
      )}

      {/* Drifting radial ambient glow */}
      <div
        style={{
          position: 'absolute',
          inset: -120,
          background: `radial-gradient(circle 680px at ${glowX + driftX}% ${glowY + driftY}%, ${accentColor}, transparent 70%)`,
          opacity: glowOpacity,
          pointerEvents: 'none'
        }}
      />

      {/* Secondary faint floor glow */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background:
            'radial-gradient(ellipse 90% 45% at 50% 108%, rgba(255,255,255,0.035), transparent 70%)',
          pointerEvents: 'none'
        }}
      />

      {/* Deterministic floating particles */}
      <svg
        width={1920}
        height={1080}
        style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}
      >
        {particles.map((p, idx) => (
          <circle
            key={idx}
            cx={p.x}
            cy={p.y}
            r={p.size}
            fill={p.isAccent ? accentColor : '#f4f4f5'}
            opacity={p.twinkle}
          />
        ))}
      </svg>

      {/* Subtle corner vignette */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background:
            'radial-gradient(ellipse 82% 82% at 50% 50%, transparent 55%, rgba(0, 0, 0, 0.65) 100%)',
          pointerEvents: 'none'
        }}
      />

      {children}
    </AbsoluteFill>
  );
};
