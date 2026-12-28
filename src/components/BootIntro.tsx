import React, { useCallback, useEffect, useRef } from 'react';
import gsap from 'gsap';
import { triggerRumble } from '../hooks/useGamepadNavigation';
import { playBootChime } from '../utils/consoleSounds';

interface BootIntroProps {
  variant: 'desktop' | 'console';
  soundEnabled?: boolean;
  onComplete: () => void;
}

interface Particle {
  x: number;
  y: number;
  px: number;
  py: number;
  vx: number;
  vy: number;
  angle: number;
  dist: number;
  speed: number;
  size: number;
  alpha: number;
  isAccent: boolean;
  phase: 'converge' | 'drift';
}

function parseHexToRgb(hex: string): [number, number, number] {
  const clean = hex.trim().replace('#', '');
  if (clean.length === 3) {
    return [
      parseInt(clean[0] + clean[0], 16) || 56,
      parseInt(clean[1] + clean[1], 16) || 189,
      parseInt(clean[2] + clean[2], 16) || 248
    ];
  }
  if (clean.length >= 6) {
    return [
      parseInt(clean.slice(0, 2), 16) || 56,
      parseInt(clean.slice(2, 4), 16) || 189,
      parseInt(clean.slice(4, 6), 16) || 248
    ];
  }
  return [56, 189, 248];
}

const WORDMARK_CHARS = 'GAMEMODE'.split('');
const TICK_ANGLES = Array.from({ length: 12 }, (_, i) => i * 30);

