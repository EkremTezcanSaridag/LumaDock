'use strict';
// Linux native helpers for LumaDock:
// PulseAudio/PipeWire mixer & volume (pactl/wpctl), MPRIS media (playerctl),
// /proc/net/dev telemetry, ps/lsof/ss tools, .desktop launcher, XDG autostart, and grim capture.
const { execFile, spawn } = require('node:child_process');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');

function execFileText(bin, args, timeout = 3500) {
  return new Promise((resolve, reject) => {
    execFile(bin, args, { timeout, maxBuffer: 4 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) {
        err.stdout = stdout;
        err.stderr = stderr;
        reject(err);
      } else {
        resolve(String(stdout || ''));
      }
    });
  });
}

async function execOptional(bin, args, timeout = 3000) {
  try {
    return await execFileText(bin, args, timeout);
  } catch {
    return '';
  }
}

// ---------- Pure Parsers (cross-platform unit-tested) ----------

function parseProcNetDev(raw) {
  let rx = 0;
  let tx = 0;
  for (const line of String(raw || '').split(/\r?\n/).slice(2)) {
    const colon = line.indexOf(':');
    if (colon < 0) continue;
    const iface = line.slice(0, colon).trim();
    if (!iface || iface === 'lo') continue;
    const cols = line.slice(colon + 1).trim().split(/\s+/);
    if (cols.length < 10) continue;
    const r = Number(cols[0]);
    const t = Number(cols[8]);
    if (Number.isFinite(r) && Number.isFinite(t)) {
      rx += r;
      tx += t;
    }
  }
  return { rx, tx };
}

function parsePactlVolume(volOut, muteOut) {
  const pctMatch = /(\d{1,3})%/.exec(String(volOut || ''));
  const level = pctMatch ? Math.max(0, Math.min(100, Number(pctMatch[1]))) : null;
  const muted = /\byes\b/i.test(String(muteOut || ''));
  return { level, muted };
}

function parseWpctlVolume(out) {
  const m = /Volume:\s*([0-9.]+)/i.exec(String(out || ''));
  if (!m) return { level: null, muted: false };
  const val = Number(m[1]);
  return {
    level: Number.isFinite(val) ? Math.max(0, Math.min(100, Math.round(val * 100))) : null,
    muted: /\[MUTED\]/i.test(String(out || ''))
  };
}

function parsePactlSinks(raw, defaultName = '') {
  const trimmed = String(raw || '').trim();
  const def = String(defaultName || '').trim();
  if (!trimmed) return { activeDeviceId: '', devices: [] };

  if (trimmed.startsWith('[')) {
    try {
      const list = JSON.parse(trimmed);
      if (Array.isArray(list)) {
        const devices = list.map(s => {
          const id = String(s.name || '');
          const name = String(s.description || s.properties?.['device.description'] || id);
          return { id, name, active: Boolean(def && id === def) };
        }).filter(d => d.id);
        const active = devices.find(d => d.active) || devices[0] || null;
        if (active && !devices.some(d => d.active)) active.active = true;
        return { activeDeviceId: active?.id || '', devices };
      }
    } catch {}
  }

  const devices = [];
  let cur = null;
  for (const line of trimmed.split(/\r?\n/)) {
    if (/^Sink #\d+/i.test(line)) {
      if (cur?.id) devices.push(cur);
      cur = { id: '', name: '', active: false };
      continue;
    }
    if (!cur) continue;
    const nameM = /^\s*Name:\s*(.+)$/.exec(line);
    if (nameM) {
      cur.id = nameM[1].trim();
      cur.active = Boolean(def && cur.id === def);
      continue;
    }
    const descM = /^\s*Description:\s*(.+)$/.exec(line);
    if (descM) cur.name = descM[1].trim();
  }
  if (cur?.id) devices.push(cur);
  for (const d of devices) if (!d.name) d.name = d.id;
  const active = devices.find(d => d.active) || devices[0] || null;
  if (active && !devices.some(d => d.active)) active.active = true;
  return { activeDeviceId: active?.id || '', devices };
}

function normalizeAudioAppName(rawProc, rawName) {
  const base = path.basename(String(rawProc || '').trim()).replace(/\.exe$/i, '');
  const nice = String(rawName || '').trim();
  return {
    process: (base || nice || 'audio').toLowerCase(),
    name: nice || base || 'Audio'
  };
}

