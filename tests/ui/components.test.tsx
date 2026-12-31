import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SessionSnapshot, SessionSummary, TelemetrySnapshot } from '../../electron/types';
import { ActiveSessionInspector } from '../../src/components/ActiveSessionInspector';
import { ErrorBoundary } from '../../src/components/ErrorBoundary';
import { SessionComparePanel, SessionTimelineChart } from '../../src/components/SessionAnalytics';
import { TelemetryProvider, useTelemetry } from '../../src/context/TelemetryContext';

const timelineCalls = vi.hoisted(() => ({ created: 0 }));

vi.mock('gsap', () => {
  const makeTl = () => {
    const tl = {
      fromTo: vi.fn(() => tl),
      to: vi.fn(() => tl),
      kill: vi.fn()
    };
    return tl;
  };
  return {
    default: {
      timeline: vi.fn((opts?: { onComplete?: () => void }) => {
        timelineCalls.created++;
        const tl = makeTl();
        if (opts?.onComplete) {
          // Simulate completion async on microtask without infinite loop
          queueMicrotask(opts.onComplete);
        }
        return tl;
      }),
      context: vi.fn((cb: () => void) => {
        cb();
        return { revert: vi.fn() };
      }),
      set: vi.fn(),
      to: vi.fn()
    }
  };
});

import { BootIntro } from '../../src/components/BootIntro';

afterEach(() => {
  cleanup();
  timelineCalls.created = 0;
});

describe('BootIntro', () => {
  it('does not restart animation timeline when parent re-renders with inline onComplete', async () => {
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: () => ({ matches: true })
    });

    const onDone = vi.fn();
    const { rerender } = render(<BootIntro variant="desktop" onComplete={() => onDone()} />);
    const initialCount = timelineCalls.created;

    // Re-render repeatedly with fresh inline arrow functions (simulating live telemetry ticks)
    rerender(<BootIntro variant="desktop" onComplete={() => onDone()} />);
    rerender(<BootIntro variant="desktop" onComplete={() => onDone()} />);

    expect(timelineCalls.created).toBe(initialCount);
    await new Promise((r) => setTimeout(r, 10));
    expect(onDone).toHaveBeenCalledTimes(1);
  });
});

