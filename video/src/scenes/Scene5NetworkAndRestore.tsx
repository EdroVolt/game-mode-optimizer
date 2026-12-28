import React from 'react';
import { AbsoluteFill, Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { CheckCircle2, RotateCcw, ShieldCheck, Wifi } from 'lucide-react';
import { BackgroundStage, cardStyle, COLORS, FONTS } from '../theme';

const PROBES = [14, 15, 13, 14, 16, 13, 14, 15, 12, 14, 15, 14, 13, 14, 16, 14, 13, 14, 15, 14];

const RESTORE_STEPS = [
  { title: 'Power Plan Restored', detail: 'Balanced · CPU Boost Auto', frameAt: 54 },
  { title: 'Background Apps Resumed', detail: '4 processes thawed safely', frameAt: 68 },
  { title: 'Services & QoS Cleaned', detail: 'DSCP 46 NetQoS rules removed', frameAt: 81 },
  { title: 'Crash-Safe Snapshot Verified', detail: 'session-snapshot.json clean', frameAt: 95 }
];

export const Scene5NetworkAndRestore: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const headerSpring = spring({ frame, fps, config: { damping: 18, stiffness: 120 } });
  const leftCard = spring({ frame: frame - 8, fps, config: { damping: 18, stiffness: 115 } });
  const rightCard = spring({ frame: frame - 14, fps, config: { damping: 18, stiffness: 115 } });

  const restorePct = Math.round(
    interpolate(frame, [46, 102], [0, 100], {
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
      easing: Easing.out(Easing.cubic)
    })
  );

  return (
    <BackgroundStage accentColor={COLORS.accent} glowX={32} glowY={52} glowOpacity={0.18}>
      {/* Secondary green balance glow on the right */}
      <div
        style={{
          position: 'absolute',
          inset: -100,
          background: `radial-gradient(circle 620px at 72% 54%, ${COLORS.active}, transparent 70%)`,
          opacity: 0.14,
          pointerEvents: 'none'
        }}
      />

      <AbsoluteFill
        style={{
          padding: '68px 96px',
          justifyContent: 'space-between'
        }}
      >
        {/* Top Centered Header */}
        <div
          style={{
            textAlign: 'center',
            transform: `translateY(${interpolate(headerSpring, [0, 1], [24, 0])}px)`,
            opacity: interpolate(frame, [0, 16], [0, 1], { extrapolateRight: 'clamp' })
          }}
        >
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 10,
              fontFamily: FONTS.mono,
              fontSize: 15,
              letterSpacing: '0.2em',
              color: COLORS.accent,
              padding: '7px 18px',
              borderRadius: 999,
              backgroundColor: COLORS.accentSoft,
              border: `1px solid ${COLORS.accentBorder}`,
              marginBottom: 20
            }}
          >
            ZERO LAG · ZERO LEFTOVERS
          </div>
          <h1
            style={{
              margin: 0,
              fontFamily: FONTS.display,
              fontSize: 74,
              fontWeight: 700,
              letterSpacing: '-0.02em',
              lineHeight: 1.04
            }}
          >
            Lower Ping.{' '}
            <span style={{ color: COLORS.active }}>Zero Permanent Changes.</span>
          </h1>
        </div>

        {/* Two Side-by-Side Precision Cards */}
        <div style={{ display: 'flex', gap: 40, flex: 1, marginTop: 48, alignItems: 'stretch' }}>
          {/* Left: Network QoS Companion */}
          <div
            style={{
              ...cardStyle,
              flex: 1,
              padding: 38,
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              borderColor: COLORS.accentBorder,
              transform: `translateY(${interpolate(leftCard, [0, 1], [34, 0])}px)`,
              opacity: interpolate(frame, [6, 22], [0, 1], { extrapolateRight: 'clamp' })
            }}
          >
            <div>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  paddingBottom: 22,
                  borderBottom: `1px solid ${COLORS.borderHairline}`
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                  <div
                    style={{
                      width: 48,
                      height: 48,
                      borderRadius: 12,
                      backgroundColor: COLORS.accentSoft,
                      border: `1px solid ${COLORS.accentBorder}`,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center'
                    }}
                  >
                    <Wifi size={26} color={COLORS.accent} />
                  </div>
                  <div>
                    <div style={{ fontFamily: FONTS.mono, fontSize: 12, color: COLORS.textMuted }}>
                      NETWORK COMPANION
                    </div>
                    <div style={{ fontFamily: FONTS.display, fontSize: 28, fontWeight: 700 }}>
                      20-Probe Burst Test
                    </div>
                  </div>
                </div>

                <span
                  style={{
                    fontFamily: FONTS.mono,
                    fontSize: 14,
                    fontWeight: 600,
                    padding: '6px 14px',
                    borderRadius: 999,
                    backgroundColor: COLORS.accentSoft,
                    color: COLORS.accent,
                    border: `1px solid ${COLORS.accentBorder}`
                  }}
                >
                  DSCP 46
                </span>
              </div>

              {/* Animated 20-Probe Bar Chart */}
              <div
                style={{
                  marginTop: 28,
                  padding: '28px 22px 20px',
                  borderRadius: 14,
                  backgroundColor: COLORS.canvas,
                  border: `1px solid ${COLORS.borderHairline}`,
                  position: 'relative'
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    fontFamily: FONTS.mono,
                    fontSize: 11,
                    color: COLORS.textMuted,
                    marginBottom: 14
                  }}
                >
                  <span>LATENCY (MS)</span>
                  <span style={{ color: COLORS.active }}>14 MS AVG · ULTRA STABLE</span>
                </div>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'flex-end',
                    justifyContent: 'space-between',
                    height: 224,
                    gap: 10,
                    position: 'relative'
                  }}
                >
                  {/* Reference 14ms target line */}
                  <div
                    style={{
                      position: 'absolute',
                      left: 0,
                      right: 0,
                      bottom: 132,
                      borderTop: '1.5px dashed rgba(34, 197, 94, 0.35)',
                      pointerEvents: 'none'
                    }}
                  />
                  {PROBES.map((ms, i) => {
                    const barGrow = spring({
                      frame: frame - (16 + i * 2.2),
                      fps,
                      config: { damping: 16, stiffness: 160 }
                    });
                    const barH = interpolate(ms, [0, 22], [22, 200]) * barGrow;
                    return (
                      <div
                        key={i}
                        style={{
                          flex: 1,
                          height: barH,
                          borderRadius: '6px 6px 3px 3px',
                          background:
                            i % 3 === 0
                              ? 'linear-gradient(180deg, #34d399 0%, #059669 100%)'
                              : 'linear-gradient(180deg, #38bdf8 0%, #0284c7 100%)',
                          boxShadow:
                            i % 3 === 0
                              ? '0 0 14px rgba(52,211,153,0.28)'
                              : '0 0 14px rgba(56,189,248,0.25)'
                        }}
                      />
                    );
                  })}
                </div>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    fontFamily: FONTS.mono,
                    fontSize: 12,
                    color: COLORS.textMuted,
                    marginTop: 14
                  }}
                >
                  <span>PROBE #1</span>
                  <span>EXPEDITED FORWARDING ACTIVE</span>
                  <span>PROBE #20</span>
                </div>
              </div>

              {/* KPI Row */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(4, 1fr)',
                  gap: 12,
                  marginTop: 24
                }}
              >
                {[
                  { label: 'AVG', val: '14 ms', color: COLORS.textPrimary },
                  { label: 'JITTER', val: '0.8 ms', color: COLORS.accent },
                  { label: 'LOSS', val: '0%', color: COLORS.active },
                  { label: 'GRADE', val: 'A+', color: COLORS.active }
                ].map((k) => (
                  <div
                    key={k.label}
                    style={{
                      padding: '14px 12px',
                      borderRadius: 12,
                      backgroundColor: COLORS.elevated,
                      border: `1px solid ${COLORS.borderHairline}`,
                      textAlign: 'center'
                    }}
                  >
                    <div style={{ fontFamily: FONTS.mono, fontSize: 11, color: COLORS.textMuted }}>
                      {k.label}
                    </div>
                    <div
                      style={{
                        fontFamily: FONTS.mono,
                        fontSize: 22,
                        fontWeight: 600,
                        color: k.color,
                        marginTop: 4
                      }}
                    >
                      {k.val}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div
              style={{
                marginTop: 20,
                paddingTop: 16,
                borderTop: `1px solid ${COLORS.borderHairline}`,
                display: 'flex',
                justifyContent: 'space-between',
                fontFamily: FONTS.mono,
                fontSize: 13,
                color: COLORS.textSecondary
              }}
            >
              <span>50% Bandwidth Guard</span>
              <span style={{ color: COLORS.accent }}>TP-Link · ASUS · Netgear</span>
            </div>
          </div>

          {/* Right: 100% Reversible Restore */}
          <div
            style={{
              ...cardStyle,
              flex: 1,
              padding: 38,
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              borderColor: restorePct >= 100 ? COLORS.activeBorder : COLORS.borderStrong,
              transform: `translateY(${interpolate(rightCard, [0, 1], [34, 0])}px)`,
              opacity: interpolate(frame, [12, 28], [0, 1], { extrapolateRight: 'clamp' })
            }}
          >
            <div>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  paddingBottom: 22,
                  borderBottom: `1px solid ${COLORS.borderHairline}`
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                  <div
                    style={{
                      width: 48,
                      height: 48,
                      borderRadius: 12,
                      backgroundColor: COLORS.activeSoft,
                      border: `1px solid ${COLORS.activeBorder}`,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center'
                    }}
                  >
                    <RotateCcw size={26} color={COLORS.active} />
                  </div>
                  <div>
                    <div style={{ fontFamily: FONTS.mono, fontSize: 12, color: COLORS.textMuted }}>
                      EXIT & CRASH RECOVERY
                    </div>
                    <div style={{ fontFamily: FONTS.display, fontSize: 28, fontWeight: 700 }}>
                      100% Reversible Restore
                    </div>
                  </div>
                </div>

                <span
                  style={{
                    fontFamily: FONTS.mono,
                    fontSize: 14,
                    fontWeight: 600,
                    padding: '6px 14px',
                    borderRadius: 999,
                    backgroundColor: COLORS.activeSoft,
                    color: COLORS.active,
                    border: `1px solid ${COLORS.activeBorder}`
                  }}
                >
                  {restorePct}%
                </span>
              </div>

              {/* Progress bar */}
              <div
                style={{
                  marginTop: 26,
                  height: 10,
                  borderRadius: 99,
                  backgroundColor: COLORS.canvas,
                  overflow: 'hidden',
                  border: `1px solid ${COLORS.borderHairline}`
                }}
              >
                <div
                  style={{
                    height: '100%',
                    width: `${restorePct}%`,
                    borderRadius: 99,
                    background: 'linear-gradient(90deg, #38bdf8, #22c55e)'
                  }}
                />
              </div>

              {/* Checklist */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 16, marginTop: 28 }}>
                {RESTORE_STEPS.map((step) => {
                  const done = frame >= step.frameAt;
                  const pop = spring({
                    frame: done ? frame - step.frameAt : 0,
                    fps,
                    config: { damping: 14, stiffness: 210 }
                  });
                  return (
                    <div
                      key={step.title}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '18px 20px',
                        borderRadius: 14,
                        backgroundColor: done ? 'rgba(34, 197, 94, 0.08)' : COLORS.elevated,
                        border: `1px solid ${done ? COLORS.activeBorder : COLORS.borderHairline}`,
                        transform: `scale(${done ? interpolate(pop, [0, 1], [0.97, 1]) : 1})`
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                        <CheckCircle2
                          size={26}
                          color={done ? COLORS.active : COLORS.textMuted}
                          style={{
                            transform: `scale(${done ? interpolate(pop, [0, 1], [0.6, 1]) : 0.9})`
                          }}
                        />
                        <div>
                          <div
                            style={{
                              fontSize: 19,
                              fontWeight: 600,
                              color: done ? COLORS.textPrimary : COLORS.textSecondary
                            }}
                          >
                            {step.title}
                          </div>
                          <div
                            style={{
                              fontFamily: FONTS.mono,
                              fontSize: 13,
                              color: COLORS.textMuted,
                              marginTop: 2
                            }}
                          >
                            {step.detail}
                          </div>
                        </div>
                      </div>

                      <span
                        style={{
                          fontFamily: FONTS.mono,
                          fontSize: 13,
                          fontWeight: 600,
                          color: done ? COLORS.active : COLORS.textMuted
                        }}
                      >
                        {done ? 'RESTORED' : 'PENDING'}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            <div
              style={{
                marginTop: 20,
                paddingTop: 16,
                borderTop: `1px solid ${COLORS.borderHairline}`,
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                fontFamily: FONTS.mono,
                fontSize: 13,
                color: COLORS.textSecondary
              }}
            >
              <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <ShieldCheck size={16} color={COLORS.active} /> Zero Native C++ Addons
              </span>
              <span style={{ color: COLORS.active }}>Documented Windows APIs</span>
            </div>
          </div>
        </div>
      </AbsoluteFill>
    </BackgroundStage>
  );
};
