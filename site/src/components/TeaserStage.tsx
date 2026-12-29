import React, { useRef, useState } from 'react';
import { Activity, Film, Play, RotateCcw, ShieldCheck, Volume2, VolumeX } from 'lucide-react';

export const TeaserStage: React.FC = () => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [muted, setMuted] = useState(true);
  const [playing, setPlaying] = useState(true);

  const toggleSound = () => {
    const v = videoRef.current;
    if (!v) return;
    v.muted = !v.muted;
    setMuted(v.muted);
    if (v.paused) {
      void v.play();
      setPlaying(true);
    }
  };

  const togglePlay = () => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) {
      void v.play();
      setPlaying(true);
    } else {
      v.pause();
      setPlaying(false);
    }
  };

  return (
    <section id="teaser" className="relative py-20 sm:py-24 border-t border-white/[0.06]">
      <div className="mx-auto max-w-7xl px-5 sm:px-8 space-y-10">
        {/* Heading */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-2.5">
            <div className="inline-flex items-center gap-2 font-mono text-xs tracking-[0.18em] text-[#38bdf8]">
              <Film className="h-3.5 w-3.5" />
              30-SECOND PRODUCT TEASER
            </div>
            <h2 className="font-display text-3xl sm:text-5xl font-bold tracking-tight text-[#f4f4f5]">
              See the engine in motion.
            </h2>
          </div>
          <p className="max-w-md text-sm text-[#a1a1aa]">
            1080p launch cut rendered with our exact UI tokens and custom-synthesized 128 BPM
            Console Mode soundscape.
          </p>
        </div>

        {/* Cinema Video Frame */}
        <div className="card-surface relative overflow-hidden rounded-2xl border-white/[0.12] bg-[#0d0d10]">
          <div className="relative aspect-video w-full bg-[#09090b]">
            <video
              ref={videoRef}
              src="./gamemode-teaser.mp4"
              autoPlay
              loop
              muted={muted}
              playsInline
              controls
              onPlay={() => setPlaying(true)}
              onPause={() => setPlaying(false)}
              className="h-full w-full object-cover"
            />

            {/* Floating Sound / Play Pill */}
            <div className="pointer-events-none absolute top-4 right-4 flex items-center gap-2">
              <button
                type="button"
                onClick={toggleSound}
                className="pointer-events-auto cursor-pointer flex items-center gap-2 rounded-full border border-white/20 bg-[#09090b]/80 px-3.5 py-2 font-mono text-xs font-semibold text-[#f4f4f5] backdrop-blur-md transition hover:border-[#38bdf8]/60 hover:text-[#38bdf8]"
              >
                {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4 text-[#38bdf8]" />}
                {muted ? 'Unmute Audio' : 'Sound On'}
              </button>
              {!playing && (
                <button
                  type="button"
                  onClick={togglePlay}
                  className="pointer-events-auto cursor-pointer flex items-center gap-1.5 rounded-full bg-[#38bdf8] px-3.5 py-2 font-mono text-xs font-semibold text-[#09090b]"
                >
                  <Play className="h-3.5 w-3.5 fill-current" />
                  Play
                </button>
              )}
            </div>
          </div>
        </div>

        {/* 3 Precision Spec Cards */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {[
            {
              icon: ShieldCheck,
              color: '#22c55e',
              title: 'Snapshot-First Safety',
              desc: 'Saves power plan, boost mode, refresh rate, audio output, services, and NetQoS rules to session-snapshot.json before applying any tweak.'
            },
            {
              icon: Activity,
              color: '#38bdf8',
              title: 'Intel PresentMon HUD',
              desc: 'Click-through corner overlay with live SVG frametime graph, 1% / 0.1% lows, stutter markers, GPU wattage, and 60s benchmark export.'
            },
            {
              icon: RotateCcw,
              color: '#38bdf8',
              title: 'Crash-Safe Recovery',
              desc: 'If Windows reboots or power drops mid-session, a one-click banner restores your exact pre-game state on next launch.'
            }
          ].map((item) => {
            const Icon = item.icon;
            return (
              <div key={item.title} className="card-surface card-hover rounded-2xl p-6 space-y-3">
                <div
                  className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/[0.08] bg-[#1b1b21]"
                  style={{ color: item.color }}
                >
                  <Icon className="h-5 w-5" />
                </div>
                <h3 className="font-display text-xl font-bold text-[#f4f4f5]">{item.title}</h3>
                <p className="text-sm leading-relaxed text-[#a1a1aa]">{item.desc}</p>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
};
