import React from 'react';
import { AbsoluteFill, Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import {
  BatteryCharging,
  Cpu,
  Gamepad2,
  Headphones,
  Monitor,
  ShieldCheck,
  Volume2,
  Wifi,
  Zap
} from 'lucide-react';
import { BackgroundStage, COLORS, FONTS } from '../theme';

const GAMES = [
  {
    title: 'HORIZON ZERO',
    store: 'STEAM',
    accent: '#f59e0b',
    bg: 'linear-gradient(155deg, #451a03 0%, #78350f 42%, #0d0d10 100%)',
    meta: '144 Hz · High Prio',
    playtime: '64.2 h'
  },
  {
    title: 'NEON RUNNER',
    store: 'EPIC',
    accent: '#38bdf8',
    bg: 'linear-gradient(155deg, #082f49 0%, #0369a1 45%, #0d0d10 100%)',
    meta: '0.5 ms · DSCP 46',
    playtime: '128.5 h'
  },
  {
    title: 'STARFALL',
    store: 'XBOX',
    accent: '#34d399',
    bg: 'linear-gradient(155deg, #064e3b 0%, #047857 42%, #0d0d10 100%)',
    meta: 'GPU Cap 115W',
    playtime: '42.0 h'
  },
  {
    title: 'VALKYRIE',
    store: 'GOG',
    accent: '#fb7185',
    bg: 'linear-gradient(155deg, #4c0519 0%, #9f1239 42%, #0d0d10 100%)',
    meta: 'P-Cores Pinned',
    playtime: '89.7 h'
  }
];

export const Scene4ConsoleMode: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  // Focus index synced to audio focusTick hits (global 15.5s=f21, 16.25s=f44, 17.0s=f66)
  const focusIndex = frame < 21 ? 0 : frame < 44 ? 1 : frame < 66 ? 2 : 3;
  const activeGame = GAMES[focusIndex];

  // Control Center drawer slides in at local frame 92 (global 536 = 17.87s, synced to launchSwell)
  const drawerSpring = spring({
    frame: frame - 92,
    fps,
    config: { damping: 19, stiffness: 130 }
  });
  const drawerX = interpolate(drawerSpring, [0, 1], [500, 0]);
  const drawerOpacity = interpolate(frame, [90, 102], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp'
  });

  // Diagonal glass sheen sweep when focus lands on a card
  const focusStart = focusIndex === 0 ? 0 : focusIndex === 1 ? 21 : focusIndex === 2 ? 44 : 66;
  const sheenX = interpolate(frame - focusStart, [0, 20], [-140, 240], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.out(Easing.cubic)
  });

  const stageScale = interpolate(frame, [0, 14], [1.03, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.out(Easing.cubic)
  });

  return (
    <BackgroundStage
      accentColor={activeGame.accent}
      glowX={38 + focusIndex * 10}
      glowY={42}
      glowOpacity={0.28}
      showGrid={false}
      particleCount={18}
    >
      <AbsoluteFill style={{ transform: `scale(${stageScale})` }}>
        {/* Secondary drifting cinema orb */}
        <div
          style={{
            position: 'absolute',
            right: -120,
            bottom: -140,
            width: 720,
            height: 720,
            borderRadius: '50%',
            background: `radial-gradient(circle, ${activeGame.accent}, transparent 68%)`,
            opacity: 0.14
          }}
        />

        {/* Top Console Bar */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '48px 90px 0'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 38 }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                fontFamily: FONTS.display,
                fontSize: 22,
                fontWeight: 700,
                letterSpacing: '0.08em',
                color: COLORS.textPrimary
              }}
            >
              <Gamepad2 size={26} color={activeGame.accent} />
              CONSOLE MODE
            </div>

            <div style={{ display: 'flex', gap: 28, fontSize: 20, fontWeight: 600 }}>
              {['Library', 'Performance', 'System'].map((tab, i) => (
                <span
                  key={tab}
                  style={{
                    color: i === 0 ? COLORS.textPrimary : COLORS.textMuted,
                    borderBottom: i === 0 ? `2px solid ${activeGame.accent}` : '2px solid transparent',
                    paddingBottom: 6
                  }}
                >
                  {tab}
                </span>
              ))}
            </div>
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 20,
              fontFamily: FONTS.mono,
              fontSize: 15,
              color: COLORS.textSecondary
            }}
          >
            <Volume2 size={18} />
            <Wifi size={18} color={COLORS.active} />
            <BatteryCharging size={20} color={COLORS.active} />
            <span>144 Hz</span>
          </div>
        </div>

        {/* Hero caption */}
        <div style={{ padding: '42px 90px 0', maxWidth: 1120 }}>
          <div
            style={{
              fontFamily: FONTS.mono,
              fontSize: 14,
              letterSpacing: '0.2em',
              color: activeGame.accent,
              marginBottom: 14
            }}
          >
            PS5 CINEMA STAGE · FULLSCREEN 10-FOOT UI
          </div>
          <h1
            style={{
              margin: 0,
              fontFamily: FONTS.display,
              fontSize: 64,
              fontWeight: 700,
              lineHeight: 1.05,
              letterSpacing: '-0.02em'
            }}
          >
            10-Foot Console Mode.{' '}
            <span style={{ color: activeGame.accent }}>Full Controller Support.</span>
          </h1>
          <div
            style={{
              marginTop: 14,
              fontSize: 21,
              color: COLORS.textSecondary
            }}
          >
            Auto-discovers Steam, Epic, Riot, EA, Ubisoft, Xbox & GOG with local high-res artwork.
          </div>
        </div>

        {/* Poster Rail */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 36,
            padding: '58px 90px 0'
          }}
        >
          {GAMES.map((game, idx) => {
            const isFocused = idx === focusIndex;
            const scaleSpring = spring({
              frame: isFocused ? frame - focusStart : 0,
              fps,
              config: { damping: 14, stiffness: 180 }
            });
            const cardScale = isFocused ? interpolate(scaleSpring, [0, 1], [1.0, 1.14]) : 0.94;
            const cardOpacity = isFocused ? 1 : 0.62;

            return (
              <div
                key={game.title}
                style={{
                  width: 280,
                  height: 390,
                  borderRadius: 22,
                  background: game.bg,
                  position: 'relative',
                  overflow: 'hidden',
                  transform: `scale(${cardScale})`,
                  opacity: cardOpacity,
                  border: isFocused
                    ? `2px solid ${game.accent}`
                    : `1px solid ${COLORS.borderHairline}`,
                  boxShadow: isFocused
                    ? `0 28px 70px rgba(0,0,0,0.65), 0 0 48px ${game.accent}55`
                    : '0 16px 40px rgba(0,0,0,0.45)',
                  padding: 24,
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between'
                }}
              >
                {/* Decorative geometric art shapes */}
                <div
                  style={{
                    position: 'absolute',
                    right: -45,
                    top: -45,
                    width: 220,
                    height: 220,
                    borderRadius: '50%',
                    border: `28px solid ${game.accent}22`
                  }}
                />
                <div
                  style={{
                    position: 'absolute',
                    left: -30,
                    bottom: 60,
                    width: 140,
                    height: 140,
                    borderRadius: 24,
                    transform: 'rotate(24deg)',
                    background: `linear-gradient(135deg, ${game.accent}2a, transparent)`
                  }}
                />

                {/* Diagonal glass sheen sweep on focused card */}
                {isFocused && (
                  <div
                    style={{
                      position: 'absolute',
                      top: -40,
                      bottom: -40,
                      left: `${sheenX}%`,
                      width: 90,
                      transform: 'rotate(18deg)',
                      background:
                        'linear-gradient(90deg, transparent, rgba(255,255,255,0.22), transparent)',
                      pointerEvents: 'none'
                    }}
                  />
                )}

                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    position: 'relative'
                  }}
                >
                  <span
                    style={{
                      fontFamily: FONTS.mono,
                      fontSize: 12,
                      fontWeight: 600,
                      letterSpacing: '0.12em',
                      padding: '5px 11px',
                      borderRadius: 999,
                      backgroundColor: 'rgba(9, 9, 11, 0.65)',
                      color: game.accent,
                      border: `1px solid ${game.accent}66`
                    }}
                  >
                    {game.store}
                  </span>
                  <span style={{ fontFamily: FONTS.mono, fontSize: 13, color: '#e4e4e7' }}>
                    {game.playtime}
                  </span>
                </div>

                <div style={{ position: 'relative' }}>
                  <div
                    style={{
                      fontFamily: FONTS.display,
                      fontSize: 32,
                      fontWeight: 700,
                      lineHeight: 1.05,
                      letterSpacing: '0.02em',
                      color: COLORS.textPrimary
                    }}
                  >
                    {game.title}
                  </div>
                  <div
                    style={{
                      marginTop: 10,
                      fontFamily: FONTS.mono,
                      fontSize: 13,
                      color: game.accent
                    }}
                  >
                    {game.meta}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Translucent Control Center Drawer */}
        <div
          style={{
            position: 'absolute',
            top: 96,
            right: 54,
            bottom: 104,
            width: 430,
            borderRadius: 24,
            backgroundColor: 'rgba(19, 19, 23, 0.88)',
            border: `1px solid ${COLORS.borderStrong}`,
            backdropFilter: 'blur(24px)',
            boxShadow: '-24px 0 80px rgba(0, 0, 0, 0.65), inset 0 1px 0 rgba(255,255,255,0.08)',
            padding: 28,
            transform: `translateX(${drawerX}px)`,
            opacity: drawerOpacity,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between'
          }}
        >
          <div>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                paddingBottom: 18,
                borderBottom: `1px solid ${COLORS.borderHairline}`
              }}
            >
              <div>
                <div style={{ fontFamily: FONTS.mono, fontSize: 12, color: COLORS.textMuted }}>
                  QUICK OVERLAY · MENU
                </div>
                <div style={{ fontFamily: FONTS.display, fontSize: 26, fontWeight: 700 }}>
                  Control Center
                </div>
              </div>
              <div
                style={{
                  fontFamily: FONTS.mono,
                  fontSize: 12,
                  color: COLORS.active,
                  backgroundColor: COLORS.activeSoft,
                  padding: '5px 12px',
                  borderRadius: 999,
                  border: `1px solid ${COLORS.activeBorder}`
                }}
              >
                LIVE
              </div>
            </div>

            {/* Live mini telemetry */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: 12,
                marginTop: 20
              }}
            >
              {[
                { label: 'CPU', val: '34%', color: COLORS.accent },
                { label: 'GPU', val: '66°C', color: COLORS.active },
                { label: 'RAM', val: '8.4 GB', color: COLORS.textPrimary },
                { label: 'PING', val: '14 ms', color: COLORS.active }
              ].map((stat) => (
                <div
                  key={stat.label}
                  style={{
                    padding: '12px 14px',
                    borderRadius: 12,
                    backgroundColor: 'rgba(9, 9, 11, 0.55)',
                    border: `1px solid ${COLORS.borderHairline}`
                  }}
                >
                  <div style={{ fontFamily: FONTS.mono, fontSize: 11, color: COLORS.textMuted }}>
                    {stat.label}
                  </div>
                  <div
                    style={{
                      fontFamily: FONTS.mono,
                      fontSize: 22,
                      fontWeight: 600,
                      color: stat.color,
                      marginTop: 2
                    }}
                  >
                    {stat.val}
                  </div>
                </div>
              ))}
            </div>

            {/* Toggle Tiles */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 20 }}>
              {[
                { icon: Zap, label: 'Gaming Mode', value: 'ON', on: true },
                { icon: Wifi, label: 'DSCP 46 QoS', value: 'ACTIVE', on: true },
                { icon: Cpu, label: 'GPU Watt Cap', value: '115W', on: true },
                { icon: Monitor, label: 'Refresh Rate', value: '144 Hz', on: true },
                { icon: ShieldCheck, label: 'Standby Purge', value: 'READY', on: false },
                { icon: Headphones, label: 'Audio Output', value: 'Headset', on: false }
              ].map((tile) => {
                const Icon = tile.icon;
                return (
                  <div
                    key={tile.label}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '13px 16px',
                      borderRadius: 12,
                      backgroundColor: tile.on ? 'rgba(56, 189, 248, 0.1)' : 'rgba(27,27,33,0.7)',
                      border: `1px solid ${
                        tile.on ? COLORS.accentBorder : COLORS.borderHairline
                      }`
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                      <Icon size={18} color={tile.on ? COLORS.accent : COLORS.textSecondary} />
                      <span style={{ fontSize: 16, fontWeight: 600 }}>{tile.label}</span>
                    </div>
                    <span
                      style={{
                        fontFamily: FONTS.mono,
                        fontSize: 13,
                        fontWeight: 600,
                        color: tile.on ? COLORS.active : COLORS.textSecondary
                      }}
                    >
                      {tile.value}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          <div
            style={{
              fontFamily: FONTS.mono,
              fontSize: 12,
              color: COLORS.textMuted,
              textAlign: 'center',
              paddingTop: 12
            }}
          >
            LB + RB + START to summon anywhere
          </div>
        </div>

        {/* Bottom Controller Prompts */}
        <div
          style={{
            position: 'absolute',
            left: 90,
            right: 90,
            bottom: 42,
            display: 'flex',
            alignItems: 'center',
            gap: 32,
            fontSize: 17,
            color: COLORS.textSecondary
          }}
        >
          {[
            { btn: 'A', label: 'Launch' },
            { btn: 'X', label: 'Cycle Preset' },
            { btn: 'Y', label: 'Toggle Gaming Mode' },
            { btn: 'MENU', label: 'Control Center' }
          ].map((p) => (
            <div key={p.btn} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span
                style={{
                  fontFamily: FONTS.mono,
                  fontSize: 13,
                  fontWeight: 700,
                  color: COLORS.canvas,
                  backgroundColor: COLORS.textPrimary,
                  padding: '4px 10px',
                  borderRadius: 999
                }}
              >
                {p.btn}
              </span>
              <span>{p.label}</span>
            </div>
          ))}
        </div>
      </AbsoluteFill>
    </BackgroundStage>
  );
};
