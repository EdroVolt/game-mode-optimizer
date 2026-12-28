const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const {
  compareSemver,
  parseLatestReleasePayload,
  computeSha256Hex,
  parseSha256Sums
} = require('../dist-electron/services/updater.js');
const {
  scanCacheDirectoryStats,
  cleanCacheCategories,
  shouldRunScheduledCleanup
} = require('../dist-electron/services/cacheCleaner.js');
const {
  buildPortableBundle,
  mergePortableBundle
} = require('../dist-electron/services/portableSync.js');
const { DEFAULT_SETTINGS } = require('../dist-electron/services/sessionManager.js');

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


test('updater parseSha256Sums and computeSha256Hex verify integrity checksums', () => {
  const buf = Buffer.from('hello-gamemode');
  const hash = computeSha256Hex(buf);
  assert.equal(hash.length, 64);
  const text = hash + '  GameMode Optimizer Setup 8.0.0.exe\n' + 'a'.repeat(64) + ' *other.exe\n';
  const map = parseSha256Sums(text);
  assert.equal(map.get('gamemode optimizer setup 8.0.0.exe'), hash);
  assert.equal(map.get('other.exe'), 'a'.repeat(64));

  const payloadWithSums = parseLatestReleasePayload('7.0.0', {
    tag_name: 'v8.0.0',
    html_url: 'https://github.com/EdroVolt/game-mode-optimizer/releases/tag/v8.0.0',
    assets: [
      {
        name: 'GameMode Optimizer Setup 8.0.0.exe',
        browser_download_url:
          'https://github.com/EdroVolt/game-mode-optimizer/releases/download/v8.0.0/setup.exe'
      },
      {
        name: 'SHA256SUMS.txt',
        browser_download_url:
          'https://github.com/EdroVolt/game-mode-optimizer/releases/download/v8.0.0/SHA256SUMS.txt'
      }
    ]
  });
  assert.equal(
    payloadWithSums.checksumUrl,
    'https://github.com/EdroVolt/game-mode-optimizer/releases/download/v8.0.0/SHA256SUMS.txt'
  );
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

