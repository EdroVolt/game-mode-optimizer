function createMockAdapter(state) {
  return {
    checkIsAdmin: async () => true,
    getActivePowerPlan: async () => ({ ...state.activePlan }),
    listPowerPlans: async () => [
      { guid: 'balanced-guid', name: 'Balanced', isActive: state.activePlan.guid === 'balanced-guid' },
      { guid: 'high-guid', name: 'High performance', isActive: state.activePlan.guid === 'high-guid' },
      { guid: 'ultimate-guid', name: 'Ultimate Performance', isActive: state.activePlan.guid === 'ultimate-guid' }
    ],
    setPowerPlan: async (guid) => {
      state.activePlan = {
        guid,
        name: guid === 'balanced-guid' ? 'Balanced' : guid === 'ultimate-guid' ? 'Ultimate Performance' : 'High performance'
      };
      state.calls.push(`setPowerPlan:${guid}`);
      return true;
    },
    activateGamingPowerPlan: async (pref) => {
      const guid = pref === 'ultimate' ? 'ultimate-guid' : 'high-guid';
      const name = pref === 'ultimate' ? 'Ultimate Performance' : 'High performance';
      state.activePlan = { guid, name };
      state.calls.push(`activateGamingPowerPlan:${pref}`);
      return { ok: true, appliedGuid: guid, appliedName: name };
    },
    getGameModeSettings: async () => ({ ...state.gameMode }),
    setGameModeSettings: async (allow, enabled) => {
      state.gameMode = { allowAutoGameMode: allow, autoGameModeEnabled: enabled };
      state.calls.push(`setGameMode:${allow},${enabled}`);
      return true;
    },
    getTransparencySetting: async () => state.transparency,
    setTransparencySetting: async (value) => {
      state.transparency = value;
      state.calls.push(`setTransparency:${value}`);
      return true;
    },
    getToastsEnabled: async () => state.toastsEnabled,
    setToastsEnabled: async (value) => {
      state.toastsEnabled = value;
      state.calls.push(`setToasts:${value}`);
      return true;
    },
    getCpuPowerValues: async () => ({ boostMode: state.cpuBoost, maxProcessorState: state.maxCpu }),
    setCpuBoostMode: async (_guid, mode) => {
      state.calls.push(`setCpuBoostMode:${mode}`);
      state.cpuBoost = mode === 'aggressive' ? 2 : mode === 'efficient_aggressive' ? 4 : 0;
      return true;
    },
    setCpuBoostModeRaw: async (_guid, value) => {
      state.calls.push(`setCpuBoostModeRaw:${value}`);
      state.cpuBoost = value;
      return true;
    },
    setMaxProcessorState: async (_guid, pct) => {
      state.calls.push(`setMaxProcessorState:${pct}`);
      state.maxCpu = pct;
      return true;
    },
    getWifiPowerMode: async () => state.wifiMode,
    setWifiPowerMode: async (_guid, val) => {
      state.wifiMode = val;
      state.calls.push(`setWifiPowerMode:${val}`);
      return true;
    },
    getGameDvrEnabled: async () => state.gameDvr,
    setGameDvrEnabled: async (val) => {
      state.gameDvr = val;
      state.calls.push(`setGameDvr:${val}`);
      return true;
    },
    getCoolingPolicy: async () => state.coolingPolicy,
    setCoolingPolicy: async (_guid, val) => {
      state.coolingPolicy = val;
      state.calls.push(`setCoolingPolicy:${val}`);
      return true;
    },
    getGpuPowerLimits: async () => ({ currentW: state.gpuLimitW, minW: 5, maxW: 90, defaultW: 55 }),
    setGpuPowerLimit: async (watts) => {
      state.gpuLimitW = watts;
      state.calls.push(`setGpuPowerLimit:${watts}`);
      return { ok: true, message: `Set ${watts}W` };
    },
    flushDns: async () => {
      state.calls.push('flushDns');
      return { ok: true, message: 'Flushed' };
    },
    getServicesStatus: async () => state.services.map((s) => ({ ...s })),
    stopService: async (name) => {
      const svc = state.services.find((s) => s.name === name);
      if (svc) svc.state = 'STOPPED';
      state.calls.push(`stopService:${name}`);
      return { ok: true };
    },
    startService: async (name) => {
      const svc = state.services.find((s) => s.name === name);
      if (svc) svc.state = 'RUNNING';
      state.calls.push(`startService:${name}`);
      return { ok: true };
    },
    closeProcessesByNames: async (names) => {
      state.calls.push(`closeProcesses:${names.join(',')}`);
      return { closed: ['OneDrive.exe'], failed: [] };
    },
    suspendProcessesByNames: async (names) => {
      state.calls.push(`suspendProcesses:${names.join(',')}`);
      state.suspended = ['Spotify.exe', 'OneDrive.exe'];
      return { affected: [...state.suspended], failed: [] };
    },
    resumeProcessesByNames: async (names) => {
      state.calls.push(`resumeProcesses:${names.join(',')}`);
      state.suspended = [];
      return { affected: [...names], failed: [] };
    },
    trimWorkingSets: async (excludes = []) => {
      state.calls.push(`trimWorkingSets:${excludes.join(',')}`);
      return { trimmedCount: 12, freedMB: 420 };
    },
    purgeStandbyList: async () => {
      state.calls.push('purgeStandbyList');
      return { ok: true, freedMB: 650, message: 'Purged' };
    },
    startTimerResolution: async (ms) => {
      state.calls.push(`startTimer:${ms}`);
      state.timerMs = ms;
      return true;
    },
    stopTimerResolution: () => {
      state.calls.push('stopTimer');
      state.timerMs = 0;
    },
    setGameProcessPriority: async (exe, priority) => {
      state.calls.push(`setPriority:${exe}:${priority}`);
      return true;
    },
    setProcessAffinity: async (exe, mode) => {
      state.calls.push(`setAffinity:${exe}:${mode}`);
      return exe === 'cs2.exe' || exe === 'Discord.exe';
    },
    getSupportedRefreshRates: async () => [60, 144, 165],
    setDisplayRefreshRate: async (hz) => {
      state.refreshHz = hz;
      state.calls.push(`setRefreshHz:${hz}`);
      return true;
    },
    listAudioPlaybackDevices: async () => [
      { id: 'speakers-id', name: 'Laptop Speakers', isDefault: state.audioId === 'speakers-id' },
      { id: 'headset-id', name: 'Gaming Headset', isDefault: state.audioId === 'headset-id' }
    ],
    setDefaultAudioDevice: async (id) => {
      state.audioId = id;
      state.calls.push(`setAudio:${id}`);
      return true;
    },
    cleanShaderCaches: async () => ({ filesDeleted: 14, freedMB: 128.5 }),
    getSystemHealthAudit: async (hz) => ({
      hagsEnabled: true,
      windowedOptEnabled: true,
      vbsEnabled: false,
      displayRefreshHz: hz,
      recommendedFpsCap: hz ? hz - 3 : null
    }),
    applyGameDscpPolicies: async (exeNames) => {
      state.calls.push(`applyDscp:${exeNames.join(',')}`);
      state.dscpPolicies = exeNames.map((n) => `GameModeOptimizer_${n.replace(/[^a-zA-Z0-9_-]/g, '_')}`);
      return [...state.dscpPolicies];
    },
    removeGameDscpPolicies: async () => {
      state.calls.push('removeDscp');
      state.dscpPolicies = [];
      return true;
    },
    isOnBattery: () => Boolean(state.onBattery)
  };
}

function makeBaseMockState() {
  return {
    activePlan: { guid: 'balanced-guid', name: 'Balanced' },
    gameMode: { allowAutoGameMode: 0, autoGameModeEnabled: 0 },
    transparency: 1,
    toastsEnabled: 1,
    gameDvr: 1,
    coolingPolicy: 0,
    gpuLimitW: 55,
    cpuBoost: 1,
    maxCpu: 100,
    wifiMode: 2,
    refreshHz: 60,
    audioId: 'speakers-id',
    timerMs: 0,
    suspended: [],
    dscpPolicies: [],
    onBattery: false,
    services: [
      { name: 'wuauserv', displayName: 'Windows Update', state: 'RUNNING' },
      { name: 'BITS', displayName: 'BITS', state: 'STOPPED' },
      { name: 'SysMain', displayName: 'SysMain', state: 'RUNNING' }
    ],
    calls: []
  };
}


module.exports = { createMockAdapter, makeBaseMockState };
