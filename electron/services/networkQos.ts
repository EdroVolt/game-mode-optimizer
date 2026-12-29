import { execFile } from 'child_process';
import http from 'http';
import https from 'https';
import type { RouterBrandHint, RouterNetworkInfo, SpeedTestResult } from '../types';

const DSCP_POLICY_PREFIX = 'GameModeOptimizer_';

function runEncodedPowerShell(script: string, timeoutMs = 10000): Promise<{ ok: boolean; stdout: string }> {
  return new Promise((resolve) => {
    const encoded = Buffer.from(script, 'utf16le').toString('base64');
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded],
      { timeout: timeoutMs, windowsHide: true },
      (err, stdout) => {
        if (err) {
          resolve({ ok: false, stdout: '' });
          return;
        }
        resolve({ ok: true, stdout: stdout.trim() });
      }
    );
  });
}

export function isPrivateLanIp(ip: string): boolean {
  if (typeof ip !== 'string') return false;
  const trimmed = ip.trim();
  const match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(trimmed);
  if (!match) return false;

  const octets = match.slice(1).map((n) => Number(n));
  if (octets.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return false;

  const [a, b] = octets;
  if (a === 10) return true;
  if (a === 192 && b === 168) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  return false;
}

export function detectRouterBrand(htmlTitleOrHeaders: string): RouterBrandHint {
  const s = (htmlTitleOrHeaders || '').toLowerCase();
  if (/tp-link|tplink|archer|deco|tl-wr|tl-wa|td-w/.test(s)) return 'TP-Link';
  if (/huawei|hg\d{3}|dn\d{4}|echolife|ws\d{3}/.test(s)) return 'Huawei';
  if (/zte|zxhn|f660|f670|h108|h168|h188/.test(s)) return 'ZTE';
  if (/asus|rt-ax|rt-ac|rog rapture|tuf gaming/.test(s)) return 'ASUS';
  if (/netgear|nighthawk|orbi|r7000|r6400/.test(s)) return 'Netgear';
  return 'Generic';
}

export function calculateHalfSpeedCaps(
  downloadMbps: number | null,
  uploadMbps: number | null
): {
  halfDownloadMbps: number | null;
  halfUploadMbps: number | null;
  halfDownloadKbps: number | null;
  halfUploadKbps: number | null;
} {
  const round1 = (v: number) => Math.round(v * 10) / 10;
  const cleanDown =
    downloadMbps !== null && Number.isFinite(downloadMbps) && downloadMbps > 0
      ? downloadMbps
      : null;
  const cleanUp =
    uploadMbps !== null && Number.isFinite(uploadMbps) && uploadMbps > 0
      ? uploadMbps
      : null;

  const halfDownloadMbps = cleanDown !== null ? round1(cleanDown / 2) : null;
  const halfUploadMbps = cleanUp !== null ? round1(cleanUp / 2) : null;
  const halfDownloadKbps = halfDownloadMbps !== null ? Math.round(halfDownloadMbps * 1000) : null;
  const halfUploadKbps = halfUploadMbps !== null ? Math.round(halfUploadMbps * 1000) : null;

  return {
    halfDownloadMbps,
    halfUploadMbps,
    halfDownloadKbps,
    halfUploadKbps
  };
}

function probeRouterHeader(gatewayIp: string): Promise<{ title: string | null; hintSource: string }> {
  return new Promise((resolve) => {
    if (!isPrivateLanIp(gatewayIp)) {
      resolve({ title: null, hintSource: '' });
      return;
    }

    const req = http.get(
      {
        hostname: gatewayIp,
        port: 80,
        path: '/',
        timeout: 2000,
        headers: {
          'User-Agent': 'GameModeOptimizer/5.1'
        }
      },
      (res) => {
        const chunks: Buffer[] = [];
        let total = 0;
        res.on('data', (chunk: Buffer) => {
          if (total < 16384) {
            chunks.push(chunk);
            total += chunk.length;
          }
        });
        res.on('end', () => {
          const body = Buffer.concat(chunks).toString('utf8');
          const titleMatch = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(body);
          const rawTitle = titleMatch ? titleMatch[1].replace(/\s+/g, ' ').trim() : null;
          const serverHeader = String(res.headers.server || '');
          const wwwAuth = String(res.headers['www-authenticate'] || '');
          const hintSource = `${rawTitle || ''} ${serverHeader} ${wwwAuth} ${body.slice(0, 2000)}`;
          resolve({ title: rawTitle || (serverHeader || null), hintSource });
        });
      }
    );

    req.on('timeout', () => {
      req.destroy();
      resolve({ title: null, hintSource: '' });
    });
    req.on('error', () => {
      resolve({ title: null, hintSource: '' });
    });
  });
}

export async function getRouterNetworkInfo(): Promise<RouterNetworkInfo> {
  const script = [
    '$cfg = Get-NetIPConfiguration | Where-Object { $_.IPv4DefaultGateway -ne $null -and $_.NetAdapter.Status -eq "Up" } | Select-Object -First 1',
    'if (-not $cfg) { "{}" ; exit }',
    '$adapter = Get-NetAdapter -InterfaceIndex $cfg.InterfaceIndex -ErrorAction SilentlyContinue',
    '$obj = @{',
    '  adapter = $cfg.InterfaceAlias',
    '  ip = ($cfg.IPv4Address | Select-Object -First 1).IPAddress',
    '  mac = if ($adapter) { $adapter.MacAddress } else { $null }',
    '  gateway = ($cfg.IPv4DefaultGateway | Select-Object -First 1).NextHop',
    '}',
    '$obj | ConvertTo-Json -Compress'
  ].join('\n');

  const res = await runEncodedPowerShell(script, 8000);
  let adapterName: string | null = null;
  let localIp: string | null = null;
  let macAddress: string | null = null;
  let gatewayIp: string | null = null;

  if (res.ok && res.stdout) {
    try {
      const parsed = JSON.parse(res.stdout) as {
        adapter?: string;
        ip?: string;
        mac?: string;
        gateway?: string;
      };
      adapterName = parsed.adapter || null;
      localIp = parsed.ip || null;
      macAddress = parsed.mac || null;
      gatewayIp = parsed.gateway || null;
    } catch {
      // Fall through with nulls
    }
  }

  let routerTitle: string | null = null;
  let routerBrandHint: RouterBrandHint = 'Generic';

  if (gatewayIp && isPrivateLanIp(gatewayIp)) {
    const probe = await probeRouterHeader(gatewayIp);
    routerTitle = probe.title;
    routerBrandHint = detectRouterBrand(probe.hintSource);
  }

  return {
    adapterName,
    localIp,
    macAddress,
    gatewayIp,
    routerBrandHint,
    routerTitle
  };
}

function measureDownloadMbps(url: string, timeoutMs = 10000): Promise<number | null> {
  return new Promise((resolve) => {
    const start = performance.now();
    let bytes = 0;
    let settled = false;

    let hardTimer: NodeJS.Timeout | null = null;
    const finish = (val: number | null) => {
      if (settled) return;
      settled = true;
      if (hardTimer) {
        clearTimeout(hardTimer);
        hardTimer = null;
      }
      resolve(val);
    };

    const req = https.get(
      url,
      {
        timeout: timeoutMs,
        headers: { 'User-Agent': 'GameModeOptimizer/5.1' }
      },
      (res) => {
        if ((res.statusCode || 0) >= 400) {
          res.resume();
          finish(null);
          return;
        }
        res.on('data', (chunk: Buffer) => {
          bytes += chunk.length;
        });
        res.on('end', () => {
          const elapsedSec = (performance.now() - start) / 1000;
          if (elapsedSec <= 0.05 || bytes < 1024) {
            finish(null);
            return;
          }
          const mbps = (bytes * 8) / (elapsedSec * 1_000_000);
          finish(Math.round(mbps * 10) / 10);
        });
      }
    );

    hardTimer = setTimeout(() => {
      req.destroy();
      const elapsedSec = (performance.now() - start) / 1000;
      if (elapsedSec > 0.5 && bytes > 100_000) {
        finish(Math.round(((bytes * 8) / (elapsedSec * 1_000_000)) * 10) / 10);
      } else {
        finish(null);
      }
    }, timeoutMs);

    req.on('timeout', () => {
      req.destroy();
      const elapsedSec = (performance.now() - start) / 1000;
      if (elapsedSec > 0.5 && bytes > 100_000) {
        finish(Math.round(((bytes * 8) / (elapsedSec * 1_000_000)) * 10) / 10);
      } else {
        finish(null);
      }
    });
    req.on('error', () => finish(null));
  });
}

function measureUploadMbps(url: string, payloadBytes = 2_000_000, timeoutMs = 10000): Promise<number | null> {
  return new Promise((resolve) => {
    const payload = Buffer.alloc(payloadBytes, 0);
    const start = performance.now();
    let settled = false;

    let hardTimer: NodeJS.Timeout | null = null;
    const finish = (val: number | null) => {
      if (settled) return;
      settled = true;
      if (hardTimer) {
        clearTimeout(hardTimer);
        hardTimer = null;
      }
      resolve(val);
    };

    const parsed = new URL(url);
    const req = https.request(
      {
        hostname: parsed.hostname,
        path: parsed.pathname + parsed.search,
        method: 'POST',
        timeout: timeoutMs,
        headers: {
          'Content-Type': 'application/octet-stream',
          'Content-Length': payload.length,
          'User-Agent': 'GameModeOptimizer/5.1'
        }
      },
      (res) => {
        res.resume();
        res.on('end', () => {
          if ((res.statusCode || 0) >= 400) {
            finish(null);
            return;
          }
          const elapsedSec = (performance.now() - start) / 1000;
          if (elapsedSec <= 0.05) {
            finish(null);
            return;
          }
          const mbps = (payload.length * 8) / (elapsedSec * 1_000_000);
          finish(Math.round(mbps * 10) / 10);
        });
      }
    );

    hardTimer = setTimeout(() => {
      req.destroy();
      finish(null);
    }, timeoutMs);

    req.on('timeout', () => {
      req.destroy();
      finish(null);
    });
    req.on('error', () => finish(null));
    req.write(payload);
    req.end();
  });
}

export async function runQuickSpeedTest(): Promise<SpeedTestResult> {
  const downloadMbps = await measureDownloadMbps('https://speed.cloudflare.com/__down?bytes=10000000', 10000);
  const uploadMbps = await measureUploadMbps('https://speed.cloudflare.com/__up', 2_000_000, 10000);
  const caps = calculateHalfSpeedCaps(downloadMbps, uploadMbps);

  return {
    downloadMbps,
    uploadMbps,
    ...caps,
    testedAt: new Date().toISOString()
  };
}

function sanitizePolicySuffix(exeName: string): string {
  return exeName.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 48);
}

