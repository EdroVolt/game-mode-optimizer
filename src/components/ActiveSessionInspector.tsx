import React from 'react';
import { Play, Shield, Timer, Wifi, Zap } from 'lucide-react';
import type { SessionSnapshot } from '../../electron/types';

interface ActiveSessionInspectorProps {
  snapshot: SessionSnapshot;
  activePowerPlanName?: string | null;
  onResumeSuspended: (exeName: string) => void;
}

export const ActiveSessionInspector: React.FC<ActiveSessionInspectorProps> = ({
  snapshot,
  activePowerPlanName,
  onResumeSuspended
}) => {
  const suspended = snapshot.suspendedProcesses || [];
  const services = snapshot.stoppedServices || [];
  const dscpCount = snapshot.appliedDscpPolicies?.length ?? 0;
  const hasTimer = snapshot.timerResolutionActiveMs > 0;
  const hasResChange = Boolean(snapshot.originalResolution);
  const hasHzChange = Boolean(snapshot.originalRefreshHz && snapshot.originalRefreshHz > 0);
  const hasHdrChange =
    snapshot.originalHdrEnabled !== null && snapshot.originalHdrEnabled !== undefined;

  return (
    <section
      className="card p-4 space-y-3"
      aria-label="Active Session Inspector"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-[12px] font-semibold text-[var(--text-primary)]">
          What&apos;s changed right now
        </div>
        <span className="font-mono text-[10px] text-emerald-400">
          All changes revert automatically on restore
        </span>
      </div>

      <div className="flex flex-wrap gap-2 text-[11px] font-mono">
        {activePowerPlanName && (
          <span className="inline-flex items-center gap-1.5 rounded-md bg-white/[0.05] border border-[var(--border-hairline)] px-2.5 py-1 text-[var(--text-secondary)]">
            <Zap className="h-3 w-3 text-emerald-400" />
            {activePowerPlanName}
          </span>
        )}
        {hasTimer && (
          <span className="inline-flex items-center gap-1.5 rounded-md bg-white/[0.05] border border-[var(--border-hairline)] px-2.5 py-1 text-[var(--text-secondary)]">
            <Timer className="h-3 w-3 text-[var(--accent)]" />
            Timer {snapshot.timerResolutionActiveMs}ms
          </span>
        )}
        {dscpCount > 0 && (
          <span className="inline-flex items-center gap-1.5 rounded-md bg-white/[0.05] border border-[var(--border-hairline)] px-2.5 py-1 text-[var(--text-secondary)]">
            <Wifi className="h-3 w-3 text-emerald-400" />
            DSCP 46 ({dscpCount})
          </span>
        )}
        {hasResChange && (
          <span className="inline-flex items-center gap-1.5 rounded-md bg-white/[0.05] border border-[var(--border-hairline)] px-2.5 py-1 text-[var(--text-secondary)]">
            Display overridden (orig {snapshot.originalResolution!.width}×
            {snapshot.originalResolution!.height})
          </span>
        )}
        {!hasResChange && hasHzChange && (
          <span className="inline-flex items-center gap-1.5 rounded-md bg-white/[0.05] border border-[var(--border-hairline)] px-2.5 py-1 text-[var(--text-secondary)]">
            Refresh rate saved ({snapshot.originalRefreshHz} Hz)
          </span>
        )}
        {hasHdrChange && (
          <span className="inline-flex items-center gap-1.5 rounded-md bg-white/[0.05] border border-[var(--border-hairline)] px-2.5 py-1 text-[var(--text-secondary)]">
            HDR saved ({snapshot.originalHdrEnabled ? 'On' : 'Off'})
          </span>
        )}
        {services.length > 0 && (
          <span className="inline-flex items-center gap-1.5 rounded-md bg-white/[0.05] border border-[var(--border-hairline)] px-2.5 py-1 text-[var(--text-secondary)]">
            <Shield className="h-3 w-3 text-amber-400" />
            Paused: {services.join(', ')}
          </span>
        )}
      </div>

      {suspended.length > 0 && (
        <div className="pt-2 border-t border-[var(--border-hairline)] space-y-2">
          <div className="text-[11px] font-medium text-[var(--text-muted)]">
            Suspended apps ({suspended.length}) — click to resume individually
          </div>
          <div className="flex flex-wrap gap-2">
            {suspended.map((exe) => (
              <button
                key={exe}
                type="button"
                onClick={() => onResumeSuspended(exe)}
                className="btn-subtle inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[11px] font-mono text-[var(--text-primary)] hover:border-emerald-400/50 cursor-pointer transition"
              >
                <span>{exe}</span>
                <span className="inline-flex items-center gap-0.5 text-emerald-400 font-sans font-semibold">
                  <Play className="h-2.5 w-2.5" /> Resume
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </section>
  );
};
