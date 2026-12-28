const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const {
  parseTasklistCsv,
  PROTECTED_PROCESSES,
  isProcessProtected
} = require('../dist-electron/services/processes.js');
const {
  cleanGameTitleForSearch,
  pickBestSteamSearchMatch
} = require('../dist-electron/services/gameArtwork.js');
const {
  findSteamAppArtworkFiles,
  inferLauncherFromPath,
  isLauncherOrNonGameName,
  parseRegistryUninstallJson,
  parseSteamLibraryFolders,
  parseSteamAcfManifest,
  parseGogInfoJson
} = require('../dist-electron/services/gameScanner.js');
const { computeBatteryHealthPercent } = require('../dist-electron/services/battery.js');
const {
  parseNvidiaSmiCsv,
  parseWindowsGpuPerfJson,
  parseCpuTempCelsius
} = require('../dist-electron/services/telemetry.js');
const {
  compareSemver,
  parseLatestReleasePayload
} = require('../dist-electron/services/updater.js');
const { computeFpsStats } = require('../dist-electron/services/fpsMonitor.js');
const {
  scanCacheDirectoryStats,
  cleanCacheCategories,
  shouldRunScheduledCleanup
} = require('../dist-electron/services/cacheCleaner.js');
const {
  buildPortableBundle,
  mergePortableBundle
} = require('../dist-electron/services/portableSync.js');
const { parseDisplayModesCsv } = require('../dist-electron/services/win32Helper.js');
const { computeBurstStats } = require('../dist-electron/services/network.js');
const {
  calculateHalfSpeedCaps,
  detectRouterBrand,
  isPrivateLanIp
} = require('../dist-electron/services/networkQos.js');
const {
  SessionManager,
  generateAdvisorInsights,
  DEFAULT_SETTINGS
} = require('../dist-electron/services/sessionManager.js');

test('parseTasklistCsv handles quoted commas, localized memory strings, and blank lines', () => {
  const sample = [
    '',
    '"System Idle Process","0","Services","0","8 K"',
    '"chrome.exe","1234","Console","1","145,280 K"',
    '"weird,app.exe","5678","Console","1","12 340 K"',
    '"broken-line"',
    '"Spotify.exe","9012","Console","1","89,120 K"'
  ].join('\r\n');

  const parsed = parseTasklistCsv(sample);
  assert.equal(parsed.length, 4);
  assert.deepEqual(parsed[0], { name: 'System Idle Process', pid: 0, memoryKB: 8 });
  assert.deepEqual(parsed[1], { name: 'chrome.exe', pid: 1234, memoryKB: 145280 });
  assert.deepEqual(parsed[2], { name: 'weird,app.exe', pid: 5678, memoryKB: 12340 });
  assert.deepEqual(parsed[3], { name: 'Spotify.exe', pid: 9012, memoryKB: 89120 });
});

test('PROTECTED_PROCESSES includes critical Windows system processes', () => {
  for (const name of ['explorer.exe', 'svchost.exe', 'lsass.exe', 'dwm.exe', 'csrss.exe', 'wininit.exe']) {
    assert.equal(PROTECTED_PROCESSES.has(name), true, `${name} must be protected`);
    assert.equal(isProcessProtected(name, []), true);
    assert.equal(isProcessProtected(name.toUpperCase(), []), true);
  }
  assert.equal(isProcessProtected('Spotify.exe', []), false);
  assert.equal(isProcessProtected('Spotify.exe', ['spotify.exe']), true);
});

test('parseSteamLibraryFolders & parseSteamAcfManifest extract appId and metadata cleanly', () => {
  const vdf = `
    "libraryfolders" {
      "0" { "path" "C:\\\\Program Files (x86)\\\\Steam" }
      "1" { "path" "D:\\\\SteamLibrary" }
    }
  `;
  assert.deepEqual(parseSteamLibraryFolders(vdf), [
    'C:\\Program Files (x86)\\Steam',
    'D:\\SteamLibrary'
  ]);

  const acf = `
    "AppState" {
      "appid" "730"
      "name" "Counter-Strike 2"
      "installdir" "Counter-Strike Global Offensive"
    }
  `;
  assert.deepEqual(parseSteamAcfManifest(acf), {
    appId: '730',
    name: 'Counter-Strike 2',
    installDir: 'Counter-Strike Global Offensive'
  });

  const redist = `"AppState" { "appid" "228980" "name" "Steamworks Common Redistributables" "installdir" "Steamworks Shared" }`;
  assert.equal(parseSteamAcfManifest(redist), null);
});

