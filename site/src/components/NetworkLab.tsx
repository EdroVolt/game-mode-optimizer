import React, { useState } from 'react';
import { Check, Copy, Router, Wifi } from 'lucide-react';
import { playFocusTick } from '../utils/sfx';

interface NetworkLabProps {
  sfxEnabled: boolean;
}

const PROBES = [14, 15, 13, 14, 16, 13, 14, 15, 12, 14, 15, 14, 13, 14, 16, 14, 13, 14, 15, 14];

const ROUTERS: Array<{ name: string; tip: string }> = [
  {
    name: 'TP-Link',
    tip: 'Advanced → QoS → Enable QoS, set Total Bandwidth, then cap non-gaming devices at the 50% values.'
  },
  {
    name: 'ASUS',
    tip: 'Adaptive QoS → Bandwidth Limiter → apply the 50% Download / Upload Mbps caps to streaming devices.'
  },
  {
    name: 'Netgear',
    tip: 'QoS Setup → Upstream/Downstream QoS → prioritize your gaming laptop MAC & throttle background clients.'
  },
  {
    name: 'Huawei',
    tip: 'More Functions → Bandwidth Control → set the 50% Kbps limits on guest/secondary Wi-Fi devices.'
  },
  {
    name: 'ZTE',
    tip: 'Local Network → QoS → Traffic Control → add a Kbps limit rule using the calculated 50% cap.'
  }
];