export async function applyGameDscpPolicies(exeNames: string[]): Promise<string[]> {
  const unique = Array.from(
    new Set(
      exeNames
        .map((n) => n.trim())
        .filter((n) => n.length > 0 && n.toLowerCase().endsWith('.exe'))
    )
  ).slice(0, 10);

  if (unique.length === 0) return [];

  const applied: string[] = [];
  const lines = unique.map((exe) => {
    const policyName = `${DSCP_POLICY_PREFIX}${sanitizePolicySuffix(exe)}`;
    const safeExe = exe.replace(/'/g, "''");
    return [
      `Remove-NetQosPolicy -Name '${policyName}' -Confirm:$false -ErrorAction SilentlyContinue`,
      `try { New-NetQosPolicy -Name '${policyName}' -AppPathNameMatchCondition '${safeExe}' -DSCPAction 46 -NetworkProfile All -ErrorAction Stop | Out-Null; Write-Output '${policyName}' } catch {}`
    ].join('; ');
  });

  const res = await runEncodedPowerShell(lines.join('\n'), 10000);
  if (res.ok && res.stdout) {
    for (const line of res.stdout.split(/\r?\n/)) {
      const name = line.trim();
      if (name.startsWith(DSCP_POLICY_PREFIX)) {
        applied.push(name);
      }
    }
  }
  return applied;
}

export async function removeGameDscpPolicies(): Promise<boolean> {
  const script = `Get-NetQosPolicy -Name '${DSCP_POLICY_PREFIX}*' -ErrorAction SilentlyContinue | Remove-NetQosPolicy -Confirm:$false -ErrorAction SilentlyContinue`;
  const res = await runEncodedPowerShell(script, 10000);
  return res.ok;
}
