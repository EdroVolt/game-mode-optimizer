# GameMode Optimizer

A modern, reversible Windows laptop resource optimizer and controller-friendly game launcher built with Electron, React, TypeScript, and Tailwind CSS v4.

Designed with a restrained **Precision Instrument** carbon-dark UI (Linear / Raycast aesthetic) — zero bloat, zero native C++ addons, and full automatic restoration when you exit a gaming session.

## Key Features

- **Safe Reversible Sessions** — Snapshots power plan, CPU boost/max state, cooling policy, Wi-Fi power saving, Windows Game Mode, transparency, notifications, Game DVR, refresh rate, audio output, and running services to disk before mutating anything. Auto-restores on exit or crash recovery.
- **Latency & Memory Engine** — 0.5 ms / 1.0 ms Windows timer resolution lock (`NtSetTimerResolution`), ISLC-style Standby List cleaner, trim-safe RAM optimization (excludes active games), and **Suspend & Resume** mode (`NtSuspendProcess` / `NtResumeProcess`) that freezes background apps at 0% CPU without closing browser tabs.
- **Laptop Thermal & Battery Guard** — Reversible CPU boost mode, `99%` thermal cap, Active cooling policy (`SYSCOOLPOL`), NVIDIA GPU power limit slider (`nvidia-smi -pl`), battery health reporting, and drain-while-plugged-in alerts.
- **In-Game Overlay HUD & PresentMon FPS** — Click-through, draggable, customizable corner HUD (`Ctrl+Shift+O`) with one-click official **Intel PresentMon** auto-installer for live FPS, 1% lows, and frametime.
- **PS5 Cinema Stage Console Mode** — Full-screen 10-foot controller UI with crisp local Steam hero artwork and transparent logos, dynamic ambient color extraction, directional parallax transitions, spring focus scaling, drifting ambient orbs, synthesized Web Audio SFX, Xbox/PlayStation glyphs, translucent Control Center drawer, and global **`LB + RB + Start`** XInput summon chord.
- **Network & Router QoS Companion + Windows DSCP 46** — Auto-detects your active adapter, local IP, MAC address, and router gateway, runs a quick Cloudflare speed test to calculate exact 50% Mbps/Kbps caps for other Wi-Fi devices with brand-specific router guides, and applies reversible Windows NetQoS **DSCP 46** game packet priority during sessions.
- **Unified Games Hub** — Scans **Steam**, **Epic Games**, **Riot Games**, **Xbox / PC Game Pass**, and **GOG Galaxy** libraries with per-game performance presets (*Global Default*, *Competitive FPS*, *Cool & Quiet*).
- **Smart Thermal Advisor & Session Timelines** — Post-session CPU/GPU temperature graphs, side-by-side session comparison, CSV/JSON export, and 1-click optimization suggestions.
- **Windows Startup Apps Manager** — Inspect and reversibly disable `HKCU` / `HKLM` Run entries with local backups.
- **Pre-Match Network Burst Test** — 20-probe TCP latency test reporting Min / Avg / P99 / Max / Jitter / Loss and connection grade.

## Development

```bash
npm install
npm run dev       # Hot-reload Electron + Vite dev mode
npm test          # Compile Electron TS and run node --test suite
npm run build     # Production build (dist-electron/ + dist/)
npm run package:win  # Build Windows NSIS installer in release/
```

## Releases & CI

Push a version tag (e.g. `v5.3.0`) to trigger `.github/workflows/release.yml`, which runs type-checks, tests, builds the NSIS installer, and attaches it to the GitHub Release.

## License

MIT
