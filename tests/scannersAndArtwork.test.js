const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const {
  findSteamAppArtworkFiles,
  inferLauncherFromPath,
  isLauncherOrNonGameName,
  parseRegistryUninstallJson,
  parseSteamLibraryFolders,
  parseSteamAcfManifest,
  parseGogInfoJson
} = require('../dist-electron/services/gameScanner.js');
const {
  cleanGameTitleForSearch,
  pickBestSteamSearchMatch
} = require('../dist-electron/services/gameArtwork.js');
const { SessionManager } = require('../dist-electron/services/sessionManager.js');
const { GameWatcher } = require('../dist-electron/services/gameWatcher.js');
const { createMockAdapter, makeBaseMockState } = require('./helpers/mockAdapter.js');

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

  assert.equal(
    pickBestSteamSearchMatch('Brothers - A Tale of Two Sons', [
      { id: 225080, name: 'Brothers - A Tale of Two Sons' },
      { id: 2153350, name: 'Brothers: A Tale of Two Sons Remake' },
      { id: 2692240, name: 'Brothers: A Tale of Two Sons Remake - Soundtrack' }
    ]),
    225080
  );
});


test('GameWatcher pollOnce auto-engages on game launch and auto-restores on exit', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gm-watcher-test-'));
  try {
    const mockState = makeBaseMockState();
    const manager = new SessionManager(tmpDir, {
      adapter: createMockAdapter(mockState),
      getDisplayRefreshHz: () => mockState.refreshHz
    });
    await manager.init();
    manager.updateSettings({ autoDetectEnabled: true, watchedGames: ['cs2.exe'] });

    let procs = [{ name: 'cs2.exe', pid: 4242, memoryKB: 512000 }];
    const notifications = [];
    const watcher = new GameWatcher(
      manager,
      (title, body) => notifications.push({ title, body }),
      { listProcesses: async () => procs }
    );

    const delayActive = await watcher.pollOnce();
    assert.equal(delayActive, 3000);
    assert.equal(manager.isGamingModeActive(), true);
    assert.equal(notifications.length, 1);

    procs = [];
    const delayIdle = await watcher.pollOnce();
    assert.equal(delayIdle, 5000);
    assert.equal(manager.isGamingModeActive(), false);
    assert.equal(notifications.length, 2);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