function parsePactlSinkInputs(raw) {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return [];

  if (trimmed.startsWith('[')) {
    try {
      const list = JSON.parse(trimmed);
      if (Array.isArray(list)) {
        return list.map(item => {
          const id = Number(item.index);
          const props = item.properties || {};
          const rawPid = Number(props['application.process.id']);
          const pid = Number.isSafeInteger(rawPid) && rawPid > 0 ? rawPid : id;
          const norm = normalizeAudioAppName(props['application.process.binary'], props['application.name']);
          let volume = 100;
          const volObj = item.volume && typeof item.volume === 'object' ? Object.values(item.volume)[0] : null;
          if (volObj?.value_percent) {
            const pm = /(\d{1,3})%/.exec(String(volObj.value_percent));
            if (pm) volume = Math.max(0, Math.min(100, Number(pm[1])));
          }
          return {
            id,
            pid,
            process: norm.process,
            name: norm.name,
            volume,
            muted: Boolean(item.mute),
            state: item.corked ? 0 : 1
          };
        }).filter(x => Number.isFinite(x.id));
      }
    } catch {}
  }

  const items = [];
  let cur = null;
  const flush = () => {
    if (!cur || !Number.isFinite(cur.id)) return;
    const norm = normalizeAudioAppName(cur.binary, cur.appName);
    items.push({
      id: cur.id,
      pid: cur.pid || cur.id,
      process: norm.process,
      name: norm.name,
      volume: cur.volume ?? 100,
      muted: Boolean(cur.muted),
      state: cur.corked ? 0 : 1
    });
  };

  for (const line of trimmed.split(/\r?\n/)) {
    const hdr = /^Sink Input #(\d+)/i.exec(line);
    if (hdr) {
      flush();
      cur = { id: Number(hdr[1]), pid: 0, binary: '', appName: '', volume: 100, muted: false, corked: false };
      continue;
    }
    if (!cur) continue;
    const muteM = /^\s*Mute:\s*(yes|no)/i.exec(line);
    if (muteM) { cur.muted = muteM[1].toLowerCase() === 'yes'; continue; }
    const corkM = /^\s*Corked:\s*(yes|no)/i.exec(line);
    if (corkM) { cur.corked = corkM[1].toLowerCase() === 'yes'; continue; }
    const volM = /^\s*Volume:.*?(\d{1,3})%/i.exec(line);
    if (volM) { cur.volume = Math.max(0, Math.min(100, Number(volM[1]))); continue; }
    const propM = /^\s*(application\.process\.id|application\.process\.binary|application\.name)\s*=\s*"([^"]*)"/.exec(line);
    if (propM) {
      if (propM[1] === 'application.process.id') cur.pid = Number(propM[2]) || 0;
      else if (propM[1] === 'application.process.binary') cur.binary = propM[2];
      else if (propM[1] === 'application.name') cur.appName = propM[2];
    }
  }
  flush();
  return items;
}

function formatMprisLabel(player) {
  const s = String(player || '').toLowerCase();
  if (!s || s.includes('spotify')) return 'Spotify';
  if (s.includes('chromium') || s.includes('chrome')) return 'Chrome';
  if (s.includes('firefox')) return 'Firefox';
  if (s.includes('brave')) return 'Brave';
  if (s.includes('vlc')) return 'VLC';
  return s[0].toUpperCase() + s.slice(1);
}

function parsePlayerctlLine(line) {
  const parts = String(line || '').split('\t');
  if (parts.length < 6) return { active: false };
  const [playerName, status, lengthUs, positionUs, artist, title, artUrl = ''] = parts;
  const cleanTitle = String(title || '').trim();
  const cleanArtist = String(artist || '').trim();
  if (!cleanTitle && !cleanArtist) return { active: false };
  const lenNum = Number(lengthUs);
  const posNum = Number(positionUs);
  const duration = Number.isFinite(lenNum) && lenNum > 0 ? Math.round(lenNum / 1000) : 0;
  const position = Number.isFinite(posNum) && posNum > 0 ? Math.round(posNum / 1000) : 0;
  const thumb = /^https?:\/\//i.test(artUrl.trim()) ? artUrl.trim() : '';
  return {
    active: true,
    is_playing: /^playing$/i.test(String(status || '').trim()),
    title: cleanTitle,
    artist: cleanArtist,
    album: '',
    position,
    duration,
    source: String(playerName || 'mpris').trim(),
    appLabel: formatMprisLabel(playerName),
    thumb
  };
}

