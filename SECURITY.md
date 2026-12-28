# Security Policy

## Supported Versions

| Version | Supported |
| --- | :---: |
| `8.x` | Yes |
| `< 8.0` | No (please upgrade) |

## Reporting a Vulnerability

If you discover a security issue (for example, command injection in a Windows helper, unsafe IPC input handling, or an updater integrity bypass), please do **not** open a public issue with exploit details.

Instead, report it privately via GitHub Security Advisories:
https://github.com/EdroVolt/game-mode-optimizer/security/advisories/new

## Security Architecture Notes
- **Context Isolation & Sandboxing**: Renderer windows run with `contextIsolation: true`, `nodeIntegration: false`, and `sandbox: true`, communicating strictly through `electron/preload.ts`.
- **Content Security Policy & Navigation Guards**: External window popups and unexpected navigations are blocked.
- **Strict URL Allowlists**: Router admin launches enforce RFC1918 IPv4 addresses (`isPrivateLanIp()`), and the self-updater only accepts GitHub release URLs for `EdroVolt/game-mode-optimizer` with SHA-256 verification against `SHA256SUMS.txt`.
- **No Native Shell Interpolation**: Child processes use `execFile` / `spawn` without `shell: true`, and PowerShell scripts are Base64-encoded UTF-16LE with escaped parameters.
