// @ts-nocheck
// LumaDock Settings: settings as their own app, with a big live Robo who shows off every choice.
// Opened from the island's gear (settings-bridge-ui.js) or from the tray menu (tray-main.cjs).
// The settings code itself stays in the island: this window asks it for the lists and passes clicks on.
const { app, BrowserWindow, ipcMain, net, shell, dialog } = require('electron');
const path = require('node:path');
const { t, setLanguage } = require('../shared/i18n.cjs');

const ROOT = path.resolve(__dirname, '..', '..');
const handleIpc = (ch, fn) => ipcMain?.handle?.(ch, fn);
const onIpc = (ch, fn) => ipcMain?.on?.(ch, fn);
let win = null, dirty = false, closing = false;
// Its own app for Windows: own name, own icon, own taskbar button (tray-main.cjs makes the Start menu shortcut).
const APP_ID = 'com.lumadock.settings', APP_NAME = 'LumaDock Settings', ICON = path.join(ROOT, 'assets', process.platform === 'win32' ? 'settings-icon.ico' : 'icon-512.png');
// light or dark, chosen in the app (the window's own buttons top right follow it)
const THEMES = { dark: { bg: '#0e0f11', symbol: '#e6e6ea' }, light: { bg: '#f6f6f8', symbol: '#1a1b1e' } };
const island = () => BrowserWindow.getAllWindows().find(w => !w.isDestroyed() && /mascot\.html/.test(w.webContents.getURL()));
const fromApp = e => win && !win.isDestroyed() && e.sender === win.webContents;
const fromIsland = e => /mascot\.html/.test(e.senderFrame?.url || '');
const faceWanted = on => island()?.webContents.executeJavaScript(`window.__lumadockFaceForSettings = ${on ? 'true' : 'false'}`).catch(() => {});

