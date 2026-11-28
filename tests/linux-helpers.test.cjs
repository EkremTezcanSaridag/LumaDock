'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const os = require('node:os');
const path = require('node:path');
const fs = require('node:fs');

const {
  parseProcNetDev,
  parsePactlVolume,
  parseWpctlVolume,
  parsePactlSinks,
  parsePactlSinkInputs,
  parsePlayerctlLine,
  parsePsTopProcesses,
  parseSsPorts,
  parseDesktopEntry,
  buildAutostartDesktop,
  encodeWayfireIpcFrame,
  decodeWayfireIpcFrames,
  guardStdioStreams
} = require('../src/main/linux-helpers.cjs');
const { createHub, CODEX_EVENTS } = require('../src/main/claude-code-hooks.cjs');

test('parseProcNetDev sums non-loopback RX/TX bytes', () => {
  const sample = [
    'Inter-|   Receive                                                |  Transmit',
    ' face |bytes    packets errs drop fifo frame compressed multicast|bytes    packets errs drop fifo colls carrier compressed',
    '    lo: 1000000    1000    0    0    0     0          0         0  1000000    1000    0    0    0     0       0          0',
    '  eth0: 5000000    4000    0    0    0     0          0         0  1200000    2000    0    0    0     0       0          0',
    ' wlan0: 2500000    2000    0    0    0     0          0         0   800000    1000    0    0    0     0       0          0'
  ].join('\n');
  assert.deepEqual(parseProcNetDev(sample), { rx: 7500000, tx: 2000000 });
});

test('pactl and wpctl volume parsers handle normal and muted states', () => {
  assert.deepEqual(
    parsePactlVolume('Volume: front-left: 42598 /  65% / -11.23 dB', 'Mute: no'),
    { level: 65, muted: false }
  );
  assert.deepEqual(
    parsePactlVolume('Volume: front-left: 65536 / 100% / 0.00 dB', 'Mute: yes'),
    { level: 100, muted: true }
  );
  assert.deepEqual(parseWpctlVolume('Volume: 0.48 [MUTED]'), { level: 48, muted: true });
  assert.deepEqual(parseWpctlVolume('Volume: 0.72'), { level: 72, muted: false });
});

test('parsePactlSinks and parsePactlSinkInputs handle both JSON and text formats', () => {
  const sinksJson = JSON.stringify([
    { name: 'alsa_output.pci', description: 'Built-in Audio' },
    { name: 'bluez_output.123', description: 'WH-1000XM5' }
  ]);
  const resJson = parsePactlSinks(sinksJson, 'bluez_output.123');
  assert.equal(resJson.activeDeviceId, 'bluez_output.123');
  assert.equal(resJson.devices[1].active, true);
  assert.equal(resJson.devices[1].name, 'WH-1000XM5');

  const sinksText = [
    'Sink #1',
    '\tName: alsa_output.pci',
    '\tDescription: Built-in Audio',
    'Sink #2',
    '\tName: hdmi_out',
    '\tDescription: HDMI Monitor'
  ].join('\n');
  const resText = parsePactlSinks(sinksText, 'alsa_output.pci');
  assert.equal(resText.activeDeviceId, 'alsa_output.pci');
  assert.equal(resText.devices.length, 2);

  const inputsJson = JSON.stringify([
    {
      index: 42,
      mute: false,
      corked: false,
      volume: { 'front-left': { value_percent: '80%' } },
      properties: { 'application.process.id': '1234', 'application.process.binary': '/usr/bin/spotify', 'application.name': 'Spotify' }
    }
  ]);
  assert.deepEqual(parsePactlSinkInputs(inputsJson), [
    { id: 42, pid: 1234, process: 'spotify', name: 'Spotify', volume: 80, muted: false, state: 1 }
  ]);

  const inputsText = [
    'Sink Input #17',
    '\tMute: yes',
    '\tCorked: no',
    '\tVolume: front-left: 32768 /  50% / -18.06 dB',
    '\tProperties:',
    '\t\tapplication.name = "Firefox"',
    '\t\tapplication.process.id = "991"',
    '\t\tapplication.process.binary = "firefox"'
  ].join('\n');
  assert.deepEqual(parsePactlSinkInputs(inputsText), [
    { id: 17, pid: 991, process: 'firefox', name: 'Firefox', volume: 50, muted: true, state: 1 }
  ]);
});

