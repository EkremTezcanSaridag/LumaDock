'use strict';
// Deterministic clipboard/selection content classifier for LumaDock's 8s Action Strip.
// Pure functions only — safe to unit test without Electron runtime.

const PASSWORD_MANAGER_RE = /^(?:keepass|keepassxc|bitwarden|1password|dashlane|lastpass|enpass|proton\s?pass|roboform|nordpass)(?:\.exe)?$/i;
const SENSITIVE_TEXT_RE = /^(?:-----BEGIN (?:RSA |OPENSSH |EC )?PRIVATE KEY-----|(?:sk|pk|rk)_(?:live|test)_[A-Za-z0-9]{16,}|ghp_[A-Za-z0-9]{24,}|AIza[0-9A-Za-z_-]{30,})$/;

function isSensitiveOwner(procName = '') {
  return PASSWORD_MANAGER_RE.test(String(procName || '').trim());
}

function validateIbanMod97(ibanClean) {
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(ibanClean)) return false;
  const rearranged = ibanClean.slice(4) + ibanClean.slice(0, 4);
  let rem = 0;
  for (let i = 0; i < rearranged.length; i++) {
    const ch = rearranged.charCodeAt(i);
    const digits = ch >= 65 && ch <= 90 ? String(ch - 55) : rearranged[i];
    for (let j = 0; j < digits.length; j++) {
      rem = (rem * 10 + Number(digits[j])) % 97;
    }
  }
  return rem === 1;
}

function decodeBase64UrlJson(seg) {
  const padded = seg.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((seg.length + 3) % 4);
  return JSON.parse(Buffer.from(padded, 'base64').toString('utf8'));
}

