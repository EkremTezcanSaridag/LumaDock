'use strict';
// One layout for every big page (Apps, Settings, Claude Code, Tray, Focus, Spotify), so everything lines up:
// the title and a grey subtitle always at the same height, the content always starting on the same line.
// LumaDock only appears where he does something (Spotify: dancing, Tray: catching files). The other UI files use window.__lumadockPage.
(function pageLayout() {
  const PAGES = ['apps', 'settings', 'spotify', 'monitor', 'assistant', 'tray', 'mirror', 'focus', 'clips', 'note', 'chat', 'command', 'github', 'ports', 'translate', 'devtools', 'vault', 'weather', 'net', 'market', 'mixer', 'studio', 'relay'];
  const PAGE = {
    height: 300,
    contentX: 24,   // left edge of titles and content: LumaDock only appears on pages where he does something
    titleY: 24,     // title baseline
    subtitleY: 44,  // subtitle baseline
    bodyY: 62,      // where content starts
    ghost: { x: 46, y: 58, size: 60 },
    isPage: view => PAGES.includes(view),
    // LumaDock in its standard spot (moved, e.g. while catching a file, when a position is given).
    drawGhost(area, at) {
      const x = at?.x ?? area.x + PAGE.ghost.x, y = at?.y ?? area.y + PAGE.ghost.y;
      drawGhost(x, y, PAGE.ghost.size);
      hit.ghost = { x: x - 40, y: y - 36, width: 80, height: 72 };
      return { x, y };
    },
    // Title + subtitle drawn on the canvas (for canvas pages).
    title(area, title, subtitle, right) {
      const x = area.x + PAGE.contentX, width = area.width - PAGE.contentX - (right || 0);
      text(title, x, area.y + PAGE.titleY, 18, '#ffffff', 700, 'left', width);
      if (subtitle) text(subtitle, x, area.y + PAGE.subtitleY, 11, '#9aa596', 400, 'left', width);
    },
    // Position a DOM panel (Settings, Claude Code, Tray, Mirror) on the content column.
    place(el, area) {
      el.style.left = `${area.x + PAGE.contentX}px`; el.style.top = `${area.y}px`;
      el.style.width = `${Math.max(100, area.width - PAGE.contentX * 2)}px`; // same margin left and right
      el.style.height = `${area.height}px`; // fixed height, so long pages (Settings) scroll
    },
    mount(opts) {
      if (!opts || !opts.root) return;
      mountedPanels.push({
        ...opts,
        views: Array.isArray(opts.views) ? opts.views : [opts.view].filter(Boolean),
        minHeight: opts.minHeight || 245,
        shownView: '',
        lastRectSig: ''
      });
    }
  };
  const mountedPanels = [];
  window.__lumadockPage = PAGE;

  const baseHeight = targetHeight;
  // Spotify is a wide, low player (like NotchNook); the other pages need more height.
  targetHeight = function () { return currentView === 'spotify' ? (window.__lumadockSpotifyHeight?.() || 196) : PAGE.isPage(currentView) ? PAGE.height : baseHeight(); };

  // Smooth page changes: canvas pages fade in, DOM pages fade + slide in.
  let lastView = null, changedAt = 0;
  const ROOTS = ['lumadock-ai-monitor', 'lumadock-settings-v2', 'lumadock-extras', 'lumadock-focus', 'lumadock-tools', 'lumadock-hub', 'lumadock-studio', 'lumadock-github', 'lumadock-power', 'lumadock-project-v2'];
  (function watch() {
    const view = typeof currentView !== 'undefined' ? currentView : '';
    const m = typeof mode !== 'undefined' ? mode : 'rest';
    if (view !== lastView) {
      lastView = view; changedAt = performance.now();
      for (const id of ROOTS) { const el = document.getElementById(id); if (el) { el.classList.remove('tc-enter'); void el.offsetWidth; el.classList.add('tc-enter'); } }
    }
    const expanded = m === 'expanded';
    const area = expanded ? contentRect() : null;
    const w = expanded && typeof visual !== 'undefined' ? visual.width : 0;
    const h = expanded && typeof visual !== 'undefined' ? visual.height : 0;
    for (const p of mountedPanels) {
      const wantShow = expanded && w > 600 && h > p.minHeight && p.views.includes(view)
        && (!p.shouldShow || p.shouldShow(view, area));
      const nextDisp = wantShow ? 'block' : 'none';
      if (p.root.style.display !== nextDisp) p.root.style.display = nextDisp;
      if (wantShow && area) {
        const sig = `${Math.round(area.x)},${Math.round(area.y)},${Math.round(area.width)},${Math.round(area.height)}`;
        if (sig !== p.lastRectSig || p.shownView !== view) {
          p.lastRectSig = sig;
          if (p.placeFn) p.placeFn(p.root, area);
          else PAGE.place(p.root, area);
        }
        if (p.shownView !== view) {
          p.shownView = view;
          p.onEnter?.(view);
        }
      } else if (p.shownView) {
        const prev = p.shownView;
        p.shownView = '';
        p.lastRectSig = '';
        p.onLeave?.(prev);
      }
      p.onTick?.(wantShow, view);
    }
    requestAnimationFrame(watch);
  })();
  const baseExpanded = drawExpanded;
  drawExpanded = function (alpha) {
    baseExpanded(alpha);
    const k = Math.min(1, (performance.now() - changedAt) / 220);
    if (k < 1) { const a = contentRect(); ctx.save(); ctx.fillStyle = `rgba(0,0,0,${(1 - k) * (1 - k)})`; ctx.fillRect(a.x - 4, a.y - 4, a.width + 8, a.height + 8); ctx.restore(); }
  };

  // Shared look for the DOM pages' title and subtitle.
  const style = document.createElement('style');
  style.textContent = `
.tc-page-title{font:700 18px/24px Arial,sans-serif;color:#fff;margin:6px 0 0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.tc-page-sub{font:400 11px/16px Arial,sans-serif;color:#9aa596;margin:2px 0 0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.tc-page-head{display:flex;align-items:flex-start;gap:10px;height:${PAGE.bodyY - 6}px;flex:none}
.tc-page-head > div{flex:1;min-width:0}
/* Same Windows 11 font in every panel */
#lumadock-ai-monitor,#lumadock-ai-monitor *,#lumadock-settings-v2,#lumadock-settings-v2 *,#lumadock-extras,#lumadock-extras *,#lumadock-focus,#lumadock-focus *,#lumadock-tools,#lumadock-tools *:not(.tl-clip),#lumadock-studio,#lumadock-studio *{font-family:"Segoe UI Variable Text","Segoe UI",sans-serif !important}
.tc-page-title{font-family:"Segoe UI Variable Display","Segoe UI",sans-serif !important;letter-spacing:-.2px}
.tc-enter{animation:tc-enter .24s cubic-bezier(.2,.8,.2,1)}
@keyframes tc-enter{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}
/* Calmer, more refined settings rows and buttons */
#lumadock-settings-v2 .tc-setting-row{background:#0f120f;border:1px solid rgba(255,255,255,.06);border-radius:14px;transition:border-color .15s,background .15s}
#lumadock-settings-v2 .tc-setting-row:hover{border-color:rgba(255,255,255,.12);background:#121612}
#lumadock-settings-v2 .tc-setting-row strong{font-size:12px;font-weight:600}
#lumadock-settings-v2 .tc-group{color:#9aa596 !important;letter-spacing:.08em !important;font-size:10px !important}
#lumadock-settings-v2 .tc-toggle,#lumadock-settings-v2 .tc-chip{border:1px solid rgba(255,255,255,.08) !important;transition:background .15s,transform .1s}
#lumadock-settings-v2 .tc-toggle:active,#lumadock-settings-v2 .tc-chip:active{transform:scale(.96)}
#lumadock-settings-v2 .tc-settings-content{scroll-behavior:smooth}
/* Buttons in panels */
#lumadock-ai-monitor button,#lumadock-extras button,#lumadock-focus button,#lumadock-studio button{transition:background .15s,border-color .15s,transform .1s}
#lumadock-ai-monitor button:active,#lumadock-extras button:active,#lumadock-focus button:active,#lumadock-studio button:active{transform:scale(.96)}
/* Sleek subtle dark scrollbars everywhere (never bright Windows white track) */
*::-webkit-scrollbar{width:5px;height:5px}
*::-webkit-scrollbar-track{background:transparent}
*::-webkit-scrollbar-thumb{background:rgba(255,255,255,.16);border-radius:99px}
*::-webkit-scrollbar-thumb:hover{background:rgba(198,233,148,.42)}
*::-webkit-scrollbar-button{display:none;width:0;height:0}
*::-webkit-scrollbar-corner{background:transparent}`;
  document.head.appendChild(style);
})();
