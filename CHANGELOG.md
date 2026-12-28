# Changelog

All notable changes to **GameMode Optimizer** are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/).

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
