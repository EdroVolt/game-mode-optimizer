# Contributing to GameMode Optimizer

Thank you for helping improve GameMode Optimizer!

## Development Setup
- **OS:** Windows 10/11 (x64)
- **Node.js:** 22+ (CI runs 24)

```powershell
npm ci
npm run dev
```

## Quality Gates
Before opening a pull request, run the full check suite:

```powershell
npm run check
```

This runs:
1. `npm run lint` — ESLint 9 + `typescript-eslint` + `react-hooks` rules
2. `npm run typecheck` — `tsc` for both Electron main and React renderer
3. `npm test` — Node built-in unit tests under `tests/*.test.js`
4. `npm run test:ui` — Vitest + Testing Library renderer component tests under `tests/ui/`
5. `npm run build` — Production Electron + Vite build (no >500 kB chunk warnings)

## Reversibility Rule
Every optimization that modifies Windows state (power plans, registry keys, services, display mode, HDR, audio device, process affinity/priority, or NetQoS rules) **must**:
1. Snapshot the original value to `session-snapshot.json` before changing it.
2. Restore the original value on manual restore, game exit, app exit, and crash recovery.
3. Have a unit test covering engage + restore in `tests/sessionManager.test.js`.

## Release Process
```powershell
node scripts/release-bump.js <x.y.z>
# Update CHANGELOG.md, commit, then push tag v<x.y.z>
```
Pushing a `v*` tag triggers `.github/workflows/release.yml`, which builds the NSIS installer, generates `SHA256SUMS.txt`, and publishes a GitHub Release.
