'use strict';
// Multi-card persistent Sticky Notes + floating always-on-top desktop sticky note windows.
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { fileURLToPath } = require('node:url');

const STICKY_COLORS = {
  amber: { accent: '#ffd166', bg: 'rgba(34, 28, 16, 0.94)', border: 'rgba(255, 209, 102, 0.48)' },
  lime: { accent: '#c6e994', bg: 'rgba(20, 30, 18, 0.94)', border: 'rgba(198, 233, 148, 0.48)' },
  sky: { accent: '#7ab8ff', bg: 'rgba(16, 26, 36, 0.94)', border: 'rgba(122, 184, 255, 0.48)' },
  rose: { accent: '#ff8fa3', bg: 'rgba(34, 18, 24, 0.94)', border: 'rgba(255, 143, 163, 0.48)' },
  lavender: { accent: '#c49eff', bg: 'rgba(25, 20, 36, 0.94)', border: 'rgba(196, 158, 255, 0.48)' }
};
const COLOR_KEYS = Object.keys(STICKY_COLORS);

function normalizeStickyColor(color) {
  const k = String(color || '').trim().toLowerCase();
  return COLOR_KEYS.includes(k) ? k : 'amber';
}

function normalizeStickyNote(raw = {}, fallbackIndex = 0) {
  const id = typeof raw.id === 'string' && /^note_[a-zA-Z0-9_-]{4,32}$/.test(raw.id)
    ? raw.id
    : `note_${crypto.randomBytes(4).toString('hex')}`;
  const width = Math.max(190, Math.min(640, Math.round(Number(raw.width) || 260)));
  const height = Math.max(130, Math.min(640, Math.round(Number(raw.height) || 220)));
  return {
    id,
    title: String(raw.title || '').slice(0, 80),
    body: String(raw.body || '').slice(0, 20000),
    color: normalizeStickyColor(raw.color || COLOR_KEYS[fallbackIndex % COLOR_KEYS.length]),
    pinned: Boolean(raw.pinned),
    alwaysOnTop: raw.alwaysOnTop !== false,
    collapsed: Boolean(raw.collapsed),
    opacity: Math.max(0.45, Math.min(1, Number(raw.opacity) || 1)),
    x: Number.isFinite(raw.x) ? Math.round(raw.x) : null,
    y: Number.isFinite(raw.y) ? Math.round(raw.y) : null,
    width,
    height,
    updatedAt: Number(raw.updatedAt) || Date.now()
  };
}

function createStickyNoteRecord(input = {}, existingCount = 0) {
  return normalizeStickyNote({
    id: `note_${crypto.randomBytes(4).toString('hex')}`,
    title: input.title || '',
    body: input.body || '',
    color: input.color || COLOR_KEYS[existingCount % COLOR_KEYS.length],
    pinned: Boolean(input.open),
    alwaysOnTop: input.alwaysOnTop !== false,
    collapsed: false,
    opacity: 1,
    updatedAt: Date.now()
  }, existingCount);
}