test('parsePlayerctlLine converts MPRIS metadata to LumaDock media shape', () => {
  const line = 'spotify\tPlaying\t215000000\t45000000\tBarış Manço\tDönence\thttps://i.scdn.co/image/abc';
  assert.deepEqual(parsePlayerctlLine(line), {
    active: true,
    is_playing: true,
    title: 'Dönence',
    artist: 'Barış Manço',
    album: '',
    position: 45000,
    duration: 215000,
    source: 'spotify',
    appLabel: 'Spotify',
    thumb: 'https://i.scdn.co/image/abc'
  });
  assert.deepEqual(parsePlayerctlLine(''), { active: false });
});

test('parsePsTopProcesses, parseSsPorts, parseDesktopEntry, and buildAutostartDesktop work cleanly', () => {
  const procs = parsePsTopProcesses(' 1420 12.4 512000 electron\n  810  1.2  64000 node\n');
  assert.deepEqual(procs, [
    { pid: 1420, name: 'electron', memMb: 500, cpuSec: 12.4, title: '' },
    { pid: 810, name: 'node', memMb: 63, cpuSec: 1.2, title: '' }
  ]);

  const ssOut = 'LISTEN 0 511 127.0.0.1:5173 0.0.0.0:* users:(("vite",pid=3210,fd=21))';
  assert.deepEqual(parseSsPorts(ssOut, 1), [
    { port: 5173, pid: 3210, process: 'vite', localOnly: true, url: 'http://127.0.0.1:5173' }
  ]);

  const desktop = parseDesktopEntry('[Desktop Entry]\nType=Application\nName=Antigravity\nExec=/home/user/.local/bin/antigravity %F\n', '/tmp/ag.desktop');
  assert.deepEqual(desktop, { name: 'Antigravity', exec: '/home/user/.local/bin/antigravity', target: '/tmp/ag.desktop' });
  assert.equal(parseDesktopEntry('[Desktop Entry]\nType=Application\nNoDisplay=true\nName=Hidden\nExec=foo\n'), null);

  const auto = buildAutostartDesktop('/usr/bin/electron', '/app/LumaDock', false);
  assert.match(auto, /^\[Desktop Entry\]/m);
  assert.match(auto, /Exec="\/usr\/bin\/electron" "\/app\/LumaDock"/);
});

test('CLI hook adapter uses curl on non-Windows and curl.exe on Windows', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lumadock-linux-hook-'));
  try {
    const codexHome = path.join(dir, '.codex');
    fs.mkdirSync(codexHome, { recursive: true });
    const hub = createHub({ userData: dir, settingsFile: path.join(dir, '.claude', 'settings.json'), codexHome });
    hub.installCodex();
    const cfg = JSON.parse(fs.readFileSync(path.join(codexHome, 'hooks.json'), 'utf8'));
    const firstCmd = cfg.hooks[CODEX_EVENTS[0]][0].hooks[0].command;
    if (process.platform === 'win32') assert.match(firstCmd, /^curl\.exe\b/);
    else assert.match(firstCmd, /^curl\b/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Wayfire IPC frame encoder and decoder handle length-prefixed JSON and split chunks', () => {
  const f1 = encodeWayfireIpcFrame('window-rules/configure-view', { id: 42, geometry: { x: 530, y: 0, width: 860, height: 320 } });
  const f2 = encodeWayfireIpcFrame('wm-actions/set-always-on-top', { view_id: 42, state: true });
  const combined = Buffer.concat([f1, f2.subarray(0, 8)]);
  const firstPass = decodeWayfireIpcFrames(combined);
  assert.equal(firstPass.messages.length, 1);
  assert.equal(firstPass.messages[0].method, 'window-rules/configure-view');
  assert.equal(firstPass.messages[0].data.geometry.y, 0);
  const secondPass = decodeWayfireIpcFrames(Buffer.concat([firstPass.rest, f2.subarray(8)]));
  assert.equal(secondPass.messages.length, 1);
  assert.equal(secondPass.messages[0].method, 'wm-actions/set-always-on-top');
  assert.equal(secondPass.rest.length, 0);
});

test('guardStdioStreams absorbs EIO and EPIPE errors on closed terminal streams', () => {
  const { EventEmitter } = require('node:events');
  const fakeOut = new EventEmitter();
  guardStdioStreams([fakeOut]);
  guardStdioStreams([fakeOut]);
  assert.equal(fakeOut.listenerCount('error'), 1);
  assert.doesNotThrow(() => {
    fakeOut.emit('error', Object.assign(new Error('write EIO'), { code: 'EIO' }));
    fakeOut.emit('error', Object.assign(new Error('write EPIPE'), { code: 'EPIPE' }));
  });
});