describe('SessionAnalytics', () => {
  const sessionA: SessionSummary = {
    id: 'run-a',
    startedAt: '2026-12-28T10:00:00Z',
    endedAt: '2026-12-28T10:10:00Z',
    durationSec: 600,
    trigger: 'auto',
    detectedGame: 'cs2.exe',
    peakGpuTempC: 84,
    peakCpuPercent: 85,
    avgCpuPercent: 52,
    peakRamPercent: 72,
    ramFreedMB: 400,
    standbyPurges: 1,
    avgFps: 140,
    low1PercentFps: 90,
    low01PercentFps: 65,
    stutterCount: 4,
    throttleEvents: 2,
    appliedProfilePreset: 'competitive',
    timeline: [
      { tSec: 0, cpu: 40, gpuTemp: 62, watts: 55, fps: 135 },
      { tSec: 30, cpu: 55, gpuTemp: 76, watts: 72, fps: 145 },
      { tSec: 60, cpu: 60, gpuTemp: 84, watts: 78, fps: 140 }
    ]
  };

  const sessionB: SessionSummary = {
    ...sessionA,
    id: 'run-b',
    peakGpuTempC: 76,
    avgFps: 155,
    low1PercentFps: 108,
    low01PercentFps: 80,
    stutterCount: 1,
    throttleEvents: 0,
    appliedProfilePreset: 'thermal_cool'
  };

  it('renders SessionTimelineChart and toggles series pills', () => {
    const onClose = vi.fn();
    render(<SessionTimelineChart session={sessionA} onClose={onClose} />);
    expect(screen.getByText('cs2.exe')).toBeTruthy();
    expect(screen.getByText('4 stutters')).toBeTruthy();

    const fpsPill = screen.getByRole('button', { name: 'FPS' });
    fireEvent.click(fpsPill);
    expect(fpsPill.className).toContain('opacity-60');

    fireEvent.click(screen.getByLabelText('Close timeline'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('renders SessionComparePanel deltas and triggers swap/clear callbacks', () => {
    const onSwap = vi.fn();
    const onClear = vi.fn();
    render(
      <SessionComparePanel
        sessionA={sessionA}
        sessionB={sessionB}
        onSwap={onSwap}
        onClear={onClear}
      />
    );
    expect(screen.getAllByText('+15').length).toBeGreaterThanOrEqual(1); // Avg FPS & 0.1% Low deltas
    expect(screen.getByText('-8°C')).toBeTruthy(); // Peak GPU temp delta
    expect(screen.getByText('-3')).toBeTruthy(); // Stutters delta

    fireEvent.click(screen.getByRole('button', { name: /Swap/i }));
    expect(onSwap).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: /Clear/i }));
    expect(onClear).toHaveBeenCalledTimes(1);
  });
});

describe('ErrorBoundary', () => {
  it('catches render errors and forwards details to logRendererError', () => {
    const logSpy = vi.fn();
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    Object.defineProperty(window, 'gameModeApi', {
      configurable: true,
      writable: true,
      value: { logRendererError: logSpy }
    });

    const Bomb: React.FC = () => {
      throw new Error('kaboom-ui-test');
    };

    render(
      <ErrorBoundary>
        <Bomb />
      </ErrorBoundary>
    );

    expect(screen.getByText('Something went wrong')).toBeTruthy();
    expect(screen.getByText('kaboom-ui-test')).toBeTruthy();
    expect(logSpy).toHaveBeenCalledTimes(1);
    expect(logSpy.mock.calls[0][0].message).toBe('kaboom-ui-test');
    consoleSpy.mockRestore();
  });
});

describe('TelemetryProvider', () => {
  it('delivers initial and streamed telemetry snapshots to consumers', async () => {
    let emitTelemetry: ((snap: TelemetrySnapshot) => void) | null = null;
    const baseSnap: TelemetrySnapshot = {
      timestamp: 1,
      cpuUsagePercent: 25,
      cpuModel: 'Test CPU',
      cpuCores: 8,
      ramUsedMB: 4096,
      ramTotalMB: 16384,
      ramPercent: 25,
      gpu: null,
      network: { host: '1.1.1.1', pingMs: 18, jitterMs: 2, packetLossPercent: 0 },
      fps: null,
      activePowerPlan: null
    };

    Object.defineProperty(window, 'gameModeApi', {
      configurable: true,
      writable: true,
      value: {
        refreshTelemetry: vi.fn().mockResolvedValue(baseSnap),
        onTelemetry: vi.fn((cb: (snap: TelemetrySnapshot) => void) => {
          emitTelemetry = cb;
          return () => {
            emitTelemetry = null;
          };
        })
      }
    });

    const Consumer: React.FC = () => {
      const { telemetry } = useTelemetry();
      return <div>{telemetry ? `CPU:${telemetry.cpuUsagePercent}%` : 'LOADING'}</div>;
    };

    render(
      <TelemetryProvider>
        <Consumer />
      </TelemetryProvider>
    );

    expect(await screen.findByText('CPU:25%')).toBeTruthy();
    emitTelemetry?.({ ...baseSnap, timestamp: 2, cpuUsagePercent: 64 });
    expect(await screen.findByText('CPU:64%')).toBeTruthy();
  });
});

describe('ActiveSessionInspector', () => {
  it('renders active tweaks and calls onResumeSuspended when Resume is clicked', () => {
    const onResume = vi.fn();
    const snap: SessionSnapshot = {
      active: true,
      activatedAt: new Date().toISOString(),
      activatedBy: 'manual',
      detectedGame: 'cs2.exe',
      originalPowerPlanGuid: 'balanced-guid',
      originalPowerPlanName: 'Balanced',
      originalGameMode: null,
      originalTransparency: null,
      originalToastsEnabled: null,
      originalCpuBoostMode: null,
      originalMaxProcessorState: null,
      originalWifiPowerMode: null,
      originalRefreshHz: null,
      originalAudioDeviceId: null,
      originalGameDvr: null,
      originalCoolingPolicy: null,
      originalGpuPowerLimitW: null,
      stoppedServices: ['wuauserv'],
      closedProcesses: [],
      suspendedProcesses: ['Spotify.exe'],
      affinityAdjustedProcesses: [],
      appliedDscpPolicies: ['GameModeOptimizer_cs2_exe'],
      ramFreedMB: 256,
      timerResolutionActiveMs: 0.5,
      appliedProfilePreset: 'competitive'
    };

    render(
      <ActiveSessionInspector
        snapshot={snap}
        activePowerPlanName="Ultimate Performance"
        onResumeSuspended={onResume}
      />
    );

    expect(screen.getByText('Ultimate Performance')).toBeTruthy();
    expect(screen.getByText('Timer 0.5ms')).toBeTruthy();
    expect(screen.getByText('DSCP 46 (1)')).toBeTruthy();
    expect(screen.getByText(/wuauserv/)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Spotify\.exe/i }));
    expect(onResume).toHaveBeenCalledWith('Spotify.exe');
  });
});