function parsePsTopProcesses(raw) {
  const list = [];
  for (const line of String(raw || '').split(/\r?\n/)) {
    const m = /^\s*(\d+)\s+([0-9.]+)\s+(\d+)\s+(.+?)\s*$/.exec(line);
    if (!m) continue;
    const pid = Number(m[1]);
    const cpu = Number(m[2]);
    const rssKb = Number(m[3]);
    const name = m[4].trim();
    if (!Number.isSafeInteger(pid) || pid <= 0 || !name) continue;
    list.push({
      pid,
      name,
      memMb: Math.round(rssKb / 1024),
      cpuSec: Number.isFinite(cpu) ? cpu : 0,
      title: ''
    });
    if (list.length >= 10) break;
  }
  return list;
}

function parseSsPorts(ssOut, ownPid = process.pid) {
  const DEV_PORTS = new Set([80, 443, 3000, 3001, 3333, 4000, 4200, 4321, 5000, 5001, 5173, 5174, 5432, 5500, 6006, 6379, 8000, 8080, 8081, 8443, 8888, 9000, 27017]);
  const hookPort = Number(process.env.LUMADOCK_HOOK_PORT) || 47823;
  const seen = new Map();
  for (const line of String(ssOut || '').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || /^State\b/i.test(trimmed)) continue;
    const parts = trimmed.split(/\s+/);
    if (parts.length < 5) continue;
    const local = parts[3] || '';
    const pm = /:(\d+)$/.exec(local);
    if (!pm) continue;
    const port = Number(pm[1]);
    if (!port || port === hookPort) continue;
    const usersCol = parts.slice(5).join(' ');
    const pidM = /pid=(\d+)/.exec(usersCol);
    const procM = /\("([^"]+)"/.exec(usersCol);
    const pid = pidM ? Number(pidM[1]) : 0;
    if (pid === ownPid) continue;
    const proc = procM ? procM[1] : (pid ? 'PID ' + pid : 'service');
    const likelyDev = DEV_PORTS.has(port) || (port >= 3000 && port <= 9999) || /node|python|uvicorn|ruby|go|vite|next|bun|deno|java|dotnet|php|nginx|caddy|postgres|redis/i.test(proc);
    if (!likelyDev || seen.has(port)) continue;
    seen.set(port, {
      port,
      pid,
      process: proc,
      localOnly: /^127\.0\.0\.1|^localhost|^\[::1\]/.test(local),
      url: `http://127.0.0.1:${port}`
    });
  }
  return [...seen.values()].sort((a, b) => a.port - b.port).slice(0, 16);
}

function parseDesktopEntry(raw, filePath = '') {
  let inDesktop = false;
  let name = '';
  let exec = '';
  let type = '';
  let noDisplay = false;
  let hidden = false;
  for (const line of String(raw || '').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    if (trimmed.startsWith('[')) {
      inDesktop = trimmed === '[Desktop Entry]';
      continue;
    }
    if (!inDesktop) continue;
    const eq = trimmed.indexOf('=');
    if (eq < 0) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim();
    if (key === 'Name' && !name) name = val;
    else if (key === 'Exec' && !exec) exec = val;
    else if (key === 'Type') type = val;
    else if (key === 'NoDisplay') noDisplay = /^true$/i.test(val);
    else if (key === 'Hidden') hidden = /^true$/i.test(val);
  }
  if (type !== 'Application' || noDisplay || hidden || !name || !exec) return null;
  const cleanExec = exec.replace(/%[fFuUdDnNickvm]/g, '').trim();
  if (!cleanExec) return null;
  return { name, exec: cleanExec, target: filePath || cleanExec };
}

function buildAutostartDesktop(execPath, appPath, isPackaged) {
  const resolvedApp = String(appPath || '').startsWith('/') ? path.posix.resolve(appPath) : path.resolve(appPath);
  const execLine = isPackaged
    ? `"${execPath}"`
    : `"${execPath}" "${resolvedApp}"`;
  return [
    '[Desktop Entry]',
    'Type=Application',
    'Version=1.0',
    'Name=LumaDock',
    'Comment=LumaDock Dynamic Island Assistant',
    `Exec=${execLine}`,
    'Terminal=false',
    'X-GNOME-Autostart-enabled=true',
    ''
  ].join('\n');
}