function setupStickyNotes(electron, deps) {
  const { app, BrowserWindow, ipcMain, screen } = electron;
  const { handle, send, readJson, writeJson } = deps;
  const PRELOAD = path.join(__dirname, 'overlay-preload.js');
  const STICKY_HTML = path.join(__dirname, '..', 'ui', 'sticky-note.html');

  const rawList = readJson('sticky-notes.json', null);
  let notes = Array.isArray(rawList)
    ? rawList.slice(0, 60).map((item, idx) => normalizeStickyNote(item, idx))
    : [];
  const windows = new Map(); // id -> BrowserWindow
  let quitting = false;

  const saveAll = () => writeJson('sticky-notes.json', notes);
  const broadcast = () => {
    const view = notes.map(n => ({ ...n, open: windows.has(n.id) }));
    send('extras:sticky-notes', { notes: view });
    return { notes: view };
  };
  const findNote = id => notes.find(n => n.id === String(id || ''));

  const fromStickyWindow = event => {
    try {
      const actual = path.resolve(fileURLToPath(event.sender.getURL()));
      return process.platform === 'win32'
        ? actual.toLowerCase() === STICKY_HTML.toLowerCase()
        : actual === STICKY_HTML;
    } catch { return false; }
  };

  function defaultBounds(index, note) {
    const disp = screen.getPrimaryDisplay();
    const b = disp?.workArea || disp?.bounds || { x: 0, y: 0, width: 1280, height: 800 };
    const w = note.width || 260;
    const h = note.collapsed ? 44 : (note.height || 220);
    const offset = (index % 5) * 28;
    const x = Number.isFinite(note.x) ? note.x : Math.max(b.x + 24, b.x + b.width - w - 36 - offset);
    const y = Number.isFinite(note.y) ? note.y : Math.min(b.y + b.height - h - 24, b.y + 72 + offset);
    return { x, y, width: w, height: h };
  }

  function pushToWindow(note) {
    const win = windows.get(note.id);
    if (!win || win.isDestroyed()) return;
    try {
      win.setAlwaysOnTop(Boolean(note.alwaysOnTop), note.alwaysOnTop ? 'screen-saver' : 'normal');
      win.setOpacity?.(Math.max(0.45, Math.min(1, Number(note.opacity) || 1)));
      win.webContents.send('sticky:update', { note, palette: STICKY_COLORS });
    } catch {}
  }

  function openStickyWindow(id) {
    const note = findNote(id);
    if (!note) return false;
    const existing = windows.get(note.id);
    if (existing && !existing.isDestroyed()) {
      existing.show();
      existing.focus();
      note.pinned = true;
      saveAll();
      broadcast();
      return true;
    }
    if (windows.size >= 8) {
      const oldestId = windows.keys().next().value;
      const oldWin = windows.get(oldestId);
      const oldNote = findNote(oldestId);
      if (oldNote) oldNote.pinned = false;
      windows.delete(oldestId);
      if (oldWin && !oldWin.isDestroyed()) try { oldWin.close(); } catch {}
    }

    const idx = Math.max(0, notes.findIndex(n => n.id === note.id));
    const bounds = defaultBounds(idx, note);
    note.pinned = true;
    saveAll();

    const win = new BrowserWindow({
      title: 'LumaDock Sticky Note',
      x: bounds.x,
      y: bounds.y,
      width: bounds.width,
      height: bounds.height,
      minWidth: 190,
      minHeight: 42,
      frame: false,
      transparent: true,
      backgroundColor: '#00000000',
      resizable: true,
      alwaysOnTop: Boolean(note.alwaysOnTop),
      skipTaskbar: true,
      hasShadow: true,
      show: false,
      icon: path.join(__dirname, '..', '..', 'assets', process.platform === 'win32' ? 'icon.ico' : 'icon-512.png'),
      webPreferences: {
        preload: PRELOAD,
        contextIsolation: true,
        nodeIntegration: false
      }
    });
    if (note.alwaysOnTop) win.setAlwaysOnTop(true, 'screen-saver');
    if (typeof win.setOpacity === 'function') {
      try { win.setOpacity(Math.max(0.45, Math.min(1, Number(note.opacity) || 1))); } catch {}
    }
    win.loadFile(STICKY_HTML);
    windows.set(note.id, win);

    win.once('ready-to-show', () => {
      if (!win.isDestroyed()) win.show();
    });

    win.webContents.once('did-finish-load', () => {
      if (!win.isDestroyed()) {
        win.webContents.send('sticky:init', { note, palette: STICKY_COLORS });
      }
    });

    let boundsTimer = null;
    const saveBounds = () => {
      if (quitting || win.isDestroyed()) return;
      clearTimeout(boundsTimer);
      boundsTimer = setTimeout(() => {
        if (win.isDestroyed()) return;
        const b = win.getBounds();
        note.x = b.x;
        note.y = b.y;
        note.width = Math.max(190, b.width);
        if (!note.collapsed) note.height = Math.max(130, b.height);
        saveAll();
      }, 280);
    };
    win.on('moved', saveBounds);
    win.on('resized', saveBounds);
    win.on('closed', () => {
      clearTimeout(boundsTimer);
      windows.delete(note.id);
      if (!quitting && note.pinned) {
        note.pinned = false;
        saveAll();
        broadcast();
      }
    });

    broadcast();
    return true;
  }

  function closeStickyWindow(id) {
    const note = findNote(id);
    if (note) {
      note.pinned = false;
      saveAll();
    }
    const win = windows.get(String(id || ''));
    windows.delete(String(id || ''));
    if (win && !win.isDestroyed()) try { win.close(); } catch {}
    broadcast();
  }

  function updateNoteFields(note, patch = {}) {
    if (typeof patch.title === 'string') note.title = patch.title.slice(0, 80);
    if (typeof patch.body === 'string') note.body = patch.body.slice(0, 20000);
    if (patch.color) note.color = normalizeStickyColor(patch.color);
    if (typeof patch.alwaysOnTop === 'boolean') note.alwaysOnTop = patch.alwaysOnTop;
    if (patch.opacity !== undefined) note.opacity = Math.max(0.45, Math.min(1, Number(patch.opacity) || 1));
    if (typeof patch.collapsed === 'boolean' && patch.collapsed !== note.collapsed) {
      note.collapsed = patch.collapsed;
      const win = windows.get(note.id);
      if (win && !win.isDestroyed()) {
        const b = win.getBounds();
        if (note.collapsed) {
          note.height = Math.max(130, b.height);
          try { win.setSize(b.width, 44); } catch {}
        } else {
          try { win.setSize(b.width, Math.max(130, note.height || 220)); } catch {}
        }
      }
    }
    note.updatedAt = Date.now();
    saveAll();
  }

  handle('extras:sticky-list', async () => ({ ...broadcast(), colors: STICKY_COLORS }));
  handle('extras:sticky-create', async payload => {
    if (notes.length >= 60) throw new Error('Note limit reached.');
    const record = createStickyNoteRecord(payload || {}, notes.length);
    notes.unshift(record);
    saveAll();
    if (payload?.open !== false && payload?.pinNow) {
      openStickyWindow(record.id);
    } else if (payload?.open === true) {
      openStickyWindow(record.id);
    }
    return { note: record, ...broadcast() };
  });
  handle('extras:sticky-save', async payload => {
    const note = findNote(payload?.id);
    if (!note) throw new Error('Note not found.');
    updateNoteFields(note, payload);
    pushToWindow(note);
    return { note, ...broadcast() };
  });
  handle('extras:sticky-toggle-pin', async payload => {
    const note = findNote(payload?.id);
    if (!note) throw new Error('Note not found.');
    if (windows.has(note.id)) closeStickyWindow(note.id);
    else openStickyWindow(note.id);
    return { pinned: Boolean(note.pinned), ...broadcast() };
  });
  handle('extras:sticky-delete', async payload => {
    const id = String(payload?.id || '');
    closeStickyWindow(id);
    notes = notes.filter(n => n.id !== id);
    saveAll();
    return broadcast();
  });

  ipcMain.handle('sticky:save', async (event, payload) => {
    if (!fromStickyWindow(event)) return { ok: false };
    const note = findNote(payload?.id);
    if (!note) return { ok: false };
    updateNoteFields(note, payload);
    broadcast();
    return { ok: true, note };
  });

  ipcMain.handle('sticky:action', async (event, payload) => {
    if (!fromStickyWindow(event)) return { ok: false };
    const id = String(payload?.id || '');
    const note = findNote(id);
    if (!note) return { ok: false };
    const action = String(payload?.action || '');
    if (action === 'close') {
      closeStickyWindow(id);
    } else if (action === 'delete') {
      closeStickyWindow(id);
      notes = notes.filter(n => n.id !== id);
      saveAll();
      broadcast();
    } else if (action === 'toggle-top') {
      updateNoteFields(note, { alwaysOnTop: !note.alwaysOnTop });
      pushToWindow(note);
      broadcast();
    } else if (action === 'toggle-collapse') {
      updateNoteFields(note, { collapsed: !note.collapsed });
      pushToWindow(note);
      broadcast();
    } else if (action === 'color') {
      updateNoteFields(note, { color: payload?.color });
      pushToWindow(note);
      broadcast();
    } else if (action === 'opacity') {
      updateNoteFields(note, { opacity: payload?.value });
      pushToWindow(note);
      broadcast();
    }
    return { ok: true };
  });

  app.on('before-quit', () => {
    quitting = true;
    for (const win of windows.values()) {
      if (win && !win.isDestroyed()) try { win.close(); } catch {}
    }
  });

  app.whenReady().then(() => {
    setTimeout(() => {
      if (quitting) return;
      for (const note of notes) {
        if (note.pinned && !windows.has(note.id)) openStickyWindow(note.id);
      }
    }, 1200);
  });

  return {
    list: () => notes,
    openStickyWindow,
    closeStickyWindow
  };
}

module.exports = {
  STICKY_COLORS,
  COLOR_KEYS,
  normalizeStickyColor,
  normalizeStickyNote,
  createStickyNoteRecord,
  setupStickyNotes
};
