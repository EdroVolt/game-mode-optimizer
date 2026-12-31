import React from 'react';
import { Check, Code2, Download, ExternalLink, Github, ShieldCheck } from 'lucide-react';
import type { ReleaseInfo } from '../hooks/useLatestRelease';

interface TrustAndDownloadProps {
  release: ReleaseInfo;
}

const CAPABILITIES = [
  { name: 'Power plans, CPU boost, 99% cap & dynamic thermal/battery guardrails', std: true, admin: true },
  { name: 'Suspend/close background apps, 1-click resume & game-safe RAM trims', std: true, admin: true },
  { name: 'Timer resolution lock (0.5 ms / 1.0 ms) via persistent Win32 worker', std: true, admin: true },
  { name: 'Active Session Inspector, refresh rate, audio switch & shader cache clean', std: true, admin: true },
  { name: 'Router detection, 50% bandwidth calculator & Console Mode', std: true, admin: true },
  { name: 'Pause/restore Windows services (wuauserv, BITS, SysMain)', std: false, admin: true },
  { name: 'ISLC-style Standby Memory List purge', std: false, admin: true },
  { name: 'NVIDIA GPU power limit control (nvidia-smi -pl)', std: false, admin: true },
  { name: 'Windows NetQoS DSCP 46 game packet priority rules', std: false, admin: true }
];