// ---------- Runtime Linux Operations ----------

async function getSystemVolume() {
  const [volOut, muteOut] = await Promise.all([
    execOptional('pactl', ['get-sink-volume', '@DEFAULT_SINK@'], 1500),
    execOptional('pactl', ['get-sink-mute', '@DEFAULT_SINK@'], 1500)
  ]);
  const parsed = parsePactlVolume(volOut, muteOut);
  if (parsed.level !== null) return parsed;
  const wp = await execOptional('wpctl', ['get-volume', '@DEFAULT_AUDIO_SINK@'], 1500);
  return parseWpctlVolume(wp);
}

async function applyVolumeCommand(cmd) {
  const text = String(cmd || '').trim();
  const [op, arg] = text.split(/\s+/);
  if (op === 'set') {
    const lvl = Math.max(0, Math.min(100, Math.round(Number(arg) || 0)));
    await execOptional('pactl', ['set-sink-volume', '@DEFAULT_SINK@', `${lvl}%`], 1500)
      || await execOptional('wpctl', ['set-volume', '@DEFAULT_AUDIO_SINK@', `${(lvl / 100).toFixed(2)}`], 1500);
  } else if (op === 'step') {
    const delta = Math.max(-50, Math.min(50, Math.round(Number(arg) || 0)));
    const sign = delta >= 0 ? `+${delta}%` : `${delta}%`;
    await execOptional('pactl', ['set-sink-volume', '@DEFAULT_SINK@', sign], 1500);
  } else if (op === 'mute') {
    await execOptional('pactl', ['set-sink-mute', '@DEFAULT_SINK@', 'toggle'], 1500)
      || await execOptional('wpctl', ['set-mute', '@DEFAULT_AUDIO_SINK@', 'toggle'], 1500);
  } else if (op === 'mic-mute') {
    const val = arg === '1' ? '1' : '0';
    await execOptional('pactl', ['set-source-mute', '@DEFAULT_SOURCE@', val], 1500)
      || await execOptional('wpctl', ['set-mute', '@DEFAULT_AUDIO_SOURCE@', val], 1500);
  }
  return getSystemVolume();
}

async function listAudioMixer() {
  const [defaultSink, sinksJson, inputsJson] = await Promise.all([
    execOptional('pactl', ['get-default-sink'], 2000),
    execOptional('pactl', ['-f', 'json', 'list', 'sinks'], 2500),
    execOptional('pactl', ['-f', 'json', 'list', 'sink-inputs'], 2500)
  ]);
  const sinksRaw = sinksJson || await execOptional('pactl', ['list', 'sinks'], 2500);
  const inputsRaw = inputsJson || await execOptional('pactl', ['list', 'sink-inputs'], 2500);
  const { activeDeviceId, devices } = parsePactlSinks(sinksRaw, defaultSink);
  const sessions = parsePactlSinkInputs(inputsRaw);
  return { ok: true, activeDeviceId, devices, sessions };
}

async function controlAudioApp(action, target, value) {
  const t = String(target || '').trim();
  if (!t) return listAudioMixer();
  const mixer = await listAudioMixer();
  const matches = mixer.sessions.filter(s =>
    String(s.pid) === t || String(s.id) === t || s.process.toLowerCase() === t.toLowerCase()
  );
  for (const m of matches) {
    if (action === 'set-app') {
      const vol = Math.max(0, Math.min(100, Math.round(Number(value) || 0)));
      await execOptional('pactl', ['set-sink-input-volume', String(m.id), `${vol}%`], 2000);
    } else if (action === 'mute-app') {
      const mute = value === '1' || value === 'true' ? '1' : '0';
      await execOptional('pactl', ['set-sink-input-mute', String(m.id), mute], 2000);
    }
  }
  return listAudioMixer();
}

async function setAudioDevice(sinkName) {
  const name = String(sinkName || '').trim();
  if (name) {
    await execOptional('pactl', ['set-default-sink', name], 2000);
  }
  return listAudioMixer();
}