let theme = 'dark';
const TABS = ['home', 'connect', 'apps', 'news', 'character', 'wardrobe', 'general', 'ai'];
function open(tab) {
  if (tab === 'karakter') tab = 'character';
  tab = TABS.includes(tab) ? tab : '';
  if (win && !win.isDestroyed()) {
    if (win.isMinimized()) win.restore();
    win.show(); win.focus();
    if (tab) win.webContents.send('settings-app:goto', tab);
    return;
  }
  win = new BrowserWindow({
    width: 1120, height: 760, minWidth: 820, minHeight: 560, show: false, title: APP_NAME,
    backgroundColor: THEMES[theme].bg, icon: ICON,
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : process.platform === 'win32' ? 'hidden' : 'default',
    ...(process.platform === 'win32' ? { titleBarOverlay: { color: THEMES[theme].bg, symbolColor: THEMES[theme].symbol, height: 44 } } : {}),
    webPreferences: { preload: path.join(ROOT, 'settings-app-preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true }
  });
  win.setMenuBarVisibility(false);
  if (process.platform === 'win32') {
    try {
      win.setAppDetails({ appId: APP_ID, appIconPath: ICON, appIconIndex: 0, relaunchDisplayName: APP_NAME,
        relaunchCommand: `"${process.execPath}" ` + (app.isPackaged ? '' : `"${app.getAppPath()}" `) + '--settings' });
    } catch {}
  }
  win.loadFile(path.join(ROOT, 'settings-app.html'), tab ? { query: { tab } } : {});
  win.once('ready-to-show', () => { win.show(); win.focus(); });
  win.on('show', () => faceWanted(true));
  win.on('hide', () => faceWanted(false));
  win.on('minimize', () => faceWanted(false));
  win.on('restore', () => faceWanted(true));
  // closing with changes that are not saved yet: ask first
  win.on('close', e => {
    if (!dirty || closing) return;
    e.preventDefault();
    const buttons = [
      t('settings.unsavedDialog.save'),
      t('settings.unsavedDialog.dontSave'),
      t('settings.unsavedDialog.cancel')
    ];
    const message = t('settings.unsavedDialog.message');
    const detail = t('settings.unsavedDialog.detail');
    dialog.showMessageBox(win, { type: 'question', title: t('common.appName'), noLink: true, defaultId: 0, cancelId: 2,
      buttons, message, detail })
      .then(async ({ response }) => {
        if (response === 2 || !win) return;
        await relay({ kind: response === 0 ? 'save' : 'discard' });
        closing = true; win?.close();
      });
  });
  win.on('closed', () => {
    win = null; dirty = false; closing = false; faceWanted(false);
    island()?.webContents.executeJavaScript('window.__lumadockSettingsClosed?.()').catch(() => {}); // an unsaved draft is gone
  });
  // links in settings (for example "how to get your calendar link") open in the browser
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:\/\//.test(url)) require('electron').shell.openExternal(url); return { action: 'deny' }; });
}

// Ask the island: a list, or a click on one of its options (it answers with the fresh list).
async function relay(req) {
  const isl = island();
  if (!isl) return { ok: false, error: t('settings.wait') };
  try { return { ok: true, ...(await isl.webContents.executeJavaScript(`window.__lumadockRemoteSettings(${JSON.stringify(req)})`)) }; }
  catch (error) { const msg = error instanceof Error ? error.message : String(error); return { ok: false, error: msg.slice(0, 200) }; }
}
const clean = req => ({
  kind: ['click', 'apps', 'app', 'save', 'discard', 'set-pref'].includes(req?.kind) ? req.kind : 'list',
  id: typeof req?.id === 'string' ? req.id.slice(0, 20) : undefined,
  on: req?.on === true,
  which: (req?.which === 'character' || req?.which === 'karakter') ? 'character' : 'general',
  index: Number.isInteger(req?.index) ? req.index : undefined,
  row: Number.isInteger(req?.row) ? req.row : undefined,
  key: typeof req?.key === 'string' ? req.key.slice(0, 32) : undefined,
  value: typeof req?.value === 'string' ? req.value.slice(0, 40) : undefined,
  values: Object.fromEntries(Object.entries(req?.values || {}).filter(([k, v]) => /^tc-in-[\w-]+$/.test(k) && typeof v === 'string').map(([k, v]) => [k, v.slice(0, 2000)]))
});

onIpc('settings-app:open', (e, tab) => { if (fromIsland(e)) open(tab); });
handleIpc('settings-app:get', async (e, req) => {
  if (!fromApp(e)) return null;
  const r = await relay(clean(req));
  if (r?.info) {
    dirty = !!r.info.dirty;
    if (r.info.lang === 'en' || r.info.lang === 'tr') setLanguage(r.info.lang, { persist: false });
  }
  return r;
});
onIpc('settings-app:dirty', (e, on) => { if (fromApp(e)) dirty = !!on; }); // the AI choice is a draft in the app itself
onIpc('settings-app:theme', (e, name) => {
  if (!fromApp(e) || !THEMES[name]) return;
  theme = name;
  try {
    if (process.platform === 'win32') win.setTitleBarOverlay({ color: THEMES[name].bg, symbolColor: THEMES[name].symbol, height: 44 });
    win.setBackgroundColor(THEMES[name].bg);
  } catch {}
});
onIpc('settings-app:frame', (e, url) => { // the app's own Robo, drawn by the island from your draft (buddy-ui.js)
  if (fromIsland(e) && win && !win.isDestroyed() && typeof url === 'string' && url.startsWith('data:image/')) win.webContents.send('settings-app:face', url);
});
app?.on?.('lumadock-open-settings', () => open()); // tray menu, or the Start menu shortcut while LumaDock runs
if (app && process.argv.includes('--settings')) app.whenReady().then(() => setTimeout(() => open(), 1200)); // started from the Start menu shortcut

// Home and Connections: your name, what your AI did, and which AIs LumaDock follows (ai-monitor-main.cjs).
const os = require('node:os'), fs = require('node:fs');
const userName = () => { const n = String(os.userInfo().username || '').replace(/[._-]+/g, ' ').trim(); return n ? n[0].toUpperCase() + n.slice(1) : ''; };
async function connections() {
  const m = app.lumadockMonitor; if (!m) return { ok: false };
  const view = m.view(), auto = (await m.handlers['ai-monitor:auto-get']()).auto;
  const by = id => view.providers.find(p => p.provider === id) || {};
  const item = (id, on, available, p) => ({ id, on: !!on, available, soon: !!p.soon, state: p.connected ? (p.permission ? 'question' : p.state) : 'off', detail: p.detail || '', project: p.source?.title || '' });
  return { ok: true, webMonitor: !view.chatSoon, list: [
    item('claudecode', by('claudecode').hooksInstalled, fs.existsSync(path.join(os.homedir(), '.claude')), by('claudecode')),
    item('codex', by('codex').hooksInstalled, by('codex').available !== false, by('codex')),
    item('antigravity', by('antigravity').hooksInstalled, by('antigravity').available !== false, by('antigravity')),
    item('gemini', by('gemini').hooksInstalled, by('gemini').available !== false, by('gemini')),
    item('cursor', by('cursor').hooksInstalled, by('cursor').available !== false, by('cursor')),
    item('claude', auto.claude, !view.chatSoon, by('claude')),
    item('chatgpt', auto.chatgpt, !view.chatSoon, by('chatgpt'))
  ] };
}
async function connect(id, on) {
  const h = app.lumadockMonitor?.handlers; if (!h) throw new Error(t('settings.wait'));
  if (id === 'webMonitor') await h['ai-monitor:set-chat-soon']({ enabled: !on });
  else if (['claudecode', 'codex', 'antigravity', 'gemini', 'cursor'].includes(id)) await h[on ? 'ai-monitor:hooks-install' : 'ai-monitor:hooks-uninstall']({ agent: id === 'claudecode' ? 'claude' : id });
  else if (id === 'claude' || id === 'chatgpt') { const r = await h['ai-monitor:auto-set']({ provider: id, on }); if (on && !r.found) return { ...(await connections()), waiting: id }; }
  return connections();
}
handleIpc('settings-app:home', e => fromApp(e) ? { ok: true, user: userName(), history: app.lumadockMonitor?.history() || [] } : null);
handleIpc('settings-app:connections', e => fromApp(e) ? connections() : null);
handleIpc('settings-app:connect', async (e, req) => {
  if (!fromApp(e) || !['claudecode', 'codex', 'antigravity', 'gemini', 'cursor', 'claude', 'chatgpt', 'webMonitor'].includes(req?.id)) return null;
  try { return await connect(req.id, req.on === true); } catch (error) { const msg = error instanceof Error ? error.message : String(error); return { ok: false, error: msg }; }
});

// News & Updates: live GitHub commits, releases and tags from WhoIsMrSentry/LumaDock
const GITHUB_REPO = 'WhoIsMrSentry/LumaDock';
const GITHUB_API = `https://api.github.com/repos/${GITHUB_REPO}`;
let news = null, newsAt = 0;

const { exec } = require('node:child_process');
const crypto = require('node:crypto');

let cachedCurrentHash = '';
function currentGitHash() {
  if (cachedCurrentHash) return cachedCurrentHash;
  try {
    if (fs.existsSync(path.join(ROOT, '.git'))) {
      const { execSync } = require('node:child_process');
      cachedCurrentHash = execSync('git rev-parse --short HEAD', { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
      if (cachedCurrentHash) return cachedCurrentHash;
    }
  } catch {}
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
    cachedCurrentHash = String(pkg.buildHash || pkg.version || '');
  } catch { cachedCurrentHash = ''; }
  return cachedCurrentHash;
}

function remoteGitHashAsync() {
  if (!fs.existsSync(path.join(ROOT, '.git'))) return Promise.resolve(null);
  return new Promise(resolve => {
    exec(`git ls-remote https://github.com/${GITHUB_REPO}.git HEAD`, { cwd: ROOT, timeout: 4000, encoding: 'utf8' }, (err, stdout) => {
      if (err || !stdout) return resolve(null);
      const match = stdout.match(/^([0-9a-f]{7,40})/i);
      resolve(match ? match[1].slice(0, 7) : null);
    });
  });
}

async function getNews() {
  if (news && Date.now() - newsAt < 2 * 60 * 1000) return news;
  const currentHash = currentGitHash();
  const currentVersion = app.getVersion();

  try {
    // 1. Fetch releases, commits, tags and remote git hash simultaneously (non-blocking)
    const [relRes, comRes, tagRes, rHash] = await Promise.all([
      net.fetch(`${GITHUB_API}/releases?per_page=5`, { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'LumaDock' } }).catch(() => null),
      net.fetch(`${GITHUB_API}/commits?per_page=8`, { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'LumaDock' } }).catch(() => null),
      net.fetch(`${GITHUB_API}/tags?per_page=5`, { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'LumaDock' } }).catch(() => null),
      remoteGitHashAsync().catch(() => null)
    ]);

    let list = [];
    if (relRes?.ok) {
      const rels = (await relRes.json()).filter(r => !r.draft);
      list = rels.map(r => ({
        tag: String(r.tag_name || ''),
        name: String(r.name || r.tag_name || ''),
        body: String(r.body || '').slice(0, 8000),
        date: r.published_at || r.created_at || '',
        url: String(r.html_url || ''),
        beta: !!r.prerelease,
        hash: '',
        assets: (r.assets || []).map(a => ({ name: a.name, url: a.browser_download_url, size: a.size, digest: String(a.digest || '') }))
      }));
    }

    let remoteCommit = null;
    let remoteHash = rHash || currentHash;
    if (comRes?.ok) {
      const commits = await comRes.json();
      if (Array.isArray(commits) && commits.length) {
        remoteCommit = commits[0];
        remoteHash = String(remoteCommit.sha || '').slice(0, 7) || rHash || currentHash;

        // If no formal GitHub releases created yet, turn latest commit changelog into the news entries
        if (!list.length) {
          list = commits.slice(0, 6).map(c => ({
            tag: 'v' + currentVersion,
            name: String(c.commit?.message || '').split('\n')[0].slice(0, 100),
            body: String(c.commit?.message || ''),
            date: c.commit?.author?.date || c.commit?.committer?.date || '',
            url: c.html_url || `https://github.com/${GITHUB_REPO}`,
            beta: true,
            hash: String(c.sha || '').slice(0, 7),
            assets: []
          }));
        }
      }
    }

    // Fallback: If GitHub API had no items (offline/rate-limited), read latest commits from local git history
    if (!list.length) {
      try {
        const { execSync } = require('node:child_process');
        const raw = execSync('git log -n 6 --format="%h%x09%s%x09%an%x09%aI"', { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
        list = raw.trim().split('\n').filter(Boolean).map(line => {
          const [h, msg, author, d] = line.split('\t');
          return {
            tag: 'v' + currentVersion,
            name: msg || h,
            body: msg || '',
            date: d || new Date().toISOString(),
            url: `https://github.com/${GITHUB_REPO}/commit/${h}`,
            beta: true,
            hash: h || currentHash,
            assets: []
          };
        });
      } catch {}
    }

    let latestTag = 'v' + currentVersion;
    if (tagRes?.ok) {
      const tags = await tagRes.json();
      if (Array.isArray(tags) && tags.length && tags[0].name) latestTag = tags[0].name;
    }

    news = {
      ok: true,
      repo: GITHUB_REPO,
      version: currentVersion,
      hash: currentHash,
      remoteHash,
      latestTag,
      releases: list
    };
    newsAt = Date.now();
    return news;
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    return { ok: false, version: currentVersion, hash: currentHash, error: msg };
  }
}
handleIpc('settings-app:news', e => fromApp(e) ? getNews() : null);

const compareVersions = (a, b) => {
  const parse = v => {
    const clean = String(v || '').trim().replace(/^v/i, '');
    const [core, pre = ''] = clean.split('-', 2);
    const nums = core.split('.').map(n => parseInt(n, 10) || 0);
    const preNum = pre ? (parseInt((pre.match(/(\d+)/) || [])[1], 10) || 0) : Number.MAX_SAFE_INTEGER;
    return [nums[0] || 0, nums[1] || 0, nums[2] || 0, pre ? 0 : 1, preNum];
  };
  const x = parse(a), y = parse(b);
  for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i] - y[i];
  return 0;
};
const isAllowedExternalUrl = url => /^https:\/\/(github\.com\/(WhoIsMrSentry\/LumaDock|lumadock\/lumadock)|lumadock\.app)(\/|$)/.test(String(url || ''));

async function verifyInstallerChecksum({ buf, installerAsset, assets = [], fetchText }) {
  let expectedSha = /^sha256:([a-f0-9]{64})$/i.exec(installerAsset?.digest || '')?.[1] || '';
  if (!expectedSha) {
    const escapedName = String(installerAsset?.name || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const shaAsset = (assets || []).find(a => escapedName && new RegExp(`^${escapedName}\\.sha256`, 'i').test(a.name))
      || (assets || []).find(a => /\.sha256(\.txt)?$/i.test(a.name) || /SHA256SUMS/i.test(a.name));
    if (!shaAsset?.url || typeof fetchText !== 'function') {
      throw new Error(t('settings.checksumUnavailable'));
    }
    let txt = '';
    try {
      txt = await fetchText(shaAsset.url);
    } catch {
      throw new Error(t('settings.checksumUnavailable'));
    }
    const lines = String(txt || '').split(/\r?\n/).filter(Boolean);
    const lineMatch = installerAsset?.name ? lines.find(l => l.includes(installerAsset.name)) : null;
    if (installerAsset?.name && !lineMatch && lines.length > 1) {
      throw new Error(t('settings.checksumUnavailable'));
    }
    expectedSha = (lineMatch || txt).match(/\b([a-f0-9]{64})\b/i)?.[1] || '';
  }
  if (!/^[a-f0-9]{64}$/i.test(expectedSha)) {
    throw new Error(t('settings.checksumUnavailable'));
  }
  const actualBuf = Buffer.from(crypto.createHash('sha256').update(buf).digest('hex').toLowerCase(), 'ascii');
  const expectedBuf = Buffer.from(expectedSha.toLowerCase(), 'ascii');
  if (actualBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(actualBuf, expectedBuf)) {
    throw new Error(t('settings.checksumMismatch'));
  }
  return true;
}

// Auto-Updater: checks latest GitHub release/commit, verifies checksum & downloads installer
let updateState = { status: 'idle', tag: '', hash: '', progress: 0, error: '' };
async function checkAndApplyUpdate(silent = false) {
  try {
    news = null; // force live check from GitHub
    const data = await getNews();
    if (!data?.ok) return { ok: false, error: data?.error || 'Failed to check GitHub' };

    const currentHash = data.hash || currentGitHash();
    const remoteHash = data.remoteHash || currentHash;
    const currentVersion = data.version;
    const latest = data.releases?.[0];
    const latestTag = data.latestTag || latest?.tag || ('v' + currentVersion);

    const hasNewerVersion = compareVersions(latestTag, currentVersion) > 0;
    const hasDifferentHash = remoteHash && currentHash && remoteHash !== currentHash;

    if (!hasNewerVersion && !hasDifferentHash) {
      updateState = { status: 'up_to_date', tag: latestTag, hash: currentHash, remoteHash, progress: 100, error: '' };
      return { ok: true, status: 'up_to_date', tag: latestTag, hash: currentHash, remoteHash };
    }

    const assets = latest?.assets || [];
    const pickAsset = () => {
      if (process.platform === 'darwin') {
        const archTag = process.arch === 'arm64' ? 'arm64' : 'x64';
        return assets.find(a => new RegExp(`${archTag}\\.dmg$`, 'i').test(a.name))
          || assets.find(a => /\.dmg$/i.test(a.name));
      }
      if (process.platform === 'win32') {
        return assets.find(a => /setup.*\.exe$/i.test(a.name))
          || assets.find(a => /\.exe$/i.test(a.name));
      }
      if (process.platform === 'linux') {
        const archTag = process.arch === 'arm64' ? 'arm64' : '(?:x64|x86_64|amd64)';
        return assets.find(a => new RegExp(`${archTag}.*\\.AppImage$`, 'i').test(a.name))
          || assets.find(a => /\.AppImage$/i.test(a.name))
          || assets.find(a => /\.deb$/i.test(a.name));
      }
      return null;
    };
    const installerAsset = pickAsset();
    if (!installerAsset?.url) {
      updateState = { status: 'available_web', tag: latestTag, hash: remoteHash, progress: 0, url: latest?.url || `https://github.com/${GITHUB_REPO}/releases` };
      return { ok: true, status: 'available_web', tag: latestTag, hash: remoteHash, url: updateState.url };
    }

    updateState = { status: 'downloading', tag: latestTag, hash: remoteHash, progress: 10, error: '' };
    const ext = path.extname(installerAsset.name) || (process.platform === 'darwin' ? '.dmg' : process.platform === 'linux' ? '.AppImage' : '.exe');
    const targetFile = path.join(os.tmpdir(), `LumaDock-Setup-${latestTag.replace(/[^\w.-]/g, '_')}${ext}`);
    const resp = await net.fetch(installerAsset.url, { headers: { 'User-Agent': 'LumaDock' } });
    if (!resp.ok) throw new Error(t('settings.downloadFailed', { status: resp.status }));
    const buf = Buffer.from(await resp.arrayBuffer());

    // Fail-closed SHA-256 checksum verification via release digest or SHA256SUMS sidecar
    await verifyInstallerChecksum({
      buf,
      installerAsset,
      assets,
      fetchText: async url => {
        const sr = await net.fetch(url, { headers: { 'User-Agent': 'LumaDock' } });
        if (!sr.ok) throw new Error(`HTTP ${sr.status}`);
        return sr.text();
      }
    });

    fs.writeFileSync(targetFile, buf);
    updateState = { status: 'ready', tag: latestTag, hash: remoteHash, progress: 100, targetFile };
    if (!silent) {
      if (process.platform === 'darwin' || process.platform === 'linux') {
        await shell.openPath(targetFile);
      } else {
        const { spawn } = require('node:child_process');
        spawn(targetFile, ['/SILENT'], { detached: true, stdio: 'ignore' }).unref();
        setTimeout(() => app.quit(), 1500);
      }
    }
    return { ok: true, status: 'ready', tag: latestTag, hash: remoteHash, targetFile };
  } catch (err) {
    updateState = { status: 'error', error: err?.message || String(err) };
    return { ok: false, error: updateState.error };
  }
}
handleIpc('settings-app:update-check', async (_e, silent) => checkAndApplyUpdate(silent));
handleIpc('settings-app:update-state', () => updateState);
if (app && ipcMain) {
  // Auto-check periodically in background every 4 hours
  setInterval(() => { checkAndApplyUpdate(true).catch(() => {}); }, 4 * 60 * 60 * 1000).unref?.();
  setTimeout(() => { checkAndApplyUpdate(true).catch(() => {}); }, 30000).unref?.(); // 30s after startup
}
// only our own pages (GitHub releases/commits, download, site)
onIpc('settings-app:open-url', (e, url) => { if (fromApp(e) && isAllowedExternalUrl(url)) shell.openExternal(url); });

module.exports = { open, isAllowedExternalUrl, compareVersions, verifyInstallerChecksum };

// tests: SETTINGS_DEBUG=<folder> opens the app on Home and Connections and saves pictures (never touches Claude Code or Codex files)
if (process.env.SETTINGS_DEBUG) app.whenReady().then(() => setTimeout(async () => {
  const fs = require('node:fs'), wait = ms => new Promise(r => setTimeout(r, ms));
  const shot = async name => { const img = await win.webContents.capturePage(); fs.writeFileSync(path.join(process.env.SETTINGS_DEBUG, name + '.png'), img.toPNG()); console.log('SETTINGS shot', name); };
  const js = code => win.webContents.executeJavaScript(code);
  open(); await wait(4000); await js(`setTheme('dark'); 1`); await wait(300); await shot('h1-home');
  await js(`document.querySelector('nav button[data-tab="connect"]').click(); 1`); await wait(1500); await shot('h2-connect');
  await js(`document.querySelector('[data-cx="chatgpt"]')?.click(); 1`); await wait(3000); await shot('h3-chatgpt-on');
  console.log('SETTINGS cx', await js(`JSON.stringify(cxs.list.map(c => c.id + ':' + c.on + ':' + c.state))`));
  await js(`document.querySelector('[data-cx="chatgpt"]')?.click(); 1`); await wait(1000);
  await js(`document.querySelector('nav button[data-tab="ai"]').click(); 1`); await wait(2500); await shot('h4-ai');
  console.log('SETTINGS done'); app.exit(0);
}, 6000));

// tests: SETTINGS_TOUR=<folder> saves a picture of every page, dark and light (only looks, never clicks options)
if (process.env.SETTINGS_TOUR) app.whenReady().then(() => setTimeout(async () => {
  const fs = require('node:fs'), wait = ms => new Promise(r => setTimeout(r, ms)), out = process.env.SETTINGS_TOUR;
  const js = code => win.webContents.executeJavaScript(code);
  open(); await wait(4000);
  for (const mode of (process.env.SETTINGS_TOUR_THEMES || 'dark,light').split(',')) {
    await js(`setTheme(${JSON.stringify(mode)}); 1`);
    for (const t of TABS) {
      await js(`document.querySelector('nav [data-tab="${t}"]')?.click(); 1`); await wait(t === 'news' ? 3500 : 1600);
      const img = await win.webContents.capturePage(); fs.writeFileSync(path.join(out, `${mode}-${t}.png`), img.toPNG());
    }
  }
  console.log('TOUR done'); app.exit(0);
}, 6000));

// video: VIDEO_REC=<folder> opens the app and plays a short tour while saving every frame (for the LumaDock reel).
// Only the test profile is used for this; Claude Code and Codex are never switched (that would change their files).
if (process.env.VIDEO_REC) app.whenReady().then(() => setTimeout(async () => {
  const fs = require('node:fs'), out = process.env.VIDEO_REC, wait = ms => new Promise(r => setTimeout(r, ms));
  fs.mkdirSync(path.join(out, 'app'), { recursive: true });
  const js = code => win.webContents.executeJavaScript(code);
  open(); await wait(4500);
  await js(`setTheme('dark'); 1`); await wait(500);
  const marks = [], frames = [], t0 = Date.now(); let n = 0, rec = true;
  const mark = name => { marks.push({ name, t: (Date.now() - t0) / 1000 }); console.log('VIDEO', name); };
  (async () => { while (rec) { const img = await win.webContents.capturePage(); const file = String(n++).padStart(5, '0') + '.jpg'; fs.writeFileSync(path.join(out, 'app', file), img.toJPEG(92)); frames.push((Date.now() - t0) / 1000); } })();
  const click = sel => js(`document.querySelector(${JSON.stringify(sel)})?.click(); 1`);
  mark('home'); await wait(4200);
  mark('connect'); await click('nav button[data-tab="connect"]'); await wait(1600);
  await click('[data-cx="chatgpt"]'); await wait(1300); await click('[data-cx="claude"]'); await wait(2200);
  mark('wardrobe'); await click('nav button[data-tab="wardrobe"]'); await wait(1400);
  await click('.paint[data-value="rose"]'); await wait(1100); await click('.outfit[data-value="hat"]'); await wait(1100);
  await click('.outfit[data-value="shades"]'); await wait(1100); await click('.outfit[data-value="crown"]'); await wait(1100);
  await click('.paint[data-value="ice"]'); await wait(1300);
  mark('theme'); await click('nav button[data-tab="home"]'); await wait(1200); await js(`setTheme('light'); 1`); await wait(2000); await js(`setTheme('dark'); 1`); await wait(1500);
  mark('end'); rec = false; await wait(400);
  fs.writeFileSync(path.join(out, 'app.json'), JSON.stringify({ marks, frames }));
  await js(`cancelAll && cancelAll(); 1`).catch(() => {}); await click('[data-cx="chatgpt"]'); await click('[data-cx="claude"]'); await wait(800);
  app.exit(0);
}, 6000));
