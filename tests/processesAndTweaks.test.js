const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { parseTasklistCsv, PROTECTED_PROCESSES, isProcessProtected } = require('../dist-electron/services/processes.js');
const { parseDisplayModesCsv } = require('../dist-electron/services/win32Helper.js');
const { parsePowerPlanLine, parseServiceState, setPowerPlan } = require('../dist-electron/services/tweaks.js');
const { setGameProcessPriority } = require('../dist-electron/services/win32Process.js');
const { parseRegRunKeyOutput, toggleStartupItem } = require('../dist-electron/services/startup.js');
const { RotatingFileLogger } = require('../dist-electron/services/logger.js');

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


test('parsePowerPlanLine and parseServiceState parse Windows CLI output accurately', () => {
  assert.deepEqual(
    parsePowerPlanLine('Power Scheme GUID: 381b4222-f694-41f0-9685-ff5bb260df2e  (Balanced) *'),
    { guid: '381b4222-f694-41f0-9685-ff5bb260df2e', name: 'Balanced', isActive: true }
  );
  assert.deepEqual(
    parsePowerPlanLine('Power Scheme GUID: 8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c  (High performance)'),
    { guid: '8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c', name: 'High performance', isActive: false }
  );
  // Non-English Windows locales (German / French)
  assert.deepEqual(
    parsePowerPlanLine('Energieschema-GUID: 381b4222-f694-41f0-9685-ff5bb260df2e  (Ausbalanciert) *'),
    { guid: '381b4222-f694-41f0-9685-ff5bb260df2e', name: 'Ausbalanciert', isActive: true }
  );
  assert.deepEqual(
    parsePowerPlanLine('GUID du mode de gestion de l’alimentation : 8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c  (Performances élevées)'),
    { guid: '8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c', name: 'Performances élevées', isActive: false }
  );
  assert.equal(parsePowerPlanLine('invalid line'), null);

  assert.equal(parseServiceState('STATE              : 4  RUNNING'), 'RUNNING');
  assert.equal(parseServiceState('STATE              : 1  STOPPED'), 'STOPPED');
  assert.equal(parseServiceState('something else'), 'UNKNOWN');
});

test('parseRegRunKeyOutput extracts HKCU/HKLM startup entries safely', () => {
  const sample = [
    '',
    'HKEY_CURRENT_USER\\Software\\Microsoft\\Windows\\CurrentVersion\\Run',
    '    OneDrive    REG_SZ    "C:\\Program Files\\OneDrive.exe" /background',
    '    CustomApp   REG_EXPAND_SZ    %LOCALAPPDATA%\\app.exe',
    '    BadLine     REG_DWORD    0x1'
  ].join('\r\n');
  const items = parseRegRunKeyOutput(sample, 'HKCU');
  assert.equal(items.length, 2);
  assert.equal(items[0].id, 'HKCU:OneDrive');
  assert.equal(items[0].enabled, true);
  assert.equal(items[1].name, 'CustomApp');
});

test('RotatingFileLogger writes logs and rotates once maxBytes is exceeded', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gm-logger-test-'));
  try {
    const logger = new RotatingFileLogger(tmpDir, { maxBytes: 80 });
    logger.info('First line with enough text to help trigger rotation cleanly.');
    logger.warn('Second line triggers rotation into backup file.');
    assert.equal(fs.existsSync(logger.getLogPath()), true);
    assert.equal(fs.existsSync(logger.getLogPath() + '.1'), true);
    const content = fs.readFileSync(logger.getLogPath(), 'utf8');
    assert.ok(content.includes('[WARN]'));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('setPowerPlan and setGameProcessPriority reject invalid/injected inputs', async () => {
  assert.equal(await setPowerPlan('not-a-guid'), false);
  assert.equal(await setPowerPlan('381b4222-f694-41f0-9685-ff5bb260df2e;calc'), false);
  assert.equal(await setGameProcessPriority('game.exe', 'High; calc.exe'), false);
});

test('toggleStartupItem rejects re-enabling items not in disabled-startup.json', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gm-startup-test-'));
  try {
    const res = await toggleStartupItem(
      tmpDir,
      {
        id: 'HKCU:EvilEntry',
        name: 'EvilEntry',
        command: 'C:\\evil.exe',
        scope: 'HKCU',
        enabled: false
      },
      true
    );
    assert.equal(res.ok, false);
    assert.match(res.message, /not found/i);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
