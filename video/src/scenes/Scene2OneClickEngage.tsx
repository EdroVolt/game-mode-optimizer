import React from 'react';
import { AbsoluteFill, Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { Cpu, Layers, Pause, Power, ShieldCheck, Timer, Zap } from 'lucide-react';
import { BackgroundStage, cardStyle, COLORS, FONTS } from '../theme';

const APPS = [
  { name: 'Chrome', detail: '14 tabs preserved', beforeCpu: '18%', ram: '2.6 GB' },
  { name: 'OneDrive', detail: 'Sync frozen safely', beforeCpu: '9%', ram: '0.9 GB' },
  { name: 'Teams', detail: 'Calls & chat paused', beforeCpu: '12%', ram: '1.3 GB' },
  { name: 'Spotify', detail: 'Queue state kept', beforeCpu: '5%', ram: '0.6 GB' }
];

export const Scene2OneClickEngage: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  // Engage triggers at local frame 55 (global 169 = 5.63s)
  const engaged = frame >= 55;
  const engageProgress = interpolate(frame, [55, 92], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.out(Easing.cubic)
  });

  // Left side entrance
  const leftSpring = spring({ frame, fps, config: { damping: 18, stiffness: 120 } });
  const leftY = interpolate(leftSpring, [0, 1], [30, 0]);
  const leftOpacity = interpolate(frame, [0, 18], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp'
  });

  // Dashboard card entrance
  const cardSpring = spring({ frame: frame - 8, fps, config: { damping: 18, stiffness: 110 } });
  const cardX = interpolate(cardSpring, [0, 1], [60, 0]);
  const cardOpacity = interpolate(frame, [8, 26], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp'
  });

  // Button press animation around frame 52-58
  const btnScale = interpolate(frame, [50, 54, 59], [1, 0.94, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp'
  });
  const rippleProgress = interpolate(frame, [54, 82], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.out(Easing.cubic)
  });

  // Telemetry interpolation
  const cpuPct = Math.round(interpolate(engageProgress, [0, 1], [78, 34]));
  const ramGb = interpolate(engageProgress, [0, 1], [13.8, 8.4]);
  const freedGb = interpolate(engageProgress, [0, 1], [0, 5.4]);

  const cpuColor = engaged ? COLORS.active : COLORS.warn;
  const activeAccent = engaged ? COLORS.active : COLORS.accent;

  const pills = [
    { icon: ShieldCheck, label: 'Snapshot-First Safety' },
    { icon: Pause, label: '0% CPU App Suspend' },
    { icon: Timer, label: '0.5 ms Timer Lock' }
  ];

  return (
    <BackgroundStage
      accentColor={engaged ? COLORS.active : COLORS.accent}
      glowX={68}
      glowY={48}
      glowOpacity={engaged ? 0.22 : 0.16}
    >
      <AbsoluteFill
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '72px 96px',
          gap: 72
        }}
      >
        {/* Left column — Narrative */}
        <div
          style={{
            flex: '0 0 43%',
            transform: `translateY(${leftY}px)`,
            opacity: leftOpacity
          }}
        >
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 10,
              fontFamily: FONTS.mono,
              fontSize: 15,
              letterSpacing: '0.18em',
              color: activeAccent,
              padding: '7px 16px',
              borderRadius: 999,
              backgroundColor: engaged ? COLORS.activeSoft : COLORS.accentSoft,
              border: `1px solid ${engaged ? COLORS.activeBorder : COLORS.accentBorder}`,
              marginBottom: 28
            }}
          >
            <Zap size={16} />
            REVERSIBLE SESSION ENGINE
          </div>

          <h1
            style={{
              margin: 0,
              fontFamily: FONTS.display,
              fontSize: 74,
              fontWeight: 700,
              lineHeight: 1.03,
              letterSpacing: '-0.02em',
              color: COLORS.textPrimary
            }}
          >
            Freeze the Bloat.
            <br />
            <span style={{ color: activeAccent }}>Keep Your State.</span>
          </h1>

          <p
            style={{
              marginTop: 28,
              marginBottom: 38,
              fontSize: 24,
              lineHeight: 1.5,
              color: COLORS.textSecondary,
              maxWidth: 560
            }}
          >
            Suspends background apps at 0% CPU via{' '}
            <span style={{ fontFamily: FONTS.mono, color: COLORS.textPrimary, fontSize: 21 }}>
              NtSuspendProcess
            </span>{' '}
            without closing your tabs. Restores every setting on exit.
          </p>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 14, maxWidth: 420 }}>
            {pills.map((pill, i) => {
              const Icon = pill.icon;
              const pOpacity = interpolate(frame, [20 + i * 7, 34 + i * 7], [0, 1], {
                extrapolateLeft: 'clamp',
                extrapolateRight: 'clamp'
              });
              const pX = interpolate(frame, [20 + i * 7, 36 + i * 7], [-18, 0], {
                extrapolateLeft: 'clamp',
                extrapolateRight: 'clamp',
                easing: Easing.out(Easing.cubic)
              });
              return (
                <div
                  key={pill.label}
                  style={{
                    opacity: pOpacity,
                    transform: `translateX(${pX}px)`,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 14,
                    padding: '14px 20px',
                    borderRadius: 12,
                    backgroundColor: 'rgba(19, 19, 23, 0.85)',
                    border: `1px solid ${engaged ? COLORS.activeBorder : COLORS.borderHairline}`,
                    fontSize: 20,
                    fontWeight: 600,
                    color: COLORS.textPrimary
                  }}
                >
                  <Icon size={22} color={activeAccent} />
                  {pill.label}
                </div>
              );
            })}
          </div>
        </div>

        {/* Right column — Precision Instrument Dashboard Card */}
        <div
          style={{
            ...cardStyle,
            flex: 1,
            padding: 36,
            transform: `translateX(${cardX}px)`,
            opacity: cardOpacity,
            borderColor: engaged ? COLORS.activeBorder : COLORS.borderStrong,
            position: 'relative',
            overflow: 'hidden'
          }}
        >
          {/* Card top bar */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              paddingBottom: 24,
              borderBottom: `1px solid ${COLORS.borderHairline}`
            }}
          >
            <div>
              <div style={{ fontSize: 13, fontFamily: FONTS.mono, color: COLORS.textMuted }}>
                DESKTOP WORKSPACE
              </div>
              <div
                style={{
                  fontFamily: FONTS.display,
                  fontSize: 28,
                  fontWeight: 700,
                  marginTop: 2
                }}
              >
                Session Control
              </div>
            </div>

            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                padding: '9px 18px',
                borderRadius: 999,
                fontFamily: FONTS.mono,
                fontSize: 14,
                fontWeight: 600,
                letterSpacing: '0.08em',
                backgroundColor: engaged ? COLORS.activeSoft : COLORS.elevated,
                color: engaged ? COLORS.active : COLORS.textSecondary,
                border: `1px solid ${engaged ? COLORS.activeBorder : COLORS.borderHairline}`
              }}
            >
              <div
                style={{
                  width: 9,
                  height: 9,
                  borderRadius: '50%',
                  backgroundColor: engaged ? COLORS.active : COLORS.textMuted,
                  boxShadow: engaged ? '0 0 12px #22c55e' : 'none'
                }}
              />
              {engaged ? 'GAMING MODE ACTIVE' : 'IDLE · READY'}
            </div>
          </div>

          {/* Engage Button */}
          <div style={{ marginTop: 24, position: 'relative' }}>
            {rippleProgress > 0 && rippleProgress < 1 && (
              <div
                style={{
                  position: 'absolute',
                  inset: -12 * rippleProgress,
                  borderRadius: 16,
                  border: `2px solid ${COLORS.active}`,
                  opacity: 1 - rippleProgress,
                  pointerEvents: 'none'
                }}
              />
            )}
            <div
              style={{
                transform: `scale(${btnScale})`,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 14,
                padding: '18px 28px',
                borderRadius: 14,
                backgroundColor: engaged ? COLORS.active : COLORS.accent,
                color: '#052e16',
                fontFamily: FONTS.display,
                fontSize: 22,
                fontWeight: 700,
                letterSpacing: '0.04em',
                boxShadow: engaged
                  ? '0 10px 36px rgba(34, 197, 94, 0.35)'
                  : '0 10px 36px rgba(56, 189, 248, 0.28)'
              }}
            >
              <Power size={24} color={engaged ? '#052e16' : '#09090b'} />
              <span style={{ color: engaged ? '#052e16' : '#09090b' }}>
                {engaged ? 'GAMING MODE ENGAGED' : 'ENGAGE GAMING MODE'}
              </span>
              <span
                style={{
                  marginLeft: 'auto',
                  fontFamily: FONTS.mono,
                  fontSize: 13,
                  opacity: 0.72,
                  color: '#09090b'
                }}
              >
                CTRL+SHIFT+G
              </span>
            </div>
          </div>

          {/* Live CPU / RAM metrics */}
          <div style={{ display: 'flex', gap: 20, marginTop: 24 }}>
            <div
              style={{
                flex: 1,
                padding: 20,
                borderRadius: 14,
                backgroundColor: COLORS.elevated,
                border: `1px solid ${COLORS.borderHairline}`
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    fontSize: 14,
                    color: COLORS.textSecondary,
                    fontWeight: 600
                  }}
                >
                  <Cpu size={16} /> CPU LOAD
                </span>
                <span
                  style={{
                    fontFamily: FONTS.mono,
                    fontSize: 28,
                    fontWeight: 600,
                    color: cpuColor,
                    fontVariantNumeric: 'tabular-nums'
                  }}
                >
                  {cpuPct}%
                </span>
              </div>
              <div
                style={{
                  marginTop: 14,
                  height: 8,
                  borderRadius: 99,
                  backgroundColor: COLORS.canvas,
                  overflow: 'hidden'
                }}
              >
                <div
                  style={{
                    height: '100%',
                    width: `${cpuPct}%`,
                    borderRadius: 99,
                    backgroundColor: cpuColor
                  }}
                />
              </div>
            </div>

            <div
              style={{
                flex: 1,
                padding: 20,
                borderRadius: 14,
                backgroundColor: COLORS.elevated,
                border: `1px solid ${COLORS.borderHairline}`
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    fontSize: 14,
                    color: COLORS.textSecondary,
                    fontWeight: 600
                  }}
                >
                  <Layers size={16} /> RAM USED
                </span>
                <span
                  style={{
                    fontFamily: FONTS.mono,
                    fontSize: 28,
                    fontWeight: 600,
                    color: engaged ? COLORS.accent : COLORS.textPrimary,
                    fontVariantNumeric: 'tabular-nums'
                  }}
                >
                  {ramGb.toFixed(1)} GB
                </span>
              </div>
              <div
                style={{
                  marginTop: 14,
                  height: 8,
                  borderRadius: 99,
                  backgroundColor: COLORS.canvas,
                  overflow: 'hidden'
                }}
              >
                <div
                  style={{
                    height: '100%',
                    width: `${(ramGb / 16) * 100}%`,
                    borderRadius: 99,
                    backgroundColor: engaged ? COLORS.accent : COLORS.warn
                  }}
                />
              </div>
            </div>
          </div>

          {/* Background apps suspend list */}
          <div style={{ marginTop: 24, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                fontFamily: FONTS.mono,
                fontSize: 12,
                letterSpacing: '0.12em',
                color: COLORS.textMuted,
                padding: '0 4px'
              }}
            >
              <span>BACKGROUND APPS</span>
              {freedGb > 0.5 && (
                <span style={{ color: COLORS.active }}>
                  +{freedGb.toFixed(1)} GB RAM FREED
                </span>
              )}
            </div>

            {APPS.map((app, idx) => {
              const flipFrame = 62 + idx * 6;
              const isSuspended = frame >= flipFrame;
              return (
                <div
                  key={app.name}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '13px 18px',
                    borderRadius: 12,
                    backgroundColor: isSuspended
                      ? 'rgba(34, 197, 94, 0.06)'
                      : COLORS.elevated,
                    border: `1px solid ${
                      isSuspended ? COLORS.activeBorder : COLORS.borderHairline
                    }`
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                    <div
                      style={{
                        width: 10,
                        height: 10,
                        borderRadius: '50%',
                        backgroundColor: isSuspended ? COLORS.active : COLORS.warn
                      }}
                    />
                    <span style={{ fontSize: 18, fontWeight: 600 }}>{app.name}</span>
                    <span style={{ fontSize: 14, color: COLORS.textMuted }}>
                      {isSuspended ? app.detail : `${app.ram} working set`}
                    </span>
                  </div>

                  <span
                    style={{
                      fontFamily: FONTS.mono,
                      fontSize: 13,
                      fontWeight: 600,
                      padding: '5px 12px',
                      borderRadius: 8,
                      color: isSuspended ? COLORS.active : COLORS.warn,
                      backgroundColor: isSuspended ? COLORS.activeSoft : COLORS.warnSoft
                    }}
                  >
                    {isSuspended ? 'SUSPENDED · 0% CPU' : `ACTIVE · ${app.beforeCpu}`}
                  </span>
                </div>
              );
            })}
          </div>

          {/* Snapshot-first safety footer */}
          <div
            style={{
              marginTop: 20,
              paddingTop: 16,
              borderTop: `1px solid ${COLORS.borderHairline}`,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              fontFamily: FONTS.mono,
              fontSize: 13
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <ShieldCheck size={17} color={engaged ? COLORS.active : COLORS.textMuted} />
              <span style={{ color: engaged ? COLORS.active : COLORS.textMuted }}>
                session-snapshot.json
              </span>
            </div>
            <span style={{ color: engaged ? COLORS.textPrimary : COLORS.textMuted }}>
              {engaged ? 'Saved · Crash-Safe Rollback Ready' : 'Armed before every tweak'}
            </span>
          </div>
        </div>
      </AbsoluteFill>
    </BackgroundStage>
  );
};
