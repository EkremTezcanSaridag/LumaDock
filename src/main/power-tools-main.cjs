'use strict';
// LumaDock Power-User Toolkit Backend:
// Encrypted 2FA (TOTP RFC 6238) & Secrets Vault (DPAPI safeStorage), Hardware Brightness (DDC/CI+WMI),
// File Locksmith, Top CPU/RAM Processes, Docker Control, Site Uptime Watchdog,
// Mini HTTP/API Runner + Local Webhook Catcher, Ping/Speedtest, and App/SSH/Project Launcher.
const { execFile, spawn } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { generateQrDataUrl } = require('../shared/qr.cjs');
const {
  readLinuxBrightness,
  setLinuxBrightness,
  readLinuxFileLocks,
  readLinuxTopProcesses,
  scanLinuxApps,
  launchLinuxCommand,
  launchLinuxSsh
} = require('./linux-helpers.cjs');
const { explainCron, nextCronRuns, testRegex, encryptVaultBackup, decryptVaultBackup } = require('../shared/dev-kit.cjs');

const POWERSHELL = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
const HW_TOOLS_PS = path.join(__dirname, '..', 'native', 'hardware-tools.ps1');

const execFileAsync = (bin, args, timeout = 5000) => new Promise((resolve, reject) => {
  execFile(bin, args, { windowsHide: true, timeout, maxBuffer: 4 * 1024 * 1024 }, (err, stdout, stderr) => {
    if (err) {
      err.stdout = stdout;
      err.stderr = stderr;
      reject(err);
    } else {
      resolve(String(stdout || ''));
    }
  });
});

async function execHwJson(action, target = '', value = '', timeout = 6500) {
  if (process.platform === 'linux') {
    if (action === 'brightness-list') return readLinuxBrightness();
    if (action === 'brightness-set') return setLinuxBrightness(target, value);
    if (action === 'file-locks') return readLinuxFileLocks(target);
    if (action === 'top-procs') return readLinuxTopProcesses();
    return { ok: false, unsupported: true };
  }
  if (process.platform !== 'win32') return { ok: false, unsupported: true };
  const args = ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', HW_TOOLS_PS, '-Action', action];
  if (target) args.push('-Target', String(target));
  if (value !== '') args.push('-Value', String(value));
  const out = await execFileAsync(POWERSHELL, args, timeout);
  const idx = out.indexOf('{');
  if (idx >= 0) return JSON.parse(out.slice(idx));
  return { ok: false };
}