async function readLinuxMedia() {
  const fmt = '{{playerName}}\t{{status}}\t{{mpris:length}}\t{{position}}\t{{artist}}\t{{title}}\t{{mpris:artUrl}}';
  const out = await execOptional('playerctl', ['--all-players', 'metadata', '--format', fmt], 1500);
  if (!out.trim()) return { active: false };
  const lines = out.split(/\r?\n/).map(parsePlayerctlLine).filter(x => x.active);
  if (!lines.length) return { active: false };
  return lines.find(x => x.is_playing) || lines[0];
}

async function sendLinuxMediaCommand(cmd) {
  const text = String(cmd || '').trim().toLowerCase();
  if (!text) return;
  if (text === 'play') await execOptional('playerctl', ['play'], 1500);
  else if (text === 'pause') await execOptional('playerctl', ['pause'], 1500);
  else if (text === 'toggle') await execOptional('playerctl', ['play-pause'], 1500);
  else if (text === 'next') await execOptional('playerctl', ['next'], 1500);
  else if (text === 'previous') await execOptional('playerctl', ['previous'], 1500);
  else if (text.startsWith('seek ')) {
    const ms = Number(text.slice(5).trim());
    if (Number.isFinite(ms) && ms >= 0) {
      await execOptional('playerctl', ['position', String((ms / 1000).toFixed(2))], 1500);
    }
  }
}

async function readLinuxBrightness() {
  const base = '/sys/class/backlight';
  const monitors = [];
  try {
    if (fs.existsSync(base)) {
      for (const dev of fs.readdirSync(base)) {
        const dir = path.join(base, dev);
        try {
          const cur = Number(fs.readFileSync(path.join(dir, 'brightness'), 'utf8').trim());
          const max = Number(fs.readFileSync(path.join(dir, 'max_brightness'), 'utf8').trim());
          if (Number.isFinite(cur) && Number.isFinite(max) && max > 0) {
            monitors.push({ id: `sys:${dev}`, name: dev, kind: 'sysfs', value: Math.round((cur / max) * 100), min: 0, max: 100 });
          }
        } catch {}
      }
    }
  } catch {}
  return { ok: true, monitors };
}

async function setLinuxBrightness(target, value) {
  const pct = Math.max(0, Math.min(100, Math.round(Number(value) || 70)));
  const out = await execOptional('brightnessctl', ['set', `${pct}%`], 2000);
  if (out) return { ok: true, applied: true, value: pct };
  return { ok: false, unsupported: true };
}

async function readLinuxFileLocks(targetPath) {
  const p = String(targetPath || '').trim();
  if (!p || !fs.existsSync(p)) return { ok: true, target: p, locks: [] };
  const out = await execOptional('lsof', ['-F', 'pc', p], 3000);
  const locks = [];
  let curPid = 0;
  for (const line of out.split(/\r?\n/)) {
    if (line.startsWith('p')) curPid = Number(line.slice(1)) || 0;
    else if (line.startsWith('c') && curPid > 0) {
      locks.push({ pid: curPid, name: line.slice(1).trim() || `PID ${curPid}`, service: '' });
      curPid = 0;
    }
  }
  return { ok: true, target: p, locks };
}

async function readLinuxTopProcesses() {
  const out = await execOptional('ps', ['-eo', 'pid=,pcpu=,rss=,comm=', '--sort=-rss'], 2500);
  return { ok: true, processes: parsePsTopProcesses(out) };
}

function scanLinuxApps() {
  const dirs = [
    path.join(os.homedir(), '.local', 'share', 'applications'),
    '/usr/local/share/applications',
    '/usr/share/applications'
  ];
  const items = [];
  const seen = new Set();
  for (const dir of dirs) {
    if (!fs.existsSync(dir)) continue;
    try {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        if (!e.isFile() || !e.name.endsWith('.desktop')) continue;
        const full = path.join(dir, e.name);
        try {
          const parsed = parseDesktopEntry(fs.readFileSync(full, 'utf8'), full);
          if (parsed && !seen.has(parsed.name.toLowerCase())) {
            seen.add(parsed.name.toLowerCase());
            items.push({ id: 'app-' + items.length, kind: 'app', name: parsed.name, target: parsed.exec, sub: 'App' });
            if (items.length >= 80) return items;
          }
        } catch {}
      }
    } catch {}
  }
  return items;
}