export const TrustAndDownload: React.FC<TrustAndDownloadProps> = ({ release }) => {
  return (
    <section id="safety" className="relative py-20 sm:py-24 border-t border-white/[0.06]">
      <div className="mx-auto max-w-7xl px-5 sm:px-8 space-y-16">
        {/* Heading */}
        <div className="space-y-2.5 max-w-2xl">
          <div className="inline-flex items-center gap-2 font-mono text-xs tracking-[0.18em] text-[#22c55e]">
            <ShieldCheck className="h-3.5 w-3.5" />
            TRANSPARENT & OPEN SOURCE
          </div>
          <h2 className="font-display text-3xl sm:text-5xl font-bold tracking-tight text-[#f4f4f5]">
            No sketchy registry hacks.
          </h2>
          <p className="text-sm sm:text-base text-[#a1a1aa]">
            Runs safely as a Standard User by default. Elevate only when you want kernel- or
            policy-level controls like Standby purge, DSCP 46, or NVIDIA wattage limits.
          </p>
        </div>

        {/* Permissions Matrix */}
        <div className="card-surface overflow-hidden rounded-2xl">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-white/[0.08] bg-[#0d0d10] font-mono text-xs text-[#a1a1aa]">
                <tr>
                  <th className="px-6 py-4 font-semibold">CAPABILITY</th>
                  <th className="px-6 py-4 text-center font-semibold">STANDARD USER</th>
                  <th className="px-6 py-4 text-center font-semibold text-[#38bdf8]">
                    ADMINISTRATOR
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {CAPABILITIES.map((row) => (
                  <tr key={row.name} className="transition hover:bg-white/[0.02]">
                    <td className="px-6 py-3.5 text-[#f4f4f5]">{row.name}</td>
                    <td className="px-6 py-3.5 text-center">
                      {row.std ? (
                        <Check className="mx-auto h-4 w-4 text-[#22c55e]" />
                      ) : (
                        <span className="font-mono text-xs text-[#71717a]">—</span>
                      )}
                    </td>
                    <td className="px-6 py-3.5 text-center">
                      {row.admin && <Check className="mx-auto h-4 w-4 text-[#38bdf8]" />}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* 3 Trust Cards */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {[
            {
              icon: Code2,
              title: 'Fast & Offline-Ready',
              desc: 'Persistent Win32 worker, streaming GPU telemetry, self-hosted fonts, and zero native C++ addons. Built for minimal overhead.'
            },
            {
              icon: ShieldCheck,
              title: 'Reversible & Hardened',
              desc: 'Atomic snapshots, Active Session Inspector with 1-click resume, strict input sanitization, and game-safe RAM trimming.'
            },
            {
              icon: Github,
              title: 'MIT Licensed & SHA-256 Verified',
              desc: 'Every Windows installer is compiled transparently by GitHub Actions, and the built-in updater enforces SHA-256 checksums.'
            }
          ].map((c) => {
            const Icon = c.icon;
            return (
              <div key={c.title} className="card-surface rounded-2xl p-6 space-y-2.5">
                <Icon className="h-5 w-5 text-[#22c55e]" />
                <h3 className="font-display text-lg font-bold text-[#f4f4f5]">{c.title}</h3>
                <p className="text-sm leading-relaxed text-[#a1a1aa]">{c.desc}</p>
              </div>
            );
          })}
        </div>

        {/* Final Download CTA */}
        <div className="relative overflow-hidden rounded-3xl border border-[#38bdf8]/35 bg-[#131317] p-8 sm:p-14 text-center shadow-[0_0_90px_rgba(56,189,248,0.12)]">
          <div className="pointer-events-none absolute left-1/2 top-0 h-64 w-[620px] -translate-x-1/2 rounded-full bg-[#38bdf8]/20 blur-[100px]" />

          <div className="relative mx-auto max-w-2xl space-y-6">
            <div className="mx-auto h-16 w-16 overflow-hidden rounded-2xl border border-[#38bdf8]/40 shadow-[0_0_40px_rgba(56,189,248,0.3)]">
              <img src="./icon.png" alt="GameMode Optimizer" className="h-full w-full object-cover" />
            </div>

            <h2 className="font-display text-4xl sm:text-5xl font-bold tracking-tight text-[#f4f4f5]">
              Ready for smoother frames?
            </h2>

            <p className="text-base text-[#a1a1aa]">
              Download the latest Windows 10/11 x64 installer. Free, open source, and 100%
              reversible.
            </p>

            <div className="flex flex-wrap items-center justify-center gap-3.5 pt-2">
              <a
                href={release.downloadUrl}
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-2.5 rounded-xl bg-[#38bdf8] px-7 py-4 font-display text-base font-bold text-[#09090b] shadow-[0_0_40px_rgba(56,189,248,0.32)] transition hover:brightness-110 active:scale-[0.98]"
              >
                <Download className="h-5 w-5" />
                <span>Download {release.version} (.exe)</span>
              </a>

              <a
                href="https://github.com/EdroVolt/game-mode-optimizer"
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-2 rounded-xl border border-white/[0.14] bg-[#0d0d10] px-6 py-4 text-sm font-semibold text-[#f4f4f5] transition hover:border-white/30"
              >
                <Github className="h-4 w-4" />
                <span>View on GitHub</span>
                <ExternalLink className="h-3.5 w-3.5 text-[#71717a]" />
              </a>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 pt-2 font-mono text-xs text-[#71717a]">
              <a
                href={release.checksumUrl}
                target="_blank"
                rel="noreferrer"
                className="underline decoration-white/20 underline-offset-4 transition hover:text-[#f4f4f5]"
              >
                SHA256SUMS.txt
              </a>
              <span>·</span>
              <span>MIT License</span>
              <span>·</span>
              <span>{release.publishedAt ? `Released ${release.publishedAt}` : 'GitHub Releases'}</span>
            </div>
          </div>
        </div>

        {/* Footer */}
        <footer className="flex flex-col sm:flex-row items-center justify-between gap-4 border-t border-white/[0.06] pt-8 text-xs font-mono text-[#71717a]">
          <div className="flex items-center gap-2.5">
            <img src="./icon.png" alt="" className="h-5 w-5 rounded" />
            <span>GameMode Optimizer · MIT © EdroVolt</span>
          </div>
          <div className="flex items-center gap-6">
            <a
              href="https://github.com/EdroVolt/game-mode-optimizer/releases"
              target="_blank"
              rel="noreferrer"
              className="transition hover:text-[#f4f4f5]"
            >
              Releases
            </a>
            <a
              href="https://github.com/EdroVolt/game-mode-optimizer/issues"
              target="_blank"
              rel="noreferrer"
              className="transition hover:text-[#f4f4f5]"
            >
              Issues
            </a>
            <a
              href="https://github.com/EdroVolt/game-mode-optimizer"
              target="_blank"
              rel="noreferrer"
              className="transition hover:text-[#f4f4f5]"
            >
              Source
            </a>
          </div>
        </footer>
      </div>
    </section>
  );
};
