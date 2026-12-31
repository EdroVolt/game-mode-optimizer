const test = require('node:test');
const assert = require('node:assert/strict');

const { computeBatteryHealthPercent } = require('../dist-electron/services/battery.js');
const {
  parseNvidiaSmiCsv,
  parseWindowsGpuPerfJson,
  parseCpuTempCelsius
} = require('../dist-electron/services/telemetry.js');
const { computeFpsStats } = require('../dist-electron/services/fpsMonitor.js');
const { computeBurstStats } = require('../dist-electron/services/network.js');
const {
  calculateHalfSpeedCaps,
  detectRouterBrand,
  isPrivateLanIp
} = require('../dist-electron/services/networkQos.js');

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


test('computeBatteryHealthPercent calculates wear percentage safely', () => {
  assert.equal(computeBatteryHealthPercent(80000, 72000), 90);
  assert.equal(computeBatteryHealthPercent(80000, 82000), 100);
  assert.equal(computeBatteryHealthPercent(null, 50000), null);
  assert.equal(computeBatteryHealthPercent(0, 50000), null);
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
  assert.equal(parseCpuTempCelsius('{"celsius":74.56}'), 74.6);
  assert.equal(parseCpuTempCelsius('74.5'), 74.5);
  assert.equal(parseCpuTempCelsius('5'), null);
  assert.equal(parseCpuTempCelsius('150'), null);
});

