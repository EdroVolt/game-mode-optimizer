<div align="center">

<img src="./build/icon.png" alt="GameMode Optimizer" width="84" />

# GameMode Optimizer

**A modern, reversible Windows laptop resource optimizer and PS5-inspired console launcher.**

[![Latest Release](https://img.shields.io/github/v/release/EdroVolt/game-mode-optimizer?style=flat-square&color=38bdf8&label=release)](https://github.com/EdroVolt/game-mode-optimizer/releases/latest)
[![Build & Release](https://img.shields.io/github/actions/workflow/status/EdroVolt/game-mode-optimizer/release.yml?style=flat-square&label=CI)](https://github.com/EdroVolt/game-mode-optimizer/actions)
[![Platform](https://img.shields.io/badge/platform-Windows%2010%2F11%20x64-0d0d10?style=flat-square&logo=windows&logoColor=white)](#download--permissions)
[![Stack](https://img.shields.io/badge/Electron%2033%20%7C%20React%2019%20%7C%20TypeScript-1b1b21?style=flat-square)](#tech-stack)
[![License](https://img.shields.io/badge/license-MIT-22c55e?style=flat-square)](#license)

[Download](#download--permissions) · [Features](#features) · [Controls](#shortcuts--controller-controls) · [Architecture](#architecture--safety) · [Development](#local-development) · [Troubleshooting](#troubleshooting)

</div>

---

## Overview

**GameMode Optimizer** prepares your Windows gaming laptop for peak performance and smooth frame pacing in one click—then cleanly restores every single setting when you finish playing or recover from a crash. It combines a restrained **Precision Instrument** carbon-dark desktop workspace with a full-screen **PS5 Cinema Stage** Console Mode, built with **zero native C++ addons** using documented Windows APIs, CLIs, and Electron IPC.

---

## Features

### Reversible Session & Resource Engine
- **Snapshot-First Sessions**: Saves your active power plan, CPU boost mode, max processor state, cooling policy, Wi-Fi power saving, Windows Game Mode, transparency effects, toast notifications, Xbox Game DVR, display refresh rate, default audio output, and running services to `session-snapshot.json` before applying tweaks—and automatically restores them on exit or crash recovery.
- **Suspend & Resume Background Apps**: Freeze configured background apps (`OneDrive`, `Teams`, `Spotify`, etc.) at 0% CPU via `NtSuspendProcess` / `NtResumeProcess` without losing open browser tabs or app state, or optionally close them cleanly.
- **Latency & Memory Engine**: Optional `0.5 ms` / `1.0 ms` Windows timer resolution lock (`NtSetTimerResolution`), ISLC-style Standby List auto-cleaner, and trim-safe working set optimization that automatically excludes active and watched games.
- **P-Core / E-Core Affinity & Process Priority**: Elevate detected game executables (`AboveNormal` / `High`) and optionally pin games to P-cores while shifting background apps to E-cores.

### Laptop Thermals, Display & Audio
- **Thermal & Battery Guard**: Toggle CPU boost mode, `99%` thermal cap, Active cooling policy (`SYSCOOLPOL`), and NVIDIA GPU power limits (`nvidia-smi -pl` with automatic revert). Automatically skips aggressive power tweaks on battery power and alerts if the battery drains while plugged into AC.
- **Battery Health Monitor**: Reads design capacity, full-charge capacity, and battery wear percentage.
- **Display & Audio Automation**: Automatically boosts to your display's highest supported refresh rate during gaming (and optionally lowers to `60 Hz` on battery) and switches to your preferred gaming headset/audio output on engage.

### PS5 Cinema Stage Console Mode
- **True Fullscreen 10-Foot UI**: Auto-enters fullscreen on entry and restores your desktop window on exit.
- **Local Steam Artwork Pipeline**: Reads both flat and nested hashed Steam `librarycache` directories (`library_hero.jpg`, `library_600x900.jpg`, `logo.png`) as instant local data URLs—no blurry upscaled headers—with CDN fallback and custom cover art support.
- **Dynamic Ambient Color & Fluid Motion**: Extracts each game's dominant accent color to tint drifting ambient light orbs, radial glow, focus auras, and the animated Launch Splash checklist. Includes directional hero parallax, staggered spring poster rail (`1.14×` focus wave), diagonal glass sheen sweeps, and `prefers-reduced-motion` support.
- **Console Soundscape & Haptics**: Synthesized Web Audio SFX (focus tick, tab whoosh, confirm chime, launch swell) paired with subtle controller rumble, plus a toggleable mute button in the top bar, System tab, and Control Center.
- **Translucent Control Center**: Press `Menu` / `Options` / `Tab` for an instant slide-over glass panel with live CPU/GPU/RAM/Ping stats, Gaming Mode toggle, HUD toggle, refresh rate, GPU wattage cap, DSCP 46 QoS, audio output, Standby List purge, and UI sound controls.

### Network & Router QoS Companion (`DSCP 46`)
- **Auto-Detected Router Details**: Identifies your active network adapter, local IPv4, MAC address, router gateway, and brand hint (`TP-Link`, `Huawei`, `ZTE`, `ASUS`, `Netgear`, or `Generic`) with a validated 1-click **Open Router Admin** launcher.
- **50% Bandwidth Limit Calculator**: Runs a quick Cloudflare speed test (`10 MB` down / `2 MB` up) or accepts manual Mbps input to calculate exact 50% **Mbps** and **Kbps** caps for other Wi-Fi devices, accompanied by brand-specific router QoS setup guides.
- **Reversible Windows Game Packet Priority**: Tags outgoing packets from active and watched game executables with **DSCP 46** (Expedited Forwarding) via Windows NetQoS while Gaming Mode is active, and cleanly removes the rules on restore.
- **Pre-Match Network Burst Test**: 20-probe TCP latency test reporting Min, Avg, P99, Max, Jitter, Packet Loss, and connection grade.

### Games Hub, In-Game HUD & Analytics
- **Unified Game Scanner & Per-Game Overrides**: Auto-discovers installed games across **Steam**, **Epic Games**, **Riot Games**, **EA**, **Ubisoft**, **Xbox / PC Game Pass**, and **GOG Galaxy** with favorites, hiding, playtime tracking, and full per-game overrides (GPU wattage cap, refresh rate, audio device, timer resolution, auto-show HUD, launch arguments, and extra apps to suspend).
- **Click-Through Overlay HUD & 60s Benchmark Mode**: Draggable, customizable corner overlay (`Ctrl+Shift+O`) with 1-click official **Intel PresentMon** downloader, live SVG frametime/FPS graph with stutter markers, 1% / 0.1% lows, CPU/GPU temp fallback (`Windows Performance Counters` for AMD/Intel GPUs), and 1-click **60s Benchmark** capture saved to Session History.
- **Custom Profiles, Per-Process Rules & Reversible Display/HDR**: Save unlimited named profiles beyond built-in presets, set persistent per-process priority & P/E-core affinity rules, and switch display resolution & Windows HDR reversibly per game or globally.
- **Storage Maintenance, Tray Quick-Launch & Portable Sync**: Categorized cache cleaner (DirectX, NVIDIA, AMD, Steam, Epic, Crash Dumps) with size breakdown and scheduled cleanup, **Quick Launch Favorites** & **Active Profile** radio menu in the system tray, and cloud-folder portable profile sync (`gamemode-portable-bundle.json`).
- **Interactive Session Timeline & Preset Comparison**: Records CPU, GPU temp, watts, throttle events, and FPS across sessions with an interactive multi-series hover chart, side-by-side preset/session comparison deltas, CSV/JSON export, and Smart Thermal Advisor recommendations.
- **Command Palette, Boot Intro & Auto-Updater**: Press `Ctrl+K` anywhere to jump to tabs, run quick actions, or launch games. Features a GSAP + 60fps canvas boot intro (toggleable in Settings & Console Mode) and built-in GitHub Releases update checking & 1-click installer download.
- **Windows Startup Apps Manager**: Inspect and reversibly disable `HKCU` / `HKLM` Run entries with local backups.

---

## Download & Permissions

Download the latest Windows installer from the [**Releases page**](https://github.com/EdroVolt/game-mode-optimizer/releases/latest) (`GameMode Optimizer Setup *.exe`).

The app runs safely as a **Standard User** by default. Click **Elevate** in the top bar (or run as Administrator) to unlock kernel/policy-level optimizations:

| Capability | Standard User | Administrator |
| --- | :---: | :---: |
| Power plans, CPU boost, `99%` cap & Active cooling | ✅ | ✅ |
| Game Mode, transparency, Game DVR & notifications | ✅ | ✅ |
| Suspend/close background apps & trim RAM working sets | ✅ | ✅ |
| Timer resolution lock (`0.5 ms` / `1.0 ms`) | ✅ | ✅ |
| Refresh rate, audio device switching & shader cache clean | ✅ | ✅ |
| Router detection, 50% bandwidth calculator & Console Mode | ✅ | ✅ |
| Pause/restore Windows services (`wuauserv`, `BITS`, `SysMain`) | — | ✅ |
| ISLC-style Standby Memory List purge | — | ✅ |
| NVIDIA GPU power limit control (`nvidia-smi -pl`) | — | ✅ |
| Windows NetQoS **DSCP 46** game packet priority rules | — | ✅ |
| Disable/restore `HKLM` startup entries | — | ✅ |

---

## Shortcuts & Controller Controls

### Global Shortcuts
| Shortcut | Action |
| --- | --- |
| `Ctrl + Shift + G` | Toggle Gaming Mode (Engage / Restore) |
| `Ctrl + Shift + O` | Toggle click-through In-Game Overlay HUD |
| `Ctrl + K` | Open Command Palette (navigation, actions & quick launch) |
| `LB + RB + Start` | Summon app directly into **Console Mode** (XInput chord) |

### Console Mode Navigation
| Xbox | PlayStation | Keyboard | Action |
| --- | --- | --- | --- |
| `D-Pad` / `Left Stick` | `D-Pad` / `Left Stick` | `Arrow Keys` | Navigate games, tiles & drawer rows |
| `A` | `✕` | `Enter` / `Space` | Launch focused game / Select / Toggle |
| `B` | `○` | `Esc` / `Backspace` | Close Control Center / Return to Desktop |
| `X` | `□` | `X` | Cycle per-game optimization preset |
| `Y` | `△` | `Y` | Engage / Restore Gaming Mode |
| `LB` / `RB` | `L1` / `R1` | `Q` / `E` or `[` / `]` | Switch tabs (`Library`, `Performance`, `System`) |
| `Menu` | `Options` | `M` / `Tab` | Open / Close translucent Control Center |

---

## Architecture & Safety

### Session & IPC Flow

```mermaid
flowchart LR
  UI["React 19 Renderer (Desktop + Console + HUD)"] -->|"contextBridge IPC"| Main["Electron Main Process"]
  Main --> SM["SessionManager"]
  SM --> Snap["session-snapshot.json"]
  SM --> Win["Windows Services & CLIs (powercfg, reg, sc, nvidia-smi, NetQoS)"]
  Main --> Tel["Telemetry, PresentMon FPS & GameWatcher"]
  Tel -->|"1.5s Push"| UI
  Snap -->|"Exit or Crash Recovery"| Restore["Full Pre-Game State Restore"]
```

### Project Structure

```text
├── .github/
│   ├── dependabot.yml             # Weekly npm & GitHub Actions update PRs
│   ├── PULL_REQUEST_TEMPLATE.md   # PR verification checklist
│   ├── ISSUE_TEMPLATE/            # Bug report & feature request templates
│   └── workflows/
│       ├── ci.yml                 # Lint, typecheck, test & build on PR / main
│       └── release.yml            # Tag-triggered Windows installer + SHA256SUMS.txt
├── build/
│   ├── icon.ico                   # Packaged Windows application icon
│   └── icon.png                   # High-res icon used in README & installer
├── electron/
│   ├── main.ts                    # Window lifecycle, tray, hotkeys & IPC handlers
│   ├── preload.ts                 # Typed contextBridge API (window.gameModeApi)
│   ├── types.ts                   # Shared TypeScript contracts (main & renderer)
│   └── services/
│       ├── battery.ts             # Battery health & AC drain detection
│       ├── cacheCleaner.ts        # Categorized cache scanner & scheduled cleaner
│       ├── fpsMonitor.ts          # Intel PresentMon, 0.1% lows & benchmark capture
│       ├── gameArtwork.ts         # Cross-launcher artwork lookup & cache
│       ├── gameScanner.ts         # Steam/Epic/Riot/EA/Ubisoft/Xbox/GOG scanner
│       ├── gameWatcher.ts         # Auto-detect running games & trigger sessions
│       ├── logger.ts              # Rotating crash & diagnostic file logger
│       ├── network.ts             # TCP ping monitor & 20-probe burst test
│       ├── networkQos.ts          # Router detection, speed test & DSCP 46 NetQoS
│       ├── portableSync.ts        # Portable cloud-folder profile bundle sync
│       ├── processes.ts           # Safe process enumeration, kill & RAM trimming
│       ├── sessionManager.ts      # Snapshot/restore engine, advisor & history
│       ├── startup.ts             # Reversible HKCU / HKLM startup manager
│       ├── telemetry.ts           # CPU, temp, RAM, nvidia-smi & Win32 GPU perf
│       ├── tweaks.ts              # Power plans, registry tweaks & service control
│       ├── updater.ts             # GitHub Releases updater + SHA-256 verification
│       ├── win32Audio.ts          # Core Audio endpoint listing & switching
│       ├── win32Display.ts        # Display refresh rate, resolution & HDR P/Invoke
│       ├── win32Helper.ts         # Barrel re-export for Win32 helpers
│       ├── win32Process.ts        # Timer lock, standby purge, suspend & affinity
│       ├── win32Ps.ts             # Base64 PowerShell encoding helpers
│       └── xinputListener.ts      # Global LB + RB + Start controller listener
├── scripts/
│   ├── clean-release.js           # Prune old local installers in release/
│   ├── generate-icon.js           # Procedural app icon generator
│   └── release-bump.js            # Sync version in package.json & lockfile
├── src/
│   ├── App.tsx                    # Shell, sidebar nav, lazy routes & updater
│   ├── index.css                  # Carbon-dark design tokens & Cinema motion keyframes
│   ├── components/
│   │   ├── ActivityLog.tsx        # Filterable session event log
│   │   ├── BootIntro.tsx          # GSAP + 60fps canvas 4-act boot intro
│   │   ├── CommandPalette.tsx     # Ctrl+K quick navigation & action launcher
│   │   ├── ConsoleMode.tsx        # PS5 Cinema Stage coordinator
│   │   ├── console/               # PerformanceTab, SystemTab, Drawer & Splash
│   │   ├── Dashboard.tsx          # Telemetry overview, session engage & advisor
│   │   ├── GameAutoDetect.tsx     # Games Hub, favorites & profile override editor
│   │   ├── NetworkQos.tsx         # Router QoS companion & 50% bandwidth calculator
│   │   ├── OverlayHud.tsx         # Click-through customizable corner HUD
│   │   ├── ProcessManager.tsx     # Process groups, suspend/close & safelist
│   │   ├── SessionAnalytics.tsx   # Interactive timeline chart & preset compare
│   │   ├── Sparkline.tsx          # Minimal SVG telemetry sparklines
│   │   ├── StartupManager.tsx     # Windows Run key manager
│   │   ├── SystemTweaks.tsx       # Settings sub-tab coordinator
│   │   └── settings/              # Modular Performance, Thermals, Display, HUD & System tabs
│   ├── hooks/
│   │   └── useGamepadNavigation.ts # Gamepad/keyboard polling, glyphs & haptics
│   └── utils/
│       ├── consoleSounds.ts       # Web Audio synthesized console UI soundscape
│       └── extractDominantColor.ts # Dominant art color extraction for ambient glow
└── tests/
    ├── helpers/mockAdapter.js     # Shared SessionManager mock adapter
    ├── processesAndTweaks.test.js # Processes, CLI parsers, display modes & logger
    ├── scannersAndArtwork.test.js # Multi-launcher scanners, artwork & GameWatcher
    ├── sessionManager.test.js     # Engage/restore, overrides, rules & benchmarks
    ├── telemetryAndNetwork.test.js # GPU/CPU temp, FPS, battery, ping & QoS
    ├── updaterCacheSync.test.js   # Updater SHA-256, cache cleaner & portable sync
    └── ui/components.test.tsx     # Vitest + RTL tests (BootIntro & analytics)
```

### Built-In Safety Guarantees
- **Protected System Processes**: Critical Windows processes (`explorer.exe`, `svchost.exe`, `lsass.exe`, `dwm.exe`, `csrss.exe`, `wininit.exe`, etc.) can never be closed or suspended.
- **Game-Safe RAM Trimming**: Active and watched game executables are always excluded from working-set trims.
- **Crash-Safe Recovery**: If the app or system closes unexpectedly during an active session, a recovery banner prompts one-click restoration from `session-snapshot.json` on next launch.
- **Strict LAN URL Validation**: `isPrivateLanIp()` enforces RFC1918 IPv4 addresses (`10.x.x.x`, `172.16–31.x.x`, `192.168.x.x`) before probing or opening your router admin page in the browser.

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| Desktop Runtime | Electron `^33.3.0` (`contextIsolation: true`, `nodeIntegration: false`) |
| UI Framework | React `^19.0.0`, TypeScript `^5.7.2` |
| Styling & Icons | Tailwind CSS `^4.0.0`, Lucide React `^0.468.0` |
| Build & Bundling | Vite `^6.0.7`, `tsc`, electron-builder `^25.1.8` (NSIS x64) |
| Testing | Node.js built-in test runner (`node --test`) |
| CI / Releases | GitHub Actions (`windows-latest`, Node.js 24) |

---

## Local Development

### Prerequisites
- **Windows 10 or Windows 11 (x64)**
- **Node.js 22+** (CI runs **Node.js 24**) and **npm**

### Quick Start

```powershell
git clone https://github.com/EdroVolt/game-mode-optimizer.git
cd game-mode-optimizer
npm install
npm run dev
```

### Available Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Starts Vite dev server, Electron TS watcher, and Electron with hot reload |
| `npm run build` | Compiles `dist-electron/` and builds the production renderer into `dist/` |
| `npm run build:electron` | Type-checks and compiles Electron main/preload/services TypeScript |
| `npm run build:renderer` | Bundles the React renderer with Vite |
| `npm run check` | Runs lint, typecheck, backend tests, UI tests, and production build |
| `npm run lint` | Runs ESLint 9 across `src/` and `electron/` |
| `npm run typecheck` | Type-checks both `tsconfig.electron.json` and `tsconfig.json` |
| `npm test` | Compiles Electron TypeScript and runs 32 backend tests in `tests/*.test.js` |
| `npm run test:coverage` | Runs backend unit tests with line/branch/function coverage report |
| `npm run test:ui` | Runs Vitest + Testing Library renderer component tests in `tests/ui/` |
| `npm run clean:release` | Prunes old installers in `release/` (keeps latest 2; supports `--dry-run`) |
| `npm run bump -- <x.y.z>` | Syncs version across `package.json` and `package-lock.json` |
| `npm start` | Runs a production build and launches Electron locally |
| `npm run package:win` | Builds the Windows NSIS installer into `release/` |

### Packaging Locally on Windows

To avoid Windows `winCodeSign` symlink privilege errors when code signing is not configured:

```powershell
$env:CSC_IDENTITY_AUTO_DISCOVERY = 'false'
npm run package:win
```

The installer is written to `release\GameMode Optimizer Setup <version>.exe`.

### Testing

Run type-checks and the full unit test suite (covering CSV process parsing, protected process guards, Steam/GOG manifest scanning, flat & nested Steam `librarycache` artwork resolution, `nvidia-smi` parsing, FPS/network burst calculations, router brand detection, RFC1918 LAN IP validation, 50% bandwidth math, battery wear math, advisor insights, and full `SessionManager` engage/restore cycles):

```powershell
npx tsc -p tsconfig.electron.json --noEmit
npx tsc --noEmit
npm test
```

---

## Releases & CI/CD

Pushing a version tag matching `v*` (for example `v5.3.0`) triggers [`.github/workflows/release.yml`](./.github/workflows/release.yml), which:

1. Installs dependencies cleanly via `npm ci` on `windows-latest` (Node.js 24).
2. Type-checks both main and renderer TypeScript projects.
3. Runs the unit test suite (`npm test`).
4. Packages the Windows x64 NSIS installer (`npm run package:win`).
5. Uploads the installer artifact and publishes a GitHub Release with auto-generated release notes.

---

## Troubleshooting

- **Upgrading while an elevated instance is running**: Silent installers cannot overwrite an Administrator-elevated tray process. Right-click **GameMode Optimizer** in the system tray, choose **Quit** (or **Restore & Quit**), and then run the new installer.
- **`winCodeSign` symlink error during local packaging**: Ensure `"signAndEditExecutable": false` remains set in `package.json` and run with `$env:CSC_IDENTITY_AUTO_DISCOVERY = 'false'`.
- **Speed test cannot reach Cloudflare**: Some firewalls or ISPs block `speed.cloudflare.com`. Enter your full download and upload Mbps values manually in the **Network** tab to calculate exact 50% caps.
- **No FPS shown in Overlay HUD**: Open **Settings** and use the 1-click **Download PresentMon** button (or browse to an existing `PresentMon.exe`).
- **Missing DSCP 46 / Standby Purge / GPU Wattage controls**: Those Windows/NVIDIA actions require Administrator privileges—click **Elevate** in the top titlebar.

---

## License

MIT © [EdroVolt](https://github.com/EdroVolt)