export const NetworkLab: React.FC<NetworkLabProps> = ({ sfxEnabled }) => {
  const [downloadMbps, setDownloadMbps] = useState(100);
  const [uploadMbps, setUploadMbps] = useState(40);
  const [routerIdx, setRouterIdx] = useState(0);
  const [copied, setCopied] = useState(false);

  const halfDl = Math.max(1, Math.round(downloadMbps * 0.5));
  const halfUl = Math.max(1, Math.round(uploadMbps * 0.5));
  const halfDlKbps = halfDl * 1024;
  const halfUlKbps = halfUl * 1024;

  const copyValues = async () => {
    const text = `Download Cap: ${halfDl} Mbps (${halfDlKbps} Kbps) | Upload Cap: ${halfUl} Mbps (${halfUlKbps} Kbps)`;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Clipboard fallback ignored
    }
    setCopied(true);
    playFocusTick(sfxEnabled);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <section id="network" className="relative py-20 sm:py-24 border-t border-white/[0.06]">
      <div className="mx-auto max-w-7xl px-5 sm:px-8 space-y-10">
        {/* Heading */}
        <div className="space-y-2.5 max-w-2xl">
          <div className="inline-flex items-center gap-2 font-mono text-xs tracking-[0.18em] text-[#38bdf8]">
            <Wifi className="h-3.5 w-3.5" />
            NETWORK & ROUTER QOS COMPANION
          </div>
          <h2 className="font-display text-3xl sm:text-5xl font-bold tracking-tight text-[#f4f4f5]">
            Lower Ping. Zero Bufferbloat.
          </h2>
          <p className="text-sm sm:text-base text-[#a1a1aa]">
            Tags outgoing game packets with <span className="font-mono text-[#f4f4f5]">DSCP 46</span>{' '}
            Expedited Forwarding while Gaming Mode is active, and calculates exact 50% router caps so
            downloads never spike your match ping.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left: Interactive 50% Bandwidth Calculator */}
          <div className="card-surface lg:col-span-6 rounded-2xl p-6 sm:p-7 flex flex-col justify-between gap-6">
            <div className="space-y-5">
              <div className="flex items-center justify-between border-b border-white/[0.075] pb-4">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#38bdf8]/35 bg-[#38bdf8]/12 text-[#38bdf8]">
                    <Router className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="font-mono text-xs text-[#71717a]">INTERACTIVE CALCULATOR</div>
                    <div className="font-display text-xl font-bold text-[#f4f4f5]">
                      50% Bandwidth Cap
                    </div>
                  </div>
                </div>
                <span className="rounded-full border border-[#38bdf8]/35 bg-[#38bdf8]/12 px-2.5 py-1 font-mono text-xs font-semibold text-[#38bdf8]">
                  Try it live
                </span>
              </div>

              {/* Inputs */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <label className="space-y-1.5 block">
                  <span className="font-mono text-xs text-[#a1a1aa]">FULL DOWNLOAD (MBPS)</span>
                  <input
                    type="number"
                    min={1}
                    max={10000}
                    value={downloadMbps}
                    onChange={(e) => setDownloadMbps(Math.max(1, Number(e.target.value) || 0))}
                    className="w-full rounded-xl border border-white/[0.12] bg-[#09090b] px-4 py-3 font-mono text-lg font-semibold text-[#f4f4f5] outline-none transition focus:border-[#38bdf8]"
                  />
                </label>
                <label className="space-y-1.5 block">
                  <span className="font-mono text-xs text-[#a1a1aa]">FULL UPLOAD (MBPS)</span>
                  <input
                    type="number"
                    min={1}
                    max={10000}
                    value={uploadMbps}
                    onChange={(e) => setUploadMbps(Math.max(1, Number(e.target.value) || 0))}
                    className="w-full rounded-xl border border-white/[0.12] bg-[#09090b] px-4 py-3 font-mono text-lg font-semibold text-[#f4f4f5] outline-none transition focus:border-[#38bdf8]"
                  />
                </label>
              </div>

              {/* Quick Speed Presets */}
              <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
                <span className="text-[#71717a] mr-1">Presets:</span>
                {[
                  { label: '50 / 15', dl: 50, ul: 15 },
                  { label: '100 / 40', dl: 100, ul: 40 },
                  { label: '300 / 100', dl: 300, ul: 100 },
                  { label: '1000 / 500', dl: 1000, ul: 500 }
                ].map((p) => (
                  <button
                    key={p.label}
                    type="button"
                    onClick={() => {
                      setDownloadMbps(p.dl);
                      setUploadMbps(p.ul);
                      playFocusTick(sfxEnabled);
                    }}
                    className="cursor-pointer rounded-lg border border-white/[0.08] bg-[#1b1b21] px-2.5 py-1 text-[#a1a1aa] transition hover:border-[#38bdf8]/40 hover:text-[#f4f4f5]"
                  >
                    {p.label}
                  </button>
                ))}
              </div>

              {/* Results */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-[#22c55e]/35 bg-[#22c55e]/[0.07] p-4">
                  <div className="font-mono text-xs text-[#a1a1aa]">DOWNLOAD CAP (OTHER DEVICES)</div>
                  <div className="mt-1 font-display text-3xl font-bold text-[#22c55e] tabular-nums">
                    {halfDl} <span className="text-sm font-mono font-medium">Mbps</span>
                  </div>
                  <div className="mt-0.5 font-mono text-xs text-[#a1a1aa]">
                    {halfDlKbps.toLocaleString()} Kbps
                  </div>
                </div>
                <div className="rounded-xl border border-[#38bdf8]/35 bg-[#38bdf8]/[0.07] p-4">
                  <div className="font-mono text-xs text-[#a1a1aa]">UPLOAD CAP (OTHER DEVICES)</div>
                  <div className="mt-1 font-display text-3xl font-bold text-[#38bdf8] tabular-nums">
                    {halfUl} <span className="text-sm font-mono font-medium">Mbps</span>
                  </div>
                  <div className="mt-0.5 font-mono text-xs text-[#a1a1aa]">
                    {halfUlKbps.toLocaleString()} Kbps
                  </div>
                </div>
              </div>
            </div>

            {/* Router Brand Tips */}
            <div className="space-y-3 border-t border-white/[0.075] pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-1.5">
                  {ROUTERS.map((r, i) => (
                    <button
                      key={r.name}
                      type="button"
                      onClick={() => {
                        setRouterIdx(i);
                        playFocusTick(sfxEnabled);
                      }}
                      className={`cursor-pointer rounded-md px-2.5 py-1 font-mono text-xs font-medium transition ${
                        routerIdx === i
                          ? 'bg-[#38bdf8] text-[#09090b]'
                          : 'border border-white/[0.08] bg-[#1b1b21] text-[#a1a1aa] hover:text-[#f4f4f5]'
                      }`}
                    >
                      {r.name}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={copyValues}
                  className="cursor-pointer flex items-center gap-1.5 rounded-lg border border-white/[0.1] bg-[#1b1b21] px-2.5 py-1 font-mono text-xs text-[#f4f4f5] transition hover:border-[#38bdf8]/40"
                >
                  {copied ? <Check className="h-3.5 w-3.5 text-[#22c55e]" /> : <Copy className="h-3.5 w-3.5" />}
                  {copied ? 'Copied' : 'Copy'}
                </button>
              </div>
              <p className="text-xs leading-relaxed text-[#a1a1aa]">{ROUTERS[routerIdx].tip}</p>
            </div>
          </div>

          {/* Right: 20-Probe Latency Burst Visualization */}
          <div className="card-surface lg:col-span-6 rounded-2xl p-6 sm:p-7 flex flex-col justify-between gap-6">
            <div>
              <div className="flex items-center justify-between border-b border-white/[0.075] pb-4">
                <div>
                  <div className="font-mono text-xs text-[#71717a]">PRE-MATCH DIAGNOSTIC</div>
                  <div className="font-display text-xl font-bold text-[#f4f4f5]">
                    20-Probe TCP Burst Test
                  </div>
                </div>
                <span className="rounded-full border border-[#38bdf8]/35 bg-[#38bdf8]/12 px-3 py-1 font-mono text-xs font-semibold text-[#38bdf8]">
                  DSCP 46
                </span>
              </div>

              {/* Bar Chart */}
              <div className="mt-6 rounded-xl border border-white/[0.075] bg-[#09090b] p-5">
                <div className="mb-3 flex items-center justify-between font-mono text-xs text-[#71717a]">
                  <span>LATENCY (MS)</span>
                  <span className="text-[#22c55e]">14 MS AVG · ULTRA STABLE</span>
                </div>
                <div className="relative flex h-44 items-end justify-between gap-1.5 sm:gap-2">
                  <div className="pointer-events-none absolute inset-x-0 bottom-[62%] border-t border-dashed border-[#22c55e]/35" />
                  {PROBES.map((ms, i) => (
                    <div
                      key={i}
                      title={`Probe #${i + 1}: ${ms} ms`}
                      className="flex-1 rounded-t-md rounded-b-sm transition-transform duration-200 hover:scale-y-110"
                      style={{
                        height: `${(ms / 22) * 100}%`,
                        background:
                          i % 3 === 0
                            ? 'linear-gradient(180deg, #34d399 0%, #059669 100%)'
                            : 'linear-gradient(180deg, #38bdf8 0%, #0284c7 100%)'
                      }}
                    />
                  ))}
                </div>
                <div className="mt-3 flex justify-between font-mono text-[11px] text-[#71717a]">
                  <span>PROBE #1</span>
                  <span>EXPEDITED FORWARDING</span>
                  <span>PROBE #20</span>
                </div>
              </div>

              {/* KPI Row */}
              <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
                {[
                  { label: 'AVG', val: '14 ms', color: '#f4f4f5' },
                  { label: 'JITTER', val: '0.8 ms', color: '#38bdf8' },
                  { label: 'LOSS', val: '0%', color: '#22c55e' },
                  { label: 'GRADE', val: 'A+', color: '#22c55e' }
                ].map((k) => (
                  <div
                    key={k.label}
                    className="rounded-xl border border-white/[0.075] bg-[#1b1b21] p-3 text-center"
                  >
                    <div className="font-mono text-[11px] text-[#71717a]">{k.label}</div>
                    <div
                      className="mt-0.5 font-mono text-lg font-semibold tabular-nums"
                      style={{ color: k.color }}
                    >
                      {k.val}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.075] pt-4 font-mono text-xs text-[#71717a]">
              <span>RFC1918 LAN URL Validation</span>
              <span className="text-[#22c55e]">Auto-removed on exit</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
