'use strict';
// Pure offline developer utilities: 5-field Cron explainer & next runs,
// safe Regex tester, and AES-256-GCM encrypted vault backup serialization.
const crypto = require('node:crypto');

const CRON_ALIASES = {
  '@yearly': '0 0 1 1 *',
  '@annually': '0 0 1 1 *',
  '@monthly': '0 0 1 * *',
  '@weekly': '0 0 * * 0',
  '@daily': '0 0 * * *',
  '@midnight': '0 0 * * *',
  '@hourly': '0 * * * *'
};
const MONTH_NAMES = ['', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DOW_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function parseCronField(field, min, max, isDow = false) {
  const clean = String(field || '').trim();
  if (!clean) throw new Error('Empty cron field');
  const allowed = new Set();
  for (const part of clean.split(',')) {
    const seg = part.trim();
    if (!seg) throw new Error(`Invalid cron token in "${clean}"`);
    const [rangePart, stepRaw] = seg.split('/');
    if (seg.split('/').length > 2) throw new Error(`Invalid step "${seg}"`);
    const step = stepRaw !== undefined ? Number(stepRaw) : 1;
    if (!Number.isInteger(step) || step < 1 || step > max) {
      throw new Error(`Invalid step value "${stepRaw}"`);
    }
    let start = min, end = max;
    if (rangePart !== '*') {
      if (rangePart.includes('-')) {
        const [aRaw, bRaw] = rangePart.split('-');
        if (rangePart.split('-').length !== 2) throw new Error(`Invalid range "${rangePart}"`);
        start = Number(aRaw);
        end = Number(bRaw);
      } else {
        start = Number(rangePart);
        end = stepRaw !== undefined ? max : start;
      }
    }
    if (!Number.isInteger(start) || !Number.isInteger(end)) {
      throw new Error(`Non-numeric cron value "${seg}"`);
    }
    if (isDow && start === 7) start = 0;
    if (isDow && end === 7 && start <= 6) end = 6; // preserve 0..6 wrapping manually below if needed
    if (start < min || end > (isDow ? 7 : max) || start > end) {
      throw new Error(`Cron value out of range [${min}..${max}]: "${seg}"`);
    }
    for (let v = start; v <= end; v += step) {
      allowed.add(isDow && v === 7 ? 0 : v);
    }
  }
  return allowed;
}

function parseCronExpr(expr) {
  const raw = String(expr || '').trim();
  const normalized = CRON_ALIASES[raw.toLowerCase()] || raw;
  const parts = normalized.split(/\s+/).filter(Boolean);
  if (parts.length !== 5) {
    throw new Error('Cron expression must have 5 fields: min hour day month dow');
  }
  return {
    parts,
    minute: parseCronField(parts[0], 0, 59, false),
    hour: parseCronField(parts[1], 0, 23, false),
    dom: parseCronField(parts[2], 1, 31, false),
    month: parseCronField(parts[3], 1, 12, false),
    dow: parseCronField(parts[4], 0, 6, true),
    domWild: parts[2] === '*',
    dowWild: parts[4] === '*'
  };
}

function describeField(raw, names = null) {
  if (raw === '*') return 'every';
  if (/^\*\/(\d+)$/.test(raw)) return `every ${RegExp.$1}`;
  if (names) {
    return raw.split(',').map(p => p.replace(/\b(\d+)\b/g, (_, n) => names[Number(n)] || n)).join(', ');
  }
  return raw;
}

/**
 * Parses and summarizes a 5-field cron expression into plain English + field breakdown.
 */
function explainCron(expr) {
  try {
    const parsed = parseCronExpr(expr);
    const [m, h, dom, mon, dow] = parsed.parts;
    const pieces = [];
    if (m === '0' && h === '*') pieces.push('At minute 0 of every hour');
    else if (m.startsWith('*/')) pieces.push(`Every ${m.slice(2)} minute(s)`);
    else if (m === '*') pieces.push('Every minute');
    else pieces.push(`At minute ${m}`);

    if (h !== '*') {
      if (h.startsWith('*/')) pieces.push(`every ${h.slice(2)} hour(s)`);
      else pieces.push(`during hour ${h}`);
    }
    if (dom !== '*') pieces.push(`on day ${dom} of month`);
    if (mon !== '*') pieces.push(`in ${describeField(mon, MONTH_NAMES)}`);
    if (dow !== '*') pieces.push(`on ${describeField(dow, DOW_NAMES)}`);

    return {
      ok: true,
      summary: pieces.join(', '),
      fields: { minute: m, hour: h, dom, month: mon, dow }
    };
  } catch (err) {
    return { ok: false, summary: '', error: err?.message || 'Invalid cron expression' };
  }
}

/**
 * Computes the next N matching timestamps (UTC/ISO format or local ISO) for a 5-field cron expression.
 */
function nextCronRuns(expr, count = 5, fromDate = new Date()) {
  try {
    const parsed = parseCronExpr(expr);
    const target = Math.max(1, Math.min(12, Number(count) || 5));
    const runs = [];
    const cur = new Date(fromDate instanceof Date ? fromDate.getTime() : Date.now());
    cur.setUTCSeconds(0, 0);
    cur.setUTCMinutes(cur.getUTCMinutes() + 1);

    const limitMs = cur.getTime() + 366 * 86400000;
    while (runs.length < target && cur.getTime() <= limitMs) {
      if (!parsed.month.has(cur.getUTCMonth() + 1)) {
        cur.setUTCMonth(cur.getUTCMonth() + 1, 1);
        cur.setUTCHours(0, 0, 0, 0);
        continue;
      }
      const domMatch = parsed.dom.has(cur.getUTCDate());
      const dowMatch = parsed.dow.has(cur.getUTCDay());
      const dayOk = (parsed.domWild && parsed.dowWild)
        ? true
        : (!parsed.domWild && !parsed.dowWild ? (domMatch || dowMatch) : (domMatch && dowMatch));
      if (!dayOk) {
        cur.setUTCDate(cur.getUTCDate() + 1);
        cur.setUTCHours(0, 0, 0, 0);
        continue;
      }
      if (!parsed.hour.has(cur.getUTCHours())) {
        cur.setUTCHours(cur.getUTCHours() + 1, 0, 0, 0);
        continue;
      }
      if (parsed.minute.has(cur.getUTCMinutes())) {
        runs.push(cur.toISOString().replace('T', ' ').slice(0, 16) + ' UTC');
      }
      cur.setUTCMinutes(cur.getUTCMinutes() + 1);
    }
    return { ok: true, runs };
  } catch (err) {
    return { ok: false, runs: [], error: err?.message || 'Invalid cron expression' };
  }
}

/**
 * Safely tests a regular expression (supports `/pattern/flags` or raw pattern + flags) against sample text.
 */
function testRegex(patternInput, flagsInput = 'g', sampleInput = '') {
  const rawPat = String(patternInput || '');
  const sample = String(sampleInput || '').slice(0, 20000);
  if (!rawPat) return { ok: true, count: 0, matches: [] };
  if (rawPat.length > 500) return { ok: false, count: 0, matches: [], error: 'Pattern too long (max 500 chars).' };

  let pat = rawPat;
  let flags = String(flagsInput || 'g');
  const slashMatch = /^\/([\s\S]+)\/([dgimsuyv]*)$/.exec(rawPat);
  if (slashMatch) {
    pat = slashMatch[1];
    flags = slashMatch[2] || 'g';
  }
  const cleanFlags = [...new Set(flags.replace(/[^dgimsuy]/g, '').split(''))].join('');
  try {
    const re = new RegExp(pat, cleanFlags);
    const matches = [];
    if (re.global || re.sticky) {
      let m;
      while ((m = re.exec(sample)) !== null && matches.length < 100) {
        matches.push({ match: m[0], index: m.index, groups: m.slice(1) });
        if (m[0] === '') re.lastIndex++;
      }
    } else {
      const m = re.exec(sample);
      if (m) matches.push({ match: m[0], index: m.index, groups: m.slice(1) });
    }
    return { ok: true, count: matches.length, matches };
  } catch (err) {
    return { ok: false, count: 0, matches: [], error: err?.message || 'Invalid regex' };
  }
}

const VAULT_BACKUP_FORMAT = 'lumadock-vault-v1';
const VAULT_AAD = Buffer.from(VAULT_BACKUP_FORMAT, 'utf8');

/**
 * Encrypts a JSON-serializable vault backup object with PBKDF2-SHA256 + AES-256-GCM.
 */
function encryptVaultBackup(dataObj, passphrase) {
  const pass = String(passphrase || '');
  if (pass.length < 6) throw new Error('Passphrase must be at least 6 characters.');
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const key = crypto.pbkdf2Sync(pass, salt, 100000, 32, 'sha256');
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(VAULT_AAD);
  const plaintext = Buffer.from(JSON.stringify(dataObj), 'utf8');
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return JSON.stringify({
    format: VAULT_BACKUP_FORMAT,
    kdf: 'pbkdf2-sha256',
    iterations: 100000,
    salt: salt.toString('base64'),
    iv: iv.toString('base64'),
    tag: tag.toString('base64'),
    data: encrypted.toString('base64')
  }, null, 2);
}

/**
 * Decrypts and authenticates an AES-256-GCM `.lumavault` backup payload.
 */
function decryptVaultBackup(serialized, passphrase) {
  const pass = String(passphrase || '');
  if (pass.length < 6) throw new Error('Passphrase must be at least 6 characters.');
  let parsed;
  try {
    parsed = JSON.parse(String(serialized || ''));
  } catch {
    throw new Error('Invalid vault backup file.');
  }
  if (!parsed || parsed.format !== VAULT_BACKUP_FORMAT || !parsed.salt || !parsed.iv || !parsed.tag || !parsed.data) {
    throw new Error('Unsupported or corrupted vault backup format.');
  }
  const iterations = Math.max(10000, Math.min(500000, Number(parsed.iterations) || 100000));
  const salt = Buffer.from(String(parsed.salt), 'base64');
  const iv = Buffer.from(String(parsed.iv), 'base64');
  const tag = Buffer.from(String(parsed.tag), 'base64');
  const ciphertext = Buffer.from(String(parsed.data), 'base64');
  const key = crypto.pbkdf2Sync(pass, salt, iterations, 32, 'sha256');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAAD(VAULT_AAD);
  decipher.setAuthTag(tag);
  let decrypted;
  try {
    decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
  } catch {
    throw new Error('Wrong passphrase or tampered vault backup.');
  }
  return JSON.parse(decrypted);
}

module.exports = {
  explainCron,
  nextCronRuns,
  testRegex,
  encryptVaultBackup,
  decryptVaultBackup
};