// ---------- RFC 6238 Base32 + TOTP ----------
const B32_ALPHA = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
function base32ToBuffer(input) {
  const clean = String(input || '').toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0, value = 0;
  const bytes = [];
  for (const ch of clean) {
    const idx = B32_ALPHA.indexOf(ch);
    if (idx < 0) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

function bufferToBase32(input) {
  const buf = Buffer.isBuffer(input) ? input : Buffer.from(input || []);
  let bits = 0, value = 0, out = '';
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += B32_ALPHA[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += B32_ALPHA[(value << (5 - bits)) & 31];
  return out;
}

function generateTotp(secretBase32, opts = {}) {
  const key = base32ToBuffer(secretBase32);
  if (!key.length) return { code: '000000', remaining: 30, period: 30 };
  const period = Math.max(10, Math.min(120, Number(opts.period) || 30));
  const digits = Math.max(6, Math.min(8, Number(opts.digits) || 6));
  const rawAlgo = String(opts.algorithm || 'sha1').toLowerCase();
  const algo = ['sha1', 'sha256', 'sha512', 'md5'].includes(rawAlgo) ? rawAlgo : 'sha1';
  const nowSec = Math.floor((Number.isFinite(opts.nowMs) ? opts.nowMs : Date.now()) / 1000);
  const counter = Math.floor(nowSec / period);
  const remaining = period - (nowSec % period);

  const buf = Buffer.alloc(8);
  buf.writeUInt32BE(Math.floor(counter / 0x100000000), 0);
  buf.writeUInt32BE(counter >>> 0, 4);
  const hmac = crypto.createHmac(algo, key).update(buf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const bin = ((hmac[offset] & 0x7f) << 24)
    | ((hmac[offset + 1] & 0xff) << 16)
    | ((hmac[offset + 2] & 0xff) << 8)
    | (hmac[offset + 3] & 0xff);
  const code = String(bin % (10 ** digits)).padStart(digits, '0');
  return { code, remaining, period };
}

function splitOtpLabel(labelRaw, explicitIssuer = '') {
  const raw = String(labelRaw || '');
  const colon = raw.indexOf(':');
  const labelIssuer = colon >= 0 ? raw.slice(0, colon).trim() : '';
  const account = colon >= 0 ? raw.slice(colon + 1).trim() : raw.trim();
  const issuer = String(explicitIssuer || labelIssuer || 'Account').trim().slice(0, 40);
  return { issuer, account: account.slice(0, 60) };
}

function parseOtpAuthUri(uri) {
  const s = String(uri || '').trim();
  if (!/^otpauth:\/\/totp\//i.test(s)) return null;
  try {
    const u = new URL(s);
    const labelRaw = decodeURIComponent(u.pathname.replace(/^\/+/, ''));
    const { issuer, account } = splitOtpLabel(labelRaw, u.searchParams.get('issuer'));
    const secret = String(u.searchParams.get('secret') || '').toUpperCase().replace(/[^A-Z2-7]/g, '');
    if (!secret) return null;
    return {
      issuer,
      account,
      secret,
      digits: Number(u.searchParams.get('digits') || 6),
      period: Number(u.searchParams.get('period') || 30),
      algorithm: String(u.searchParams.get('algorithm') || 'SHA1').toLowerCase()
    };
  } catch {
    return null;
  }
}

function decodeProtobufVarint(buf, offset) {
  let value = 0n, shift = 0n, pos = offset;
  while (pos < buf.length) {
    const byte = buf[pos++];
    value |= BigInt(byte & 0x7f) << shift;
    if ((byte & 0x80) === 0) return { value, next: pos };
    shift += 7n;
    if (shift > 70n) throw new Error('Invalid Google Authenticator payload (varint overflow).');
  }
  throw new Error('Invalid Google Authenticator payload (truncated varint).');
}

function decodeProtobufFields(buf) {
  const fields = [];
  let pos = 0;
  while (pos < buf.length) {
    const tagRes = decodeProtobufVarint(buf, pos);
    pos = tagRes.next;
    const tag = Number(tagRes.value);
    const field = tag >>> 3;
    const wire = tag & 7;
    if (!field) throw new Error('Invalid Google Authenticator payload (field 0).');
    if (wire === 0) {
      const valRes = decodeProtobufVarint(buf, pos);
      pos = valRes.next;
      fields.push({ field, wire, value: valRes.value });
    } else if (wire === 2) {
      const lenRes = decodeProtobufVarint(buf, pos);
      pos = lenRes.next;
      const len = Number(lenRes.value);
      if (!Number.isFinite(len) || len < 0 || pos + len > buf.length) {
        throw new Error('Invalid Google Authenticator payload (truncated field).');
      }
      fields.push({ field, wire, value: buf.subarray(pos, pos + len) });
      pos += len;
    } else if (wire === 1) {
      if (pos + 8 > buf.length) throw new Error('Invalid Google Authenticator payload (truncated fixed64).');
      pos += 8;
    } else if (wire === 5) {
      if (pos + 4 > buf.length) throw new Error('Invalid Google Authenticator payload (truncated fixed32).');
      pos += 4;
    } else {
      throw new Error(`Unsupported protobuf wire type (${wire}).`);
    }
  }
  return fields;
}

const GA_ALGO_MAP = { 0: 'sha1', 1: 'sha1', 2: 'sha256', 3: 'sha512', 4: 'md5' };
const GA_DIGITS_MAP = { 0: 6, 1: 6, 2: 8, 3: 7 };

function parseOtpMigrationUri(uri) {
  const s = String(uri || '').replace(/[\r\n]+/g, '').trim();
  if (!/^otpauth-migration:\/\//i.test(s)) return null;
  let u;
  try {
    u = new URL(s);
  } catch {
    throw new Error('Invalid otpauth-migration URI.');
  }
  const rawData = u.searchParams.get('data');
  if (!rawData) throw new Error('Missing migration data parameter.');
  const normalizedB64 = rawData.replace(/\s+/g, '+').replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalizedB64 + '='.repeat((4 - (normalizedB64.length % 4)) % 4);
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(padded)) throw new Error('Invalid Base64 migration payload.');
  const buf = Buffer.from(padded, 'base64');
  if (!buf.length || buf.length > 64 * 1024) throw new Error('Invalid migration payload size.');

  const outer = decodeProtobufFields(buf);
  const entries = [];
  let version = 0, batchSize = 1, batchIndex = 0, batchId = 0, skippedHotp = 0;

  for (const f of outer) {
    if (f.field === 1 && f.wire === 2) {
      if (entries.length >= 200) break;
      const itemFields = decodeProtobufFields(f.value);
      let secretBuf = null, name = '', explicitIssuer = '', algorithm = 'sha1', digits = 6, otpType = 0;
      for (const pf of itemFields) {
        if (pf.field === 1 && pf.wire === 2) secretBuf = pf.value;
        else if (pf.field === 2 && pf.wire === 2) name = pf.value.toString('utf8');
        else if (pf.field === 3 && pf.wire === 2) explicitIssuer = pf.value.toString('utf8');
        else if (pf.field === 4 && pf.wire === 0) algorithm = GA_ALGO_MAP[Number(pf.value)] || 'sha1';
        else if (pf.field === 5 && pf.wire === 0) digits = GA_DIGITS_MAP[Number(pf.value)] || 6;
        else if (pf.field === 6 && pf.wire === 0) otpType = Number(pf.value);
      }
      if (otpType === 1) { skippedHotp++; continue; }
      if (otpType !== 0 && otpType !== 2) continue;
      const secret = secretBuf?.length ? bufferToBase32(secretBuf) : '';
      if (!secret || secret.length < 8) continue;
      const label = splitOtpLabel(name, explicitIssuer || 'Google Authenticator');
      entries.push({
        issuer: label.issuer,
        account: label.account,
        secret,
        digits,
        period: 30,
        algorithm
      });
    } else if (f.field === 2 && f.wire === 0) version = Number(f.value);
    else if (f.field === 3 && f.wire === 0) batchSize = Number(f.value);
    else if (f.field === 4 && f.wire === 0) batchIndex = Number(f.value);
    else if (f.field === 5 && f.wire === 0) batchId = Number(f.value);
  }

  return { entries, skippedHotp, version, batchSize, batchIndex, batchId };
}

function generateSecurePassword(opts = {}) {
  if (opts.passphrase) {
    const words = ['amber', 'atlas', 'beacon', 'cedar', 'cobalt', 'comet', 'coral', 'delta', 'drift', 'ember', 'falcon', 'fjord', 'frost', 'grove', 'harbor', 'horizon', 'ivory', 'jade', 'kelp', 'kestrel', 'lumen', 'maple', 'mesa', 'nebula', 'north', 'onyx', 'orbit', 'pixel', 'prism', 'pulse', 'quartz', 'ridge', 'river', 'sable', 'slate', 'solar', 'spark', 'spire', 'stone', 'storm', 'summit', 'terra', 'timber', 'vapor', 'vertex', 'violet', 'wave', 'zephyr'];
    const count = Math.max(3, Math.min(7, Number(opts.words) || 4));
    const chosen = [];
    for (let i = 0; i < count; i++) chosen.push(words[crypto.randomInt(words.length)]);
    return chosen.join('-') + '-' + crypto.randomInt(10, 99);
  }
  const len = Math.max(8, Math.min(64, Number(opts.length) || 20));
  let pool = '';
  if (opts.lower !== false) pool += 'abcdefghijkmnopqrstuvwxyz';
  if (opts.upper !== false) pool += 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  if (opts.digits !== false) pool += '23456789';
  if (opts.symbols !== false) pool += '!@#$%^&*()-_=+[]{}';
  if (!pool) pool = 'abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < len; i++) out += pool[crypto.randomInt(pool.length)];
  return out;
}

function parseSshConfig(text) {
  const hosts = [];
  let cur = null;
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.replace(/#.*/, '').trim();
    if (!line) continue;
    const m = /^(\S+)\s+(.+)$/.exec(line);
    if (!m) continue;
    const key = m[1].toLowerCase(), val = m[2].trim();
    if (key === 'host') {
      for (const alias of val.split(/\s+/)) {
        if (!alias || alias.includes('*') || alias.includes('?')) { cur = null; continue; }
        cur = { name: alias, hostName: '', user: '' };
        hosts.push(cur);
      }
    } else if (cur) {
      if (key === 'hostname') cur.hostName = val;
      else if (key === 'user') cur.user = val;
    }
  }
  return hosts.slice(0, 30);
}

function validateSshTunnelSpec(spec = {}) {
  const host = String(spec?.host || '').trim();
  if (!/^[a-zA-Z0-9._@-]{1,120}$/.test(host) || host.startsWith('-')) {
    throw new Error('Invalid SSH host alias.');
  }
  const localPort = Number(spec?.localPort);
  if (!Number.isInteger(localPort) || localPort < 1024 || localPort > 65535) {
    throw new Error('Local port must be between 1024 and 65535.');
  }
  const remoteHost = String(spec?.remoteHost || '127.0.0.1').trim() || '127.0.0.1';
  if (!/^[a-zA-Z0-9._:-]{1,120}$/.test(remoteHost) || remoteHost.startsWith('-')) {
    throw new Error('Invalid remote target host.');
  }
  const remotePort = Number(spec?.remotePort);
  if (!Number.isInteger(remotePort) || remotePort < 1 || remotePort > 65535) {
    throw new Error('Remote port must be between 1 and 65535.');
  }
  return { host, localPort, remoteHost, remotePort };
}

function setupPowerTools(electron, deps) {
  const { app, clipboard, dialog, safeStorage, shell } = electron;
  const { handle, send, readJson, writeJson, devTools, suppressClipHistory, onAppQuit } = deps;

  const encrypt = val => {
    try {
      if (safeStorage?.isEncryptionAvailable?.()) {
        return 'dpapi:' + safeStorage.encryptString(String(val)).toString('base64');
      }
    } catch {}
    return 'b64:' + Buffer.from(String(val), 'utf8').toString('base64');
  };
  const decrypt = raw => {
    const s = String(raw || '');
    try {
      if (s.startsWith('dpapi:') && safeStorage?.isEncryptionAvailable?.()) {
        return safeStorage.decryptString(Buffer.from(s.slice(6), 'base64'));
      }
      if (s.startsWith('b64:')) return Buffer.from(s.slice(4), 'base64').toString('utf8');
    } catch {}
    return '';
  };

  let clearTimer = null;
  function copySensitive(text, autoClearSec = 30) {
    suppressClipHistory?.(2500);
    clipboard.writeText(text);
    clearTimeout(clearTimer);
    if (autoClearSec > 0) {
      clearTimer = setTimeout(() => {
        try { if (clipboard.readText() === text) clipboard.clear(); } catch {}
      }, autoClearSec * 1000);
      clearTimer.unref?.();
    }
  }

  // ---------- 1. Encrypted 2FA TOTP + Secrets Vault ----------
  const rawSecVault = readJson('secure-vault.json', { totp: [], secrets: [] }) || { totp: [], secrets: [] };
  let totpList = Array.isArray(rawSecVault.totp) ? rawSecVault.totp : [];
  let secretsList = Array.isArray(rawSecVault.secrets) ? rawSecVault.secrets : [];
  const saveSecVault = () => writeJson('secure-vault.json', { totp: totpList, secrets: secretsList });

  const renderTotpView = () => totpList.map(item => {
    const secret = decrypt(item.secretEnc);
    const { code, remaining, period } = generateTotp(secret, item);
    return { id: item.id, issuer: item.issuer, account: item.account, code, remaining, period };
  });

  const createTotpEntry = parsed => ({
    id: 'otp-' + crypto.randomBytes(4).toString('hex'),
    issuer: parsed.issuer,
    account: parsed.account,
    digits: parsed.digits || 6,
    period: parsed.period || 30,
    algorithm: parsed.algorithm || 'sha1',
    secretEnc: encrypt(parsed.secret)
  });

  handle('power:totp-list', async () => ({ items: renderTotpView(), encrypted: Boolean(safeStorage?.isEncryptionAvailable?.()) }));
  handle('power:totp-add', async payload => {
    const uri = String(payload?.uri || '').trim();
    if (/^otpauth-migration:\/\//i.test(uri)) {
      const mig = parseOtpMigrationUri(uri);
      if (!mig.entries.length) {
        if (mig.skippedHotp > 0) throw new Error('Google Authenticator export only contains counter-based HOTP accounts; only TOTP is supported.');
        throw new Error('No TOTP accounts found in Google Authenticator export.');
      }
      const existingKeys = new Set(totpList.map(x => `${decrypt(x.secretEnc)}\0${x.issuer}\0${x.account}`));
      const addedEntries = [];
      let skippedDuplicates = 0;
      for (const parsed of mig.entries) {
        const key = `${parsed.secret}\0${parsed.issuer}\0${parsed.account}`;
        if (existingKeys.has(key)) { skippedDuplicates++; continue; }
        existingKeys.add(key);
        addedEntries.push(createTotpEntry(parsed));
      }
      if (addedEntries.length) {
        totpList = [...addedEntries, ...totpList].slice(0, 120);
        saveSecVault();
      }
      return {
        items: renderTotpView(),
        format: 'migration',
        added: addedEntries.length,
        total: mig.entries.length,
        skippedDuplicates,
        skippedHotp: mig.skippedHotp
      };
    }

    let parsed = uri ? parseOtpAuthUri(uri) : null;
    if (!parsed) {
      const secret = String(payload?.secret || '').toUpperCase().replace(/[^A-Z2-7]/g, '');
      if (!secret || secret.length < 8) throw new Error('Invalid Base32 TOTP secret.');
      parsed = {
        issuer: String(payload?.issuer || 'Account').trim().slice(0, 40),
        account: String(payload?.account || '').trim().slice(0, 60),
        secret,
        digits: 6,
        period: 30,
        algorithm: 'sha1'
      };
    }
    const entry = createTotpEntry(parsed);
    totpList = [entry, ...totpList].slice(0, 120);
    saveSecVault();
    return { items: renderTotpView(), format: 'totp', added: 1 };
  });
  handle('power:totp-del', async payload => {
    totpList = totpList.filter(x => x.id !== payload?.id);
    saveSecVault();
    return { items: renderTotpView() };
  });
  handle('power:totp-copy', async payload => {
    const item = totpList.find(x => x.id === payload?.id);
    if (!item) throw new Error('Not found.');
    const { code } = generateTotp(decrypt(item.secretEnc), item);
    copySensitive(code, 30);
    return { copied: true };
  });

  const renderSecretsView = () => secretsList.map(s => ({ id: s.id, name: s.name, category: s.category || 'api', createdAt: s.createdAt }));
  handle('power:secret-list', async () => ({ items: renderSecretsView() }));
  handle('power:secret-add', async payload => {
    const name = String(payload?.name || '').trim().slice(0, 48);
    const value = String(payload?.value || '').slice(0, 12000);
    const rawCat = String(payload?.category || '').trim().slice(0, 20);
    const category = /^[\w .-]{1,20}$/.test(rawCat) ? rawCat : 'API Key';
    if (!name || !value.trim()) throw new Error('Name & secret required.');
    const entry = { id: 'sec-' + crypto.randomBytes(4).toString('hex'), name, category, valueEnc: encrypt(value), createdAt: Date.now() };
    secretsList = [entry, ...secretsList].slice(0, 60);
    saveSecVault();
    return { items: renderSecretsView() };
  });
  handle('power:secret-del', async payload => {
    secretsList = secretsList.filter(x => x.id !== payload?.id);
    saveSecVault();
    return { items: renderSecretsView() };
  });
  handle('power:secret-copy', async payload => {
    const item = secretsList.find(x => x.id === payload?.id);
    if (!item) throw new Error('Not found.');
    copySensitive(decrypt(item.valueEnc), 30);
    return { copied: true };
  });
  handle('power:password-gen', async payload => {
    const pw = generateSecurePassword(payload || {});
    if (payload?.copy) copySensitive(pw, 30);
    return { password: pw, value: pw };
  });
  handle('power:qr-generate', async payload => {
    const txt = String(payload?.text || '').slice(0, 1200);
    if (!txt.trim()) return { dataUrl: '' };
    return { dataUrl: generateQrDataUrl(txt, { dark: '#0b0e0a', light: '#f4f7f2', margin: 2 }) };
  });
  handle('power:vault-export', async payload => {
    const passphrase = String(payload?.passphrase || '');
    if (passphrase.length < 6) throw new Error('Passphrase must be at least 6 characters.');
    const pick = await dialog.showSaveDialog({
      title: 'Export Encrypted LumaVault',
      defaultPath: 'lumadock-backup.lumavault',
      filters: [{ name: 'LumaVault Encrypted Backup', extensions: ['lumavault'] }]
    });
    if (pick.canceled || !pick.filePath) return { cancelled: true };
    const plain = {
      exportedAt: new Date().toISOString(),
      totp: totpList.map(x => ({ issuer: x.issuer, account: x.account, digits: x.digits, period: x.period, algorithm: x.algorithm, secret: decrypt(x.secretEnc) })).filter(x => x.secret),
      secrets: secretsList.map(s => ({ name: s.name, category: s.category || 'API Key', value: decrypt(s.valueEnc), createdAt: s.createdAt })).filter(s => s.value)
    };
    const serialized = encryptVaultBackup(plain, passphrase);
    await fs.promises.writeFile(pick.filePath, serialized, 'utf8');
    return { exported: true, count: plain.totp.length + plain.secrets.length, filePath: pick.filePath };
  });
  handle('power:vault-import', async payload => {
    const passphrase = String(payload?.passphrase || '');
    if (passphrase.length < 6) throw new Error('Passphrase must be at least 6 characters.');
    const pick = await dialog.showOpenDialog({
      title: 'Import Encrypted LumaVault',
      properties: ['openFile'],
      filters: [{ name: 'LumaVault Encrypted Backup', extensions: ['lumavault'] }]
    });
    if (pick.canceled || !pick.filePaths?.[0]) return { cancelled: true };
    const raw = await fs.promises.readFile(pick.filePaths[0], 'utf8');
    const decoded = decryptVaultBackup(raw, passphrase);
    let totpAdded = 0, secretsAdded = 0;
    const existingTotp = new Set(totpList.map(x => `${x.issuer}|${x.account}|${decrypt(x.secretEnc)}`));
    for (const tItem of (Array.isArray(decoded?.totp) ? decoded.totp : []).slice(0, 40)) {
      const secret = String(tItem?.secret || '').toUpperCase().replace(/[^A-Z2-7]/g, '');
      if (secret.length < 8) continue;
      const sig = `${tItem.issuer || 'Account'}|${tItem.account || ''}|${secret}`;
      if (existingTotp.has(sig)) continue;
      existingTotp.add(sig);
      totpList.unshift({
        id: 'otp-' + crypto.randomBytes(4).toString('hex'),
        issuer: String(tItem.issuer || 'Account').slice(0, 40),
        account: String(tItem.account || '').slice(0, 60),
        digits: Number(tItem.digits) || 6,
        period: Number(tItem.period) || 30,
        algorithm: String(tItem.algorithm || 'sha1'),
        secretEnc: encrypt(secret)
      });
      totpAdded++;
    }
    const existingSec = new Set(secretsList.map(s => `${s.name}|${s.category}`));
    for (const sItem of (Array.isArray(decoded?.secrets) ? decoded.secrets : []).slice(0, 60)) {
      const name = String(sItem?.name || '').trim().slice(0, 48);
      const value = String(sItem?.value || '').slice(0, 12000);
      const category = String(sItem?.category || 'API Key').slice(0, 20);
      if (!name || !value.trim() || existingSec.has(`${name}|${category}`)) continue;
      existingSec.add(`${name}|${category}`);
      secretsList.unshift({
        id: 'sec-' + crypto.randomBytes(4).toString('hex'),
        name,
        category,
        valueEnc: encrypt(value),
        createdAt: Number(sItem.createdAt) || Date.now()
      });
      secretsAdded++;
    }
    totpList = totpList.slice(0, 40);
    secretsList = secretsList.slice(0, 60);
    saveSecVault();
    return { imported: true, totpAdded, secretsAdded, totpItems: renderTotpView(), secretItems: renderSecretsView() };
  });

  // ---------- 2. Hardware Brightness, Top Processes & File Locksmith ----------
  const PROTECTED_PROCS = new Set(['system', 'idle', 'smss', 'csrss', 'wininit', 'services', 'lsass', 'winlogon', 'dwm', 'svchost', 'explorer', 'launchd', 'kernel_task']);
  async function listTopProcesses() {
    if (process.platform === 'win32') {
      const res = await execHwJson('top-procs');
      const list = Array.isArray(res?.processes) ? res.processes : [];
      return { ...res, processes: list, procs: list };
    }
    if (process.platform === 'linux') {
      const res = await readLinuxTopProcesses().catch(() => ({ ok: true, processes: [] }));
      const list = Array.isArray(res?.processes) ? res.processes : [];
      return { ...res, processes: list, procs: list };
    }
    if (process.platform === 'darwin') {
      try {
        const out = await execFileAsync('ps', ['-axo', 'pid=,rss=,pcpu=,comm='], 4000);
        const list = out.split(/\r?\n/).map(line => {
          const m = /^\s*(\d+)\s+(\d+)\s+([\d.]+)\s+(.+)$/.exec(line);
          if (!m) return null;
          return {
            pid: Number(m[1]),
            memMb: Math.round(Number(m[2]) / 1024),
            cpuSec: Number(m[3]) || 0,
            name: path.basename(m[4].trim()).slice(0, 40),
            title: ''
          };
        }).filter(Boolean).sort((a, b) => b.memMb - a.memMb).slice(0, 10);
        return { ok: true, processes: list, procs: list };
      } catch {
        return { ok: true, processes: [], procs: [] };
      }
    }
    return { ok: true, processes: [], procs: [], unsupported: true };
  }
  async function findFileLocks(target) {
    if (!target) return { ok: true, target: '', locks: [] };
    if (process.platform === 'win32') return execHwJson('file-locks', target);
    if (process.platform === 'linux') return readLinuxFileLocks(target);
    if (process.platform === 'darwin') {
      try {
        const out = await execFileAsync('lsof', ['-F', 'pcn', '--', target], 4000);
        const locks = [];
        let cur = null;
        for (const line of out.split(/\r?\n/)) {
          if (line.startsWith('p')) {
            if (cur) locks.push(cur);
            cur = { pid: Number(line.slice(1)), name: 'Process' };
          } else if (cur && line.startsWith('c')) {
            cur.name = line.slice(1);
          }
        }
        if (cur) locks.push(cur);
        return { ok: true, target, locks: locks.slice(0, 20) };
      } catch {
        return { ok: true, target, locks: [] };
      }
    }
    return { ok: true, target, locks: [], unsupported: true };
  }
  handle('power:brightness-list', async () => {
    if (process.platform !== 'win32' && process.platform !== 'linux') {
      return { ok: true, monitors: [], unsupported: true };
    }
    const res = process.platform === 'linux'
      ? await readLinuxBrightness()
      : await execHwJson('brightness-list');
    const monitors = (Array.isArray(res?.monitors) ? res.monitors : []).map(m => {
      const val = Number(m.value ?? m.brightness ?? 0);
      return { ...m, value: val, brightness: val };
    });
    return { ...res, monitors };
  });
  handle('power:brightness-set', async payload => execHwJson('brightness-set', String(payload?.id || 'all').slice(0, 32), Number(payload?.value ?? 70)));
  handle('power:top-procs', async () => listTopProcesses());
  handle('power:proc-kill', async payload => {
    const pid = Number(payload?.pid);
    if (!Number.isSafeInteger(pid) || pid <= 4 || pid === process.pid) throw new Error('Protected PID.');
    const snap = await listTopProcesses();
    const hit = (snap.processes || []).find(p => Number(p.pid) === pid);
    if (hit && PROTECTED_PROCS.has(String(hit.name || '').toLowerCase())) throw new Error('Protected system process.');
    if (process.platform === 'win32') await execFileAsync('taskkill.exe', ['/PID', String(pid), '/T', '/F'], 4500);
    else process.kill(pid, 'SIGKILL');
    return listTopProcesses();
  });
  handle('power:file-locks', async payload => findFileLocks(String(payload?.path || '').slice(0, 500)));
  handle('power:file-locks-pick', async () => {
    const pick = await dialog.showOpenDialog({ properties: ['openFile'] });
    if (pick.canceled || !pick.filePaths?.[0]) return { cancelled: true, locks: [] };
    const r = await findFileLocks(pick.filePaths[0]);
    return { ...r, path: pick.filePaths[0] };
  });

  // ---------- 3. Docker Container Quick Manager ----------
  handle('power:docker-list', async () => {
    try {
      const out = await execFileAsync('docker', ['ps', '-a', '--format', '{{json .}}'], 3000);
      const containers = out.split(/\r?\n/).filter(Boolean).map(line => {
        try {
          const j = JSON.parse(line);
          const state = String(j.State || '');
          return {
            id: String(j.ID || ''),
            name: String(j.Names || ''),
            image: String(j.Image || ''),
            state,
            running: state.toLowerCase() === 'running',
            status: String(j.Status || ''),
            ports: String(j.Ports || '')
          };
        } catch { return null; }
      }).filter(Boolean).slice(0, 20);
      return { available: true, containers };
    } catch {
      return { available: false, containers: [] };
    }
  });
  handle('power:docker-action', async payload => {
    const id = String(payload?.id || '').trim();
    const action = String(payload?.action || '').trim();
    if (!/^[a-z0-9_.-]{2,64}$/i.test(id) || !['start', 'stop', 'restart'].includes(action)) throw new Error('Invalid docker request.');
    await execFileAsync('docker', [action, id], 12000);
    return { done: true };
  });
  handle('power:docker-logs', async payload => {
    const id = String(payload?.id || '').trim();
    if (!/^[a-z0-9_.-]{2,64}$/i.test(id)) throw new Error('Invalid container.');
    const out = await execFileAsync('docker', ['logs', '--tail', '35', id], 4000).catch(e => String(e?.stderr || e?.stdout || e?.message || ''));
    return { logs: out.slice(-4000) };
  });

  // ---------- 4. Site / API Uptime Monitor ----------
  let monitors = readJson('uptime-monitors.json', []);
  if (!Array.isArray(monitors)) monitors = [];
  const saveMonitors = () => writeJson('uptime-monitors.json', monitors.map(({ id, name, url }) => ({ id, name, url })));
  const uptimeResults = new Map();

  async function checkOneMonitor(m) {
    const t0 = Date.now();
    let ok = false, statusCode = 0;
    try {
      const res = await fetch(m.url, { method: 'GET', redirect: 'follow', signal: AbortSignal.timeout(5000) });
      statusCode = res.status;
      ok = res.status >= 200 && res.status < 400;
    } catch { ok = false; }
    const ms = Date.now() - t0;
    const prev = uptimeResults.get(m.id);
    const hist = [...(prev?.history || []), ok ? 1 : 0].slice(-12);
    const next = { id: m.id, name: m.name, url: m.url, ok, lastOk: ok, statusCode, lastStatus: statusCode, ms, latencyMs: ms, checkedAt: Date.now(), history: hist };
    if (prev && prev.ok !== ok) {
      send?.('power:uptime-alert', { ...next, up: next.ok });
    }
    uptimeResults.set(m.id, next);
    return next;
  }

  async function checkAllMonitors() {
    const results = await Promise.all(monitors.slice(0, 10).map(checkOneMonitor));
    return results;
  }
  const uptimeTimer = setInterval(() => { if (monitors.length) checkAllMonitors().catch(() => {}); }, 60000);
  uptimeTimer.unref?.();

  const listMonitorsPayload = () => {
    const items = monitors.map(m => uptimeResults.get(m.id) || { ...m, ok: null, lastOk: null, statusCode: 0, lastStatus: 0, ms: 0, latencyMs: 0, history: [] });
    return { items, monitors: items };
  };
  handle('power:uptime-list', async () => listMonitorsPayload());
  handle('power:uptime-check', async () => {
    const items = await checkAllMonitors();
    return { items, monitors: items };
  });
  handle('power:uptime-add', async payload => {
    const url = String(payload?.url || '').trim();
    if (!/^https?:\/\/\S+/i.test(url)) throw new Error('Use http:// or https:// URL.');
    let name = String(payload?.name || '').trim().slice(0, 36);
    if (!name) try { name = new URL(url).hostname; } catch { name = url.slice(0, 28); }
    const entry = { id: 'up-' + crypto.randomBytes(3).toString('hex'), name, url };
    monitors = [entry, ...monitors.filter(x => x.url !== url)].slice(0, 10);
    saveMonitors();
    await checkOneMonitor(entry);
    return listMonitorsPayload();
  });
  handle('power:uptime-del', async payload => {
    monitors = monitors.filter(x => x.id !== payload?.id);
    uptimeResults.delete(payload?.id);
    saveMonitors();
    return listMonitorsPayload();
  });

  // ---------- 5. Mini API Request Runner & Local Webhook Catcher ----------
  async function readCappedText(res, maxBytes = 262144) {
    const reader = res.body?.getReader?.();
    if (!reader) return String(await res.text()).slice(0, 65000);
    const chunks = [];
    let total = 0;
    try {
      while (total < maxBytes) {
        const { done, value } = await reader.read();
        if (done) break;
        const slice = total + value.byteLength > maxBytes ? value.subarray(0, maxBytes - total) : value;
        chunks.push(Buffer.from(slice));
        total += slice.byteLength;
        if (total >= maxBytes) { try { await reader.cancel(); } catch {} break; }
      }
    } catch {}
    return Buffer.concat(chunks).toString('utf8').slice(0, 65000);
  }
  handle('power:http-send', async payload => {
    const url = String(payload?.url || '').trim();
    const method = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD'].includes(String(payload?.method || 'GET').toUpperCase())
      ? String(payload.method).toUpperCase()
      : 'GET';
    if (!/^https?:\/\/\S+/i.test(url)) throw new Error('URL must start with http:// or https://');
    let headers = {};
    if (payload?.headers && typeof payload.headers === 'object') headers = payload.headers;
    const t0 = Date.now();
    const init = { method, headers: { ...headers }, signal: AbortSignal.timeout(10000) };
    if (!['GET', 'HEAD'].includes(method) && payload?.body) {
      init.body = String(payload.body);
      if (!Object.keys(init.headers).some(k => k.toLowerCase() === 'content-type')) {
        init.headers['Content-Type'] = 'application/json';
      }
    }
    const res = await fetch(url, init);
    const ms = Date.now() - t0;
    const raw = await readCappedText(res, 262144);
    let formatted = raw, isJson = false;
    try { formatted = JSON.stringify(JSON.parse(raw), null, 2); isJson = true; } catch {}
    return { status: res.status, statusText: res.statusText, okHttp: res.ok, ms, body: formatted, isJson };
  });

  let hookServer = null, hookPort = 0, hookLogs = [];
  const hookStatus = () => ({ active: Boolean(hookServer), running: Boolean(hookServer), url: hookServer ? `http://127.0.0.1:${hookPort}/hook` : '', logs: hookLogs, events: hookLogs });
  handle('power:webhook-status', async () => hookStatus());
  handle('power:webhook-start', async () => {
    if (hookServer) return hookStatus();
    hookLogs = [];
    hookServer = http.createServer((req, res) => {
      let body = '';
      req.on('data', ch => { if (body.length < 32000) body += ch.toString(); });
      req.on('end', () => {
        hookLogs = [{
          id: crypto.randomBytes(3).toString('hex'),
          method: req.method || 'GET',
          url: req.url || '/',
          path: req.url || '/',
          headers: Object.entries(req.headers || {}).slice(0, 8).map(([k, v]) => `${k}: ${v}`).join('\n'),
          body: body.slice(0, 4000),
          at: Date.now()
        }, ...hookLogs].slice(0, 20);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end('{"ok":true,"capturedBy":"LumaDock"}');
        send?.('power:webhook-event', hookStatus());
      });
    });
    await new Promise((resolve, reject) => {
      hookServer.once('error', reject);
      hookServer.listen(0, '127.0.0.1', () => { hookPort = hookServer.address().port; resolve(); });
    });
    return hookStatus();
  });
  handle('power:webhook-stop', async () => {
    if (hookServer) { try { hookServer.close(); } catch {} hookServer = null; hookPort = 0; }
    return hookStatus();
  });

  // ---------- 6. Live TCP Ping, Public IP & Speed Test ----------
  function tcpPing(host, port = 443, timeout = 2000) {
    return new Promise(resolve => {
      const t0 = Date.now();
      const sock = net.createConnection({ host, port });
      let done = false;
      const finish = ms => { if (!done) { done = true; try { sock.destroy(); } catch {} resolve(ms); } };
      sock.setTimeout(timeout);
      sock.once('connect', () => finish(Date.now() - t0));
      sock.once('timeout', () => finish(null));
      sock.once('error', () => finish(null));
    });
  }
  let cachedPubIp = '', pubIpAt = 0;
  handle('power:net-ping', async () => {
    const [cfMs, ggMs] = await Promise.all([tcpPing('1.1.1.1', 443), tcpPing('8.8.8.8', 443)]);
    if (!cachedPubIp || Date.now() - pubIpAt > 5 * 60000) {
      try {
        const r = await fetch('https://api.ipify.org?format=json', { signal: AbortSignal.timeout(2500) }).then(x => x.json());
        if (r?.ip) { cachedPubIp = String(r.ip); pubIpAt = Date.now(); }
      } catch {}
    }
    return { cloudflareMs: cfMs, googleMs: ggMs, localIp: devTools?.lanIpv4Address?.() || '', publicIp: cachedPubIp };
  });
  handle('power:speedtest', async () => {
    const t0 = Date.now();
    const res = await fetch('https://speed.cloudflare.com/__down?bytes=5000000', { signal: AbortSignal.timeout(10000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const buf = await res.arrayBuffer();
    const sec = Math.max(0.05, (Date.now() - t0) / 1000);
    const mbps = Number((((buf.byteLength * 8) / 1e6) / sec).toFixed(1));
    return { mbps, bytes: buf.byteLength, ms: Date.now() - t0 };
  });

  // ---------- 7. Universal App / SSH / Project Launcher ----------
  let launcherCache = null, launcherAt = 0;
  function scanStartMenuApps() {
    if (process.platform === 'darwin') {
      const dirs = ['/Applications', path.join(os.homedir(), 'Applications')];
      const items = [];
      const seen = new Set();
      for (const dir of dirs) {
        if (!dir || !fs.existsSync(dir)) continue;
        try {
          for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
            if (/\.app$/i.test(e.name)) {
              const name = e.name.replace(/\.app$/i, '');
              if (!seen.has(name.toLowerCase())) {
                seen.add(name.toLowerCase());
                items.push({ id: 'app-' + items.length, kind: 'app', name, target: path.join(dir, e.name), sub: 'App' });
              }
            }
          }
        } catch {}
      }
      return items.slice(0, 80);
    }
    if (process.platform !== 'win32') return [];
    const dirs = [
      path.join(process.env.ProgramData || 'C:\\ProgramData', 'Microsoft', 'Windows', 'Start Menu', 'Programs'),
      path.join(process.env.AppData || '', 'Microsoft', 'Windows', 'Start Menu', 'Programs')
    ];
    const items = [];
    const seen = new Set();
    const walk = (dir, depth) => {
      if (depth > 2 || !dir || !fs.existsSync(dir)) return;
      try {
        for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
          const full = path.join(dir, e.name);
          if (e.isDirectory()) walk(full, depth + 1);
          else if (/\.lnk$/i.test(e.name)) {
            const name = e.name.replace(/\.lnk$/i, '');
            if (!/uninstall|kaldır|readme|help/i.test(name) && !seen.has(name.toLowerCase())) {
              seen.add(name.toLowerCase());
              items.push({ id: 'app-' + items.length, kind: 'app', name, target: full, sub: 'App' });
            }
          }
        }
      } catch {}
    };
    for (const d of dirs) walk(d, 0);
    return items.slice(0, 80);
  }
  function loadLauncherItems() {
    if (launcherCache && Date.now() - launcherAt < 60000) return launcherCache;
    const apps = process.platform === 'linux' ? scanLinuxApps() : scanStartMenuApps();
    let ssh = [];
    try {
      const cfgPath = path.join(os.homedir(), '.ssh', 'config');
      if (fs.existsSync(cfgPath)) {
        ssh = parseSshConfig(fs.readFileSync(cfgPath, 'utf8')).map((h, i) => ({
          id: 'ssh-' + i,
          kind: 'ssh',
          name: `ssh ${h.name}`,
          target: h.name,
          sub: h.hostName ? `${h.user ? h.user + '@' : ''}${h.hostName}` : 'SSH Host'
        }));
      }
    } catch {}
    const projects = [];
    try {
      for (const p of (app.lumadockMonitor?.projects?.() || [])) {
        if (p?.cwd && fs.existsSync(p.cwd)) {
          projects.push({ id: 'proj-' + projects.length, kind: 'project', name: p.name || path.basename(p.cwd), target: p.cwd, sub: 'Project' });
        }
      }
      const claudeCfg = JSON.parse(fs.readFileSync(path.join(os.homedir(), '.claude.json'), 'utf8'));
      for (const dir of Object.keys(claudeCfg?.projects || {}).slice(0, 15)) {
        if (fs.existsSync(dir) && !projects.some(x => x.target.toLowerCase() === dir.toLowerCase())) {
          projects.push({ id: 'proj-' + projects.length, kind: 'project', name: path.basename(dir), target: dir, sub: 'Project' });
        }
      }
    } catch {}
    launcherCache = [...ssh, ...projects.slice(0, 16), ...apps];
    launcherAt = Date.now();
    return launcherCache;
  }
  handle('power:launcher-index', async () => ({ items: loadLauncherItems() }));
  handle('power:launcher-run', async payload => {
    const kind = String(payload?.kind || '');
    const target = String(payload?.target || '').trim();
    if (!target) throw new Error('Empty target.');
    if (kind === 'app') {
      const allowed = loadLauncherItems().some(it => it.kind === 'app' && it.target === target);
      if (!allowed) throw new Error('Application path not in indexed launcher allowlist.');
      if (process.platform === 'linux') launchLinuxCommand(target);
      else await shell.openPath(target);
      return { ok: true };
    }
    if (kind === 'project') {
      execFile('code', [target], { windowsHide: true }, err => {
        if (err && process.platform === 'linux') {
          execFile('antigravity', [target], err2 => { if (err2) shell.openPath(target).catch(() => {}); });
        } else if (err) {
          shell.openPath(target).catch(() => {});
        }
      });
      return { ok: true };
    }
    if (kind === 'ssh' && /^[a-zA-Z0-9._@-]+$/.test(target)) {
      if (process.platform === 'linux') {
        launchLinuxSsh(target);
      } else if (process.platform === 'darwin') {
        execFile('osascript', ['-e', `tell application "Terminal" to do script "ssh ${target}"`, '-e', 'tell application "Terminal" to activate'], () => {});
      } else {
        execFile('wt.exe', ['new-tab', 'ssh', target], { windowsHide: false }, err => {
          if (err && process.platform === 'win32') {
            spawn('cmd.exe', ['/c', 'start', 'cmd.exe', '/k', 'ssh', target], { detached: true, windowsHide: false, stdio: 'ignore' }).unref();
          }
        });
      }
      return { ok: true };
    }
    throw new Error('Invalid launcher target.');
  });

  // ---------- 8. SSH Port-Forward Tunnel Manager ----------
  const sshTunnels = new Map();
  const listTunnels = () => [...sshTunnels.values()].map(t => ({
    id: t.id, host: t.host, localPort: t.localPort, remoteHost: t.remoteHost, remotePort: t.remotePort, active: Boolean(t.proc && !t.proc.killed), status: t.status || 'running'
  }));
  handle('power:ssh-tunnel-list', async () => ({ items: listTunnels() }));
  handle('power:ssh-tunnel-start', async payload => {
    if (sshTunnels.size >= 8) throw new Error('Maximum 8 active SSH tunnels allowed.');
    const spec = validateSshTunnelSpec(payload);
    for (const t of sshTunnels.values()) {
      if (t.localPort === spec.localPort) throw new Error(`Local port ${spec.localPort} already forwarded.`);
    }
    const id = 'tun-' + crypto.randomBytes(3).toString('hex');
    const proc = spawn('ssh', [
      '-N', '-o', 'ExitOnForwardFailure=yes', '-o', 'ServerAliveInterval=30',
      '-L', `${spec.localPort}:${spec.remoteHost}:${spec.remotePort}`, spec.host
    ], { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] });
    const entry = { id, ...spec, proc, status: 'running' };
    proc.once('error', () => { sshTunnels.delete(id); });
    proc.once('exit', () => { sshTunnels.delete(id); });
    sshTunnels.set(id, entry);
    return { tunnel: { id, ...spec, active: true, status: 'running' }, items: listTunnels() };
  });
  handle('power:ssh-tunnel-stop', async payload => {
    const id = String(payload?.id || '');
    const entry = sshTunnels.get(id);
    if (entry) {
      try { entry.proc?.kill(); } catch {}
      sshTunnels.delete(id);
    }
    return { items: listTunnels() };
  });

  // ---------- 9. One-Click Project Profiles ----------
  let profiles = readJson('project-profiles.json', []);
  if (!Array.isArray(profiles)) profiles = [];
  const saveProfiles = () => writeJson('project-profiles.json', profiles.slice(0, 16));
  handle('power:profiles-list', async () => ({ items: profiles }));
  handle('power:profiles-save', async payload => {
    const name = String(payload?.name || '').trim().slice(0, 40);
    if (!name) throw new Error('Profile name required.');
    const dir = String(payload?.dir || '').trim().slice(0, 300);
    const url = String(payload?.url || '').trim().slice(0, 300);
    if (url && !/^https?:\/\/\S+/i.test(url)) throw new Error('Profile URL must be http:// or https://');
    const dockerIds = (Array.isArray(payload?.dockerIds) ? payload.dockerIds : String(payload?.dockerIds || '').split(','))
      .map(s => String(s || '').trim()).filter(s => /^[a-z0-9_.-]{2,64}$/i.test(s)).slice(0, 6);
    const entry = { id: 'prof-' + crypto.randomBytes(3).toString('hex'), name, dir, url, dockerIds };
    profiles = [entry, ...profiles.filter(p => p.name.toLowerCase() !== name.toLowerCase())].slice(0, 16);
    saveProfiles();
    return { items: profiles };
  });
  handle('power:profiles-del', async payload => {
    profiles = profiles.filter(p => p.id !== payload?.id);
    saveProfiles();
    return { items: profiles };
  });
  handle('power:profiles-run', async payload => {
    const prof = profiles.find(p => p.id === payload?.id);
    if (!prof) throw new Error('Profile not found.');
    if (prof.dir && fs.existsSync(prof.dir)) {
      execFile('code', [prof.dir], { windowsHide: true }, err => { if (err) shell.openPath(prof.dir).catch(() => {}); });
    }
    for (const cid of (prof.dockerIds || [])) {
      if (/^[a-z0-9_.-]{2,64}$/i.test(cid)) {
        execFileAsync('docker', ['start', cid], 8000).catch(() => {});
      }
    }
    if (prof.url && /^https?:\/\/\S+/i.test(prof.url)) {
      shell.openExternal(prof.url).catch(() => {});
    }
    return { launched: prof.id };
  });

  // ---------- 10. DevKit (Cron Explainer & Safe Regex Tester) ----------
  handle('power:dev-kit', async payload => {
    const mode = String(payload?.mode || '');
    if (mode === 'cron') {
      const ex = explainCron(payload?.expr || '');
      const nx = nextCronRuns(payload?.expr || '', 5);
      return { ...ex, runs: nx.runs || [], error: ex.error || nx.error || '' };
    }
    if (mode === 'regex') {
      return testRegex(payload?.pattern || '', payload?.flags || 'g', payload?.sample || '');
    }
    throw new Error('Unknown dev-kit mode.');
  });

  onAppQuit?.(() => {
    clearTimeout(clearTimer);
    if (hookServer) { try { hookServer.close(); } catch {} hookServer = null; }
    for (const entry of sshTunnels.values()) { try { entry.proc?.kill(); } catch {} }
    sshTunnels.clear();
  });
}

module.exports = {
  setupPowerTools,
  bufferToBase32,
  generateTotp,
  parseOtpAuthUri,
  parseOtpMigrationUri,
  generateSecurePassword,
  parseSshConfig,
  validateSshTunnelSpec
};