test('parseNvidiaSmiCsv parses 9-field extended telemetry with throttle flags and 5-field fallback', () => {
  const ext = parseNvidiaSmiCsv(
    'NVIDIA GeForce RTX 4060 Laptop GPU, 94, 4800, 8188, 86.5, 98.4, 2415, Active, Not Active'
  );
  assert.equal(ext.name, 'NVIDIA GeForce RTX 4060 Laptop GPU');
  assert.equal(ext.usagePercent, 94);
  assert.equal(ext.powerDrawW, 98.4);
  assert.equal(ext.clockMHz, 2415);
  assert.equal(ext.thermalThrottling, true);
  assert.equal(ext.powerThrottling, false);

  const basic = parseNvidiaSmiCsv('RTX 3060, 50, 2000, 6144, 65');
  assert.equal(basic.usagePercent, 50);
  assert.equal(basic.powerDrawW, null);
  assert.equal(basic.thermalThrottling, false);
});

test('computeFpsStats computes avg FPS, 1% low, 0.1% low, frametime, and stutters cleanly', () => {
  const samples = [...Array(99).fill(10), 25]; // 99 frames @10ms (100fps), 1 spike @25ms (40fps)
  const stats = computeFpsStats(samples);
  assert.equal(stats.frametimeMs, 10.2);
  assert.equal(stats.fps, 98.5);
  assert.equal(stats.low1PercentFps, 40);
  assert.equal(stats.low01PercentFps, 40);
  assert.equal(stats.stutterCount, 0);

  const spiky = [...Array(99).fill(10), 50];
  const spikyStats = computeFpsStats(spiky);
  assert.equal(spikyStats.stutterCount, 1);

  assert.deepEqual(computeFpsStats([]), {
    fps: null,
    low1PercentFps: null,
    low01PercentFps: null,
    frametimeMs: null,
    stutterCount: 0
  });
});

test('computeBurstStats calculates min/avg/p99/max/jitter/loss and grade', () => {
  const great = computeBurstStats('1.1.1.1', [18, 20, 19, 21, 18, 20, 19, 22, 20, 19]);
  assert.equal(great.grade, 'Excellent');
  assert.equal(great.packetLossPercent, 0);
  assert.equal(great.minMs, 18);
  assert.equal(great.maxMs, 22);

  const poor = computeBurstStats('1.1.1.1', [null, null, 180, 220, null]);
  assert.equal(poor.grade, 'Poor');
  assert.equal(poor.packetLossPercent, 60);
  assert.equal(poor.received, 2);
});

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