export const BootIntro: React.FC<BootIntroProps> = ({
  variant,
  soundEnabled = false,
  onComplete
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const burstRef = useRef(false);
  const doneRef = useRef(false);
  const skippingRef = useRef(false);
  const tlRef = useRef<gsap.core.Timeline | null>(null);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;
  const soundEnabledRef = useRef(soundEnabled);
  soundEnabledRef.current = soundEnabled;

  const finish = useCallback(() => {
    if (doneRef.current) return;
    doneRef.current = true;
    onCompleteRef.current();
  }, []);

  const skip = useCallback(() => {
    if (doneRef.current || skippingRef.current) return;
    skippingRef.current = true;
    tlRef.current?.kill();
    const el = containerRef.current;
    if (!el) {
      finish();
      return;
    }
    gsap.to(el, {
      opacity: 0,
      scale: 1.08,
      duration: 0.22,
      ease: 'expo.in',
      onComplete: finish
    });
  }, [finish]);

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    burstRef.current = false;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced) {
      const reducedTl = gsap.timeline({ onComplete: finish });
      reducedTl.fromTo(container, { opacity: 1 }, { opacity: 0, duration: 0.24 });
      tlRef.current = reducedTl;
      return () => {
        reducedTl.kill();
      };
    }

    // Dynamic accent RGB from active CSS theme token
    const rawAccent = getComputedStyle(document.documentElement)
      .getPropertyValue('--accent')
      .trim();
    const [ar, ag, ab] = parseHexToRgb(rawAccent || '#38bdf8');
    const accentRgba = (a: number) => `rgba(${ar}, ${ag}, ${ab}, ${a})`;

    // 60fps Volumetric Particle Convergence + Shockwave Burst Canvas
    const ctx2d = canvas.getContext('2d');
    let rafId = 0;
    let cw = window.innerWidth;
    let ch = window.innerHeight;
    let cx = cw / 2;
    let cy = ch / 2;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      cw = window.innerWidth;
      ch = window.innerHeight;
      cx = cw / 2;
      cy = ch / 2;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(cw * dpr);
      canvas.height = Math.floor(ch * dpr);
      if (ctx2d) ctx2d.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    const maxDist = Math.hypot(cw, ch) * 0.56;
    const particles: Particle[] = Array.from({ length: 74 }, (_, i) => {
      const angle = (Math.PI * 2 * i) / 74 + (Math.random() - 0.5) * 0.22;
      const dist = maxDist * (0.38 + Math.random() * 0.62);
      const x = cx + Math.cos(angle) * dist;
      const y = cy + Math.sin(angle) * dist;
      return {
        x,
        y,
        px: x,
        py: y,
        vx: 0,
        vy: 0,
        angle,
        dist,
        speed: 4.5 + Math.random() * 9,
        size: 1.1 + Math.random() * 2.2,
        alpha: 0.35 + Math.random() * 0.65,
        isAccent: i % 3 !== 0,
        phase: 'converge'
      };
    });

    let shockRadius = 18;
    let shockAlpha = 0;
    let burstTriggered = false;

    const renderParticles = () => {
      if (!ctx2d) return;
      ctx2d.clearRect(0, 0, cw, ch);

      if (burstRef.current && !burstTriggered) {
        burstTriggered = true;
        shockRadius = 24;
        shockAlpha = 0.85;
        for (const p of particles) {
          p.phase = 'drift';
          const outAngle = Math.random() * Math.PI * 2;
          const speed = 1.6 + Math.random() * 5.2;
          p.x = cx + Math.cos(outAngle) * (10 + Math.random() * 14);
          p.y = cy + Math.sin(outAngle) * (10 + Math.random() * 14);
          p.px = p.x;
          p.py = p.y;
          p.vx = Math.cos(outAngle) * speed;
          p.vy = Math.sin(outAngle) * speed;
        }
      }

      if (shockAlpha > 0.01) {
        shockRadius += 14;
        shockAlpha *= 0.91;
        ctx2d.beginPath();
        ctx2d.arc(cx, cy, shockRadius, 0, Math.PI * 2);
        ctx2d.strokeStyle = accentRgba(shockAlpha);
        ctx2d.lineWidth = 2.4;
        ctx2d.stroke();

        ctx2d.beginPath();
        ctx2d.arc(cx, cy, shockRadius * 0.68, 0, Math.PI * 2);
        ctx2d.strokeStyle = `rgba(255,255,255,${shockAlpha * 0.45})`;
        ctx2d.lineWidth = 1.1;
        ctx2d.stroke();
      }

      for (const p of particles) {
        p.px = p.x;
        p.py = p.y;
        if (p.phase === 'converge') {
          p.dist = Math.max(0, p.dist - p.speed * (1 + (maxDist - p.dist) / maxDist));
          p.angle += 0.008;
          p.x = cx + Math.cos(p.angle) * p.dist;
          p.y = cy + Math.sin(p.angle) * p.dist;
        } else {
          p.x += p.vx;
          p.y += p.vy;
          p.vx *= 0.965;
          p.vy *= 0.965;
          p.alpha *= 0.992;
        }

        const color = p.isAccent ? accentRgba(p.alpha) : `rgba(255,255,255,${p.alpha * 0.85})`;
        ctx2d.beginPath();
        ctx2d.moveTo(p.px, p.py);
        ctx2d.lineTo(p.x, p.y);
        ctx2d.strokeStyle = color;
        ctx2d.lineWidth = p.size;
        ctx2d.lineCap = 'round';
        ctx2d.stroke();
      }

      rafId = requestAnimationFrame(renderParticles);
    };
    rafId = requestAnimationFrame(renderParticles);

    const isConsole = variant === 'console';
    const holdBeforeExit = isConsole ? 1.88 : 1.32;
    const fallbackTimer = window.setTimeout(finish, (holdBeforeExit + 1.2) * 1000);

    // Master GSAP Context (auto-cleans all tweens/transforms on unmount)
    const gsCtx = gsap.context(() => {
      const outerArc = container.querySelector('.boot-outer-arc') as SVGGeometryElement | null;
      const outerLen = outerArc?.getTotalLength?.() || 330;
      if (outerArc) {
        gsap.set(outerArc, { strokeDasharray: outerLen, strokeDashoffset: outerLen });
      }

      const tl = gsap.timeline({ onComplete: finish });
      tlRef.current = tl;

      // Act 1 (0.00s): Stage breath + audio + gentle initial haptic
      tl.fromTo(
        '.boot-aura',
        { opacity: 0, scale: 0.65 },
        { opacity: 1, scale: 1.05, duration: 0.85, ease: 'power2.out' },
        0
      );

      if (isConsole) {
        playBootChime(Boolean(soundEnabledRef.current));
        triggerRumble(45, 0.1, 0.14);
      }

      // Act 2 (0.22s - 0.85s): SVG Stroke-Draw Ring, Degree Ticks & Core Crest Snap
      if (outerArc) {
        tl.to(
          outerArc,
          { strokeDashoffset: 0, duration: 0.65, ease: 'power3.inOut' },
          0.18
        );
      }

      tl.fromTo(
        '.boot-tick',
        { opacity: 0, scale: 0.3 },
        {
          opacity: 0.85,
          scale: 1,
          duration: 0.28,
          stagger: { each: 0.025, from: 'edges' },
          ease: 'power2.out'
        },
        0.24
      );

      tl.fromTo(
        '.boot-inner-arc',
        { opacity: 0, rotation: -160, scale: 0.45, transformOrigin: '50% 50%' },
        { opacity: 1, rotation: 0, scale: 1, duration: 0.66, ease: 'expo.out' },
        0.26
      );

      // Core crest snaps in at 0.72s -> trigger Canvas Shockwave Burst + Haptic Kick
      tl.fromTo(
        '.boot-core-crest',
        { opacity: 0, scale: 0.2, transformOrigin: '50% 50%' },
        {
          opacity: 1,
          scale: 1,
          duration: 0.42,
          ease: 'back.out(1.8)',
          onStart: () => {
            burstRef.current = true;
            if (isConsole) triggerRumble(85, 0.28, 0.4);
          }
        },
        0.72
      );

      // Act 3 (0.78s - 1.45s): Anamorphic Lens Flare + 3D Split-Character Reveal
      tl.fromTo(
        '.boot-flare-bar',
        { opacity: 0, scaleX: 0 },
        { opacity: 1, scaleX: 1.15, duration: 0.38, ease: 'expo.out' },
        0.76
      ).to(
        '.boot-flare-bar',
        { opacity: 0.5, scaleX: 0.55, duration: 0.48, ease: 'power2.out' },
        1.14
      );

      tl.fromTo(
        '.boot-char',
        { opacity: 0, y: 26, rotateX: -65, scale: 0.9, transformOrigin: '50% 80%' },
        {
          opacity: 1,
          y: 0,
          rotateX: 0,
          scale: 1,
          duration: 0.58,
          stagger: 0.032,
          ease: 'expo.out'
        },
        0.8
      );

      tl.fromTo(
        '.boot-subtitle',
        { opacity: 0, y: 10 },
        { opacity: 1, y: 0, duration: 0.4, ease: 'power2.out' },
        1.04
      );

      // Act 4: Smooth Camera Zoom-Through Dissolve
      tl.to(
        '.boot-stage-inner',
        { scale: 1.16, opacity: 0, duration: 0.42, ease: 'expo.in' },
        holdBeforeExit
      ).to(
        container,
        { opacity: 0, duration: 0.36, ease: 'power2.in' },
        holdBeforeExit + 0.06
      );
    }, container);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ' || e.key.length === 1) {
        skip();
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      window.clearTimeout(fallbackTimer);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', resize);
      cancelAnimationFrame(rafId);
      gsCtx.revert();
      tlRef.current = null;
    };
  }, [finish, skip, variant]);

  const isConsole = variant === 'console';

  return (
    <div
      ref={containerRef}
      onClick={skip}
      role="status"
      aria-label="GameMode Optimizer starting"
      className="fixed inset-0 z-[100] flex flex-col items-center justify-center bg-[#040407] select-none cursor-pointer overflow-hidden"
    >
      {/* 60fps Volumetric Particle Convergence + Shockwave Burst */}
      <canvas
        ref={canvasRef}
        className="pointer-events-none absolute inset-0 h-full w-full"
        aria-hidden="true"
      />

      {/* Ambient Vignette & Accent Aura */}
      <div
        className="boot-aura pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at center, var(--accent-soft) 0%, rgba(56,189,248,0.035) 32%, rgba(4,4,7,0.92) 72%)'
        }}
      />

      {/* Center Stage */}
      <div className="boot-stage-inner relative z-10 flex flex-col items-center">
        <div className="relative h-32 w-32 flex items-center justify-center">
          <svg
            viewBox="0 0 140 140"
            className="h-32 w-32 overflow-visible"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id="bootArcGrad" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="var(--accent)" stopOpacity="1" />
                <stop offset="100%" stopColor="#ffffff" stopOpacity="0.92" />
              </linearGradient>
              <radialGradient id="bootCrestGlow" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#ffffff" stopOpacity="1" />
                <stop offset="45%" stopColor="var(--accent)" stopOpacity="0.9" />
                <stop offset="100%" stopColor="var(--accent)" stopOpacity="0" />
              </radialGradient>
            </defs>

            {/* 12 precision degree ticks */}
            {TICK_ANGLES.map((deg) => (
              <line
                key={deg}
                className="boot-tick"
                x1="70"
                y1="6"
                x2="70"
                y2={deg % 90 === 0 ? 15 : 11}
                stroke={deg % 90 === 0 ? '#ffffff' : 'var(--accent)'}
                strokeWidth={deg % 90 === 0 ? 2.2 : 1.4}
                strokeLinecap="round"
                transform={`rotate(${deg} 70 70)`}
              />
            ))}

            {/* Outer stroke-draw mechanical ring */}
            <circle
              className="boot-outer-arc"
              cx="70"
              cy="70"
              r="52"
              fill="none"
              stroke="url(#bootArcGrad)"
              strokeWidth="2.8"
              strokeLinecap="round"
            />

            {/* Inner counter-rotating orbital arcs */}
            <g className="boot-inner-arc">
              <circle
                cx="70"
                cy="70"
                r="38"
                fill="none"
                stroke="rgba(255,255,255,0.52)"
                strokeWidth="2"
                strokeLinecap="round"
                strokeDasharray="66 28 52 28"
              />
              <circle cx="70" cy="32" r="2.8" fill="#ffffff" />
            </g>

            {/* Central Play/Power Crest */}
            <g className="boot-core-crest">
              <circle cx="70" cy="70" r="28" fill="url(#bootCrestGlow)" opacity="0.5" />
              <circle cx="70" cy="70" r="17" fill="var(--accent)" />
              <path d="M65 60.5 L80.5 70 L65 79.5 Z" fill="#040407" />
            </g>
          </svg>
        </div>

        {/* Anamorphic Horizontal Lens Flare */}
        <div
          className="boot-flare-bar mt-3 h-[2px] w-80 rounded-full"
          style={{
            background:
              'linear-gradient(90deg, transparent 0%, var(--accent) 44%, #ffffff 50%, var(--accent) 56%, transparent 100%)',
            boxShadow: '0 0 22px var(--accent)'
          }}
        />

        {/* 3D Split-Character Wordmark */}
        <div
          className="mt-5 flex items-center justify-center gap-[0.14em]"
          style={{ perspective: '800px' }}
        >
          {WORDMARK_CHARS.map((ch, idx) => (
            <span
              key={idx}
              className="boot-char inline-block font-display text-4xl sm:text-5xl font-bold text-white drop-shadow-[0_6px_24px_rgba(0,0,0,0.9)]"
            >
              {ch}
            </span>
          ))}
        </div>

        {/* Subtitle & hairline telemetry shimmer */}
        <div className="boot-subtitle mt-2 flex flex-col items-center gap-4">
          <div className="font-mono text-[11px] uppercase tracking-[0.36em] text-zinc-400">
            {isConsole ? 'Console Stage' : 'Performance Engine'}
          </div>
          <div className="relative h-[2px] w-44 rounded-full bg-white/10 overflow-hidden">
            <div
              className="cinema-beam absolute inset-y-0 left-0 w-2/5 rounded-full"
              style={{
                background: 'linear-gradient(90deg, transparent, var(--accent), transparent)'
              }}
            />
          </div>
        </div>
      </div>

      {isConsole && (
        <div className="absolute bottom-8 z-10 text-[11px] font-mono text-zinc-500 tracking-wider">
          Press any key or button to skip
        </div>
      )}
    </div>
  );
};
