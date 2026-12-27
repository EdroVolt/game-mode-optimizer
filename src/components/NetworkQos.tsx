import React, { useCallback, useEffect, useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  Gauge,
  RefreshCw,
  Router,
  ShieldAlert,
  ShieldCheck,
  Wifi
} from 'lucide-react';
import type {
  AppSettings,
  AppState,
  RouterBrandHint,
  RouterNetworkInfo
} from '../../electron/types';

interface NetworkQosProps {
  appState: AppState;
  onUpdateSettings: (partial: Partial<AppSettings>) => Promise<void>;
}

type GuideTab = 'TP-Link' | 'Huawei / ZTE' | 'ASUS' | 'Netgear' | 'Generic';

const GUIDE_TABS: GuideTab[] = ['TP-Link', 'Huawei / ZTE', 'ASUS', 'Netgear', 'Generic'];

function brandToGuideTab(brand: RouterBrandHint | undefined): GuideTab {
  if (brand === 'TP-Link') return 'TP-Link';
  if (brand === 'Huawei' || brand === 'ZTE') return 'Huawei / ZTE';
  if (brand === 'ASUS') return 'ASUS';
  if (brand === 'Netgear') return 'Netgear';
  return 'Generic';
}

function computeHalf(val: string): { mbps: number | null; kbps: number | null } {
  const num = Number(val);
  if (!val.trim() || !Number.isFinite(num) || num <= 0) {
    return { mbps: null, kbps: null };
  }
  const half = Math.round((num / 2) * 10) / 10;
  return { mbps: half, kbps: Math.round(half * 1000) };
}

