import net from 'net';
import type { NetworkBurstResult, NetworkTelemetry } from '../types';

const MAX_SAMPLES = 10;

export function computeBurstStats(
  host: string,
  samples: (number | null)[]
): NetworkBurstResult {
  const sent = samples.length;
  const valid = samples.filter((s): s is number => s !== null && Number.isFinite(s));
  const received = valid.length;
  const packetLossPercent = sent > 0 ? Math.round(((sent - received) / sent) * 100) : 0;

  if (valid.length === 0) {
    return {
      host,
      sent,
      received: 0,
      packetLossPercent: 100,
      minMs: null,
      avgMs: null,
      p99Ms: null,
      maxMs: null,
      jitterMs: null,
      grade: 'Poor'
    };
  }

  const sorted = [...valid].sort((a, b) => a - b);
  const minMs = sorted[0];
  const maxMs = sorted[sorted.length - 1];
  const avgMs = Math.round(valid.reduce((a, b) => a + b, 0) / valid.length);
  const p99Ms = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.99))];

  let jitterMs = 0;
  if (valid.length >= 2) {
    let diffSum = 0;
    for (let i = 1; i < valid.length; i++) {
      diffSum += Math.abs(valid[i] - valid[i - 1]);
    }
    jitterMs = Math.round(diffSum / (valid.length - 1));
  }

  let grade: NetworkBurstResult['grade'] = 'Poor';
  if (packetLossPercent === 0 && avgMs < 40 && jitterMs < 8) grade = 'Excellent';
  else if (packetLossPercent <= 5 && avgMs < 75 && jitterMs < 20) grade = 'Good';
  else if (packetLossPercent <= 10 && avgMs < 130) grade = 'Fair';

  return {
    host,
    sent,
    received,
    packetLossPercent,
    minMs,
    avgMs,
    p99Ms,
    maxMs,
    jitterMs,
    grade
  };
}

export class NetworkMonitor {
  private samples: (number | null)[] = [];
  private lastHost = '';

  public reset(): void {
    this.samples = [];
  }

  public async probe(host = '1.1.1.1', port = 443, timeoutMs = 1500): Promise<NetworkTelemetry> {
    const targetHost = host.trim() || '1.1.1.1';
    if (targetHost !== this.lastHost) {
      this.samples = [];
      this.lastHost = targetHost;
    }

    const rtt = await this.tcpPing(targetHost, port, timeoutMs);
    this.samples.push(rtt);
    if (this.samples.length > MAX_SAMPLES) {
      this.samples.shift();
    }

    const stats = computeBurstStats(targetHost, this.samples);
    return {
      host: targetHost,
      pingMs: rtt,
      jitterMs: stats.jitterMs,
      packetLossPercent: stats.packetLossPercent
    };
  }

  public async runBurstTest(
    host = '1.1.1.1',
    count = 20,
    port = 443
  ): Promise<NetworkBurstResult> {
    const targetHost = host.trim() || '1.1.1.1';
    const results: (number | null)[] = [];

    for (let i = 0; i < count; i++) {
      results.push(await this.tcpPing(targetHost, port, 1200));
      if (i < count - 1) {
        await new Promise((r) => setTimeout(r, 80));
      }
    }

    return computeBurstStats(targetHost, results);
  }

  private tcpPing(host: string, port: number, timeoutMs: number): Promise<number | null> {
    return new Promise((resolve) => {
      const start = process.hrtime.bigint();
      let settled = false;
      const socket = new net.Socket();

      const finish = (val: number | null) => {
        if (settled) return;
        settled = true;
        socket.removeAllListeners();
        socket.destroy();
        resolve(val);
      };

      socket.setTimeout(timeoutMs);
      socket.once('connect', () => {
        const ms = Number(process.hrtime.bigint() - start) / 1e6;
        finish(Math.max(1, Math.round(ms)));
      });
      socket.once('timeout', () => finish(null));
      socket.once('error', () => finish(null));

      try {
        socket.connect(port, host);
      } catch {
        finish(null);
      }
    });
  }
}