test('SessionManager v4 restores Game DVR, cooling policy, GPU power limit, and records FPS in summary', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gm-v4-test-'));
  try {
    const mockState = makeBaseMockState();
    const manager = new SessionManager(tmpDir, {
      adapter: createMockAdapter(mockState),
      getDisplayRefreshHz: () => mockState.refreshHz
    });
    await manager.init();
    await manager.refreshHardwareOptions();

    manager.updateSettings({
      disableGameDvrOnEngage: true,
      activeCoolingPolicyOnEngage: true,
      gpuPowerLimitW: 45
    });

    await manager.engageGamingMode('auto', 'cs2.exe');

    assert.equal(mockState.gameDvr, 0);
    assert.equal(mockState.coolingPolicy, 1);
    assert.equal(mockState.gpuLimitW, 45);

    manager.recordTelemetrySample({
      timestamp: Date.now(),
      cpuUsagePercent: 45,
      cpuModel: 'Test CPU',
      cpuCores: 16,
      ramUsedMB: 8000,
      ramTotalMB: 16000,
      ramPercent: 50,
      gpu: {
        available: true,
        name: 'RTX 4060',
        usagePercent: 95,
        vramUsedMB: 5000,
        vramTotalMB: 8188,
        tempC: 78,
        powerDrawW: 44,
        clockMHz: 2100,
        thermalThrottling: false,
        powerThrottling: false
      },
      network: { host: '1.1.1.1', pingMs: 22, jitterMs: 2, packetLossPercent: 0 },
      fps: { available: true, fps: 140, low1PercentFps: 98, frametimeMs: 7.1, processName: 'cs2.exe' },
      activePowerPlan: null
    });

    const restored = await manager.restoreSession('auto');

    assert.equal(mockState.gameDvr, 1);
    assert.equal(mockState.coolingPolicy, 0);
    assert.equal(mockState.gpuLimitW, 55);
    assert.equal(restored.sessionHistory.length, 1);
    assert.equal(restored.sessionHistory[0].avgFps, 140);
    assert.equal(restored.sessionHistory[0].low1PercentFps, 98);
    assert.equal(restored.sessionHistory[0].peakGpuTempC, 78);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('SessionManager v3 restores Wi-Fi mode, refresh rate, audio device, and CPU affinity', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gm-v3-test-'));
  try {
    const mockState = makeBaseMockState();
    const manager = new SessionManager(tmpDir, {
      adapter: createMockAdapter(mockState),
      getDisplayRefreshHz: () => mockState.refreshHz
    });
    await manager.init();

    manager.updateSettings({
      wifiMaxPerfOnEngage: true,
      autoRefreshRateEnabled: true,
      gamingAudioDeviceId: 'headset-id',
      cpuAffinityEnabled: true
    });

    await manager.engageGamingMode('auto', 'cs2.exe');

    assert.equal(mockState.wifiMode, 0);
    assert.equal(mockState.refreshHz, 165);
    assert.equal(mockState.audioId, 'headset-id');
    assert.ok(mockState.calls.includes('setAffinity:cs2.exe:pcores'));
    assert.ok(mockState.calls.includes('setAffinity:Discord.exe:ecores'));

    await manager.restoreSession('auto');

    assert.equal(mockState.wifiMode, 2);
    assert.equal(mockState.refreshHz, 60);
    assert.equal(mockState.audioId, 'speakers-id');
    assert.ok(mockState.calls.includes('setAffinity:cs2.exe:all'));
    assert.ok(mockState.calls.includes('setAffinity:Discord.exe:all'));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('SessionManager battery guard skips High/Ultimate Performance when unplugged', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gm-battery-'));
  try {
    const mockState = makeBaseMockState();
    mockState.onBattery = true;
    const manager = new SessionManager(tmpDir, { adapter: createMockAdapter(mockState) });
    await manager.init();

    manager.updateSettings({ preventHighPerfOnBattery: true });
    await manager.engageGamingMode('manual');

    assert.equal(mockState.activePlan.guid, 'balanced-guid');
    assert.equal(mockState.wifiMode, 2);
    assert.equal(mockState.coolingPolicy, 0);
    await manager.restoreSession('manual');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('computeBatteryHealthPercent calculates wear percentage safely', () => {
  assert.equal(computeBatteryHealthPercent(80000, 72000), 90);
  assert.equal(computeBatteryHealthPercent(80000, 82000), 100);
  assert.equal(computeBatteryHealthPercent(null, 50000), null);
  assert.equal(computeBatteryHealthPercent(0, 50000), null);
});

test('parseGogInfoJson extracts title and primary executable path', () => {
  const sample = JSON.stringify({
    name: 'Cyberpunk 2077',
    playTasks: [
      { path: 'REDprelauncher.exe', isPrimary: false },
      { path: 'bin\\x64\\Cyberpunk2077.exe', isPrimary: true }
    ]
  });
  assert.deepEqual(parseGogInfoJson(sample), {
    name: 'Cyberpunk 2077',
    exeRelPath: 'bin\\x64\\Cyberpunk2077.exe'
  });
  assert.equal(parseGogInfoJson('{invalid'), null);
});

test('generateAdvisorInsights flags thermal throttle, high RAM, and cool headroom', () => {
  const history = [
    {
      id: '1',
      startedAt: '',
      endedAt: '',
      durationSec: 600,
      trigger: 'auto',
      detectedGame: 'hotgame.exe',
      peakGpuTempC: 89,
      peakCpuPercent: 85,
      avgCpuPercent: 60,
      peakRamPercent: 92,
      ramFreedMB: 300,
      standbyPurges: 0,
      avgFps: 90,
      low1PercentFps: 50,
      throttleEvents: 3
    },
    {
      id: '2',
      startedAt: '',
      endedAt: '',
      durationSec: 600,
      trigger: 'auto',
      detectedGame: 'coolgame.exe',
      peakGpuTempC: 64,
      peakCpuPercent: 45,
      avgCpuPercent: 30,
      peakRamPercent: 55,
      ramFreedMB: 200,
      standbyPurges: 0,
      avgFps: 140,
      low1PercentFps: 120,
      throttleEvents: 0
    }
  ];

  const insights = generateAdvisorInsights(history, {
    ...DEFAULT_SETTINGS,
    standbyAutoCleanEnabled: false,
    thermalAlertTempC: 85,
    gameProfiles: []
  });

  assert.equal(insights.some((i) => i.targetGame === 'hotgame.exe' && i.targetPreset === 'thermal_cool'), true);
  assert.equal(insights.some((i) => i.targetGame === 'coolgame.exe' && i.targetPreset === 'competitive'), true);
  assert.equal(insights.some((i) => i.actionType === 'enable_islc'), true);
});

test('calculateHalfSpeedCaps computes exact 50% Mbps and Kbps limits', () => {
  assert.deepEqual(calculateHalfSpeedCaps(100, 20), {
    halfDownloadMbps: 50,
    halfUploadMbps: 10,
    halfDownloadKbps: 50000,
    halfUploadKbps: 10000
  });
  assert.deepEqual(calculateHalfSpeedCaps(55.5, 11.3), {
    halfDownloadMbps: 27.8,
    halfUploadMbps: 5.7,
    halfDownloadKbps: 27800,
    halfUploadKbps: 5700
  });
  assert.deepEqual(calculateHalfSpeedCaps(null, 0), {
    halfDownloadMbps: null,
    halfUploadMbps: null,
    halfDownloadKbps: null,
    halfUploadKbps: null
  });
});

test('detectRouterBrand identifies common router families and falls back to Generic', () => {
  assert.equal(detectRouterBrand('TP-Link Archer AX55'), 'TP-Link');
  assert.equal(detectRouterBrand('Huawei HG8145V5'), 'Huawei');
  assert.equal(detectRouterBrand('ZTE ZXHN H168N'), 'ZTE');
  assert.equal(detectRouterBrand('ASUS RT-AX86U'), 'ASUS');
  assert.equal(detectRouterBrand('NETGEAR Nighthawk R7000'), 'Netgear');
  assert.equal(detectRouterBrand('Home Gateway'), 'Generic');
});

test('isPrivateLanIp strictly allows only RFC1918 IPv4 addresses', () => {
  assert.equal(isPrivateLanIp('192.168.1.1'), true);
  assert.equal(isPrivateLanIp('10.0.0.1'), true);
  assert.equal(isPrivateLanIp('172.16.0.1'), true);
  assert.equal(isPrivateLanIp('172.31.255.254'), true);
  assert.equal(isPrivateLanIp('172.32.0.1'), false);
  assert.equal(isPrivateLanIp('8.8.8.8'), false);
  assert.equal(isPrivateLanIp('192.168.1.1/admin'), false);
  assert.equal(isPrivateLanIp('http://192.168.1.1'), false);
  assert.equal(isPrivateLanIp('999.168.1.1'), false);
});

test('SessionManager v5.1 applies and restores Windows DSCP 46 policies', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gm-v51-test-'));
  try {
    const mockState = makeBaseMockState();
    const manager = new SessionManager(tmpDir, {
      adapter: createMockAdapter(mockState),
      getDisplayRefreshHz: () => mockState.refreshHz
    });
    await manager.init();

    manager.updateSettings({
      enableWindowsDscpQos: true,
      watchedGames: ['cs2.exe', 'valorant.exe']
    });

    const engaged = await manager.engageGamingMode('auto', 'cs2.exe');
    assert.ok(engaged.snapshot.appliedDscpPolicies.length === 2);
    assert.ok(mockState.dscpPolicies.length === 2);
    assert.ok(mockState.calls.some((c) => c === 'applyDscp:cs2.exe,valorant.exe'));

    const restored = await manager.restoreSession('auto');
    assert.equal(restored.snapshot, null);
    assert.equal(mockState.dscpPolicies.length, 0);
    assert.ok(mockState.calls.includes('removeDscp'));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('findSteamAppArtworkFiles handles flat and nested Steam librarycache layouts without blur hero', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gm-steam-art-'));
  try {
    // Flat layout: <root>/1222140/library_hero.jpg, logo.png, library_600x900.jpg
    const flatDir = path.join(tmpDir, '1222140');
    fs.mkdirSync(flatDir, { recursive: true });
    fs.writeFileSync(path.join(flatDir, 'library_hero_blur.jpg'), 'blur');
    fs.writeFileSync(path.join(flatDir, 'library_hero.jpg'), 'hero');
    fs.writeFileSync(path.join(flatDir, 'library_600x900.jpg'), 'cover');
    fs.writeFileSync(path.join(flatDir, 'logo.png'), 'logo');

    const flatRes = findSteamAppArtworkFiles(tmpDir, '1222140');
    assert.equal(path.basename(flatRes.heroPath), 'library_hero.jpg');
    assert.equal(path.basename(flatRes.coverPath), 'library_600x900.jpg');
    assert.equal(path.basename(flatRes.logoPath), 'logo.png');

    // Nested hashed layout: <root>/2909400/<hash>/library_hero.jpg etc.
    const nestedHeroDir = path.join(tmpDir, '2909400', '38c7084026055fdf');
    const nestedLogoDir = path.join(tmpDir, '2909400', '459032921d4e7feb');
    const nestedCoverDir = path.join(tmpDir, '2909400', '771d94cceea4bf97');
    fs.mkdirSync(nestedHeroDir, { recursive: true });
    fs.mkdirSync(nestedLogoDir, { recursive: true });
    fs.mkdirSync(nestedCoverDir, { recursive: true });
    fs.writeFileSync(path.join(nestedHeroDir, 'library_hero_blur.jpg'), 'blur');
    fs.writeFileSync(path.join(nestedHeroDir, 'library_hero.jpg'), 'hero');
    fs.writeFileSync(path.join(nestedLogoDir, 'logo.png'), 'logo');
    fs.writeFileSync(path.join(nestedCoverDir, 'library_600x900.jpg'), 'cover');

    const nestedRes = findSteamAppArtworkFiles(tmpDir, '2909400');
    assert.equal(path.basename(nestedRes.heroPath), 'library_hero.jpg');
    assert.equal(path.basename(nestedRes.coverPath), 'library_600x900.jpg');
    assert.equal(path.basename(nestedRes.logoPath), 'logo.png');

    // Blur-only folder must not choose library_hero_blur.jpg
    const blurOnlyDir = path.join(tmpDir, '999999');
    fs.mkdirSync(blurOnlyDir, { recursive: true });
    fs.writeFileSync(path.join(blurOnlyDir, 'library_hero_blur.jpg'), 'blur');
    const blurRes = findSteamAppArtworkFiles(tmpDir, '999999');
    assert.equal(blurRes.heroPath, null);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('DEFAULT_SETTINGS enables console UI sounds by default', () => {
  assert.equal(DEFAULT_SETTINGS.consoleSoundEnabled, true);
});

test('universal game scanner helpers infer launchers, skip non-games, and parse registry JSON', () => {
  assert.equal(inferLauncherFromPath('C:\\Program Files\\Epic Games\\Control'), 'Epic');
  assert.equal(inferLauncherFromPath('D:\\windows_games\\EpicGames\\GTAV'), 'Epic');
  assert.equal(inferLauncherFromPath('C:\\Program Files\\EA Games\\ItTakesTwo'), 'EA');
  assert.equal(inferLauncherFromPath("C:\\Program Files (x86)\\Ubisoft\\Ubisoft Game Launcher\\games\\ACS"), 'Ubisoft');
  assert.equal(inferLauncherFromPath('D:\\windows_games\\Riot Games\\VALORANT\\live'), 'Riot');
  assert.equal(inferLauncherFromPath('D:\\windows_games\\TheWitcher3'), 'Custom');

  assert.equal(isLauncherOrNonGameName('Epic Games Launcher'), true);
  assert.equal(isLauncherOrNonGameName('GOG GALAXY'), true);
  assert.equal(isLauncherOrNonGameName('Ubisoft Connect'), true);
  assert.equal(isLauncherOrNonGameName('Red Dead Redemption 2'), false);

  const parsed = parseRegistryUninstallJson(JSON.stringify([
    { DisplayName: 'Epic Games Launcher', InstallLocation: 'C:\\Program Files\\Epic Games' },
    { DisplayName: 'Control', InstallLocation: 'C:\\Program Files\\Epic Games\\Control' },
    { DisplayName: 'The Witcher 3: Wild Hunt - Remastered', InstallLocation: 'D:\\windows_games\\TheWitcher3' }
  ]));
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].displayName, 'Control');
  assert.equal(parsed[1].displayName, 'The Witcher 3: Wild Hunt - Remastered');
});

test('gameArtwork helpers clean titles and pick accurate Steam store matches', () => {
  assert.equal(cleanGameTitleForSearch('The Witcher 3: Wild Hunt - Remastered'), 'The Witcher 3: Wild Hunt');
  assert.equal(cleanGameTitleForSearch('Batman™ Arkham Knight'), 'Batman Arkham Knight');
  assert.equal(cleanGameTitleForSearch('Shadow of the Tomb Raider: Definitive Edition'), 'Shadow of the Tomb Raider');

  assert.equal(
    pickBestSteamSearchMatch('Control', [
      { id: 3669870, name: 'CONTROL Resonant' },
      { id: 870780, name: 'Control Ultimate Edition' }
    ]),
    870780
  );

  assert.equal(
    pickBestSteamSearchMatch('League of Legends', [
      { id: 1276790, name: 'Ruined King: A League of Legends Story™' }
    ]),
    null
  );

  assert.equal(
    pickBestSteamSearchMatch('Batman™ Arkham Knight', [
      { id: 208650, name: 'Batman™: Arkham Knight' }
    ]),
    208650
  );
});

test('updater compareSemver and parseLatestReleasePayload validate versions and trusted URLs', () => {
  assert.equal(compareSemver('7.0.0', '6.2.1'), 1);
  assert.equal(compareSemver('v6.2.1', '6.2.1'), 0);
  assert.equal(compareSemver('6.1.9', '6.2.0'), -1);

  const valid = parseLatestReleasePayload('6.2.1', {
    tag_name: 'v7.0.0',
    html_url: 'https://github.com/EdroVolt/game-mode-optimizer/releases/tag/v7.0.0',
    body: 'Major release',
    assets: [
      {
        name: 'GameMode Optimizer Setup 7.0.0.exe',
        browser_download_url:
          'https://github.com/EdroVolt/game-mode-optimizer/releases/download/v7.0.0/GameMode.Setup.exe'
      }
    ]
  });
  assert.equal(valid.updateAvailable, true);
  assert.equal(valid.latestVersion, '7.0.0');
  assert.equal(valid.assetName, 'GameMode Optimizer Setup 7.0.0.exe');

  const upToDate = parseLatestReleasePayload('7.0.0', {
    tag_name: 'v7.0.0',
    html_url: 'https://github.com/EdroVolt/game-mode-optimizer/releases/tag/v7.0.0',
    assets: []
  });
  assert.equal(upToDate.updateAvailable, false);

  const untrusted = parseLatestReleasePayload('6.0.0', {
    tag_name: 'v9.0.0',
    html_url: 'https://evil.example/release',
    assets: [
      {
        name: 'evil.exe',
        browser_download_url: 'https://evil.example/evil.exe'
      }
    ]
  });
  assert.equal(untrusted.releaseUrl, null);
  assert.equal(untrusted.downloadUrl, null);
});

test('parseWindowsGpuPerfJson and parseCpuTempCelsius handle AMD/Intel fallback and thermal zones', () => {
  const gpu = parseWindowsGpuPerfJson(
    JSON.stringify({ name: 'AMD Radeon RX 7600S', usagePercent: 64.28, vramUsedMB: 2048.4, vramTotalMB: 8192 }),
    'Fallback GPU'
  );
  assert.equal(gpu.available, true);
  assert.equal(gpu.source, 'windows-perf');
  assert.equal(gpu.name, 'AMD Radeon RX 7600S');
  assert.equal(gpu.usagePercent, 64.3);
  assert.equal(gpu.vramUsedMB, 2048);
  assert.equal(gpu.vramTotalMB, 8192);
  assert.equal(parseWindowsGpuPerfJson('{"usagePercent":null,"vramUsedMB":null}', 'Fallback GPU'), null);
  assert.equal(parseWindowsGpuPerfJson('not-json', 'Fallback GPU'), null);

  assert.equal(parseCpuTempCelsius('{"kelvinTenths":3382}'), 65.1);
  assert.equal(parseCpuTempCelsius('{"kelvin":345}'), 71.9);
  assert.equal(parseCpuTempCelsius('5'), null);
  assert.equal(parseCpuTempCelsius('150'), null);
});

test('SessionManager v7.0 applies per-game overrides, autoShowOverlay, and records preset summary', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gm-v70-test-'));
  try {
    const mockState = makeBaseMockState();
    let overlayShownCount = 0;
    const manager = new SessionManager(tmpDir, {
      adapter: createMockAdapter(mockState),
      getDisplayRefreshHz: () => mockState.refreshHz,
      onAutoShowOverlay: () => {
        overlayShownCount++;
      }
    });
    await manager.init();

    assert.equal(DEFAULT_SETTINGS.bootIntroEnabled, true);
    assert.deepEqual(DEFAULT_SETTINGS.favoriteGames, []);
    assert.deepEqual(DEFAULT_SETTINGS.hiddenGames, []);

    manager.updateSettings({
      closeTargetAppsOnEngage: true,
      killTargets: ['OneDrive.exe'],
      gpuPowerLimitW: 55,
      autoRefreshRateEnabled: false,
      gameProfiles: [
        {
          exeName: 'cs2.exe',
          preset: 'competitive',
          gpuPowerLimitW: 45,
          refreshRateHz: 144,
          audioDeviceId: 'headset-id',
          timerResolutionMs: 1,
          autoShowOverlay: true,
          extraSuspendApps: ['chrome.exe']
        }
      ]
    });

    const eff = manager.resolveEffectiveConfig('cs2.exe');
    assert.equal(eff.preset, 'competitive');
    assert.equal(eff.gpuPowerLimitW, 45);
    assert.equal(eff.refreshRateHz, 144);
    assert.equal(eff.audioDeviceId, 'headset-id');
    assert.equal(eff.timerResolutionMs, 1);
    assert.equal(eff.autoShowOverlay, true);
    assert.deepEqual(eff.extraSuspendApps, ['chrome.exe']);

    const engaged = await manager.engageGamingMode('auto', 'cs2.exe');
    assert.equal(engaged.gamingModeActive, true);
    assert.equal(overlayShownCount, 1);
    assert.ok(mockState.calls.includes('setGpuPowerLimit:45'));
    assert.ok(mockState.calls.includes('setRefreshHz:144'));
    assert.ok(mockState.calls.includes('setAudio:headset-id'));
    assert.ok(mockState.calls.some((c) => c === 'suspendProcesses:OneDrive.exe,chrome.exe'));

    const restored = await manager.restoreSession('auto');
    assert.equal(restored.gamingModeActive, false);
    assert.equal(restored.sessionHistory[0].appliedProfilePreset, 'competitive');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('parseDisplayModesCsv deduplicates, filters, and sorts display modes descending', () => {
  const raw = [
    '800,600,60',
    '1920,1080,60',
    '1920,1080,165',
    '2560,1440,144',
    '1920,1080,120',
    'bad,line'
  ].join('\r\n');
  assert.deepEqual(parseDisplayModesCsv(raw), [
    { width: 2560, height: 1440, maxHz: 144 },
    { width: 1920, height: 1080, maxHz: 165 }
  ]);
});

test('cacheCleaner scans stats, cleans selected categories, and evaluates schedule', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gm-cache-test-'));
  try {
    const dirA = path.join(tmpDir, 'a');
    const dirB = path.join(tmpDir, 'b');
    fs.mkdirSync(dirA, { recursive: true });
    fs.mkdirSync(dirB, { recursive: true });
    fs.writeFileSync(path.join(dirA, 'one.bin'), Buffer.alloc(1024));
    fs.writeFileSync(path.join(dirB, 'two.bin'), Buffer.alloc(2048));

    const statsA = scanCacheDirectoryStats(dirA);
    assert.equal(statsA.fileCount, 1);
    assert.equal(statsA.sizeBytes, 1024);

    const specs = [
      { id: 'catA', label: 'A', description: 'A', dirs: [dirA] },
      { id: 'catB', label: 'B', description: 'B', dirs: [dirB] }
    ];
    const report = cleanCacheCategories(['catA'], specs);
    assert.equal(report.filesDeleted, 1);
    assert.deepEqual(report.cleanedCategories, ['catA']);
    assert.equal(fs.existsSync(path.join(dirA, 'one.bin')), false);
    assert.equal(fs.existsSync(path.join(dirB, 'two.bin')), true);

    assert.equal(shouldRunScheduledCleanup(0, null, 1_000_000), false);
    assert.equal(shouldRunScheduledCleanup(7, null, 1_000_000), true);
    const now = Date.parse('2026-12-28T00:00:00Z');
    assert.equal(shouldRunScheduledCleanup(7, '2026-12-25T00:00:00Z', now), false);
    assert.equal(shouldRunScheduledCleanup(7, '2026-12-20T00:00:00Z', now), true);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('portableSync strips machine-local keys and merges safely', () => {
  const source = {
    ...DEFAULT_SETTINGS,
    accentTheme: 'crimson',
    favoriteGames: ['cs2.exe'],
    presentMonPath: 'C:\\machineA\\PresentMon.exe',
    syncFolderPath: 'C:\\machineA\\Sync',
    gamingAudioDeviceId: 'device-A'
  };
  const bundle = buildPortableBundle(source, '8.0.0');
  assert.equal(bundle.schemaVersion, 1);
  assert.equal(bundle.settings.presentMonPath, undefined);
  assert.equal(bundle.settings.syncFolderPath, undefined);
  assert.equal(bundle.settings.gamingAudioDeviceId, undefined);
  assert.equal(bundle.settings.accentTheme, 'crimson');

  const dest = {
    ...DEFAULT_SETTINGS,
    presentMonPath: 'D:\\machineB\\PresentMon.exe',
    syncFolderPath: 'D:\\machineB\\Sync',
    gamingAudioDeviceId: 'device-B'
  };
  const patch = mergePortableBundle(dest, bundle);
  assert.equal(patch.accentTheme, 'crimson');
  assert.deepEqual(patch.favoriteGames, ['cs2.exe']);
  assert.equal(patch.presentMonPath, 'D:\\machineB\\PresentMon.exe');
  assert.equal(patch.syncFolderPath, 'D:\\machineB\\Sync');
  assert.equal(patch.gamingAudioDeviceId, 'device-B');
  assert.equal(mergePortableBundle(dest, { bad: true }), null);
});

test('SessionManager v8.0 supports custom profiles, process rules, resolution/HDR restore, and benchmarks', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gm-v80-test-'));
  try {
    const mockState = makeBaseMockState();
    let curMode = { width: 1920, height: 1080, refreshHz: 165 };
    let hdr = false;
    const baseAdapter = createMockAdapter(mockState);
    const manager = new SessionManager(tmpDir, {
      adapter: {
        ...baseAdapter,
        getCurrentDisplayMode: async () => ({ ...curMode }),
        setDisplayMode: async (w, h, hz) => {
          curMode = { width: w, height: h, refreshHz: hz ?? curMode.refreshHz };
          mockState.calls.push(`setDisplayMode:${w}x${h}@${hz ?? 'keep'}`);
          return true;
        },
        getHdrEnabled: async () => hdr,
        setHdrEnabled: async (en) => {
          hdr = en;
          mockState.calls.push(`setHdr:${en}`);
          return true;
        }
      },
      getDisplayRefreshHz: () => curMode.refreshHz
    });
    await manager.init();

    manager.updateSettings({
      customProfiles: [
        {
          id: 'lan-pro',
          name: 'LAN Pro',
          targetPowerPlan: 'ultimate',
          timerResolutionMs: 0.5,
          gamePriority: 'High',
          cpuBoostMode: 'aggressive',
          maxProcessorState: 100,
          gpuPowerLimitW: 60,
          refreshRateHz: 144,
          hdrMode: 'on',
          autoShowOverlay: false
        }
      ],
      activeCustomProfileId: 'lan-pro',
      processRules: [
        { exeName: 'Discord.exe', priority: 'BelowNormal', affinity: 'ecores' }
      ],
      gameProfiles: [
        {
          exeName: 'cs2.exe',
          preset: 'default',
          resolution: { width: 1280, height: 960 }
        }
      ]
    });

    const engaged = await manager.engageGamingMode('auto', 'cs2.exe');
    assert.equal(engaged.gamingModeActive, true);
    assert.ok(mockState.calls.includes('setDisplayMode:1280x960@144'));
    assert.ok(mockState.calls.includes('setHdr:true'));
    assert.ok(mockState.calls.includes('setPriority:Discord.exe:BelowNormal'));
    assert.ok(mockState.calls.includes('setAffinity:Discord.exe:ecores'));

    const restored = await manager.restoreSession('auto');
    assert.equal(restored.gamingModeActive, false);
    assert.ok(mockState.calls.includes('setDisplayMode:1920x1080@165'));
    assert.ok(mockState.calls.includes('setHdr:false'));
    assert.ok(mockState.calls.includes('setPriority:Discord.exe:Normal'));

    const bState = manager.startBenchmark(30, 'cs2.exe');
    assert.equal(bState.running, true);
    const summary = manager.finishBenchmark([...Array(99).fill(10), 50]);
    assert.equal(summary.isBenchmark, true);
    assert.equal(summary.stutterCount, 1);
    assert.equal(summary.low01PercentFps, 20);
    assert.equal(manager.getState().benchmark.running, false);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
