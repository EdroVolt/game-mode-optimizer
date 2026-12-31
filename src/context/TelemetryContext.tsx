import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { TelemetrySnapshot } from '../../electron/types';

const MAX_HISTORY = 30;

interface TelemetryContextValue {
  telemetry: TelemetrySnapshot | null;
  cpuHistory: number[];
  ramHistory: number[];
  gpuHistory: number[];
  pingHistory: number[];
  refreshTelemetry: () => Promise<void>;
}

const TelemetryContext = createContext<TelemetryContextValue>({
  telemetry: null,
  cpuHistory: [],
  ramHistory: [],
  gpuHistory: [],
  pingHistory: [],
  refreshTelemetry: async () => {}
});

export const TelemetryProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [telemetry, setTelemetry] = useState<TelemetrySnapshot | null>(null);
  const [cpuHistory, setCpuHistory] = useState<number[]>([]);
  const [ramHistory, setRamHistory] = useState<number[]>([]);
  const [gpuHistory, setGpuHistory] = useState<number[]>([]);
  const [pingHistory, setPingHistory] = useState<number[]>([]);

  useEffect(() => {
    void window.gameModeApi.refreshTelemetry().then((snap) => {
      setTelemetry(snap);
      setCpuHistory([snap.cpuUsagePercent]);
      setRamHistory([snap.ramPercent]);
      if (snap.gpu?.available && snap.gpu.usagePercent !== null) {
        setGpuHistory([snap.gpu.usagePercent]);
      }
      if (snap.network?.pingMs != null) {
        setPingHistory([snap.network.pingMs]);
      }
    });

    const unsubTelemetry = window.gameModeApi.onTelemetry((snap) => {
      setTelemetry(snap);
      setCpuHistory((prev) => [...prev.slice(-(MAX_HISTORY - 1)), snap.cpuUsagePercent]);
      setRamHistory((prev) => [...prev.slice(-(MAX_HISTORY - 1)), snap.ramPercent]);
      if (snap.gpu?.available && snap.gpu.usagePercent !== null) {
        const val = snap.gpu.usagePercent;
        setGpuHistory((prev) => [...prev.slice(-(MAX_HISTORY - 1)), val]);
      }
      if (snap.network?.pingMs != null) {
        const ping = snap.network.pingMs;
        setPingHistory((prev) => [...prev.slice(-(MAX_HISTORY - 1)), ping]);
      }
    });

    return () => {
      unsubTelemetry();
    };
  }, []);

  const refreshTelemetry = useCallback(async () => {
    const snap = await window.gameModeApi.refreshTelemetry();
    setTelemetry(snap);
  }, []);

  return (
    <TelemetryContext.Provider
      value={{ telemetry, cpuHistory, ramHistory, gpuHistory, pingHistory, refreshTelemetry }}
    >
      {children}
    </TelemetryContext.Provider>
  );
};

export function useTelemetry(): TelemetryContextValue {
  return useContext(TelemetryContext);
}