function rgbFromHex(hex6) {
  const n = parseInt(hex6.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function relLuminance([r, g, b]) {
  const ch = [r, g, b].map(v => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}

const TAILWIND_PALETTE = [
  ['black', '#000000'], ['white', '#FFFFFF'],
  ['slate-400', '#94A3B8'], ['slate-600', '#475569'], ['slate-800', '#1E293B'],
  ['gray-400', '#9CA3AF'], ['gray-600', '#4B5563'], ['gray-800', '#1F2937'],
  ['zinc-400', '#A1A1AA'], ['zinc-700', '#3F3F46'], ['zinc-900', '#18181B'],
  ['red-400', '#F87171'], ['red-500', '#EF4444'], ['red-600', '#DC2626'],
  ['orange-400', '#FB923C'], ['orange-500', '#F97316'], ['orange-600', '#EA580C'],
  ['amber-400', '#FBBF24'], ['amber-500', '#F59E0B'], ['yellow-400', '#FACC15'],
  ['lime-400', '#A3E635'], ['lime-500', '#84CC16'], ['green-400', '#4ADE80'],
  ['green-500', '#22C55E'], ['green-600', '#16A34A'], ['emerald-400', '#34D399'],
  ['emerald-500', '#10B981'], ['emerald-600', '#059669'], ['teal-400', '#2DD4BF'],
  ['cyan-400', '#22D3EE'], ['cyan-500', '#06B6D4'], ['sky-400', '#38BDF8'],
  ['sky-500', '#0EA5E9'], ['blue-400', '#60A5FA'], ['blue-500', '#3B82F6'],
  ['blue-600', '#2563EB'], ['indigo-400', '#818CF8'], ['indigo-500', '#6366F1'],
  ['violet-400', '#A78BFA'], ['violet-500', '#8B5CF6'], ['purple-500', '#A855F7'],
  ['fuchsia-500', '#D946EF'], ['pink-400', '#F472B6'], ['pink-500', '#EC4899'],
  ['rose-400', '#FB7185'], ['rose-500', '#F43F5E']
].map(([name, hex]) => ({ name, hex, rgb: rgbFromHex(hex) }));

/**
 * Finds the nearest named Tailwind color class for an [r, g, b] triplet.
 */
function nearestTailwindColor(rgb) {
  const [r, g, b] = Array.isArray(rgb) ? rgb : [0, 0, 0];
  let best = TAILWIND_PALETTE[0];
  let bestDist = Infinity;
  for (const c of TAILWIND_PALETTE) {
    const d = (r - c.rgb[0]) ** 2 + (g - c.rgb[1]) ** 2 + (b - c.rgb[2]) ** 2;
    if (d < bestDist) {
      bestDist = d;
      best = c;
    }
  }
  return { name: best.name, hex: best.hex };
}

/**
 * Generates clean TypeScript interface/type definitions from a parsed JSON value.
 */
function jsonToTypeScript(parsed, rootName = 'Root') {
  const cleanName = s => {
    const base = String(s || 'Item').replace(/[^a-zA-Z0-9_$]/g, ' ')
      .trim().split(/\s+/).map(w => w ? w[0].toUpperCase() + w.slice(1) : '').join('');
    return /^[A-Za-z_$]/.test(base) ? base : 'T' + base;
  };
  const ifaces = [];
  const seenNames = new Set();

  function inferType(val, hintName, depth) {
    if (val === null) return 'null';
    if (Array.isArray(val)) {
      if (!val.length) return 'unknown[]';
      const elemTypes = [];
      for (const item of val.slice(0, 8)) {
        const tp = inferType(item, hintName + 'Item', depth + 1);
        if (!elemTypes.includes(tp)) elemTypes.push(tp);
      }
      const inner = elemTypes.length === 1 ? elemTypes[0] : `(${elemTypes.join(' | ')})`;
      return `${inner}[]`;
    }
    if (typeof val === 'object') {
      if (depth > 5) return 'Record<string, unknown>';
      const keys = Object.keys(val).slice(0, 32);
      if (!keys.length) return 'Record<string, unknown>';
      let name = cleanName(hintName);
      let idx = 2;
      while (seenNames.has(name)) { name = `${cleanName(hintName)}${idx++}`; }
      seenNames.add(name);
      const lines = keys.map(k => {
        const safeKey = /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(k) ? k : JSON.stringify(k);
        return `  ${safeKey}: ${inferType(val[k], k, depth + 1)};`;
      });
      ifaces.push(`export interface ${name} {\n${lines.join('\n')}\n}`);
      return name;
    }
    return typeof val;
  }

  const rootType = inferType(parsed, rootName, 0);
  if (!ifaces.length || (Array.isArray(parsed) && rootType)) {
    if (!ifaces.some(s => s.startsWith(`export interface ${cleanName(rootName)} `))) {
      return [...ifaces, `export type ${cleanName(rootName)} = ${rootType};`].join('\n\n');
    }
  }
  return ifaces.reverse().join('\n\n');
}

function analyzeClipboardContent(rawText, ownerProcess = '') {
  if (isSensitiveOwner(ownerProcess)) {
    return { skip: true, reason: 'password-manager', kind: 'sensitive' };
  }
  const text = String(rawText || '').trim();
  if (!text || text.length > 16000) return null;
  if (SENSITIVE_TEXT_RE.test(text)) {
    return { skip: true, reason: 'secret-token', kind: 'sensitive' };
  }

  // 1. Listening/bind port error or localhost URL -> offer Inspect / Kill Port + Ask AI
  const portMatch = text.match(/(?:EADDRINUSE[^\d]{0,24}|address already in use[^\d]{0,24}|listen\s+(?:tcp|udp)?\s*[^\d]{0,8}|localhost:|127\.0\.0\.1:|0\.0\.0\.0:)(\d{2,5})\b/i);
  if (portMatch) {
    const port = Number(portMatch[1]);
    if (port >= 1 && port <= 65535) {
      return {
        kind: 'port-error',
        badge: `:${port}`,
        preview: text.split(/\r?\n/)[0].slice(0, 72),
        meta: { port },
        actions: ['kill-port', 'ask-ai']
      };
    }
  }

  // 2. JWT token (header.payload.sig)
  const jwtMatch = text.match(/^([A-Za-z0-9_-]{8,})\.([A-Za-z0-9_-]{12,})\.([A-Za-z0-9_-]*)$/);
  if (jwtMatch && jwtMatch[1].startsWith('eyJ') && jwtMatch[2].startsWith('eyJ')) {
    try {
      const header = decodeBase64UrlJson(jwtMatch[1]);
      const payload = decodeBase64UrlJson(jwtMatch[2]);
      const expSec = typeof payload.exp === 'number' ? payload.exp : null;
      const expired = expSec !== null ? (Date.now() / 1000 > expSec) : null;
      const expIso = expSec !== null ? new Date(expSec * 1000).toISOString().replace('T', ' ').slice(0, 19) + ' UTC' : '';
      const pretty = JSON.stringify({ header, payload }, null, 2);
      return {
        kind: 'jwt',
        badge: header.alg || 'JWT',
        preview: [payload.sub || payload.email || payload.iss || 'JWT', expIso ? (expired ? `EXP ${expIso}` : expIso) : ''].filter(Boolean).join(' · '),
        meta: { header, payload, expired, expIso, pretty },
        actions: ['copy-decoded', 'ask-ai']
      };
    } catch {}
  }

  // 3. Stack trace / runtime error
  if (/\b(?:TypeError|ReferenceError|SyntaxError|RangeError|UnhandledPromiseRejection|Traceback \(most recent call last\)|Exception in thread|ERR_MODULE_NOT_FOUND|ENOENT:)\b/m.test(text)
      || /\n\s+at\s+\S+\s+\([^)]+:\d+:\d+\)/.test(text)) {
    return {
      kind: 'error',
      badge: 'ERR',
      preview: text.split(/\r?\n/).find(l => l.trim())?.slice(0, 78) || 'Error',
      meta: { text: text.slice(0, 4000) },
      actions: ['ask-ai', 'translate']
    };
  }

  // 4. Valid JSON object / array
  if ((text.startsWith('{') && text.endsWith('}')) || (text.startsWith('[') && text.endsWith(']'))) {
    try {
      const parsed = JSON.parse(text);
      const pretty = JSON.stringify(parsed, null, 2);
      const compact = JSON.stringify(parsed);
      const tsInterface = jsonToTypeScript(parsed, 'Root');
      const count = Array.isArray(parsed) ? parsed.length : Object.keys(parsed || {}).length;
      return {
        kind: 'json',
        badge: 'JSON',
        preview: Array.isArray(parsed) ? `[${count} items]` : `{${count} keys}`,
        meta: { count, pretty, compact, tsInterface },
        actions: ['copy-pretty', 'copy-ts', 'copy-compact']
      };
    } catch {}
  }

  // 5. Unix Epoch timestamp (10-digit seconds or 13-digit milliseconds)
  if (/^\d{10}$/.test(text) || /^\d{13}$/.test(text)) {
    const ms = text.length === 13 ? Number(text) : Number(text) * 1000;
    if (ms >= 946684800000 && ms <= 4102444800000) {
      const d = new Date(ms);
      const iso = d.toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
      const local = d.toLocaleString();
      return {
        kind: 'epoch',
        badge: 'TIME',
        preview: iso,
        meta: { ms, iso, local },
        actions: ['copy-date']
      };
    }
  }

  // 6. Hex color (#rgb or #rrggbb)
  const hexM = text.match(/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/);
  if (hexM) {
    const raw = hexM[1];
    const hex6 = '#' + (raw.length === 3 ? raw.split('').map(c => c + c).join('') : raw).toUpperCase();
    const rgb = rgbFromHex(hex6);
    const lum = relLuminance(rgb);
    const contrastWhite = Number(((1.05) / (lum + 0.05)).toFixed(1));
    const contrastBlack = Number(((lum + 0.05) / 0.05).toFixed(1));
    const bestContrast = Math.max(contrastWhite, contrastBlack);
    const wcag = bestContrast >= 7 ? 'AAA' : bestContrast >= 4.5 ? 'AA' : 'Low';
    const tw = nearestTailwindColor(rgb);
    return {
      kind: 'color',
      badge: hex6,
      preview: `${tw.name} · ${wcag} (${bestContrast}:1)`,
      meta: { hex: hex6, rgb: `rgb(${rgb.join(', ')})`, contrastWhite, contrastBlack, wcag, tailwind: tw.name },
      actions: ['save-color', 'copy-tailwind', 'copy-rgb']
    };
  }

  // 7. Validated IBAN
  const ibanClean = text.replace(/\s+/g, '').toUpperCase();
  if (/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(ibanClean) && validateIbanMod97(ibanClean)) {
    const formatted = ibanClean.replace(/(.{4})/g, '$1 ').trim();
    return {
      kind: 'iban',
      badge: 'IBAN',
      preview: formatted,
      meta: { clean: ibanClean, formatted },
      actions: ['copy-clean']
    };
  }

  // 8. Pure printable UTF-8 Base64 payload
  if (text.length >= 16 && text.length <= 4096 && text.length % 4 === 0 && /^[A-Za-z0-9+/]+={0,2}$/.test(text)) {
    try {
      const buf = Buffer.from(text, 'base64');
      const decoded = buf.toString('utf8');
      if (decoded && decoded.length >= 4 && !/[\x00-\x08\x0E-\x1F\uFFFD]/.test(decoded)) {
        return {
          kind: 'base64',
          badge: 'B64',
          preview: decoded.slice(0, 68),
          meta: { decoded },
          actions: ['copy-decoded']
        };
      }
    } catch {}
  }

  // 9. Single URL
  if (/^https?:\/\/[^\s]{4,512}$/i.test(text)) {
    try {
      const u = new URL(text);
      return {
        kind: 'url',
        badge: 'URL',
        preview: u.hostname + (u.pathname !== '/' ? u.pathname.slice(0, 28) : ''),
        meta: { url: text, host: u.hostname },
        actions: ['open-url', 'make-qr']
      };
    } catch {}
  }

  return null;
}

module.exports = {
  analyzeClipboardContent,
  isSensitiveOwner,
  validateIbanMod97,
  jsonToTypeScript,
  nearestTailwindColor
};
