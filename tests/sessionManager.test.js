const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const {
  SessionManager,
  generateAdvisorInsights,
  DEFAULT_SETTINGS
} = require('../dist-electron/services/sessionManager.js');
const { createMockAdapter, makeBaseMockState } = require('./helpers/mockAdapter.js');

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


test('DEFAULT_SETTINGS enables console UI sounds by default', () => {
  assert.equal(DEFAULT_SETTINGS.consoleSoundEnabled, true);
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

test('SessionManager restores originally-null registry keys and restores applied gaming plan settings', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gm-restore-fidelity-'));
  try {
    const calls = [];
    const mockState = makeBaseMockState();
    const manager = new SessionManager(tmpDir, {
      isAdmin: true,
      adapter: {
        ...createMockAdapter(mockState),
        getActivePowerPlan: async () => ({ guid: 'balanced-guid', name: 'Balanced' }),
        activateGamingPowerPlan: async () => ({
          ok: true,
          appliedGuid: 'high-guid',
          appliedName: 'High performance'
        }),
        getCpuPowerValues: async (guid) => ({
          boostMode: guid === 'high-guid' ? 2 : 1,
          maxProcessorState: guid === 'high-guid' ? 100 : 100
        }),
        setMaxProcessorState: async (guid, pct) => {
          calls.push(`setMax:${guid}:${pct}`);
          return true;
        },
        setCpuBoostModeRaw: async (guid, val) => {
          calls.push(`setBoostRaw:${guid}:${val}`);
          return true;
        },
        getTransparencySetting: async () => null,
        setTransparencySetting: async (val) => {
          calls.push(`setTrans:${val}`);
          return true;
        },
        getToastsEnabled: async () => null,
        setToastsEnabled: async (val) => {
          calls.push(`setToasts:${val}`);
          return true;
        },
        getGameDvrEnabled: async () => null,
        setGameDvrEnabled: async (val) => {
          calls.push(`setDvr:${val}`);
          return true;
        },
        setPowerPlan: async (guid) => {
          calls.push(`setPlan:${guid}`);
          return true;
        }
      }
    });
    await manager.init();
    manager.updateSettings({
      disableTransparency: true,
      muteNotificationsOnEngage: true,
      disableGameDvrOnEngage: true,
      maxProcessorState: 99
    });

    await manager.engageGamingMode('manual');
    assert.ok(calls.includes('setMax:high-guid:99'));
    assert.ok(calls.includes('setTrans:0'));
    assert.ok(calls.includes('setToasts:0'));
    assert.ok(calls.includes('setDvr:0'));

    await manager.restoreSession('manual');
    assert.ok(calls.includes('setMax:high-guid:100'), 'expected applied gaming plan max CPU state restored');
    assert.ok(calls.includes('setTrans:null'), 'expected originally-null transparency key deleted');
    assert.ok(calls.includes('setToasts:null'), 'expected originally-null toasts key deleted');
    assert.ok(calls.includes('setDvr:null'), 'expected originally-null GameDVR key deleted');
    assert.ok(calls.includes('setPlan:balanced-guid'));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('SessionManager restoreSession waits for in-flight engage before restoring', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gm-inflight-restore-'));
  try {
    let releaseEngage;
    const engageGate = new Promise((resolve) => {
      releaseEngage = resolve;
    });
    const mockState = makeBaseMockState();
    const manager = new SessionManager(tmpDir, {
      isAdmin: true,
      adapter: {
        ...createMockAdapter(mockState),
        activateGamingPowerPlan: async () => {
          await engageGate;
          return { ok: true, appliedGuid: 'high-guid', appliedName: 'High performance' };
        }
      }
    });
    await manager.init();

    const engagePromise = manager.engageGamingMode('manual');
    await new Promise((r) => setTimeout(r, 20));
    const restorePromise = manager.restoreSession('app-exit');
    releaseEngage();

    await engagePromise;
    const finalState = await restorePromise;
    assert.equal(finalState.gamingModeActive, false);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('SessionManager v8.1 supports per-app resume, battery unplug auto-restore, and thermal step-down', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gm-v81-guardrails-'));
  try {
    const calls = [];
    const mockState = makeBaseMockState();
    const manager = new SessionManager(tmpDir, {
      adapter: {
        ...createMockAdapter(mockState),
        suspendProcessesByNames: async () => ({ affected: ['Spotify.exe', 'Discord.exe'], failed: [] }),
        resumeProcessesByNames: async (names) => {
          calls.push(`resume:${names.join(',')}`);
          return { affected: names, failed: [] };
        },
        setMaxProcessorState: async (guid, pct) => {
          calls.push(`maxCpu:${guid}:${pct}`);
          return true;
        }
      }
    });
    await manager.init();
    manager.updateSettings({
      autoThermalStepDown: true,
      autoRestoreOnBatteryUnplug: true
    });

    await manager.engageGamingMode('manual', 'cs2.exe');
    assert.deepEqual(manager.getState().snapshot.suspendedProcesses, ['Spotify.exe', 'Discord.exe']);

    const afterResume = await manager.resumeSuspendedProcess('Spotify.exe');
    assert.deepEqual(afterResume.snapshot.suspendedProcesses, ['Discord.exe']);
    assert.ok(calls.includes('resume:Spotify.exe'));

    const throttledSample = {
      timestamp: Date.now(),
      cpuUsagePercent: 60,
      cpuModel: 'Test',
      cpuCores: 8,
      ramUsedMB: 8000,
      ramTotalMB: 16384,
      ramPercent: 48.8,
      gpu: {
        available: true,
        name: 'Test GPU',
        usagePercent: 99,
        vramUsedMB: 4096,
        vramTotalMB: 8192,
        tempC: 91,
        powerDrawW: 110,
        clockMHz: 1500,
        thermalThrottling: true,
        powerThrottling: false
      },
      network: null,
      fps: null,
      activePowerPlan: null
    };
    for (let i = 0; i < 20; i++) {
      manager.recordTelemetrySample(throttledSample);
    }
    await new Promise((r) => setTimeout(r, 20));
    assert.ok(calls.some((c) => c.endsWith(':99')));

    manager.setOnBattery(true);
    await new Promise((r) => setTimeout(r, 40));
    assert.equal(manager.getState().gamingModeActive, false);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

