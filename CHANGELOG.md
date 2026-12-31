# Changelog

All notable changes to **GameMode Optimizer** are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/).

## [8.1.0] - 2026-12-31
### Added
- **Active Session Inspector** on Dashboard and Console Mode Control Center showing active tweaks, timer lock, DSCP rules, stopped services, and 1-click per-app **Resume**.
- **Dynamic Mid-Session Guardrails**: optional `autoThermalStepDown` (caps CPU to 99% after sustained throttling) and `autoRestoreOnBatteryUnplug`.
- **LibreHardwareMonitor / OpenHardwareMonitor** WMI CPU temperature reading ahead of Windows thermal zones.
- **Battle.net** game discovery plus Console Mode **Add Custom Game (.exe)** and **Re-fetch Artwork** actions.
- Persistent **Win32Worker** process, streaming `nvidia-smi -lms 1500` telemetry, self-hosted fonts (`@fontsource/*`), lazy-loaded `BootIntro`/GSAP, and disk-backed `gm-art://` custom cover art.
- Crash-safe atomic JSON writes (`atomicFs.ts`), renderer `ErrorBoundary` logging to rotating file logs, and startup cleanup for orphaned custom art and stale update directories.

### Security
- Added runtime `settingsSanitizer.ts`, strict PowerShell priority/affinity allowlists, UUID validation in `setPowerPlan`, trusted `cachedDiscoveredGames` launch resolution, backup-verified startup toggling, fail-closed updater SHA-256 verification, CSV formula injection protection, and tightened CSP/navigation checks.
- Added `npm audit --omit=dev --audit-level=high` in CI and Authenticode signature logging for downloaded updates.

### Changed
- Embedded app icon & version metadata in packaged Windows executable (`signExecutable: false`).
- Split `sessionManager.ts` (`sessionStore.ts`, `profileResolver.ts`), `main.ts` (`electron/ipc/registerIpc.ts`, `customArt.ts`), and `ConsoleMode.tsx` (`HeroBackdrop.tsx`).
- Audited `site/`: gated `ConsoleSandbox` gamepad rAF loop on connection state and validated GitHub release download URLs.

## [8.0.0] - 2026-12-28
### Added
- Live in-game SVG FPS/frametime graph with stutter-dip markers, 1% / 0.1% lows, and 1-click **60s Benchmark Mode** saved to Session History.
- Reversible Display Resolution & Windows HDR control (globally and per game).
- Unlimited named **Custom Profiles** and persistent per-process Priority / P-Core / E-Core affinity rules.
- Categorized **Storage & Game Cache Maintenance** (`DirectX`, `NVIDIA`, `AMD`, `Steam`, `Epic`, `Crash Dumps`) with scheduled auto-cleanup.
- **Portable Profile Sync** (`gamemode-portable-bundle.json`) for cloud-synced folders, stripping machine-local paths.
- Enhanced system tray menu with **Quick Launch Favorites**, **Active Profile** radio switcher, and **60s Benchmark** control.

## [7.0.0] - 2026-12-28
### Added
- Expanded per-game profile overrides (GPU power cap, refresh rate, audio device, timer resolution, auto-show HUD, launch args, extra suspend apps).
- Console Mode & Games Hub polish: favorites, hide/restore, search/filter/sort, playtime & recency stats, and boot intro toggle.
- Interactive multi-series `SessionTimelineChart` and side-by-side `SessionComparePanel` with color-coded deltas.
- Built-in GitHub Releases auto-updater (`electron/services/updater.ts`).
- Windows Performance Counter GPU fallback for AMD/Intel GPUs and WMI thermal zone CPU temperature polling.
- Lazy-loaded renderer route splitting and Vite `manualChunks` configuration.

### Fixed
- Fixed repeating start animation loop in `BootIntro` caused by unstable inline `onComplete` callbacks during live telemetry ticks.

## [6.2.0] - 2026-12-28
### Added
- GSAP + 60fps canvas 4-act boot intro and cinema audio cues.

## [6.1.0] - 2026-12-28
### Added
- Universal game scanner across Steam, Epic, Riot, EA, Ubisoft, Xbox, GOG, and local folders with automatic artwork resolution.