function launchLinuxCommand(cmdLine) {
  const trimmed = String(cmdLine || '').trim();
  if (!trimmed) return false;
  const child = spawn('/bin/sh', ['-c', trimmed], { detached: true, stdio: 'ignore' });
  child.unref();
  return true;
}

function launchLinuxSsh(target) {
  const terms = [
    ['kitty', ['ssh', target]],
    ['alacritty', ['-e', 'ssh', target]],
    ['foot', ['ssh', target]],
    ['wezterm', ['start', '--', 'ssh', target]],
    ['gnome-terminal', ['--', 'ssh', target]],
    ['konsole', ['-e', 'ssh', target]],
    ['xfce4-terminal', ['-e', `ssh ${target}`]],
    ['x-terminal-emulator', ['-e', 'ssh', target]],
    ['xterm', ['-e', 'ssh', target]]
  ];
  const tryNext = idx => {
    if (idx >= terms.length) return;
    const [bin, args] = terms[idx];
    const child = spawn(bin, args, { detached: true, stdio: 'ignore' });
    child.once('error', () => tryNext(idx + 1));
    child.unref();
  };
  tryNext(0);
}

function captureLinuxDisplayBuffer(outputName = '') {
  return new Promise(resolve => {
    const args = outputName ? ['-o', outputName, '-t', 'png', '-'] : ['-t', 'png', '-'];
    execFile('grim', args, { encoding: 'buffer', timeout: 4000, maxBuffer: 25 * 1024 * 1024 }, (err, stdout) => {
      if (err || !Buffer.isBuffer(stdout) || !stdout.length) resolve(null);
      else resolve(stdout);
    });
  });
}

async function captureDisplayImage({ desktopCapturer, nativeImage }, disp) {
  const sf = disp.scaleFactor || 1;
  try {
    const sources = await desktopCapturer.getSources({
      types: ['screen'],
      thumbnailSize: { width: Math.round(disp.bounds.width * sf), height: Math.round(disp.bounds.height * sf) }
    });
    const hit = sources.find(s => String(s.display_id) === String(disp.id)) || sources[0];
    if (hit && !hit.thumbnail.isEmpty()) return hit.thumbnail;
  } catch {}
  if (process.platform === 'linux') {
    const buf = await captureLinuxDisplayBuffer();
    if (buf) {
      const img = nativeImage.createFromBuffer(buf);
      if (!img.isEmpty()) return img;
    }
  }
  return null;
}

/** Encode a Wayfire IPC message with a 4-byte little-endian length prefix. */
function encodeWayfireIpcFrame(method, data = {}) {
  const body = Buffer.from(JSON.stringify({ method, data }), 'utf8');
  const header = Buffer.alloc(4);
  header.writeUInt32LE(body.length, 0);
  return Buffer.concat([header, body]);
}

/** Decode length-prefixed JSON messages from a Wayfire IPC socket buffer. */
function decodeWayfireIpcFrames(buffer) {
  const buf = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer || '');
  const messages = [];
  let offset = 0;
  while (offset + 4 <= buf.length) {
    const len = buf.readUInt32LE(offset);
    if (offset + 4 + len > buf.length) break;
    const raw = buf.subarray(offset + 4, offset + 4 + len).toString('utf8');
    messages.push(JSON.parse(raw));
    offset += 4 + len;
  }
  return { messages, rest: buf.subarray(offset) };
}

function wayfireIpc(method, data = {}, socketPath = process.env.WAYFIRE_SOCKET) {
  return new Promise((resolve, reject) => {
    const sock = String(socketPath || '').trim();
    if (!sock) return reject(new Error('WAYFIRE_SOCKET is not set'));
    const client = net.createConnection(sock);
    let buf = Buffer.alloc(0);
    let settled = false;
    const done = (err, val) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try { client.destroy(); } catch {}
      if (err) reject(err);
      else resolve(val);
    };
    const timer = setTimeout(() => done(new Error('Wayfire IPC timeout')), 1200);
    client.once('connect', () => {
      try { client.write(encodeWayfireIpcFrame(method, data)); } catch (e) { done(e); }
    });
    client.on('data', chunk => {
      buf = Buffer.concat([buf, chunk]);
      try {
        const parsed = decodeWayfireIpcFrames(buf);
        if (parsed.messages.length) done(null, parsed.messages[0]);
      } catch (e) {
        done(e);
      }
    });
    client.once('error', done);
  });
}