export function NetworkQos({ appState, onUpdateSettings }: NetworkQosProps) {
  const [info, setInfo] = useState<RouterNetworkInfo | null>(null);
  const [loadingInfo, setLoadingInfo] = useState(true);
  const [selectedGuide, setSelectedGuide] = useState<GuideTab>('Generic');
  const [downInput, setDownInput] = useState('');
  const [upInput, setUpInput] = useState('');
  const [testingSpeed, setTestingSpeed] = useState(false);
  const [speedError, setSpeedError] = useState<string | null>(null);
  const [lastTestedAt, setLastTestedAt] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [openError, setOpenError] = useState<string | null>(null);

  const loadRouterInfo = useCallback(async () => {
    setLoadingInfo(true);
    setOpenError(null);
    try {
      const res = await window.gameModeApi.getRouterNetworkInfo();
      setInfo(res);
      setSelectedGuide(brandToGuideTab(res.routerBrandHint));
    } finally {
      setLoadingInfo(false);
    }
  }, []);

  useEffect(() => {
    void loadRouterInfo();
  }, [loadRouterInfo]);

  const handleCopy = useCallback(async (key: string, value: string | null | undefined) => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 1500);
    } catch {
      // Ignore clipboard failures
    }
  }, []);

  const handleOpenRouter = useCallback(async () => {
    if (!info?.gatewayIp) return;
    setOpenError(null);
    const res = await window.gameModeApi.openRouterAdmin(info.gatewayIp);
    if (!res.ok) {
      setOpenError(res.message || 'Could not open router admin page.');
    }
  }, [info?.gatewayIp]);

  const handleRunSpeedTest = useCallback(async () => {
    setTestingSpeed(true);
    setSpeedError(null);
    try {
      const res = await window.gameModeApi.runSpeedTest();
      if (res.downloadMbps !== null) setDownInput(String(res.downloadMbps));
      if (res.uploadMbps !== null) setUpInput(String(res.uploadMbps));
      if (res.downloadMbps === null && res.uploadMbps === null) {
        setSpeedError('Speed test could not reach Cloudflare. You can enter your Mbps manually below.');
      } else if (res.uploadMbps === null) {
        setSpeedError('Download measured, but upload timed out. Enter upload Mbps manually.');
      } else if (res.downloadMbps === null) {
        setSpeedError('Upload measured, but download timed out. Enter download Mbps manually.');
      }
      setLastTestedAt(new Date(res.testedAt).toLocaleTimeString());
    } catch {
      setSpeedError('Speed test failed. You can enter your Mbps manually below.');
    } finally {
      setTestingSpeed(false);
    }
  }, []);

  const halfDown = computeHalf(downInput);
  const halfUp = computeHalf(upInput);

  const downCapLabel = halfDown.mbps !== null ? `${halfDown.mbps} Mbps (${halfDown.kbps} Kbps)` : '50% of your download speed';
  const upCapLabel = halfUp.mbps !== null ? `${halfUp.mbps} Mbps (${halfUp.kbps} Kbps)` : '50% of your upload speed';
  const dscpCount = appState.snapshot?.appliedDscpPolicies?.length ?? 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-[var(--text-primary)]">
            Network &amp; Router QoS
          </h1>
          <p className="text-xs text-[var(--text-secondary)] mt-1">
            Reserve half your internet speed on your router for other devices and prioritize game packets on Windows.
          </p>
        </div>
        <button
          onClick={() => void loadRouterInfo()}
          disabled={loadingInfo}
          className="btn-subtle inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loadingInfo ? 'animate-spin' : ''}`} />
          Detect Router
        </button>
      </div>

      {/* Network & Router Detection Card */}
      <section className="card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-hairline)] flex items-center justify-center">
              <Router className="h-4 w-4 text-[var(--accent)]" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                Detected Network &amp; Router
              </h2>
              <p className="text-[11px] text-[var(--text-muted)]">
                {info?.adapterName ? `Active adapter: ${info.adapterName}` : loadingInfo ? 'Scanning active network adapter…' : 'No active IPv4 gateway detected'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {info && (
              <span className="inline-flex items-center gap-1.5 rounded-md bg-[var(--bg-elevated)] border border-[var(--border-hairline)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-secondary)]">
                <Wifi className="h-3 w-3 text-[var(--accent)]" />
                {info.routerBrandHint}
              </span>
            )}
            <button
              onClick={() => void handleOpenRouter()}
              disabled={!info?.gatewayIp}
              className="btn-accent inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer disabled:opacity-40"
            >
              Open Router Admin
              <ExternalLink className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {openError && (
          <p className="text-xs text-amber-300 bg-amber-500/10 border border-amber-500/25 rounded-lg px-3 py-2">
            {openError}
          </p>
        )}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-hairline)] p-3 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                Router Gateway
              </div>
              <div className="font-mono text-sm text-[var(--text-primary)] mt-0.5 truncate tabular-nums">
                {info?.gatewayIp || '—'}
              </div>
              {info?.routerTitle && (
                <div className="text-[10px] text-[var(--text-muted)] truncate mt-0.5">
                  {info.routerTitle}
                </div>
              )}
            </div>
            <button
              onClick={() => void handleCopy('gateway', info?.gatewayIp)}
              disabled={!info?.gatewayIp}
              className="btn-subtle h-7 w-7 shrink-0 rounded-md flex items-center justify-center cursor-pointer disabled:opacity-40"
              title="Copy gateway IP"
            >
              {copiedKey === 'gateway' ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
            </button>
          </div>

          <div className="rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-hairline)] p-3 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                This Laptop IP
              </div>
              <div className="font-mono text-sm text-[var(--text-primary)] mt-0.5 truncate tabular-nums">
                {info?.localIp || '—'}
              </div>
              <div className="text-[10px] text-[var(--text-muted)] mt-0.5">
                Keep this IP excluded / prioritized
              </div>
            </div>
            <button
              onClick={() => void handleCopy('localIp', info?.localIp)}
              disabled={!info?.localIp}
              className="btn-subtle h-7 w-7 shrink-0 rounded-md flex items-center justify-center cursor-pointer disabled:opacity-40"
              title="Copy laptop IP"
            >
              {copiedKey === 'localIp' ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
            </button>
          </div>

          <div className="rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-hairline)] p-3 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                This Laptop MAC
              </div>
              <div className="font-mono text-sm text-[var(--text-primary)] mt-0.5 truncate tabular-nums">
                {info?.macAddress || '—'}
              </div>
              <div className="text-[10px] text-[var(--text-muted)] mt-0.5">
                Use for router DHCP reservation
              </div>
            </div>
            <button
              onClick={() => void handleCopy('mac', info?.macAddress)}
              disabled={!info?.macAddress}
              className="btn-subtle h-7 w-7 shrink-0 rounded-md flex items-center justify-center cursor-pointer disabled:opacity-40"
              title="Copy laptop MAC"
            >
              {copiedKey === 'mac' ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
            </button>
          </div>
        </div>
      </section>

      {/* 50% Bandwidth Limit Calculator */}
      <section className="card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-hairline)] flex items-center justify-center">
              <Gauge className="h-4 w-4 text-[var(--accent)]" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                50% Bandwidth Limit Calculator
              </h2>
              <p className="text-[11px] text-[var(--text-muted)]">
                Measure your line speed or enter Mbps manually to get exact 50% router cap values.
              </p>
            </div>
          </div>

          <button
            onClick={() => void handleRunSpeedTest()}
            disabled={testingSpeed}
            className="btn-accent inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${testingSpeed ? 'animate-spin' : ''}`} />
            {testingSpeed ? 'Measuring…' : 'Measure Internet Speed'}
          </button>
        </div>

        {speedError && (
          <p className="text-xs text-amber-300 bg-amber-500/10 border border-amber-500/25 rounded-lg px-3 py-2">
            {speedError}
          </p>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="text-[11px] font-medium text-[var(--text-secondary)]">
              Full Download Speed (Mbps)
            </label>
            <input
              type="number"
              min="0"
              step="0.1"
              value={downInput}
              onChange={(e) => setDownInput(e.target.value)}
              placeholder="e.g. 100"
              className="input-control w-full rounded-lg px-3 py-2 text-sm font-mono tabular-nums"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-[11px] font-medium text-[var(--text-secondary)]">
              Full Upload Speed (Mbps)
            </label>
            <input
              type="number"
              min="0"
              step="0.1"
              value={upInput}
              onChange={(e) => setUpInput(e.target.value)}
              placeholder="e.g. 20"
              className="input-control w-full rounded-lg px-3 py-2 text-sm font-mono tabular-nums"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
          <div className="rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-hairline)] p-3.5 space-y-2">
            <div className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
              Recommended 50% Download Cap
            </div>
            <div className="flex items-center justify-between gap-2">
              <div className="font-mono text-base font-semibold text-[var(--text-primary)] tabular-nums">
                {halfDown.mbps !== null ? `${halfDown.mbps} Mbps` : '—'}
              </div>
              <button
                onClick={() => void handleCopy('halfDownMbps', halfDown.mbps !== null ? String(halfDown.mbps) : null)}
                disabled={halfDown.mbps === null}
                className="btn-subtle inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] cursor-pointer disabled:opacity-40"
              >
                {copiedKey === 'halfDownMbps' ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                Mbps
              </button>
            </div>
            <div className="flex items-center justify-between gap-2 pt-1 border-t border-[var(--border-hairline)]">
              <div className="font-mono text-xs text-[var(--text-secondary)] tabular-nums">
                {halfDown.kbps !== null ? `${halfDown.kbps} Kbps` : '—'}
              </div>
              <button
                onClick={() => void handleCopy('halfDownKbps', halfDown.kbps !== null ? String(halfDown.kbps) : null)}
                disabled={halfDown.kbps === null}
                className="btn-subtle inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] cursor-pointer disabled:opacity-40"
              >
                {copiedKey === 'halfDownKbps' ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                Kbps
              </button>
            </div>
          </div>

          <div className="rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-hairline)] p-3.5 space-y-2">
            <div className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
              Recommended 50% Upload Cap
            </div>
            <div className="flex items-center justify-between gap-2">
              <div className="font-mono text-base font-semibold text-[var(--text-primary)] tabular-nums">
                {halfUp.mbps !== null ? `${halfUp.mbps} Mbps` : '—'}
              </div>
              <button
                onClick={() => void handleCopy('halfUpMbps', halfUp.mbps !== null ? String(halfUp.mbps) : null)}
                disabled={halfUp.mbps === null}
                className="btn-subtle inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] cursor-pointer disabled:opacity-40"
              >
                {copiedKey === 'halfUpMbps' ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                Mbps
              </button>
            </div>
            <div className="flex items-center justify-between gap-2 pt-1 border-t border-[var(--border-hairline)]">
              <div className="font-mono text-xs text-[var(--text-secondary)] tabular-nums">
                {halfUp.kbps !== null ? `${halfUp.kbps} Kbps` : '—'}
              </div>
              <button
                onClick={() => void handleCopy('halfUpKbps', halfUp.kbps !== null ? String(halfUp.kbps) : null)}
                disabled={halfUp.kbps === null}
                className="btn-subtle inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] cursor-pointer disabled:opacity-40"
              >
                {copiedKey === 'halfUpKbps' ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                Kbps
              </button>
            </div>
          </div>
        </div>

        {lastTestedAt && (
          <p className="text-[11px] text-[var(--text-muted)]">
            Last speed test at {lastTestedAt} via Cloudflare.
          </p>
        )}
      </section>

      {/* Step-by-Step Router QoS Guide */}
      <section className="card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              Step-by-Step Router QoS Guide
            </h2>
            <p className="text-[11px] text-[var(--text-muted)]">
              Apply these caps in your router panel to keep half your bandwidth free while gaming.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {GUIDE_TABS.map((tab) => {
            const active = selectedGuide === tab;
            return (
              <button
                key={tab}
                onClick={() => setSelectedGuide(tab)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
                  active
                    ? 'bg-[var(--bg-elevated)] border border-[var(--border-strong)] text-[var(--text-primary)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-white/[0.04] border border-transparent'
                }`}
              >
                {tab}
              </button>
            );
          })}
        </div>

        <div className="rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-hairline)] p-4 text-xs text-[var(--text-secondary)] space-y-2 leading-relaxed">
          {selectedGuide === 'TP-Link' && (
            <ol className="list-decimal list-inside space-y-1.5">
              <li>
                Open <span className="font-mono text-[var(--text-primary)]">http://{info?.gatewayIp || '192.168.1.1'}</span> and sign in to your TP-Link router.
              </li>
              <li>
                Go to <strong className="text-[var(--text-primary)]">Advanced → QoS → Settings</strong> (or <strong className="text-[var(--text-primary)]">Bandwidth Control</strong> on older models).
              </li>
              <li>
                Reserve your laptop IP (<span className="font-mono text-[var(--text-primary)]">{info?.localIp || 'your IP'}</span> / <span className="font-mono text-[var(--text-primary)]">{info?.macAddress || 'your MAC'}</span>) under <strong className="text-[var(--text-primary)]">DHCP → Address Reservation</strong> and set it to High Priority.
              </li>
              <li>
                Create a Bandwidth Control rule for the rest of the Wi-Fi range (or Guest Wi-Fi) with Max Download <span className="font-mono text-[var(--text-primary)]">{downCapLabel}</span> and Max Upload <span className="font-mono text-[var(--text-primary)]">{upCapLabel}</span>.
              </li>
            </ol>
          )}
          {selectedGuide === 'Huawei / ZTE' && (
            <ol className="list-decimal list-inside space-y-1.5">
              <li>
                Open <span className="font-mono text-[var(--text-primary)]">http://{info?.gatewayIp || '192.168.1.1'}</span> and log in using the admin credentials on the router sticker.
              </li>
              <li>
                Look for <strong className="text-[var(--text-primary)]">More Functions → Network Settings → QoS</strong> or <strong className="text-[var(--text-primary)]">Internet → QoS / Bandwidth Limit</strong>.
              </li>
              <li>
                Reserve this laptop&apos;s MAC <span className="font-mono text-[var(--text-primary)]">{info?.macAddress || 'your MAC'}</span> to keep <span className="font-mono text-[var(--text-primary)]">{info?.localIp || 'your IP'}</span> fixed and excluded from throttling.
              </li>
              <li>
                Enable rate limiting for other connected Wi-Fi devices (or the Guest SSID) at Download <span className="font-mono text-[var(--text-primary)]">{downCapLabel}</span> and Upload <span className="font-mono text-[var(--text-primary)]">{upCapLabel}</span>.
              </li>
            </ol>
          )}
          {selectedGuide === 'ASUS' && (
            <ol className="list-decimal list-inside space-y-1.5">
              <li>
                Open <span className="font-mono text-[var(--text-primary)]">http://{info?.gatewayIp || '192.168.1.1'}</span> and navigate to <strong className="text-[var(--text-primary)]">Adaptive QoS → Bandwidth Limiter</strong>.
              </li>
              <li>
                Switch <strong className="text-[var(--text-primary)]">QoS Type</strong> to <strong className="text-[var(--text-primary)]">Bandwidth Limiter</strong> and toggle it On.
              </li>
              <li>
                Add other Wi-Fi devices (or move them to a Guest Network) and set Download to <span className="font-mono text-[var(--text-primary)]">{downCapLabel}</span> and Upload to <span className="font-mono text-[var(--text-primary)]">{upCapLabel}</span>.
              </li>
              <li>
                Leave <span className="font-mono text-[var(--text-primary)]">{info?.localIp || 'your laptop'}</span> (<span className="font-mono text-[var(--text-primary)]">{info?.macAddress || 'your MAC'}</span>) unlimited or give it highest priority in Adaptive QoS.
              </li>
            </ol>
          )}
          {selectedGuide === 'Netgear' && (
            <ol className="list-decimal list-inside space-y-1.5">
              <li>
                Open <span className="font-mono text-[var(--text-primary)]">http://{info?.gatewayIp || '192.168.1.1'}</span> and go to <strong className="text-[var(--text-primary)]">Advanced → Setup → QoS Setup</strong>.
              </li>
              <li>
                Enable <strong className="text-[var(--text-primary)]">Upstream / Downstream QoS</strong> and enter your full measured speeds.
              </li>
              <li>
                Add a priority rule for your laptop MAC <span className="font-mono text-[var(--text-primary)]">{info?.macAddress || 'your MAC'}</span> set to <strong className="text-[var(--text-primary)]">Highest</strong>.
              </li>
              <li>
                If your firmware supports Bandwidth Control / Dynamic QoS, cap other devices to Download <span className="font-mono text-[var(--text-primary)]">{downCapLabel}</span> and Upload <span className="font-mono text-[var(--text-primary)]">{upCapLabel}</span>.
              </li>
            </ol>
          )}
          {selectedGuide === 'Generic' && (
            <ol className="list-decimal list-inside space-y-1.5">
              <li>
                Open <span className="font-mono text-[var(--text-primary)]">http://{info?.gatewayIp || '192.168.1.1'}</span> in your browser and sign in.
              </li>
              <li>
                Reserve this laptop&apos;s IP <span className="font-mono text-[var(--text-primary)]">{info?.localIp || 'your IP'}</span> for MAC <span className="font-mono text-[var(--text-primary)]">{info?.macAddress || 'your MAC'}</span> under LAN / DHCP settings.
              </li>
              <li>
                Find <strong className="text-[var(--text-primary)]">QoS</strong>, <strong className="text-[var(--text-primary)]">Bandwidth Control</strong>, <strong className="text-[var(--text-primary)]">Traffic Shaping</strong>, or <strong className="text-[var(--text-primary)]">Guest Wi-Fi Speed Limit</strong>.
              </li>
              <li>
                Cap other connected devices (or your Guest Wi-Fi) at Download <span className="font-mono text-[var(--text-primary)]">{downCapLabel}</span> and Upload <span className="font-mono text-[var(--text-primary)]">{upCapLabel}</span> while keeping Gaming Mode&apos;s DSCP 46 priority enabled below.
              </li>
            </ol>
          )}
        </div>
      </section>

      {/* Windows Game Packet Priority (DSCP 46) */}
      <section className="card p-5 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                Windows Game Packet Priority (DSCP 46)
              </h2>
              {appState.isAdmin ? (
                <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/10 border border-emerald-500/25 px-2 py-0.5 text-[10px] font-medium text-emerald-300">
                  <ShieldCheck className="h-3 w-3" />
                  Admin Ready
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-md bg-amber-500/10 border border-amber-500/25 px-2 py-0.5 text-[10px] font-medium text-amber-300">
                  <ShieldAlert className="h-3 w-3" />
                  Requires Admin
                </span>
              )}
            </div>
            <p className="text-xs text-[var(--text-secondary)] max-w-2xl">
              Tags outgoing packets from your active/watched game executables with DSCP 46 (Expedited Forwarding) via Windows NetQoS while Gaming Mode is active, and cleanly removes the rules on restore.
            </p>
            {dscpCount > 0 && (
              <p className="text-[11px] text-emerald-300 font-mono">
                {dscpCount} DSCP 46 rule(s) currently active in this session.
              </p>
            )}
          </div>

          <button
            onClick={() =>
              void onUpdateSettings({
                enableWindowsDscpQos: !appState.settings.enableWindowsDscpQos
              })
            }
            role="switch"
            aria-checked={appState.settings.enableWindowsDscpQos}
            className={`relative h-6 w-11 shrink-0 rounded-full border transition cursor-pointer ${
              appState.settings.enableWindowsDscpQos
                ? 'bg-[var(--accent)] border-[var(--accent)]'
                : 'bg-[var(--bg-elevated)] border-[var(--border-strong)]'
            }`}
          >
            <span
              className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition-transform ${
                appState.settings.enableWindowsDscpQos ? 'translate-x-5' : 'translate-x-0.5'
              }`}
            />
          </button>
        </div>
      </section>
    </div>
  );
}