function matchLinuxView(views, { pid, title, width, height }) {
  const list = Array.isArray(views) ? views : [];
  if (title) {
    const exact = list.find(v => (!pid || v.pid === pid) && v.title === title);
    if (exact) return exact;
  }
  if (pid && width && height) {
    return list.find(v => v.pid === pid && v.geometry?.width === width && v.geometry?.height === height) || null;
  }
  return null;
}

/** Position and pin an overlay window on Wayland compositors that ignore xdg_toplevel setPosition. */
async function positionLinuxWindow({ title = '', pid = process.pid, x = 0, y = 0, width = 0, height = 0, alwaysOnTop = true, sticky = true } = {}) {
  if (process.platform !== 'linux') return false;
  if (process.env.WAYFIRE_SOCKET) {
    try {
      const resp = await wayfireIpc('window-rules/list-views', {});
      const list = Array.isArray(resp) ? resp : (Array.isArray(resp?.views) ? resp.views : []);
      const view = matchLinuxView(list, { pid, title, width, height });
      if (view && view.id != null) {
        const g = view.geometry || {};
        const gw = width || g.width || 1;
        const gh = height || g.height || 1;
        if (g.x !== x || g.y !== y || g.width !== gw || g.height !== gh) {
          await wayfireIpc('window-rules/configure-view', { id: view.id, geometry: { x, y, width: gw, height: gh } }).catch(() => {});
        }
        if (alwaysOnTop) await wayfireIpc('wm-actions/set-always-on-top', { view_id: view.id, state: true }).catch(() => {});
        if (sticky && !view.sticky) await wayfireIpc('wm-actions/set-sticky', { view_id: view.id, state: true }).catch(() => {});
        return true;
      }
    } catch {}
  }
  if (process.env.HYPRLAND_INSTANCE_SIGNATURE) {
    try {
      const out = await execOptional('hyprctl', ['-j', 'clients'], 1500);
      const list = JSON.parse(out || '[]');
      const hit = Array.isArray(list) ? list.find(c => c.pid === pid && (!title || c.title === title)) : null;
      if (hit?.address) {
        const batch = [
          width && height ? `dispatch resizewindowpixel exact ${Math.round(width)} ${Math.round(height)},address:${hit.address}` : '',
          `dispatch movewindowpixel exact ${Math.round(x)} ${Math.round(y)},address:${hit.address}`,
          sticky ? `dispatch pin address:${hit.address}` : ''
        ].filter(Boolean).join(';');
        await execOptional('hyprctl', ['--batch', batch], 1500);
        return true;
      }
    } catch {}
  }
  if (process.env.SWAYSOCK && title) {
    const safeTitle = String(title).replace(/"/g, '\\"');
    const sizePart = width && height ? `resize set ${Math.round(width)} px ${Math.round(height)} px, ` : '';
    const cmd = `[pid=${Number(pid)} title="^${safeTitle}$"] floating enable, sticky ${sticky ? 'enable' : 'disable'}, ${sizePart}move absolute position ${Math.round(x)} px ${Math.round(y)} px`;
    const out = await execOptional('swaymsg', [cmd], 1500);
    if (out) return true;
  }
  return false;
}

/** Ignore broken-pipe / detached-PTY EIO and EPIPE errors on stdio streams. */
function guardStdioStreams(streams = [process.stdout, process.stderr]) {
  for (const stream of streams) {
    try {
      if (stream && typeof stream.on === 'function' && !stream.__lumadockIoGuarded) {
        stream.__lumadockIoGuarded = true;
        stream.on('error', err => {
          if (err && (err.code === 'EIO' || err.code === 'EPIPE')) return;
        });
      }
    } catch {}
  }
}

module.exports = {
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
  wayfireIpc,
  positionLinuxWindow,
  getSystemVolume,
  applyVolumeCommand,
  listAudioMixer,
  controlAudioApp,
  setAudioDevice,
  readLinuxMedia,
  sendLinuxMediaCommand,
  readLinuxBrightness,
  setLinuxBrightness,
  readLinuxFileLocks,
  readLinuxTopProcesses,
  scanLinuxApps,
  launchLinuxCommand,
  launchLinuxSsh,
  captureLinuxDisplayBuffer,
  captureDisplayImage,
  guardStdioStreams
};
