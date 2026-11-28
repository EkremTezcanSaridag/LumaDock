'use strict';
(function monitorIsland() {
  const api = window.lumadock;
  if (!api?.aiMonitorGet) return;
  const names = { chatgpt: 'ChatGPT', claude: 'Claude', claudecode: 'Claude Code', codex: 'Codex', antigravity: 'Antigravity', gemini: 'Gemini CLI', cursor: 'Cursor Agent' };
  // Coding agents (hooks) and chat apps tracked by LumaDock.
  const PICKS = [['claudecode', 'Claude Code'], ['codex', 'Codex'], ['antigravity', 'Antigravity'], ['claude', 'Claude'], ['chatgpt', 'ChatGPT']];
  const t = (key, params) => (window.__lumadockT ? window.__lumadockT(key, params) : key);
  const tn = (keyBase, count, params) => (window.__lumadockTn ? window.__lumadockTn(keyBase, count, params) : keyBase);
  const loc = () => (window.__lumadockLocale ? window.__lumadockLocale() : 'en-US');
  const colours = { running: '#ff9a1f', sending: '#ff9a1f', question: '#ff9a1f', error: '#ff3b3b',
    stopped: '#ff3b3b', unavailable: '#ff3b3b', done: '#22e05a', ready: '#b8c0b5',
    connecting: '#b8c0b5', disconnected: '#7e887a', login: '#7e887a' };
  const LABEL_KEYS = { running: 'status.working', sending: 'status.sending', question: 'status.question', error: 'status.error',
    stopped: 'status.stopped', unavailable: 'status.unavailable', done: 'status.done', ready: 'status.idle',
    connecting: 'status.connecting', disconnected: 'status.notConnected', login: 'status.signIn' };
  const stateLabel = st => t(LABEL_KEYS[st] || 'status.idle');
  let state = { providers: Object.keys(names).map(provider => ({ provider, name: names[provider], state: 'disconnected', detail: t('monitor.connectChat') })) };
  let selected = null, choosing = false, windows = [], error = '', errorKey = null, pending = false, lastSignature = '';
  const setErr = (msg = '', key = null) => { error = msg || ''; errorKey = msg && key ? key : null; };
  const drafts = new Map();
  const root = document.createElement('section'); root.id = 'lumadock-ai-monitor'; document.body.appendChild(root);
  const statusReader = document.createElement('div'); statusReader.id = 'lumadock-ai-monitor-status';
  statusReader.setAttribute('role', 'status'); statusReader.setAttribute('aria-live', 'polite'); document.body.appendChild(statusReader);
  const style = document.createElement('style'); style.textContent = `
#lumadock-ai-monitor{position:absolute;z-index:60;display:none;color:#f4f7ef;font:12px/1.4 Arial,sans-serif;pointer-events:auto;user-select:text}
#lumadock-ai-monitor *{box-sizing:border-box}
#lumadock-ai-monitor-status{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);pointer-events:none}
#lumadock-ai-monitor .am-shell{height:100%;display:flex;flex-direction:column;gap:7px;min-height:0;padding-bottom:4px}
#lumadock-ai-monitor .am-head{display:flex;align-items:center;gap:8px;flex:none}
#lumadock-ai-monitor .am-head strong{font-size:17px;flex:1}
#lumadock-ai-monitor .am-hint{color:#c2ccbd;font-size:11px}
#lumadock-ai-monitor button{border:1px solid #394333;border-radius:12px;padding:7px 11px;color:#eef3e8;background:#252c22;font:600 11px Arial,sans-serif;cursor:pointer}
#lumadock-ai-monitor button:hover{background:#343e2d}
#lumadock-ai-monitor button:focus-visible,#lumadock-ai-monitor textarea:focus-visible{outline:2px solid #c6e994;outline-offset:2px}
#lumadock-ai-monitor button:disabled{opacity:.5;cursor:default}
#lumadock-ai-monitor .am-primary{background:#c6e994;color:#172011;border-color:#c6e994}
#lumadock-ai-monitor .am-cards{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;align-content:center;flex:1;min-height:0}
#lumadock-ai-monitor .am-card{text-align:left;border:1px solid #404939;border-radius:17px;background:#192016;padding:14px;display:flex;flex-direction:column;gap:8px;min-width:0;font-weight:400}
#lumadock-ai-monitor .am-card b{font-size:15px}
#lumadock-ai-monitor .am-card .am-row{font-weight:600}
#lumadock-ai-monitor .am-legend{display:flex;gap:14px;flex:none}
#lumadock-ai-monitor .cc-status{display:inline-flex;align-items:center;gap:7px;margin-top:8px;padding:6px 11px;border-radius:14px;background:#121512;border:1px solid rgba(255,255,255,.08);font-weight:700;font-size:11px;white-space:nowrap}
#lumadock-ai-monitor .cc-status i{width:8px;height:8px;border-radius:50%;background:var(--lamp);box-shadow:0 0 8px var(--lamp);display:block}
#lumadock-ai-monitor .cc-icon{margin-top:6px;width:32px;height:30px;padding:0;font-size:14px}
#lumadock-ai-monitor .cc-kicker{margin:6px 0 0;font-size:10px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#9aa596}
#lumadock-ai-monitor .cc-kicker + .tc-page-title{margin-top:1px}
#lumadock-ai-monitor .cc-grid{display:grid;grid-template-columns:168px 1fr;gap:14px;flex:1;min-height:0;align-items:start}
#lumadock-ai-monitor .cc-steps{display:flex;flex-direction:column;gap:2px;min-height:0;overflow:hidden;position:relative}
#lumadock-ai-monitor .cc-steps::before{content:'';position:absolute;left:9px;top:14px;bottom:44px;width:1px;background:rgba(255,255,255,.08)}
#lumadock-ai-monitor .cc-step{display:flex;gap:8px;align-items:flex-start;padding:5px 2px;min-width:0}
#lumadock-ai-monitor .cc-step span{display:flex;flex-direction:column;min-width:0}
#lumadock-ai-monitor .cc-step em{font-style:normal;font-weight:600;font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;display:flex;gap:6px;align-items:baseline}
#lumadock-ai-monitor .cc-step em i{font-style:normal;font-weight:600;font-size:10px;color:#7f8a7a}
#lumadock-ai-monitor .cc-step.todo em{color:#5d6858}
#lumadock-ai-monitor .cc-step.running em{color:#ffb35c}
#lumadock-ai-monitor .cc-step small{color:#7f8a7a;font:10px Consolas,monospace;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#lumadock-ai-monitor .cc-step.done em{color:#aab4a5}
#lumadock-ai-monitor .cc-step b{flex:none;width:19px;height:19px;border-radius:50%;display:grid;place-items:center;font-size:10px;margin-top:0;position:relative;z-index:1;background:#000}
#lumadock-ai-monitor .cc-ok{background:#163d22;color:#22e05a}
#lumadock-ai-monitor .cc-bad{background:#3d1616;color:#ff5c5c}
#lumadock-ai-monitor .cc-dot{border:1.5px solid #2c342a}
#lumadock-ai-monitor .cc-spin{border:2px solid rgba(255,154,31,.25);border-top-color:#ff9a1f;animation:cc-spin .8s linear infinite}
@keyframes cc-spin{to{transform:rotate(360deg)}}
#lumadock-ai-monitor .cc-limit{margin-top:auto;display:grid;grid-template-columns:1fr auto;gap:4px 8px;font-size:10px;color:#9aa596;padding:6px 2px 2px}
#lumadock-ai-monitor .cc-limit b{color:#e8eee4}
#lumadock-ai-monitor .cc-limit div{grid-column:1/-1;height:4px;border-radius:3px;background:#232a22;overflow:hidden}
#lumadock-ai-monitor .cc-limit i{display:block;height:100%;border-radius:3px}
#lumadock-ai-monitor .cc-card{background:linear-gradient(180deg,#121612,#0c0f0c);border:1px solid rgba(255,255,255,.07);border-radius:16px;padding:13px 15px;display:flex;flex-direction:column;gap:8px;min-height:0;max-height:100%;overflow:auto}
#lumadock-ai-monitor .cc-wide{align-items:flex-start}
#lumadock-ai-monitor .cc-center{justify-content:center}
#lumadock-ai-monitor .cc-label{color:#9aa596;font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.06em}
#lumadock-ai-monitor .cc-big{margin:0;font-size:15px;font-weight:700}
#lumadock-ai-monitor .cc-red{color:#ff8a8a}
#lumadock-ai-monitor .cc-code{display:block;font:11px/1.45 Consolas,monospace;color:#ffd7ab;background:#151915;border-radius:8px;padding:6px 8px;white-space:pre-wrap;overflow-wrap:anywhere;max-height:56px;overflow:auto}
#lumadock-ai-monitor .cc-msg{white-space:pre-wrap;overflow-wrap:anywhere;font-size:12px;line-height:1.5;flex:1;min-height:0;overflow:auto}
#lumadock-ai-monitor .cc-actions{display:flex;gap:8px;align-items:center;margin-top:auto}
#lumadock-ai-monitor .cc-actions .am-note{flex:1}
#lumadock-ai-monitor .am-ask{margin-bottom:8px}
#lumadock-ai-monitor .am-tag{display:inline-block;background:#2a3227;color:#c6e994;border-radius:8px;padding:1px 7px;margin-right:6px;font-size:10px;font-weight:700}
#lumadock-ai-monitor .am-options{display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:8px;margin:8px 0}
#lumadock-ai-monitor .cc-solo{grid-template-columns:1fr}
#lumadock-ai-monitor .cc-fit{scrollbar-width:none}
#lumadock-ai-monitor .cc-fit .am-ask{margin:0}
#lumadock-ai-monitor .cc-inline{display:flex;gap:8px;align-items:center}
#lumadock-ai-monitor .cc-inline .am-note{flex:1;min-width:0}
#lumadock-ai-monitor .cc-inline .am-primary{flex:none;padding:9px 18px}
#lumadock-ai-monitor ::-webkit-scrollbar{width:6px;height:6px}
#lumadock-ai-monitor ::-webkit-scrollbar-track{background:transparent}
#lumadock-ai-monitor ::-webkit-scrollbar-thumb{background:rgba(255,255,255,.14);border-radius:3px}
#lumadock-ai-monitor ::-webkit-scrollbar-button{display:none}
#lumadock-ai-monitor .am-option:hover{border-color:rgba(255,179,92,.6);background:rgba(255,179,92,.08)}
#lumadock-ai-monitor .am-option{display:flex;flex-direction:column;align-items:flex-start;gap:3px;text-align:left;font-weight:400;padding:10px 12px;border-radius:12px;min-width:0}
#lumadock-ai-monitor .am-option small{color:#aab4a5;font-size:10px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%}
#lumadock-ai-monitor .am-option.on{background:#ff9a1f;color:#1a1206;border-color:#ff9a1f}
#lumadock-ai-monitor .am-option.on small{color:#3b2a0f}
#lumadock-ai-monitor .am-note{flex:1;min-width:0;border:1px solid #536046;border-radius:10px;padding:6px 9px;background:#141b11;color:#f5f8f1;font:12px Arial,sans-serif;width:100%}
#lumadock-ai-monitor .am-row .am-note{width:auto}
#lumadock-ai-monitor .am-plan{border-left:3px solid #4cc9f0;padding:2px 10px;font-size:12px}
#lumadock-ai-monitor .am-plan h4{margin:6px 0 2px;font-size:13px}
#lumadock-ai-monitor .am-plan p{margin:2px 0}
#lumadock-ai-monitor .am-plan code,#lumadock-ai-monitor .am-li code{font:11px Consolas,monospace;color:#ffd7ab}
#lumadock-ai-monitor .am-jump{margin-left:auto}
#lumadock-ai-monitor .am-jump + .am-quiet{margin-left:0}
#lumadock-ai-monitor .am-said{color:#aab4a5;font-size:11px;margin-bottom:3px}
#lumadock-ai-monitor .am-question.am-done{border-left-color:#22e05a}
#lumadock-ai-monitor .am-usage{flex:none}
#lumadock-ai-monitor .am-lead{font-size:13px;margin:0 0 8px}
#lumadock-ai-monitor .am-question b{display:block;margin-bottom:4px}
#lumadock-ai-monitor .am-question code{display:block;font:11px/1.4 Consolas,monospace;color:#ffd7ab;white-space:pre-wrap;overflow-wrap:anywhere;max-height:70px;overflow:auto}
#lumadock-ai-monitor .am-list{margin-top:8px;display:flex;flex-direction:column;gap:4px}
#lumadock-ai-monitor .am-item{background:#151a13;border-radius:10px;padding:5px 9px;min-width:0}
#lumadock-ai-monitor .am-item b{flex:none;max-width:40%}
#lumadock-ai-monitor .am-quiet{margin-left:auto;background:transparent;border-color:transparent;color:#aab4a5}
#lumadock-ai-monitor .am-quiet:hover{background:#2a1f1d;color:#ffaba3}
#lumadock-ai-monitor .am-row{display:flex;align-items:center;gap:8px;flex:none}
#lumadock-ai-monitor .am-dot{width:9px;height:9px;border-radius:50%;background:var(--lamp);box-shadow:0 0 10px color-mix(in srgb,var(--lamp),transparent 50%);display:inline-block;flex:none}
#lumadock-ai-monitor .am-blink{animation:am-pulse 1.3s ease-in-out infinite}
#lumadock-ai-monitor .am-body{flex:1;min-height:0;overflow:auto}
#lumadock-ai-monitor .am-question{white-space:pre-wrap;overflow-wrap:anywhere;font-size:13px;border-left:3px solid #ffa94b;padding:3px 10px}
#lumadock-ai-monitor .am-compose{display:flex;gap:8px;align-items:flex-end;flex:none}
#lumadock-ai-monitor textarea{resize:none;flex:1;min-width:0;height:52px;border:1px solid #536046;border-radius:12px;padding:9px;background:#141b11;color:#f5f8f1;font:12px/1.4 Arial,sans-serif;user-select:text}
#lumadock-ai-monitor .am-error{color:#ffaba3;font-size:11px;overflow-wrap:anywhere;max-height:44px;overflow:auto}
#lumadock-ai-monitor .am-track{height:4px;overflow:hidden;border-radius:6px;background:#35402d;flex:none}
#lumadock-ai-monitor .am-wave{width:35%;height:100%;background:#ffa94b;animation:am-travel 1.5s ease-in-out infinite}
#lumadock-ai-monitor .am-clock{margin-left:auto;color:#d1dacb;font-variant-numeric:tabular-nums;font-size:11px}
#lumadock-ai-monitor .am-window{display:block;width:100%;text-align:left;margin-bottom:6px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#lumadock-ai-monitor .am-source{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:100%}
@keyframes am-pulse{0%,100%{opacity:1}50%{opacity:.25}}
@keyframes am-travel{0%{transform:translateX(-100%)}100%{transform:translateX(380%)}}
#lumadock-ai-monitor .cx-jump{margin-top:10px;display:inline-flex;align-items:center;gap:6px;padding:7px 12px;border-radius:12px;background:#151915;border:1px solid rgba(255,255,255,.1);color:#e8eee4;font-size:11px;font-weight:600;white-space:nowrap}
#lumadock-ai-monitor .cx-jump:hover{background:#1e241d;border-color:rgba(255,255,255,.22)}
#lumadock-ai-monitor .cx-jump span{color:#9aa596}
#lumadock-ai-monitor .cx-grid{display:grid;grid-template-columns:1.35fr 1fr;gap:12px;flex:1;min-height:0}
#lumadock-ai-monitor .cx-hero{position:relative;display:flex;gap:16px;padding:16px 18px;border-radius:18px;border:1px solid rgba(255,255,255,.07);background:linear-gradient(160deg,#151a15,#0b0d0b);min-height:0;overflow:hidden}
#lumadock-ai-monitor .cx-hero::before{content:'';position:absolute;inset:0;pointer-events:none;background:radial-gradient(circle at 0% 0%,var(--glow,transparent),transparent 60%);opacity:.18}
#lumadock-ai-monitor .cx-orange{--glow:#ff9a1f}
#lumadock-ai-monitor .cx-green{--glow:#22e05a}
#lumadock-ai-monitor .cx-red{--glow:#ff3b3b}
#lumadock-ai-monitor .cx-light{position:relative;flex:none;align-self:flex-start;display:flex;flex-direction:column;gap:6px;padding:7px 6px;border-radius:14px;background:#050605;border:1px solid rgba(255,255,255,.08)}
#lumadock-ai-monitor .cx-light i{display:block;width:14px;height:14px;border-radius:50%;opacity:.16;transition:opacity .3s}
#lumadock-ai-monitor .cx-light .red{background:#ff3b3b}
#lumadock-ai-monitor .cx-light .orange{background:#ff9a1f}
#lumadock-ai-monitor .cx-light .green{background:#22e05a}
#lumadock-ai-monitor .cx-light i.on{opacity:1;box-shadow:0 0 12px currentColor}
#lumadock-ai-monitor .cx-light .red.on{color:#ff3b3b}
#lumadock-ai-monitor .cx-light .orange.on{color:#ff9a1f}
#lumadock-ai-monitor .cx-light .green.on{color:#22e05a}
#lumadock-ai-monitor .cx-light i.blink{animation:am-pulse 1.1s ease-in-out infinite}
#lumadock-ai-monitor .cx-main{position:relative;flex:1;min-width:0;display:flex;flex-direction:column;gap:7px;min-height:0}
#lumadock-ai-monitor .cx-label{display:flex;align-items:center;gap:8px;font-size:10px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#9aa596}
#lumadock-ai-monitor .cx-label em{font-style:normal;color:#c2ccbd}
#lumadock-ai-monitor .cx-label em.orange{color:#ffb35c}
#lumadock-ai-monitor .cx-label em.green{color:#5ee88a}
#lumadock-ai-monitor .cx-label em.red{color:#ff8a8a}
#lumadock-ai-monitor .cx-label span{letter-spacing:0;text-transform:none;font-weight:600}
#lumadock-ai-monitor .cx-timer{font-variant-numeric:tabular-nums;color:#e8eee4}
#lumadock-ai-monitor .cx-title{margin:0;font-size:18px;font-weight:700;line-height:1.25;color:#fff;overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}
#lumadock-ai-monitor .cx-code{display:block;font:11px/1.4 Consolas,monospace;color:#ffd7ab;background:rgba(255,255,255,.05);border-radius:8px;padding:5px 8px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#lumadock-ai-monitor .cx-prompt{margin-top:auto;display:flex;flex-direction:column;gap:2px;padding-top:8px;border-top:1px solid rgba(255,255,255,.06)}
#lumadock-ai-monitor .cx-prompt span{font-size:10px;font-weight:700;color:#7f8a7a;letter-spacing:.06em;text-transform:uppercase}
#lumadock-ai-monitor .cx-prompt q{font-size:12px;color:#c2ccbd;overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;quotes:'“' '”'}
#lumadock-ai-monitor .cx-msg{flex:1;min-height:0;overflow:auto;white-space:pre-wrap;overflow-wrap:anywhere;font-size:12.5px;line-height:1.5;color:#eef3e8;padding-right:4px}
#lumadock-ai-monitor .cx-compose textarea{height:38px;padding:9px 10px;border-radius:11px;background:rgba(255,255,255,.04);border-color:rgba(255,255,255,.12)}
#lumadock-ai-monitor .cx-compose .am-primary{padding:9px 16px}
#lumadock-ai-monitor .cx-side{display:flex;flex-direction:column;gap:6px;padding:12px 12px 10px;border-radius:18px;border:1px solid rgba(255,255,255,.07);background:#0d100d;min-height:0;min-width:0}
#lumadock-ai-monitor .cx-side-head{display:flex;justify-content:space-between;align-items:baseline;font-size:10px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#9aa596;padding:0 2px}
#lumadock-ai-monitor .cx-side-head small{letter-spacing:0;text-transform:none;font-weight:600;color:#7f8a7a}
#lumadock-ai-monitor .cx-feed{flex:1;min-height:0;overflow:hidden;display:flex;flex-direction:column;gap:2px;-webkit-mask-image:linear-gradient(#000 78%,transparent);mask-image:linear-gradient(#000 78%,transparent)}
#lumadock-ai-monitor .cx-step{display:flex;align-items:center;gap:9px;padding:4px 2px;min-width:0}
#lumadock-ai-monitor .cx-ico{flex:none;width:26px;height:26px;border-radius:8px;display:grid;place-items:center;background:rgba(255,255,255,.05);color:#c2ccbd}
#lumadock-ai-monitor .cx-step.running .cx-ico{background:rgba(255,154,31,.14);color:#ffb35c}
#lumadock-ai-monitor .cx-txt{flex:1;min-width:0;display:flex;flex-direction:column}
#lumadock-ai-monitor .cx-txt em{font-style:normal;font-size:11.5px;font-weight:600;color:#e8eee4}
#lumadock-ai-monitor .cx-step.done .cx-txt em{color:#aab4a5}
#lumadock-ai-monitor .cx-txt small{font:10px Consolas,monospace;color:#7f8a7a;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#lumadock-ai-monitor .cx-step > b{flex:none;width:16px;height:16px;border-radius:50%;display:grid;place-items:center;font-size:9px}
#lumadock-ai-monitor .cx-ok{color:#22e05a;background:rgba(34,224,90,.12)}
#lumadock-ai-monitor .cx-bad{color:#ff5c5c;background:rgba(255,92,92,.12)}
#lumadock-ai-monitor .cx-empty{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;color:#5d6858;font-size:11px;text-align:center}
#lumadock-ai-monitor .cx-limit{display:flex;flex-direction:column;gap:4px;padding:8px 2px 0;border-top:1px solid rgba(255,255,255,.06);font-size:10.5px;color:#9aa596}
#lumadock-ai-monitor .cx-limit > div:first-child{display:flex;justify-content:space-between}
#lumadock-ai-monitor .cx-limit b{color:#e8eee4}
#lumadock-ai-monitor .cx-limit small{font-size:9.5px;color:#7f8a7a}
#lumadock-ai-monitor .cx-bar{height:4px;border-radius:3px;background:rgba(255,255,255,.08);overflow:hidden}
#lumadock-ai-monitor .cx-bar i{display:block;height:100%;border-radius:3px}
#lumadock-ai-monitor .cx-others{flex:none;font-size:10.5px;color:#9aa596;padding:0 4px}
#lumadock-ai-monitor .tc-page-head > .ch-head-right{flex:none}
#lumadock-ai-monitor .ch-head-right{display:flex;align-items:center;gap:8px;margin-top:10px}
#lumadock-ai-monitor .ch-head-right .cx-jump{margin-top:0}
#lumadock-ai-monitor .ch-status{display:inline-flex;align-items:center;gap:7px;padding:7px 12px;border-radius:12px;background:#121512;border:1px solid rgba(255,255,255,.08);font-weight:700;font-size:11px;white-space:nowrap}
#lumadock-ai-monitor .ch-status i{width:8px;height:8px;border-radius:50%;background:var(--lamp);box-shadow:0 0 8px var(--lamp);display:block}
#lumadock-ai-monitor .ch-status b{font-weight:600;color:#c2ccbd;font-variant-numeric:tabular-nums}
#lumadock-ai-monitor .ch-chat{flex:1;min-height:0;overflow-y:auto;display:flex;flex-direction:column-reverse;padding:2px 6px 6px 0}
#lumadock-ai-monitor .ch-inner{display:flex;flex-direction:column;gap:8px}
#lumadock-ai-monitor .ch-row{display:flex;align-items:flex-end;gap:8px;min-width:0}
#lumadock-ai-monitor .ch-row.me{justify-content:flex-end}
#lumadock-ai-monitor .ch-avatar{flex:none;width:24px;height:24px;border-radius:50%;display:grid;place-items:center;background:#22291f;color:#c6e994;border:1px solid rgba(198,233,148,.2)}
#lumadock-ai-monitor .ch-bubble{max-width:78%;padding:9px 13px;border-radius:16px 16px 16px 5px;background:#171c17;border:1px solid rgba(255,255,255,.07);font-size:12.5px;line-height:1.5;color:#eef3e8;white-space:pre-wrap;overflow-wrap:anywhere;min-width:0}
#lumadock-ai-monitor .ch-bubble.me{border-radius:16px 16px 5px 16px;background:#2b3a26;border-color:rgba(198,233,148,.18);color:#f2f7ec}
#lumadock-ai-monitor .ch-bubble.wide{max-width:none;flex:1;white-space:normal}
#lumadock-ai-monitor .ch-bubble.ask{border-color:rgba(255,154,31,.45);background:#1d1810}
#lumadock-ai-monitor .ch-bubble.error{border-color:rgba(255,92,92,.4);background:#1d1111;white-space:normal}
#lumadock-ai-monitor .ch-bubble.typing{display:flex;align-items:center;gap:10px;white-space:normal}
#lumadock-ai-monitor .ch-bubble .cc-actions{margin-top:8px}
#lumadock-ai-monitor .ch-bubble .cx-code{margin-top:6px}
#lumadock-ai-monitor .ch-label{font-size:10px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:#ffb35c;margin-bottom:4px}
#lumadock-ai-monitor .ch-dim{color:#9aa596}
#lumadock-ai-monitor .ch-typing{display:inline-flex;gap:3px}
#lumadock-ai-monitor .ch-typing i{width:6px;height:6px;border-radius:50%;background:#ffb35c;animation:ch-dot 1.2s ease-in-out infinite}
#lumadock-ai-monitor .ch-typing i:nth-child(2){animation-delay:.15s}
#lumadock-ai-monitor .ch-typing i:nth-child(3){animation-delay:.3s}
@keyframes ch-dot{0%,60%,100%{opacity:.25;transform:none}30%{opacity:1;transform:translateY(-3px)}}
#lumadock-ai-monitor .ch-steps{display:flex;flex-direction:column;gap:1px;margin:0 0 0 32px;padding:2px 0 2px 10px;border-left:1.5px solid rgba(255,255,255,.08)}
#lumadock-ai-monitor .ch-step{display:flex;align-items:center;gap:7px;font-size:11px;color:#9aa596;min-width:0;padding:2px 0}
#lumadock-ai-monitor .ch-step .ch-ico{flex:none;display:grid;place-items:center;color:#7f8a7a}
#lumadock-ai-monitor .ch-step.running .ch-ico,#lumadock-ai-monitor .ch-step.running em{color:#ffb35c}
#lumadock-ai-monitor .ch-step em{font-style:normal;font-weight:600;flex:none}
#lumadock-ai-monitor .ch-step small{font:10.5px Consolas,monospace;color:#6f7a6b;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0;flex:1}
#lumadock-ai-monitor .ch-step > b{flex:none;width:14px;height:14px;border-radius:50%;display:grid;place-items:center;font-size:8px}
#lumadock-ai-monitor .ch-step > b.cc-spin{border-width:1.5px}
#lumadock-ai-monitor .ch-empty{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;color:#7f8a7a;text-align:center;font-size:11.5px}
#lumadock-ai-monitor .ch-empty svg{color:#c6e994;margin-bottom:4px}
#lumadock-ai-monitor .ch-empty b{color:#eef3e8;font-size:14px}
#lumadock-ai-monitor .ch-compose{flex:none;display:flex;gap:8px;align-items:center;padding:6px;border-radius:16px;background:#111411;border:1px solid rgba(255,255,255,.09)}
#lumadock-ai-monitor .ch-compose textarea{height:34px;border:0;background:transparent;padding:8px 8px;font-size:12.5px}
#lumadock-ai-monitor .ch-compose textarea:focus-visible{outline:none}
#lumadock-ai-monitor .ch-compose .am-primary{border-radius:11px;padding:8px 16px}
#lumadock-ai-monitor .ch-foot{flex:none;display:flex;align-items:center;justify-content:space-between;gap:12px;font-size:10.5px;color:#7f8a7a;padding:2px 4px}
#lumadock-ai-monitor .ch-limit{display:inline-flex;align-items:center;gap:6px;white-space:nowrap}
#lumadock-ai-monitor .ch-limit b{color:#e8eee4}
#lumadock-ai-monitor .ch-limit i{display:block;width:70px;height:4px;border-radius:3px;background:rgba(255,255,255,.08);overflow:hidden}
#lumadock-ai-monitor .ch-limit s{display:block;height:100%;border-radius:3px}
#lumadock-ai-monitor .ch-summary{margin:2px 0 0 32px;padding:10px 12px;border-radius:14px;background:linear-gradient(180deg,#131813,#0e110e);border:1px solid rgba(255,255,255,.08);display:flex;flex-direction:column;gap:7px}
#lumadock-ai-monitor .ch-sum-head{display:flex;justify-content:space-between;align-items:center;font-size:11px}
#lumadock-ai-monitor .ch-sum-title{font-size:10px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#9aa596}
#lumadock-ai-monitor .ch-sum-head .ok{color:#5ee88a}
#lumadock-ai-monitor .ch-sum-head .ask{color:#ffb35c}
#lumadock-ai-monitor .ch-sum-head .bad{color:#ff8a8a}
#lumadock-ai-monitor .ch-sum-chips{display:flex;flex-wrap:wrap;gap:6px}
#lumadock-ai-monitor .ch-sum-chips span{display:inline-flex;align-items:center;gap:5px;padding:4px 9px;border-radius:9px;background:rgba(255,255,255,.05);font-size:11px;color:#dfe7da}
#lumadock-ai-monitor .ch-sum-chips svg{color:#9aa596}
#lumadock-ai-monitor .ch-sum-files{display:flex;flex-wrap:wrap;align-items:center;gap:5px}
#lumadock-ai-monitor .ch-sum-files small{font-size:10px;color:#7f8a7a;margin-right:2px}
#lumadock-ai-monitor .ch-sum-files code{font:10.5px Consolas,monospace;color:#ffd7ab;background:rgba(255,215,171,.07);border-radius:6px;padding:2px 6px}
#lumadock-ai-monitor .am-shell{position:relative}
#lumadock-ai-monitor .ch-model{display:inline-flex;align-items:center;gap:6px;padding:7px 11px;border-radius:12px;background:#121512;border:1px solid rgba(255,255,255,.08);font-size:11px;font-weight:700;color:#e8eee4;white-space:nowrap}
#lumadock-ai-monitor .ch-model svg{color:#c6e994}
#lumadock-ai-monitor .ch-model span{color:#7f8a7a;font-size:9px}
#lumadock-ai-monitor .ch-model-menu{position:absolute;top:50px;right:0;z-index:20;width:420px;padding:8px;border-radius:16px;background:#101310;border:1px solid rgba(255,255,255,.12);box-shadow:0 18px 40px rgba(0,0,0,.6);display:grid;grid-template-columns:1fr 1fr;gap:4px}
#lumadock-ai-monitor .ch-model-menu .ch-model-head,#lumadock-ai-monitor .ch-model-menu p{grid-column:1/-1}
#lumadock-ai-monitor .ch-model-head{display:flex;justify-content:space-between;align-items:baseline;gap:8px;padding:2px 8px 4px;font-size:11px;font-weight:700;color:#fff}
#lumadock-ai-monitor .ch-model-head small{font-weight:500;color:#9aa596;font-size:10px}
#lumadock-ai-monitor .ch-model-menu button{position:relative;display:flex;flex-direction:column;align-items:flex-start;gap:1px;text-align:left;padding:6px 26px 6px 10px;min-width:0;border:1px solid transparent;border-radius:11px;background:transparent;font-weight:400}
#lumadock-ai-monitor .ch-model-menu button:hover{background:rgba(255,255,255,.05)}
#lumadock-ai-monitor .ch-model-menu button.on{background:rgba(198,233,148,.09);border-color:rgba(198,233,148,.25)}
#lumadock-ai-monitor .ch-model-menu button b{font-size:12px}
#lumadock-ai-monitor .ch-model-menu button small{font-size:10px;line-height:1.3;color:#9aa596}
#lumadock-ai-monitor .ch-model-menu button i{position:absolute;right:11px;top:50%;transform:translateY(-50%);font-style:normal;color:#c6e994;font-weight:700}
#lumadock-ai-monitor .ch-model-menu p{margin:4px 8px 2px;font-size:10px;color:#7f8a7a}
#lumadock-ai-monitor .ch-model-menu code{font:10px Consolas,monospace;color:#ffd7ab}
#lumadock-ai-monitor .am-picks{display:flex;flex-wrap:wrap;gap:4px;padding:3px;margin:0 0 8px;border-radius:12px;background:#111411;border:1px solid rgba(255,255,255,.07);width:max-content;max-width:100%}
#lumadock-ai-monitor .am-pick{display:flex;align-items:center;gap:6px;border:0;background:transparent;color:#9aa596;padding:5px 11px;border-radius:9px;font:600 11px "Segoe UI",sans-serif;cursor:pointer}
#lumadock-ai-monitor .am-pick:hover{color:#fff}
#lumadock-ai-monitor .am-pick.on{background:#262d24;color:#fff}
#lumadock-ai-monitor .am-pick i{width:7px;height:7px;border-radius:50%;background:var(--lamp);box-shadow:0 0 6px var(--lamp)}
/* on Robo's stage (Claude Code / Codex): the chat look, Robo bottom left */
#lumadock-ai-monitor.cc-stage .am-shell{padding:8px 14px 10px 96px;gap:8px}
#lumadock-ai-monitor.cc-stage .tc-page-head{align-items:center;margin:0;justify-content:space-between}
#lumadock-ai-monitor.cc-stage .tc-page-head > .cc-pill{flex:0 1 auto;margin-right:auto}
#lumadock-ai-monitor .cc-pill{display:inline-flex;align-items:center;gap:7px;padding:5px 12px;border-radius:999px;background:rgba(255,255,255,.1);font:600 12px "Segoe UI",sans-serif;color:#fff;max-width:340px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#lumadock-ai-monitor .cc-pill i{width:8px;height:8px;border-radius:50%;background:var(--lamp);box-shadow:0 0 8px var(--lamp);flex:none}
#lumadock-ai-monitor .cc-pill span{color:rgba(255,255,255,.55);font-weight:500}
#lumadock-ai-monitor.cc-stage .ch-head-right{margin-top:0}
#lumadock-ai-monitor.cc-stage .ch-model,#lumadock-ai-monitor.cc-stage .ch-status,#lumadock-ai-monitor.cc-stage .cx-jump{background:rgba(255,255,255,.09);border:0;border-radius:999px;padding:6px 12px}
#lumadock-ai-monitor.cc-stage .ch-model svg{color:#ffc29a}
#lumadock-ai-monitor.cc-stage .ch-model-menu{background:#1c120d;border-color:rgba(255,170,120,.18)}
#lumadock-ai-monitor.cc-stage .ch-model-menu button.on{background:rgba(255,154,90,.14);border-color:rgba(255,154,90,.35)}
#lumadock-ai-monitor.cc-stage .ch-model-menu button i{color:#ffb07a}
#lumadock-ai-monitor.cc-stage .ch-chat{padding:0 6px 0 0}
#lumadock-ai-monitor.cc-stage .ch-inner{gap:10px}
#lumadock-ai-monitor.cc-stage .ch-avatar{display:none}
#lumadock-ai-monitor.cc-stage .ch-bubble{font:13.5px/1.5 "Segoe UI",sans-serif}
#lumadock-ai-monitor.cc-stage .ch-bubble:not(.me):not(.ask):not(.error):not(.wide){background:none;border:0;padding:0 2px;max-width:100%;color:#f6efe9}
#lumadock-ai-monitor.cc-stage .ch-bubble.me{background:rgba(255,255,255,.13);border:0;border-radius:14px;padding:7px 14px;font-weight:600;font-size:13px;max-width:75%}
#lumadock-ai-monitor.cc-stage .ch-bubble.ask{background:rgba(255,154,31,.13);border:1px solid rgba(255,179,92,.35);border-radius:14px}
#lumadock-ai-monitor.cc-stage .ch-bubble.wide{background:rgba(0,0,0,.25);border:1px solid rgba(255,255,255,.08);border-radius:14px}
#lumadock-ai-monitor.cc-stage .ch-bubble.error{background:rgba(255,92,92,.12);border:1px solid rgba(255,120,120,.3);border-radius:14px}
#lumadock-ai-monitor.cc-stage .ch-bubble.typing{background:none;border:0;padding:0 2px}
#lumadock-ai-monitor.cc-stage .ch-typing i{background:#ffb07a}
#lumadock-ai-monitor.cc-stage .ch-steps{margin:0;border-left-color:rgba(255,255,255,.12)}
#lumadock-ai-monitor.cc-stage .ch-step{color:rgba(255,236,226,.62)}
#lumadock-ai-monitor.cc-stage .ch-step small{color:rgba(255,236,226,.45)}
#lumadock-ai-monitor.cc-stage .ch-summary{margin:0;background:rgba(0,0,0,.24);border:1px solid rgba(255,255,255,.08);border-radius:14px}
#lumadock-ai-monitor.cc-stage .ch-sum-chips span{background:rgba(255,255,255,.08);color:#fff3ea}
#lumadock-ai-monitor.cc-stage .ch-sum-files code{background:rgba(255,190,150,.12);color:#ffd1b0}
#lumadock-ai-monitor.cc-stage .ch-compose{background:rgba(255,255,255,.08);border:0;border-radius:12px;padding:3px 4px 3px 6px}
#lumadock-ai-monitor.cc-stage .ch-compose textarea{background:transparent;border:0;color:#fff}
#lumadock-ai-monitor.cc-stage .ch-compose .am-primary{background:#fff;color:#1a1310;border:0;border-radius:999px;padding:7px 16px}
#lumadock-ai-monitor.cc-stage .ch-foot{color:rgba(255,236,226,.55)}
#lumadock-ai-monitor.cc-stage .am-primary{background:#ffb07a;border-color:#ffb07a;color:#2a1508}
#lumadock-ai-monitor.cc-stage .ch-empty{color:rgba(255,236,226,.6)}#lumadock-ai-monitor.cc-stage .ch-empty svg{color:#ffb07a}
#lumadock-ai-monitor .ch-bubble.md{white-space:normal}
#lumadock-ai-monitor .ch-bubble.md p{margin:0 0 8px}#lumadock-ai-monitor .ch-bubble.md p:last-child{margin-bottom:0}
#lumadock-ai-monitor .ch-bubble.md ul,#lumadock-ai-monitor .ch-bubble.md ol{margin:2px 0 8px;padding-left:20px}#lumadock-ai-monitor .ch-bubble.md li{margin:2px 0}
#lumadock-ai-monitor .ch-bubble.md code{font:12px "Cascadia Code",Consolas,monospace;background:rgba(255,255,255,.1);border-radius:5px;padding:1px 5px;color:#ffe2cc}
#lumadock-ai-monitor .ch-bubble.md pre{margin:4px 0 8px;padding:8px 11px;border-radius:10px;background:rgba(0,0,0,.32);border:1px solid rgba(255,255,255,.08);font:12px/1.5 "Cascadia Code",Consolas,monospace;color:#ffe6d4;white-space:pre-wrap;overflow-wrap:anywhere}
#lumadock-ai-monitor .ch-bubble.md b{color:#fff}
/* the model menu: one clean list, the current one with a check */
#lumadock-ai-monitor .ch-model-menu{top:40px;width:340px;padding:5px;border-radius:14px;background:#1c140f;border:1px solid rgba(255,190,150,.16);box-shadow:0 22px 50px rgba(0,0,0,.65);grid-template-columns:1fr;gap:2px}
#lumadock-ai-monitor .ch-model-head{padding:5px 10px 4px;font:700 11.5px "Segoe UI",sans-serif;flex-direction:column;align-items:flex-start;gap:1px}
#lumadock-ai-monitor .ch-model-head small{color:rgba(255,236,226,.5)}
#lumadock-ai-monitor .ch-model-menu button{flex-direction:row;align-items:center;gap:10px;padding:6px 30px 6px 10px;border-radius:10px;font-family:"Segoe UI",sans-serif}
#lumadock-ai-monitor .ch-model-menu button b{font-size:12.5px;min-width:70px;color:#fff}
#lumadock-ai-monitor .ch-model-menu button small{font-size:11px;color:rgba(255,236,226,.55);line-height:1.3;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}
#lumadock-ai-monitor .ch-model-menu button:hover{background:rgba(255,255,255,.07)}
#lumadock-ai-monitor .ch-model-menu button.on{background:rgba(255,160,100,.16);border-color:transparent}
#lumadock-ai-monitor .ch-model-menu button i{color:#ffb07a;font-size:13px}
#lumadock-ai-monitor .ch-model-menu p{margin:2px 10px 3px;padding-top:5px;border-top:1px solid rgba(255,255,255,.07);font:10.5px "Segoe UI",sans-serif;color:rgba(255,236,226,.45)}
/* the reply box: like the chat's */
#lumadock-ai-monitor .ch-compose{align-items:center;border-radius:14px;padding:4px 5px 4px 6px}
#lumadock-ai-monitor .ch-compose textarea{height:32px;padding:7px 8px;font:13px "Segoe UI",sans-serif;caret-color:#ffc29a}
#lumadock-ai-monitor .ch-compose:focus-within{box-shadow:inset 0 0 0 1px rgba(255,176,122,.5)}
#lumadock-ai-monitor .ch-compose #am-send{width:30px;height:30px;padding:0;border-radius:50%;background:#fff;color:#1a1310;border:0;font:700 15px "Segoe UI",sans-serif;flex:none}
#lumadock-ai-monitor .ch-compose #am-send:disabled{opacity:.4}
#lumadock-ai-monitor.cc-codex .ch-typing i,#lumadock-ai-monitor.cc-codex .am-primary{background:#7fb6ff;border-color:#7fb6ff;color:#06182e}
#lumadock-ai-monitor.cc-codex .ch-bubble.ask{background:rgba(59,130,246,.14);border-color:rgba(127,182,255,.4)}
#lumadock-ai-monitor.cc-codex .ch-compose:focus-within{box-shadow:inset 0 0 0 1px rgba(127,182,255,.55)}
#lumadock-ai-monitor.cc-codex .ch-bubble.md code{color:#dbeaff}
#lumadock-ai-monitor.cc-antigravity .ch-typing i,#lumadock-ai-monitor.cc-antigravity .am-primary{background:#56d4ff;border-color:#56d4ff;color:#05202b}
#lumadock-ai-monitor.cc-antigravity .ch-bubble.ask{background:rgba(56,189,248,.14);border-color:rgba(86,212,255,.42)}
#lumadock-ai-monitor.cc-antigravity .ch-compose:focus-within{box-shadow:inset 0 0 0 1px rgba(86,212,255,.55)}
#lumadock-ai-monitor.cc-antigravity .ch-bubble.md code{color:#d8f5ff}
#lumadock-ai-monitor .ch-hist-title{font:700 10.5px "Segoe UI",sans-serif;letter-spacing:.06em;text-transform:uppercase;color:rgba(255,236,226,.5);margin:2px 2px 0}
#lumadock-ai-monitor .ch-hist{display:flex;align-items:center;gap:10px;padding:8px 10px;border-radius:12px;background:rgba(255,255,255,.05);min-width:0}
#lumadock-ai-monitor .ch-hist:hover{background:rgba(255,255,255,.09)}
#lumadock-ai-monitor .ch-hist div{flex:1;min-width:0;display:flex;flex-direction:column}
#lumadock-ai-monitor .ch-hist b{font:600 12.5px "Segoe UI",sans-serif;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#lumadock-ai-monitor .ch-hist small{font:11px "Segoe UI",sans-serif;color:rgba(255,236,226,.5);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#lumadock-ai-monitor .ch-hist-mark{flex:none;width:22px;height:22px;border-radius:50%;display:grid;place-items:center;font-size:11px;font-weight:800;background:rgba(255,255,255,.08);color:#fff}
#lumadock-ai-monitor .ch-hist-mark.done{background:rgba(94,232,138,.16);color:#7ef0a4}
#lumadock-ai-monitor .ch-hist-mark.question{background:rgba(255,179,92,.18);color:#ffc27a}
#lumadock-ai-monitor .ch-hist-mark.error{background:rgba(255,92,92,.16);color:#ff9a9a}
#lumadock-ai-monitor .ch-hist i{flex:none;font:600 11px "Segoe UI",sans-serif;font-style:normal;color:rgba(255,236,226,.55)}
#lumadock-ai-monitor .ch-hist i.done{color:#7ef0a4}#lumadock-ai-monitor .ch-hist i.question{color:#ffc27a}#lumadock-ai-monitor .ch-hist i.error{color:#ff9a9a}
@media(prefers-reduced-motion:reduce){#lumadock-ai-monitor .ch-typing i{animation:none}#lumadock-ai-monitor .cx-light i.blink,#lumadock-ai-monitor .am-blink,#lumadock-ai-monitor .am-wave{animation:none}}
`; document.head.appendChild(style);
  const escape = text => String(text || '').replace(/[&<>"']/g, x => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[x]));
  function md(text) {
    const inline = t => t.replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
    let html = '', list = null, block = null, para = [];
    const flush = () => { if (para.length) { html += '<p>' + inline(para.join('<br>')) + '</p>'; para = []; } }, close = () => { if (list) { html += `</${list}>`; list = null; } };
    for (const line of escape(text).split('\n')) {
      if (/^\s*```/.test(line)) { if (block) { html += `<pre>${block.join('\n')}</pre>`; block = null; } else { flush(); close(); block = []; } continue; }
      if (block) { block.push(line); continue; }
      const item = line.match(/^\s*(?:([-•*])|(\d+)[.)])\s+(.*)$/), head = line.match(/^#{1,4}\s+(.*)$/);
      if (item) { flush(); const kind = item[1] ? 'ul' : 'ol'; if (list !== kind) { close(); html += `<${kind}>`; list = kind; } html += '<li>' + inline(item[3]) + '</li>'; continue; }
      if (head) { flush(); close(); html += '<p><b>' + inline(head[1]) + '</b></p>'; continue; }
      if (!line.trim()) { flush(); close(); continue; }
      close(); para.push(line);
    }
    if (block) html += `<pre>${block.join('\n')}</pre>`;
    flush(); close(); return html;
  }
  const providers = () => state.providers || [];
  const current = () => providers().find(p => p.provider === selected);
  // Claude Code only shows in the small island while a session has something to tell (like Coucou).
  const shown = p => p.connected && !(p.kind === 'hooks' && p.state === 'ready');
  const active = () => providers().some(shown);
  const busy = p => ['running', 'sending'].includes(p.state);
  const key = p => p?.provider + ':' + (p?.questionId || '');
  const colourOf = state => paletteColour(state) || colours[state] || colours.disconnected; // paletteColour: defined below, used after init
  const lamp = p => `<span class="am-dot ${busy(p) ? 'am-blink' : ''}" style="--lamp:${colourOf(p.state)}"></span>`;
  // After you have looked at Claude Code, green/red/question go quiet again (eyes back to normal).
  function markSeen() {
    if (currentView === 'monitor' && ['claudecode', 'codex', 'antigravity', 'gemini', 'cursor'].includes(selected) && api.aiMonitorHooksSeen) api.aiMonitorHooksSeen().then(update).catch(() => {});
  }
  function open(provider, exact) {
    // Claude Code, Codex, Claude or ChatGPT (the switch at the top of the page).
    // the AI tile on the home screen opens whichever AI has something to tell right now
    if (!exact && provider === 'claudecode' && top() && top().provider !== 'claudecode') provider = top().provider;
    const next = Object.hasOwn(names, provider) ? provider : 'claudecode';
    if (next !== selected) markSeen();
    selected = next; choosing = false; error = ''; render();
    setView('monitor'); setMode('expanded'); lastActivity = performance.now();
  }
  function small() {
    if (root.contains(document.activeElement)) document.activeElement.blur();
    markSeen(); currentView = 'home'; setMode('rest');
  }
  const bind = (id, fn) => root.querySelector('#' + id)?.addEventListener('click', fn);
  // Claude Code · Codex · Claude · ChatGPT: each with its own little lamp.
  function picker() {
    return `<div class="am-picks">${PICKS.map(([id, label]) => {
      const q = providers().find(x => x.provider === id), st = q?.connected ? (q.permission ? 'question' : q.state) : 'disconnected';
      return `<button type="button" class="am-pick ${selected === id ? 'on' : ''}" data-pick="${id}"><i class="${q && busy(q) ? 'am-blink' : ''}" style="--lamp:${q?.connected ? colourOf(st) : 'rgba(255,255,255,.18)'}"></i>${label}</button>`;
    }).join('')}</div>`;
  }
  function render() {
    const p = current(), input = root.querySelector('textarea');
    const focused = Boolean(input && input === document.activeElement), start = input?.selectionStart, end = input?.selectionEnd;
    const sub = p?.kind === 'hooks' ? (p.connected ? (p.source?.title ? t('monitor.projectPrefix', { title: p.source.title }) : t('monitor.followingSessions', { name: p.name })) : t('status.notConnectedYet')) : '';
    root.innerHTML = p?.kind === 'hooks' ? `<div class="am-shell">${hooksPage(p, sub)}${error ? `<div class="am-error" role="alert">${escape(error)}</div>` : ''}</div>`
      : `<div class="am-shell"><div class="tc-page-head"><div><p class="tc-page-title">${escape(p?.name || 'Claude Code')}</p><p class="tc-page-sub">${escape(sub)}</p></div><button type="button" id="am-small">${escape(t('monitor.compactBtn'))}</button></div>${
      choosing ? `<div class="am-hint">${escape(t('monitor.chooseWindowHint', { name: names[selected] }))}</div><div class="am-body">${windows.length ? windows.map((win, index) => `<button type="button" class="am-window" data-window="${index}" ${pending ? 'disabled' : ''}>${escape(win.title)} <span class="am-hint">· ${escape(win.process)}</span></button>`).join('') : `<div class="am-hint">${escape(t('monitor.noSuitableWindow'))}</div>`}</div><div class="am-row"><button type="button" id="am-launch">${escape(t('monitor.openApp', { name: names[selected] }))}</button><button type="button" id="am-scan" ${pending ? 'disabled' : ''}>${escape(t('common.refresh'))}</button><button type="button" id="am-cancel">${escape(t('common.back'))}</button></div>` :
      p?.kind === 'hooks' ? hooksPage(p) :
      p?.soon ? `<div class="am-body"><p><strong>${escape(t('monitor.browserSoonTitle', { name: names[selected] }))}</strong></p><p class="am-hint">${escape(t('monitor.browserSoonBody', { name: names[selected] }))}</p></div>` :
      !p?.connected ? `<div class="am-body"><p><strong>${escape(t('monitor.followWithRobo', { name: names[selected] }))}</strong></p><p class="am-hint">${escape(t('monitor.enableInConnections', { name: names[selected] }))}</p></div><div class="am-row"><button type="button" class="am-primary" id="am-open-connect">${escape(t('monitor.openConnections'))}</button></div>` :
      `<div class="am-row">${lamp(p)}<strong>${escape(p.detail || stateLabel(p.state))}</strong><span class="am-clock">${p.elapsed || 0}s</span></div>${busy(p) ? `<div class="am-track" role="status" aria-label="${escape(t('monitor.aiBusyAria'))}"><div class="am-wave"></div></div>` : ''}<div class="am-hint am-source" title="${escape(p.source?.title)}">${escape(p.source?.process)} · ${escape(p.source?.title)}</div><div class="am-body">${p.state === 'question' ? `<div class="am-question">${escape(p.question)}</div>` : `<p class="am-hint">${escape(p.state === 'done' ? t('monitor.replyReadyInChat') : p.state === 'ready' ? t('monitor.readyInChatFollow') : p.state === 'unavailable' ? t('monitor.unavailableWindowHint') : busy(p) ? t('monitor.busyKeepOpen') : t('monitor.openChatCheck'))}</p>`}</div>${p.canReply ? `<div class="am-compose"><textarea id="am-answer" maxlength="5000" placeholder="${escape(t('monitor.yourAnswer'))}" aria-label="${escape(t('monitor.answerQuestionAria'))}"></textarea><button type="button" class="am-primary" id="am-send">${escape(t('common.send'))}</button></div>` : ''}<div class="am-row"><button type="button" id="am-launch">${escape(t('monitor.openChatBtn'))}</button><button type="button" id="am-connect">${escape(t('common.reconnect'))}</button><button type="button" id="am-disconnect">${escape(t('common.disconnect'))}</button></div>`
    }${error ? `<div class="am-error" role="alert">${escape(error)}</div>` : ''}</div>`;
    bind('am-small', small); bind('am-connect', choose);
    bind('am-scan', scan); bind('am-launch', launch); bind('am-cancel', () => { choosing = false; setErr(); render(); });
    bind('am-disconnect', async () => { const result = await api.aiMonitorDisconnect(selected); if (result.ok) { setErr(); update(result); } else { setErr(result.error, result.errorKey); render(); } });
    bind('am-send', reply);
    bind('am-open-connect', () => { window.lumadock.settingsOpen?.('connect'); small(); }); // connecting lives in the LumaDock app now
    bind('am-hooks-install', () => hooks('aiMonitorHooksInstall', current()?.agent)); bind('am-hooks-uninstall', () => hooks('aiMonitorHooksUninstall', current()?.agent));
    root.querySelectorAll('[data-pick]').forEach(b => b.addEventListener('click', () => { if (b.dataset.pick !== selected) { markSeen(); selected = b.dataset.pick; choosing = false; setErr(); render(); } }));
    // Show the end of Claude's message (the question) when the answer box takes space.
    if (p?.kind === 'hooks' && !p.plan && !p.ask) { const body = root.querySelector('.am-body'); if (body) body.scrollTop = body.scrollHeight; }
    if (p?.ask) bindAsk(p);
    bind('am-plan-ok', () => hooks('aiMonitorHooksPlan', p?.sessionId, true, ''));
    bind('am-plan-no', () => hooks('aiMonitorHooksPlan', p?.sessionId, false, root.querySelector('#am-plan-note')?.value || ''));
    bind('am-jump', () => hooks('aiMonitorHooksJump', p?.sessionId));
    bind('am-model', () => { modelMenu = !modelMenu; render(); });
    for (const b of root.querySelectorAll('[data-model]')) b.addEventListener('click', () => { modelMenu = false; hooks('aiMonitorHooksModel', b.dataset.model); });
    root.querySelector('#am-plan-note')?.addEventListener('focus', () => { projectInputFocused = true; sendInteractive(true); });
    bind('am-allow',() => hooks('aiMonitorHooksDecide', p?.sessionId, 'allow')); bind('am-deny', () => hooks('aiMonitorHooksDecide', p?.sessionId, 'deny'));
    for (const button of root.querySelectorAll('[data-provider]')) button.addEventListener('click', () => open(button.dataset.provider));
    for (const button of root.querySelectorAll('[data-window]')) button.addEventListener('click', () => connect(windows[Number(button.dataset.window)]?.id));
    const fresh = root.querySelector('textarea');
    if (fresh) {
      fresh.value = drafts.get(key(p)) || ''; fresh.disabled = pending;
      fresh.addEventListener('input', () => drafts.set(key(current()), fresh.value));
      fresh.addEventListener('focus', () => { projectInputFocused = true; sendInteractive(true); });
      fresh.addEventListener('blur', () => { projectInputFocused = false; });
      fresh.addEventListener('keydown', event => { if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) { event.preventDefault(); reply(); } });
      if (focused) { fresh.focus(); if (typeof fresh.setSelectionRange === 'function') fresh.setSelectionRange(start, end); }
      const send = root.querySelector('#am-send'); if (send) send.disabled = pending;
    } else projectInputFocused = false;
  }
  // "5h: 23% · resets at 14:30 · week: 41%" under the status.
  function usageLine(p) {
    const u = p.usage || {}, at = s => new Date(s * 1000).toLocaleTimeString(loc(), { hour: '2-digit', minute: '2-digit' });
    const parts = [];
    if (u.fiveHour) parts.push(`${escape(t('monitor.fiveHour'))}: <b style="color:${ringColour(u.fiveHour.used)}">${u.fiveHour.used}%</b>${u.fiveHour.resetsAt ? ' · ' + escape(t('monitor.resetsAt', { time: at(u.fiveHour.resetsAt) })) : ''}`);
    if (u.sevenDay) parts.push(`${escape(t('monitor.week'))}: ${u.sevenDay.used}%`);
    if (u.context != null) parts.push(escape(t('monitor.contextUsed', { pct: u.context })));
    return parts.length ? `<div class="am-hint am-usage">${parts.join(' · ')}</div>` : '';
  }
  // Claude page, like an iPhone Live Activity:
  // left a big card with a real traffic light (LumaDock's idea), what Claude does now, a live timer and your question;
  // right the activity feed (one line per step, with an icon) and your 5-hour limit.
  // Questions, plans and permissions get the full width, so answering is easy.
  const ICON_PATHS = {
    read: '<path d="M7 3h7l4 4v14H7z"/><path d="M14 3v4h4M10 12h5M10 16h5"/>',
    edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13 7 4 4"/>',
    run: '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="m7 10 3 2.5L7 15M12 15h4"/>',
    search: '<circle cx="11" cy="11" r="6"/><path d="m20 20-4.5-4.5"/>',
    web: '<circle cx="12" cy="12" r="8"/><path d="M4 12h16M12 4c3 3 3 13 0 16M12 4c-3 3-3 13 0 16"/>',
    agent: '<path d="M12 3v5M12 16v5M3 12h5M16 12h5M7 7l2 2M15 15l2 2M17 7l-2 2M9 15l-2 2"/>',
    other: '<circle cx="12" cy="12" r="7"/><path d="M12 9v3l2 2"/>'
  };
  const svg = (name, size = 15) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ICON_PATHS[name] || ICON_PATHS.other}</svg>`;
  const toolNow = k => t('tools.now.' + (k || 'other'));
  const toolPast = k => t('tools.past.' + (k || 'other'));
  const clock = sec => sec < 60 ? `${sec}s` : `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
  const shortWhat = (kind, what) => !what ? '' : ['read', 'edit'].includes(kind) ? what.split(/[\\/]/).pop() : what.replace(/\s+/g, ' ');
  // Live timer: the page is only rebuilt on events, so this ticks the seconds in between.
  setInterval(() => {
    for (const el of root.querySelectorAll('.cx-timer[data-live="1"]')) el.textContent = clock(Number(el.dataset.base) + Math.floor((Date.now() - Number(el.dataset.at)) / 1000));
  }, 1000);

  // Which Claude model Claude Code uses (written to Claude Code's settings.json by the main process).
  const MODEL_INFO = () => ({
    default: [t('monitor.modelDefault'), t('monitor.models.default')],
    opus: ['Opus', t('monitor.models.opus')],
    sonnet: ['Sonnet', t('monitor.models.sonnet')],
    haiku: ['Haiku', t('monitor.models.haiku')],
    opusplan: ['Opus plan', t('monitor.models.opusplan')]
  });
  let modelMenu = false;
  function modelPicker(p) {
    const models = MODEL_INFO(), current = p.model || 'default', label = (current === 'default' ? t('monitor.modelDefault') : null) || models[current]?.[0] || String(current).replace(/^custom:/, '');
    const button = `<button type="button" class="ch-model" id="am-model" aria-expanded="${modelMenu}" title="${escape(t('monitor.modelPickerTitle'))}">${svg('agent', 12)}${escape(label)}<span>▾</span></button>`;
    const menu = !modelMenu ? '' : `<div class="ch-model-menu" role="menu"><div class="ch-model-head">${escape(t('monitor.modelPickerQuestion'))}${p.modelNow ? `<small>${escape(t('monitor.currentlyActive'))}: ${escape(p.modelNow)}</small>` : ''}</div>${
      Object.entries(models).map(([key, [name, info]]) => `<button type="button" role="menuitemradio" aria-checked="${key === current}" class="${key === current ? 'on' : ''}" data-model="${key}"><b>${name}</b><small>${info}</small>${key === current ? '<i>✓</i>' : ''}</button>`).join('')
    }<p>${escape(t('monitor.modelNewSessionHint'))}: <code>/model</code></p></div>`;
    return { button, menu };
  }

  function hooksPage(p) {
    const off = pending ? 'disabled' : '';
    const st = p.permission ? 'question' : p.state;
    const project = p.source?.title && p.source.title !== t('monitor.session.noActiveSession') ? p.source.title : '';
    const statusText = stateLabel(st);
    // Only while Claude works: a live timer. When he's done the time doesn't matter anymore.
    const timer = busy(p) ? ` · <b class="cx-timer" data-live="1" data-base="${p.elapsed || 0}" data-at="${Date.now()}">${clock(p.elapsed || 0)}</b>` : '';
    const calm = p.agent === 'antigravity' ? '#38bdf8' : p.agent === 'codex' ? '#5b9bff' : '#e8865a', lampOf = x => ['ready', 'disconnected', 'connecting'].includes(x) ? calm : colourOf(x); // quiet = the AI's own colour, not grey
    const pill = p.connected ? `<span class="ch-status" style="--lamp:${lampOf(st)}"><i class="${busy(p) ? 'am-blink' : ''}"></i>${statusText}${timer}</span>` : '';
    const jump = p.canJump ? `<button type="button" class="cx-jump" id="am-jump" title="${escape(t('monitor.bringWindowFront', { name: p.name }))}">${escape(t('monitor.toTerminal'))} <span>↗</span></button>` : '';
    const pickerUi = p.connected && p.agent === 'claude' ? modelPicker(p) : { button: '', menu: '' }; // the Claude model choice is for Claude Code only
    const head = p.connected
      ? `<div class="tc-page-head"><div class="cc-pill"><i style="--lamp:${lampOf(st)}" class="${busy(p) ? 'am-blink' : ''}"></i>${escape(project || p.name)}${project ? `<span>· ${escape(p.name)}</span>` : ''}</div><div class="ch-head-right">${pickerUi.button}${pill}${jump}</div></div>${pickerUi.menu}`
      : `<div class="tc-page-head"><div><p class="cc-kicker">${escape(p.name)}</p><p class="tc-page-title">${escape(project || p.name)}</p></div><div class="ch-head-right">${pickerUi.button}${pill}${jump}</div></div>${pickerUi.menu}${picker()}`;
    if (!p.connected) {
      if (p.agent === 'codex' && p.available === false) return head + `<div class="cc-card cc-wide"><p class="cc-big">${escape(t('monitor.codexMissingTitle'))}</p><p class="am-hint">${escape(t('monitor.codexMissingBody'))}</p></div>`;
      const desc = p.agent === 'antigravity'
        ? t('monitor.seeActivityAntigravity')
        : p.agent === 'codex'
          ? t('monitor.seeActivityCodex')
          : t('monitor.seeActivityClaude');
      return head + `<div class="cc-card cc-wide"><p class="cc-big">${escape(t('monitor.seeActivityTitle', { name: p.name }))}</p><p class="am-hint">${escape(desc)}</p>${
        p.error ? `<p class="am-error">${escape(p.error)}</p>` : p.hooksInstalled ? `<p class="am-hint">${escape(t('monitor.connectedWaiting'))}</p>`
          : `<button type="button" class="am-primary" id="am-open-connect">${escape(t('monitor.connectInApp'))}</button><p class="am-hint">${escape(t('monitor.connectOneSwitchHint'))}</p>`}</div>`;
    }

    // ---- the conversation, like the Claude app: you on the right, Claude on the left ----
    const msgs = [];
    if (p.prompt) msgs.push(`<div class="ch-row me"><div class="ch-bubble me">${escape(p.prompt)}</div></div>`);
    const steps = (p.steps || []).slice(-6);
    if (steps.length) msgs.push(`<div class="ch-steps">${steps.map(s => `<div class="ch-step ${s.state}"><span class="ch-ico">${svg(s.kind, 12)}</span><em>${escape(s.state === 'running' ? toolNow(s.kind) : toolPast(s.kind))}</em><small>${escape(shortWhat(s.kind, s.what))}</small>${s.state === 'running' ? '<b class="cc-spin"></b>' : s.state === 'failed' ? '<b class="cx-bad">✕</b>' : '<b class="cx-ok">✓</b>'}</div>`).join('')}</div>`);
    const claude = (inner, cls = '') => `<div class="ch-row"><span class="ch-avatar">${svg('run', 13)}</span><div class="ch-bubble ${cls}">${inner}</div></div>`;
    if (p.ask) msgs.push(claude(askForm(p), 'wide'));
    else if (p.plan) msgs.push(claude(`<div class="ch-label">${escape(t('monitor.plan'))}</div><div class="am-plan">${planHtml(p.plan)}</div><div class="cc-actions"><button type="button" class="am-primary" id="am-plan-ok" ${off}>${escape(t('monitor.approve'))}</button><input id="am-plan-note" class="am-note" maxlength="4000" placeholder="${escape(t('monitor.whatShouldChange'))}"><button type="button" id="am-plan-no" ${off}>${escape(t('monitor.adjust'))}</button></div>`, 'wide'));
    else if (p.permission) msgs.push(claude(`<div class="ch-label">${escape(t('monitor.mayIDoThis'))}</div><b>${escape(p.permission.tool)}</b>${p.permission.what ? `<code class="cx-code">${escape(p.permission.what)}</code>` : ''}<div class="cc-actions"><button type="button" class="am-primary" id="am-allow" ${off}>${escape(t('monitor.allow'))}</button><button type="button" id="am-deny" ${off}>${escape(t('monitor.deny'))}</button></div>`, 'wide'));
    else if (st === 'question') msgs.push(claude(md(p.question || p.lastMessage || t('monitor.claudeNeedsYouTerminal')), 'ask md'));
    else if (st === 'done' && p.lastMessage) msgs.push(claude(md(p.lastMessage), 'md'));
    else if (st === 'error' || st === 'stopped') msgs.push(claude(`<b>${escape(p.detail || t('buddy.chat.wrong'))}</b><br><span class="ch-dim">${escape(t('monitor.checkTerminalError'))}</span>`, 'error'));
    else if (busy(p)) {
      const activeStep = (p.steps || []).filter(x => x.state === 'running').pop();
      const runningTxt = activeStep ? `${toolNow(activeStep.kind)} ${shortWhat(activeStep.kind, activeStep.what)}` : t('monitor.claudeWorkingShort');
      msgs.push(claude(`<span class="ch-typing"><i></i><i></i><i></i></span><span class="ch-dim">${escape(runningTxt)}</span>`, 'typing'));
    }
    // ---- always a summary at the end: what Claude did, which files changed ----
    if (['done', 'error', 'stopped'].includes(st) || (st === 'question' && !p.ask && !p.plan && !p.permission)) {
      const n = p.stats || {}, chip = (icon, count, label) => count ? `<span>${svg(icon, 12)}${escape(label)}</span>` : '';
      const chips = [
        chip('edit', n.edit, tn('monitor.filesEdited', n.edit)),
        chip('read', n.read, tn('monitor.filesRead', n.read)),
        chip('run', n.run, tn('monitor.commands', n.run)),
        chip('search', (n.search || 0) + (n.web || 0), tn('monitor.searches', (n.search || 0) + (n.web || 0)))
      ].join('');
      const head = st === 'done' ? `<b class="ok">${escape(t('status.doneCheck'))}</b>` : st === 'question' ? `<b class="ask">${escape(t('status.waitingDot'))}</b>` : `<b class="bad">${escape(t('status.stoppedError'))}</b>`;
      const files = (p.files || []).length ? `<div class="ch-sum-files"><small>${escape(t('monitor.changed'))}</small>${p.files.map(f => `<code>${escape(f)}</code>`).join('')}</div>` : '';
      msgs.push(`<div class="ch-summary"><div class="ch-sum-head"><span class="ch-sum-title">${escape(t('monitor.summary'))}</span>${head}</div>${chips ? `<div class="ch-sum-chips">${chips}</div>` : `<div class="ch-sum-chips"><span>${escape(t('monitor.noFilesTouched'))}</span></div>`}${files}</div>`);
    }
    const past = (state.history || []).filter(h => (h.agent || 'claude') === (p.agent || 'claude')).slice(0, 8);
    if (!msgs.length && past.length) {
      const when = at => { const d = new Date(at), today = new Date().toDateString() === d.toDateString(); return (today ? '' : d.toLocaleDateString(loc(), { day: 'numeric', month: 'short' }) + ' · ') + d.toLocaleTimeString(loc(), { hour: '2-digit', minute: '2-digit' }); };
      const RES = { done: ['✓', t('status.done')], question: ['●', t('status.question')], error: ['✕', t('status.error')] };
      const dur = s => (s >= 60 ? t('settings.minsShort', { m: Math.round(s / 60) }) : t('settings.secsShort', { s }));
      msgs.push(`<div class="ch-hist-title">${escape(t('monitor.recentActivity', { name: p.name }))}</div>` + past.slice().reverse().map(h => { // oldest first: the newest sits at the bottom, in view
        const [mark, word] = RES[h.result] || ['•', ''], extra = [h.project, h.files ? tn('monitor.files', h.files) : '', h.seconds ? dur(h.seconds) : ''].filter(Boolean).join(' · ');
        return `<div class="ch-hist"><span class="ch-hist-mark ${escape(h.result)}">${mark}</span><div><b>${escape(h.prompt)}</b><small>${escape(when(h.at))}${extra ? ' · ' + escape(extra) : ''}</small></div><i class="${escape(h.result)}">${escape(word)}</i></div>`;
      }).join(''));
    }
    if (!msgs.length) msgs.push(`<div class="ch-empty">${svg('run', 26)}<b>${escape(t('monitor.noConversation'))}</b><span>${escape(t('monitor.typeSomethingIn', { name: p.name }))}</span></div>`);

    // ---- bottom: reply box (when Claude waits for you) or a small limit line ----
    const u = p.usage?.fiveHour;
    const limit = u ? `<span class="ch-limit">${escape(t('monitor.fiveHourLimit'))} <b>${u.used}%</b><i><s style="width:${Math.min(100, u.used)}%;background:${ringColour(u.used)}"></s></i></span>` : '';
    const footer = p.canReply && !p.ask && !p.plan && !p.permission
      ? `<div class="ch-compose"><textarea id="am-answer" maxlength="5000" placeholder="${escape(st === 'question' ? t('monitor.yourAnswer') : t('monitor.typeForClaude'))}" aria-label="${escape(t('monitor.messageToClaude'))}"></textarea><button type="button" class="am-primary" id="am-send" aria-label="${escape(t('common.send'))}" title="${escape(t('monitor.sendWithEnter'))}">↑</button></div>`
      : `<div class="ch-foot"><span>${escape(busy(p) ? t('monitor.claudeWorkingHint') : st === 'done' ? t('monitor.keepGoingTerminal') : '')}</span>${limit}</div>`;
    return head + `<div class="ch-chat"><div class="ch-inner">${msgs.join('')}</div></div>${footer}`; // column-reverse: always shows the newest message
  }
  function statsLine(stats = {}) {
    const keys = ['read', 'edit', 'run', 'search', 'web', 'agent'];
    const parts = keys.filter(k => stats[k]).map(k => `${escape(t('monitor.statsLine.' + k))} <b>${stats[k]}</b>`);
    return parts.length ? `<div class="am-hint am-usage">${parts.join(' · ')}</div>` : '';
  }
  // Multiple-choice questions: click an option (or several), or type your own answer.
  let askKey = '', askPick = {}, askOther = {};
  function askForm(p) {
    const keyNow = p.sessionId + JSON.stringify(p.ask);
    if (keyNow !== askKey) { askKey = keyNow; askPick = {}; askOther = {}; }
    return p.ask.map((q, qi) => `<div class="am-ask"><div class="am-said">${q.header ? `<span class="am-tag">${escape(q.header)}</span>` : ''}${escape(q.question)}${q.multiSelect ? ` <i>${escape(t('monitor.pickMultiple'))}</i>` : ''}</div><div class="am-options">${
      q.options.map((o, oi) => `<button type="button" class="am-option ${(askPick[qi] || []).includes(o.label) ? 'on' : ''}" data-q="${qi}" data-o="${oi}" title="${escape(o.description)}"><b>${escape(o.label)}</b>${o.description ? `<small>${escape(o.description)}</small>` : ''}</button>`).join('')
    }</div><div class="cc-inline"><input class="am-note" data-other="${qi}" maxlength="2000" placeholder="${escape(t('monitor.orTypeOwnAnswer'))}" value="${escape(askOther[qi] || '')}">${qi === p.ask.length - 1 ? `<button type="button" class="am-primary" id="am-ask-send" ${pending ? 'disabled' : ''}>${escape(t('common.send'))}</button>` : ''}</div></div>`).join('');
  }
  function bindAsk(p) {
    for (const b of root.querySelectorAll('[data-q]')) b.addEventListener('click', () => {
      const qi = Number(b.dataset.q), q = p.ask[qi], label = q.options[Number(b.dataset.o)].label, list = askPick[qi] || [];
      askPick[qi] = q.multiSelect ? (list.includes(label) ? list.filter(x => x !== label) : [...list, label]) : [label];
      askOther[qi] = '';
      // One single-choice question: one click is enough.
      if (p.ask.length === 1 && !q.multiSelect) sendAsk(p); else render();
    });
    for (const input of root.querySelectorAll('[data-other]')) {
      input.addEventListener('input', () => { askOther[Number(input.dataset.other)] = input.value; });
      input.addEventListener('focus', () => { projectInputFocused = true; sendInteractive(true); });
      input.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); sendAsk(p); } });
    }
    bind('am-ask-send', () => sendAsk(p));
  }
  function sendAsk(p) {
    const answers = {};
    p.ask.forEach((q, qi) => { answers[q.question] = (askOther[qi] || '').trim() || (q.multiSelect ? askPick[qi] || [] : (askPick[qi] || [])[0] || ''); });
    hooks('aiMonitorHooksAnswer', p.sessionId, answers);
  }
  // Plans are Markdown: show headings, lists and code in a readable way.
  function planHtml(md) {
    return escape(md).split('\n').map(line => {
      const inline = s => s.replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>');
      if (/^#{1,6}\s/.test(line)) return `<h4>${inline(line.replace(/^#+\s*/, ''))}</h4>`;
      if (/^\s*([-*]|\d+\.)\s/.test(line)) return `<div class="am-li">• ${inline(line.replace(/^\s*([-*]|\d+\.)\s/, ''))}</div>`;
      return line.trim() ? `<p>${inline(line)}</p>` : '';
    }).join('');
  }
  async function hooks(method, ...args) {
    if (pending) return; pending = true; setErr(); render();
    try { const result = await api[method](...args); if (result.ok) update(result); else setErr(result.error, result.errorKey); }
    catch (failure) { setErr(failure.message); } finally { pending = false; render(); }
  }
  async function launch() {
    const result = await api.aiMonitorOpenSource(selected);
    if (!result.ok) { setErr(result.error, result.errorKey); render(); }
  }
  async function choose() { choosing = true; setErr(); render(); await scan(); }
  async function scan() {
    if (pending) return; pending = true; render();
    try { const result = await api.aiMonitorWindows(); windows = result.windows || []; if (result.ok) setErr(); else setErr(result.error, result.errorKey); }
    catch (failure) { setErr(failure.message); } finally { pending = false; render(); }
  }
  async function connect(targetId) {
    if (pending || !targetId) return; const provider = selected; pending = true; setErr(); render();
    try {
      const result = await api.aiMonitorConnect(provider, targetId);
      if (result.ok) { choosing = false; update(result); } else setErr(result.error, result.errorKey);
    } catch (failure) { setErr(failure.message); } finally { pending = false; render(); }
  }
  async function reply() {
    const p = current(), text = (drafts.get(key(p)) || '').trim();
    if (pending || !p?.canReply || !text) return;
    const provider = p.provider, questionId = p.questionId, draftKey = key(p);
    pending = true; setErr(); render();
    try {
      // Claude Code: the answer wakes Claude through the asyncRewake Stop hook.
      const result = p.kind === 'hooks' ? await api.aiMonitorHooksReply(p.sessionId, text) : await api.aiMonitorReply(provider, questionId, text);
      if (result.ok && p.kind === 'hooks') update(result);
      if (result.ok) drafts.delete(draftKey); else setErr(result.error, result.errorKey);
    } catch (failure) { setErr(failure.message); } finally { pending = false; render(); }
  }
  function update(next) {
    if (!next?.ok || !Array.isArray(next.providers)) return;
    state = next; window.__lumadockMonitorIndicator = providers();
    try { askSize(); } catch {}
    // Ignore ticking clocks when deciding to re-render; they are updated in place below.
    const signature = JSON.stringify(providers().map(p => ({ ...p, elapsed: 0, list: p.list?.map(s => ({ ...s, elapsed: 0 })) }))) + (state.history?.[0]?.at || 0);
    if (signature !== lastSignature) {
      lastSignature = signature; render();
      statusReader.textContent = providers().map(p => `${p.name}: ${stateLabel(p.state)}`).join('. ');
      const topAi = top();
      if (topAi && ['running', 'question', 'done', 'error'].includes(topAi.state)) {
        window.__lumadockBuddyBurst?.(topAi.state === 'error' ? 'sad' : topAi.state === 'question' ? 'curious' : 'happy',
          `${topAi.name}: ${stateLabel(topAi.state)}`, 5000, colourOf(topAi.state));
      }
    }
    const clock = root.querySelector('.am-clock:not([data-sid])'); if (clock) clock.textContent = `${current()?.elapsed || 0}s`;
    for (const item of current()?.list || []) {
      const el = [...root.querySelectorAll('.am-clock[data-sid]')].find(x => x.dataset.sid === item.id); if (el) el.textContent = `${item.elapsed}s`;
    }
  }
  // ---- Traffic light in the eyes of the ghost (read by drawGhost in mascot.html) ----
  // Bright, saturated colours so they stand out from the normal pale eyes, even in the tiny island.
  const EYES = { running: { color: '#ff9a1f', blink: true }, sending: { color: '#ff9a1f', blink: true }, question: { color: '#ff9a1f' },
    done: { color: '#22e05a' }, error: { color: '#ff3b3b' }, stopped: { color: '#ff3b3b' }, unavailable: { color: '#ff3b3b' } };
  const PRIORITY = ['question', 'error', 'stopped', 'unavailable', 'running', 'sending', 'done'];
  const top = () => providers().filter(shown).sort((a, b) => PRIORITY.indexOf(a.state) - PRIORITY.indexOf(b.state))[0];
  // A colour-blind friendly palette can be chosen in Settings (lumadock-fun.js provides it).
  const paletteColour = state => {
    const pal = window.__lumadockPalette?.(); if (!pal) return null;
    return { running: pal.busy, sending: pal.busy, question: pal.question, done: pal.done, error: pal.error, stopped: pal.error, unavailable: pal.error }[state] || null;
  };
  window.__lumadockEyes = () => { const s = top()?.state, e = EYES[s]; return e ? { ...e, color: paletteColour(s) || e.color } : null; };
  window.__lumadockStateColour = s => paletteColour(s) || EYES[s]?.color || null; // your traffic-light colours (Robo's stage glows in them too)
  // Leaving the Claude Code screen any other way (home, apps, settings) also counts as "seen".
  const oldSetView = setView;
  setView = function (next) { if (next !== 'monitor') markSeen(); return oldSetView(next); };

  // ---- Three sizes: small (rest), medium (compact: music + lyrics bar), large (expanded) ----
  let lastPlayingAt = 0;
  try { localStorage.removeItem('lumadock:music-tucked'); } catch {}
  const music = () => {
    const playing = Boolean(spotifyConnected && spotifyState.is_playing && spotifyState.track);
    if (playing) {
      lastPlayingAt = performance.now();
      return true;
    }
    return Boolean(spotifyConnected && spotifyState.active && spotifyState.track && (performance.now() - lastPlayingAt) < 3500);
  };
  const needsAnswer = () => { const p = top(); return Boolean(p && (p.permission || p.state === 'question')); };
  // Never drop into tiny pill while music is playing or active downloads run
  const isBrowserBgMedia = () => {
    if (window.lumadock?.platform !== 'linux') return false;
    const src = String(spotifyState?.source || '').toLowerCase();
    return /^(firefox|chromium|chrome|google-chrome|brave|edge|microsoft-edge|vivaldi|opera|zen|librewolf|floorp|waterfox)/.test(src);
  };
  const hasActiveDl = () => Boolean(window.__lumadockDownloads?.()?.active?.length);
  const medium = () => (music() && !isBrowserBgMedia()) || Boolean(window.__lumadockFocus?.active()) || Boolean(window.__lumadockCompactMessage?.()) || Boolean(window.__lumadockNextMeeting?.()) || hasActiveDl() || needsAnswer();
  window.__lumadockStatus = () => top();
  let holdClosed = false;
  window.__lumadockHoldClosed = () => { holdClosed = true; };
  window.__lumadockPreferSpotifyOnClick = () => music() && !needsAnswer() && !window.__lumadockCompactMessage?.() && !window.__lumadockNextMeeting?.() && !(top() && performance.now() < attentionUntil);
  // While Claude waits for an answer the small island pops open and gets wider (room for the buttons).
  let wideFor = '', lastRenderedLyric = '', prevRenderedLyric = '', lyricStartedAt = 0, lyricSwitchedAt = 0;
  let compactControlsAnim = 0, compactAnimAt = 0, lastPickedColour = null;
  function askSize() {
    const want = needsAnswer();
    const hasMusic = music();
    const hasMeet = Boolean(window.__lumadockNextMeeting?.() && !hasMusic);
    const hasDl = Boolean(hasActiveDl() && !hasMusic && !hasMeet);
    let targetW = 300;
    if (want) {
      targetW = 440;
    } else if (hasMusic) {
      // Steady wide lyrics bar width while music plays
      targetW = 560;
    } else if (hasMeet) {
      targetW = 420;
    } else if (hasDl) {
      targetW = 360;
    }

    const key = `${want}:${hasMusic}:${hasMeet}:${hasDl}:${targetW}`;
    if (key === wideFor && UI.COMPACT_W === targetW) return;
    wideFor = key;
    UI.COMPACT_W = targetW;
    if (want && mode !== 'expanded') oldSetMode('compact', false);
    else if (!want && mode === 'compact') { oldSetMode('compact', false); settleSize(); }
  }
  const oldTargetHeight = targetHeight, oldSetMode = setMode, oldDrawExpanded = drawExpanded, oldDrawSmall = drawSmall, oldHover = updateHover;
  targetHeight = function () { return ['monitor', 'assistant'].includes(currentView) ? 300 : oldTargetHeight(); };
  // While music plays, the island stays at compact lyrics bar size instead of dropping into rest pill.
  setMode = function (next, playSound = true) { return oldSetMode(next === 'rest' && medium() ? 'compact' : next, playSound); };
  function settleSize(force = false) {
    if (!introFinished) return;
    const over = pointer.known && inside(pointer.x, pointer.y, islandBounds);
    askSize();
    if (medium() && mode === 'rest') { setMode('compact', false); return; }
    if (!force && over) return;
    if (!medium() && mode === 'compact') oldSetMode('rest', false);
  }
  window.__lumadockSettleSize = settleSize;
  setInterval(async () => {
    try {
      if (typeof refreshSpotify === 'function') await refreshSpotify();
      settleSize();
    } catch {}
  }, 5000);
  drawExpanded = function (alpha) {
    if (currentView === 'shortcuts') { drawHeader(alpha); drawShortcuts(contentRect()); return; }
    if (!['monitor', 'assistant'].includes(currentView)) return oldDrawExpanded(alpha);
    drawHeader(alpha); // the Claude page uses the full width (no LumaDock, usage is shown in the page itself)
    // Claude Code / Codex: Robo's stage, warm orange for Claude, violet for Codex (like the chat, chat-ui.js)
    // ...and it glows in your traffic-light colour of the moment: busy, a question, done or an error
    const p = current(), st = p?.permission ? 'question' : p?.state;
    if (p?.kind === 'hooks' && p.connected) window.__lumadockRoboStage?.(contentRect(), p.agent === 'antigravity' ? 'codex' : p.agent === 'codex' ? 'codex' : 'claude', busy(p), ['running', 'sending', 'question', 'done', 'error', 'stopped'].includes(st) ? window.__lumadockStateColour?.(st) : null);
  };
  function drawLamp(p, x, y) {
    const colour = colourOf(p.state);
    ctx.save(); ctx.globalAlpha = busy(p) ? .6 + .4 * Math.cos(performance.now() / 205) : 1;
    ctx.beginPath(); ctx.arc(x, y, 3.8, 0, Math.PI * 2); ctx.fillStyle = colour; ctx.shadowColor = colour; ctx.shadowBlur = 6; ctx.fill(); ctx.restore();
  }
  const short = (value, max) => { const s = String(value || ''); return s.length > max ? s.slice(0, max - 1) + '…' : s; };
  function drawWave(x, y) {
    const t = performance.now() / 160;
    ctx.save(); ctx.fillStyle = window.__lumadockAlbumColour || '#1ed760';
    for (let i = 0; i < 4; i++) {
      const h = 4 + 8 * (0.5 + 0.5 * Math.sin(t + i * 1.7)) * (0.6 + 0.4 * Math.sin(t / 2.3 + i));
      ctx.beginPath(); ctx.roundRect(x + i * 4.5, y - h / 2, 3, h, 1.5); ctx.fill();
    }
    ctx.restore();
  }
  // Medium island: music (or status text) on the left, the ghost with traffic-light eyes far right.
  // Medium island, one clear layout: [left: cover or icon] [middle: wave or text] [right: LumaDock].
  // LumaDock's eyes always show Claude's state; a focus timer is the ring around him.
  // Priority for the middle: short message > Claude needs you > music > focus timer > Claude working.
  let attentionState = '', attentionUntil = 0;
  // The sound wave shows only REAL sound from this PC. Silent (or the sound can't be read) → flat little dots,
  // never a fake wave. Each bar eases to its level, so it rises and settles smoothly.
  const barLevels = {};
  function bars(x0, x1, y, count, maxH = 18) {
    const levels = window.__lumadockAudioLevels?.(), w = (x1 - x0) / count, key = count + ':' + Math.round(maxH);
    const shown = barLevels[key] ||= new Array(count).fill(0);
    const loud = levels ? Math.max(...levels) : 0;
    ctx.save();
    const c1 = window.__lumadockAlbumColour || '#1ed760';
    const c2 = window.__lumadockAlbumSecondary || c1;
    let grad = c1;
    if (c2 !== c1 && typeof ctx.createLinearGradient === 'function') {
      grad = ctx.createLinearGradient(x0, y - maxH / 2, x1, y + maxH / 2);
      grad.addColorStop(0, c1);
      grad.addColorStop(1, c2);
    }
    ctx.fillStyle = grad;
    for (let i = 0; i < count; i++) {
      const want = levels && loud > 0.03 ? levels[Math.floor(i * levels.length / count)] : 0;
      shown[i] += (want - shown[i]) * (want > shown[i] ? 0.55 : 0.18);
      const h = Math.max(2, Math.min(maxH, 2 + shown[i] * (maxH - 2)));
      ctx.globalAlpha = 0.35 + 0.65 * Math.min(1, shown[i] * 4);
      ctx.beginPath(); ctx.roundRect(x0 + i * w + w * 0.2, y - h / 2, w * 0.6, h, 1.5); ctx.fill();
    }
    ctx.restore();
  }
  window.__lumadockBars = bars; // also used by the big Spotify player
  // Medium island (36 px high): [album cover] [real sound wave] [LumaDock], like the iPhone's Dynamic Island.
  // While Spotify plays (here or on your phone): a thin line along the bottom of the small island shows how far the song is.
  function drawPrivacyDots(rx, cy) {
    const priv = window.__lumadockPrivacy?.();
    if (!priv || (!priv.mic && !priv.cam)) return 0;
    let x = rx, count = 0;
    ctx.save();
    for (const [on, col] of [[priv.cam, '#22e05a'], [priv.mic, '#ff9a1f']]) {
      if (!on) continue;
      count++;
      ctx.beginPath(); ctx.arc(x, cy, 3.2, 0, Math.PI * 2);
      ctx.fillStyle = col; ctx.shadowColor = col; ctx.shadowBlur = 7; ctx.fill();
      x -= 10;
    }
    ctx.restore();
    return count * 10;
  }
  function songLine() {
    if (!music() || !spotifyState.duration_ms) return;
    const pos = Math.min(spotifyState.duration_ms, (spotifyState.progress_ms || 0) + (spotifyState.is_playing ? performance.now() - spotifySyncAt : 0));
    const ib = islandBounds, inset = Math.min(16, ib.width * 0.16), x0 = ib.x + inset, w = ib.width - inset * 2, y = ib.height - 3.5;
    const part = Math.max(0, Math.min(1, pos / spotifyState.duration_ms));
    const col = window.__lumadockAlbumColour || '#1ed760';
    ctx.save();
    ctx.fillStyle = 'rgba(255,255,255,.14)'; ctx.beginPath(); ctx.roundRect(x0, y, w, 2.2, 1.1); ctx.fill();
    ctx.fillStyle = col; ctx.shadowColor = col; ctx.shadowBlur = 4;
    ctx.beginPath(); ctx.roundRect(x0, y, Math.max(3, w * part), 2.2, 1.1); ctx.fill();
    ctx.restore();
  }
  // Compact interactive buttons (mini playback, download open, meeting join) caught in capture phase
  let swallowTuckClick = false, tuckBox = null, ctrlZoneBox = null, dlBox = null, joinBox = null;
  window.addEventListener('pointerdown', e => {
    if (mode !== 'compact') return;
    const at = b => b && inside(e.clientX, e.clientY, b);
    const stop = () => { e.preventDefault(); e.stopImmediatePropagation(); swallowTuckClick = true; };
    if (music() && at(hit.cPrev)) { stop(); window.__lumadockSpotifyControl?.('previous'); sound('click'); return; }
    if (music() && at(hit.cPlay)) { stop(); window.__lumadockSpotifyControl?.('toggle'); sound('click'); return; }
    if (music() && at(hit.cNext)) { stop(); window.__lumadockSpotifyControl?.('next'); sound('click'); return; }
    if (at(hit.cDl) && hit.cDl.path) { stop(); api.downloadOpen?.(hit.cDl.path); sound('click'); return; }
    if (at(hit.cJoin) && hit.cJoin.url) { stop(); api.openExternalUrl?.(hit.cJoin.url); sound('click'); return; }
  }, true);
  for (const type of ['pointerup', 'mousedown', 'mouseup', 'click']) window.addEventListener(type, e => { if (!swallowTuckClick) return; e.preventDefault(); e.stopImmediatePropagation(); if (type === 'click') swallowTuckClick = false; }, true);
  let lastWheelAt = 0;
  window.addEventListener('wheel', e => {
    if (!['compact', 'rest'].includes(mode) || !inside(e.clientX, e.clientY, islandBounds)) return;
    if (Math.abs(e.deltaY) < 2) return;
    e.preventDefault();
    const t = performance.now();
    if (t - lastWheelAt < 45) return;
    lastWheelAt = t;
    api.volumeStep?.(e.deltaY < 0 ? 4 : -4);
  }, { passive: false });
  function smallStatus(p) {
    const step = (p.steps || []).filter(x => x.state === 'running').pop();
    if (busy(p)) return step ? `${toolNow(step.kind)} ${shortWhat(step.kind, step.what)}` : t('status.working');
    return t(({ done: 'status.doneCheck', question: 'status.waitingForYou', error: 'status.error', stopped: 'status.stopped' })[p.state] || 'status.idle');
  }
  // The volume in the small island: the speaker, a bar that glides to the new level, and the percentage.
  let volumeShown = null;
  function drawVolume(icon, level, left, cy, right) {
    const k = Math.max(0, Math.min(1, level / 100));
    volumeShown = volumeShown == null ? k : volumeShown + (k - volumeShown) * 0.35;
    text(icon, left + 4, cy + 4, 11.5, '#f2f5ed', 700, 'left');
    const x = left + 30, w = Math.max(60, right - x - 46), h = 6, y = cy - h / 2;
    ctx.save();
    ctx.beginPath(); ctx.roundRect(x, y, w, h, h / 2); ctx.fillStyle = 'rgba(255,255,255,.16)'; ctx.fill();
    if (volumeShown > 0.005) { ctx.beginPath(); ctx.roundRect(x, y, Math.max(h, w * volumeShown), h, h / 2); ctx.fillStyle = '#f2f5ed'; ctx.fill(); }
    ctx.restore();
    text(`${level}%`, right - 4, cy + 4, 11.5, '#f2f5ed', 700, 'right');
  }
  drawSmall = function () {
    askSize();
    hit.musicTuck = hit.cPrev = hit.cPlay = hit.cNext = hit.cCtrlZone = hit.cDl = hit.cJoin = null;
    ctrlZoneBox = dlBox = joinBox = null;
    if (mode !== 'compact') tuckBox = null;
    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0.001, (now - (compactAnimAt || now)) / 1000));
    compactAnimAt = now;
    if (mode !== 'compact') {
      compactControlsAnim += (0 - compactControlsAnim) * Math.min(1, dt * 12);
      oldDrawSmall(); songLine();
      drawPrivacyDots(islandBounds.x + islandBounds.width - 14, islandBounds.height / 2);
      return;
    }
    songLine();
    const H = islandBounds.height, cy = H / 2, right = islandBounds.x + islandBounds.width, left = islandBounds.x + 12;
    const cover = Math.max(16, H - 12), mid0 = left + cover + 12;
    const p = top(), focus = window.__lumadockFocus;
    const message = window.__lumadockCompactMessage?.(), needsYou = p && (p.state === 'question' || p.permission);
    const overCompact = pointer.known && inside(pointer.x, pointer.y, islandBounds);
    compactControlsAnim += (((overCompact && music()) ? 1 : 0) - compactControlsAnim) * Math.min(1, dt * 14);
    // While music plays the island belongs to the music: no LumaDock, Claude's traffic light becomes a small dot.
    const musicOnly = music() && !message && !(p && (needsYou || now < attentionUntil));
    const mid1 = musicOnly ? right - (p ? 34 : 16) : right - 52;
    if (!musicOnly) { drawGhost(right - 26, cy + 3, Math.min(22, H - 12)); hit.ghost = { x: right - 48, y: 0, width: 44, height: H }; } else hit.ghost = null;
    if (p && p.state !== attentionState) { attentionState = p.state; if (['question', 'done', 'error'].includes(p.state)) attentionUntil = now + 4000; }
    if (!p) attentionState = '';
    const icon = name => window.__lumadockIcon?.(name, left + cover / 2, cy, 17);
    const line = (s, colour = '#f2f5ed', x = mid0) => text(s, x, cy + 4, 11.5, colour, 700, 'left', mid1 - x);

    if (message) {
      const volume = /^(\S+) [▮▯]{10} (\d+)%$/u.exec(message);
      if (volume) { drawVolume(volume[1], Number(volume[2]), left, cy, mid1); return; }
      const dl = window.__lumadockDownloads?.();
      if (dl?.completed && message.startsWith('⬇') && Date.now() - dl.completed.at < 7000) {
        const bw = 54, bh = 22, bx = mid1 - bw, by = cy - bh / 2;
        const overDl = inside(pointer.x, pointer.y, { x: bx, y: by, width: bw, height: bh });
        text(message, left + 4, cy + 4, 11.5, '#f2f5ed', 700, 'left', bx - left - 12);
        ctx.save(); ctx.beginPath(); ctx.roundRect(bx, by, bw, bh, bh / 2); ctx.fillStyle = overDl ? '#d9f7b3' : '#c6e994'; ctx.fill(); ctx.restore();
        text(t('common.open'), bx + bw / 2, cy + 4, 10.5, '#10180c', 700, 'center');
        hit.cDl = dlBox = { x: bx, y: by, width: bw, height: bh, path: dl.completed.path };
        return;
      }
      text(message, left + 4, cy + 4, 11.5, '#f2f5ed', 700, 'left', mid1 - left); return;
    }
    if (p && (needsYou || now < attentionUntil)) {
      ctx.save(); ctx.globalAlpha = 0.75 + 0.25 * Math.sin(now / 180);
      ctx.beginPath(); ctx.arc(left + cover / 2, cy, 5, 0, Math.PI * 2); ctx.fillStyle = colourOf(p.state); ctx.shadowColor = ctx.fillStyle; ctx.shadowBlur = 10; ctx.fill(); ctx.restore();
      // Claude asks permission: answer right here, without opening the island.
      if (p.permission && !p.ask && !p.plan && p.permission.kind === 'tool') {
        const yesW = 70, noW = 74, bh = 24, by = cy - bh / 2, noX = mid1 - noW, yesX = noX - yesW - 6;
        line(t('monitor.mayIAllow', { what: p.permission.what ? p.permission.what.split(/[\\/]/).pop() : p.permission.tool }), '#f2f5ed', mid0);
        const btn = (x, w, label, key, primary) => { const over = inside(pointer.x, pointer.y, { x, y: by, width: w, height: bh });
          ctx.save(); ctx.beginPath(); ctx.roundRect(x, by, w, bh, bh / 2); ctx.fillStyle = primary ? (over ? '#d9f7b3' : '#c6e994') : (over ? '#3a2b29' : '#2a2321'); ctx.fill(); ctx.restore();
          text(label, x + w / 2, by + 16, 11, primary ? '#10180c' : '#ffb3a8', 700, 'center'); hit[key] = { x, y: by, width: w, height: bh }; };
        ctx.save(); ctx.fillStyle = '#000'; ctx.fillRect(yesX - 30, 2, mid1 - yesX + 30, H - 4); ctx.restore();
        btn(yesX, yesW, t('monitor.allow'), 'cAllow', true); btn(noX, noW, t('monitor.deny'), 'cDeny', false);
        return;
      }
      if (p.state === 'question' && !p.permission && !p.ask && !p.plan) return line(t('monitor.claudeHasQuestion'));
      if (p.ask || p.plan) {
        line(p.ask ? t('monitor.claudeAsksSomething') : t('status.planReadyApprove'), '#f2f5ed', mid0);
        const w = 64, bh = 24, x = mid1 - w, over = inside(pointer.x, pointer.y, { x, y: cy - bh / 2, width: w, height: bh });
        ctx.save(); ctx.beginPath(); ctx.roundRect(x, cy - bh / 2, w, bh, bh / 2); ctx.fillStyle = over ? '#d9f7b3' : '#c6e994'; ctx.fill(); ctx.restore();
        text(t('monitor.view'), x + w / 2, cy + 4, 11, '#10180c', 700, 'center'); hit.cOpen = { x, y: cy - bh / 2, width: w, height: bh };
        return;
      }
      return line(`${p.name || 'Claude'} · ${smallStatus(p)}`);
    }
    if (music()) {
      if (albumImage?.complete && albumImage.naturalWidth) {
        ctx.save(); ctx.beginPath(); ctx.roundRect(left, cy - cover / 2, cover, cover, 7); ctx.clip(); ctx.drawImage(albumImage, left, cy - cover / 2, cover, cover); ctx.restore();
      } else { box(left, cy - cover / 2, cover, cover, 7, '#1b211a'); icon('music'); }
      const showMiniBars = Boolean(spotifyState.is_playing && window.__lumadockAudioLevels?.());
      const barPad = showMiniBars ? 24 : 0;
      if (showMiniBars) bars(left + cover + 6, left + cover + 26, cy, 5, 14);
      const textStart = mid0 + barPad;
      const tr = spotifyState.track || {}, timer = focus?.active() ? 60 : 8;
      const priv = window.__lumadockPrivacy?.();
      const privW = (priv?.mic ? 10 : 0) + (priv?.cam ? 10 : 0);
      const ctrlW = Math.round(compactControlsAnim * 76);
      const rightEdge = right - (p ? 38 : 14) - privW - (privW ? 4 : 0);
      if (privW) drawPrivacyDots(right - (p ? 36 : 14), cy);
      hit.cCtrlZone = ctrlZoneBox = { x: rightEdge - 78, y: 0, width: Math.max(92, right - (rightEdge - 78) + 6), height: H + 4 };
      // Always register mini control hitboxes while hovering compact music bar; render animated controls as they slide in
      const slideOffset = (1 - compactControlsAnim) * 14;
      const ctrlButtons = [
        ['previous', 'cPrev', rightEdge - 60],
        [spotifyState.is_playing ? 'pause' : 'play', 'cPlay', rightEdge - 36],
        ['next', 'cNext', rightEdge - 12]
      ];
      if (overCompact || compactControlsAnim > 0.03) {
        for (const [, key, baseBx] of ctrlButtons) {
          const rad = key === 'cPlay' ? 11 : 9;
          hit[key] = { x: baseBx - rad, y: cy - rad, width: rad * 2, height: rad * 2 };
        }
      }
      if (compactControlsAnim > 0.03) {
        ctx.save();
        ctx.globalAlpha *= compactControlsAnim;
        for (const [kind, key, baseBx] of ctrlButtons) {
          const bx = baseBx + slideOffset;
          const rad = key === 'cPlay' ? 11 : 9;
          const bb = { x: bx - rad, y: cy - rad, width: rad * 2, height: rad * 2 };
          const overBtn = inside(pointer.x, pointer.y, bb);
          ctx.beginPath(); ctx.arc(bx, cy, rad, 0, Math.PI * 2);
          ctx.fillStyle = key === 'cPlay' ? (overBtn ? '#ffffff' : 'rgba(255,255,255,.92)') : (overBtn ? 'rgba(255,255,255,.22)' : 'rgba(255,255,255,.09)');
          ctx.fill();
          window.__lumadockMediaIcon?.(kind, bx, cy, key === 'cPlay' ? 9.5 : 8, key === 'cPlay' ? '#0b0c0d' : '#f2f5ed');
          hit[key] = bb;
        }
        ctx.restore();
      }
      const activeLyric = window.__lumadockGetActiveLyric?.();
      const availW = Math.max(50, mid1 - textStart - timer - privW - ctrlW - 14);
      if (activeLyric && activeLyric.text) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(textStart, cy - 12, availW, 24);
        ctx.clip();
        if (activeLyric.text !== lastRenderedLyric) {
          prevRenderedLyric = lastRenderedLyric;
          lastRenderedLyric = activeLyric.text;
          lyricStartedAt = now;
          lyricSwitchedAt = now;
        }
        const swapP = Math.min(1, (now - lyricSwitchedAt) / 220);
        const easeP = 1 - Math.pow(1 - swapP, 3);
        const lrcColour = window.__lumadockAlbumColour || '#1ed760';
        if (prevRenderedLyric && swapP < 1) {
          ctx.save(); ctx.globalAlpha *= (1 - easeP) * 0.75;
          text('♪ ' + prevRenderedLyric, textStart, cy + 4 - easeP * 6, 11.5, lrcColour, 600, 'left', availW);
          ctx.restore();
        }
        const lrcText = '♪ ' + activeLyric.text;
        ctx.font = '600 11.5px "Segoe UI Variable Text", "Segoe UI", Arial, sans-serif';
        const tw = ctx.measureText ? ctx.measureText(lrcText).width : 100;
        let ox = 0;
        if (tw > availW) {
          const elapsed = (now - lyricStartedAt) / 1000;
          const maxShift = tw - availW;
          if (elapsed >= 2.0) {
            const cycle = (elapsed - 2.0) % 9.0;
            if (cycle < 4.0) ox = -(0.5 - 0.5 * Math.cos((cycle / 4.0) * Math.PI)) * maxShift;
            else if (cycle < 6.0) ox = -maxShift;
            else ox = -(0.5 + 0.5 * Math.cos(((cycle - 6.0) / 3.0) * Math.PI)) * maxShift;
          }
        }
        ctx.globalAlpha *= (0.35 + 0.65 * easeP);
        text(lrcText, textStart + ox, cy + 4 + (1 - easeP) * 5, 11.5, lrcColour, 600, 'left');
        ctx.restore();
      } else {
        lastRenderedLyric = ''; prevRenderedLyric = '';
        const titleAvail = Math.max(40, (mid1 - textStart - timer - privW - ctrlW) * 0.55);
        text(tr.name || 'Spotify', textStart, cy + 4, 11.5, '#f2f5ed', 700, 'left', titleAvail);
        const nameW = Math.min(titleAvail, (ctx.measureText ? (ctx.font = '700 11.5px "Segoe UI"', ctx.measureText(tr.name || 'Spotify').width) : 80));
        if (tr.artist) text(tr.artist, textStart + nameW + 10, cy + 4, 11, 'rgba(235,240,230,.55)', 600, 'left', Math.max(0, mid1 - timer - privW - ctrlW - textStart - nameW - 10));
      }
      if (focus?.active()) text(focus.label(), mid1 - 8 - privW - ctrlW, cy + 4, 11.5, '#ffd28a', 700, 'right');
      if (p) drawLamp(p, right - 18, cy);
      return;
    }
    if (focus?.active()) {
      // Timer: a small progress ring + the time left
      const r = cover / 2 - 2, done = 1 - focus.left() / focus.length();
      ctx.save(); ctx.lineWidth = 2.5; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.arc(left + cover / 2, cy, r, 0, Math.PI * 2); ctx.strokeStyle = 'rgba(255,255,255,.12)'; ctx.stroke();
      ctx.beginPath(); ctx.arc(left + cover / 2, cy, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * done); ctx.strokeStyle = '#ffb35c'; ctx.stroke(); ctx.restore();
      line(focus.label(), '#ffd28a');
      if (p?.state === 'running') text(t('monitor.claudeWorkingShort'), mid1, cy + 4, 10, '#8f998d', 600, 'right');
      return;
    }
    const dlActive = window.__lumadockDownloads?.()?.active?.[0];
    if (dlActive && !window.__lumadockNextMeeting?.()) {
      const r = cover / 2 - 2, ang = (now / 450) % (Math.PI * 2);
      ctx.save(); ctx.lineWidth = 2.4; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.arc(left + cover / 2, cy, r, 0, Math.PI * 2); ctx.strokeStyle = 'rgba(198,233,148,.16)'; ctx.stroke();
      ctx.beginPath(); ctx.arc(left + cover / 2, cy, r, ang, ang + Math.PI * 1.15); ctx.strokeStyle = '#c6e994'; ctx.stroke();
      ctx.restore();
      const mb = (dlActive.size / 1048576).toFixed(1);
      const spd = dlActive.speedBps > 1048576 ? `${(dlActive.speedBps / 1048576).toFixed(1)} MB/s` : dlActive.speedBps > 1024 ? `${Math.round(dlActive.speedBps / 1024)} KB/s` : '';
      text(`DL ${dlActive.name}`, mid0, cy + 4, 11.5, '#f2f5ed', 700, 'left', mid1 - mid0 - 90);
      text(`${mb} MB${spd ? ' · ' + spd : ''}`, mid1, cy + 4, 10.5, '#c6e994', 600, 'right');
      return;
    }
    const meet = window.__lumadockNextMeeting?.();
    if (meet && meet.url) {
      icon('clock');
      const bw = 64, bh = 22, bx = mid1 - bw, by = cy - bh / 2;
      const overJoin = inside(pointer.x, pointer.y, { x: bx, y: by, width: bw, height: bh });
      const whenLbl = meet.mins <= 0 ? t('header.nowWord') : `${meet.mins}m`;
      text(`${whenLbl} · ${meet.title}`, mid0, cy + 4, 11.5, '#f2f5ed', 700, 'left', bx - mid0 - 8);
      ctx.save(); ctx.beginPath(); ctx.roundRect(bx, by, bw, bh, bh / 2); ctx.fillStyle = overJoin ? '#d9f7b3' : '#22e05a'; ctx.fill(); ctx.restore();
      text(t('header.join'), bx + bw / 2, cy + 4, 10.5, '#09150c', 700, 'center');
      hit.cJoin = joinBox = { x: bx, y: by, width: bw, height: bh, url: meet.url };
      return;
    }
    if (p) { icon('terminal'); line(smallStatus(p)); }
  };  updateHover = function (now) {
    if (['monitor', 'assistant'].includes(currentView)) {
      if (mode !== 'expanded') return;
      // Only stay open while you are really typing here (window focused), or while a reply is being sent.
      const typing = document.hasFocus() && root.contains(document.activeElement) && /^(TEXTAREA|INPUT)$/.test(document.activeElement.tagName);
      if (typing || pending) { leaveStartedAt = null; return; }
      const over = pointer.known && inside(pointer.x, pointer.y, islandBounds);
      if (over) leaveStartedAt = null;
      else { leaveStartedAt ||= now; if (now - leaveStartedAt > (UI.MONITOR_LEAVE_DELAY || 900)) { small(); leaveStartedAt = null; } }
      return;
    }
    // Folded in with the collapse button: stay closed until the mouse has left the island once.
    if (holdClosed) { if (pointer.known && inside(pointer.x, pointer.y, islandBounds)) { hoverStartedAt = null; return; } holdClosed = false; }
    // Playback controls on the right side of the compact music bar NEVER trigger expanded hover; rest of bar triggers after delay
    if (mode === 'compact' && music() && pointer.known && inside(pointer.x, pointer.y, islandBounds)) {
      const pNow = top();
      const privNow = window.__lumadockPrivacy?.();
      const privW = (privNow?.mic ? 10 : 0) + (privNow?.cam ? 10 : 0);
      const rightEdge = islandBounds.x + islandBounds.width - (pNow ? 38 : 14) - privW - (privW ? 4 : 0);
      const liveCtrlZone = { x: rightEdge - 78, y: 0, width: Math.max(92, (islandBounds.x + islandBounds.width) - (rightEdge - 78) + 6), height: islandBounds.height + 4 };
      if (inside(pointer.x, pointer.y, liveCtrlZone) || (ctrlZoneBox && inside(pointer.x, pointer.y, ctrlZoneBox))) { hoverStartedAt = null; return; }
    }
    // On compact interactive controls (tuck, mini playback zone, download open, meeting join) keep compact so user can click cleanly
    if (mode === 'compact' && pointer.known && [tuckBox, ctrlZoneBox, dlBox, joinBox].some(b => b && inside(pointer.x, pointer.y, b))) { hoverStartedAt = null; return; }
    const pa = top(); // (only when there are buttons to press; a plain question just opens on hover)
    if (mode === 'compact' && pa && (pa.permission || pa.ask || pa.plan) && pointer.known && inside(pointer.x, pointer.y, islandBounds)) { hoverStartedAt = null; return; }
    return oldHover(now);
  };
  // ---- Home: a small dashboard. LumaDock on the left, three live widgets: music, Claude, focus ----
  const baseHomeHeight = targetHeight;
  targetHeight = function () { return currentView === 'home' ? (window.__lumadockGalleryOpen?.() ? 300 : 200) : currentView === 'shortcuts' ? (editShortcuts ? 286 : 248) : baseHomeHeight(); };
  // A widget card: soft gradient, thin rim, lifts a little on hover. Returns whether the pointer is on it.
  function card(x, y, w, h, key, glow) {
    const bounds = { x, y, width: w, height: h }, over = inside(pointer.x, pointer.y, bounds);
    ctx.save();
    const g = ctx.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, over ? '#1c211b' : '#151915'); g.addColorStop(1, over ? '#141814' : '#0e110e');
    ctx.beginPath(); ctx.roundRect(x, y, w, h, 16); ctx.fillStyle = g; ctx.fill();
    if (glow) { ctx.clip(); const r = ctx.createRadialGradient(x + 20, y, 0, x + 20, y, w * 0.9); r.addColorStop(0, glow); r.addColorStop(1, 'rgba(0,0,0,0)'); ctx.globalAlpha = over ? 0.22 : 0.14; ctx.fillStyle = r; ctx.fillRect(x, y, w, h); }
    ctx.restore();
    ctx.save(); ctx.beginPath(); ctx.roundRect(x + 0.5, y + 0.5, w - 1, h - 1, 15.5); ctx.strokeStyle = over ? 'rgba(255,255,255,.16)' : 'rgba(255,255,255,.07)'; ctx.stroke(); ctx.restore();
    hit[key] = bounds; return over;
  }
  function miniButton(x, y, r, kind, key) {
    const bounds = { x: x - r, y: y - r, width: r * 2, height: r * 2 }, over = inside(pointer.x, pointer.y, bounds);
    ctx.save(); ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fillStyle = over ? '#ffffff' : '#e8eee4'; ctx.fill();
    ctx.fillStyle = '#050605'; ctx.beginPath();
    if (kind === 'pause') { ctx.roundRect(x - 4, y - 4.5, 3, 9, 1); ctx.roundRect(x + 1, y - 4.5, 3, 9, 1); }
    else { ctx.moveTo(x - 2.5, y - 5); ctx.lineTo(x + 4.5, y); ctx.lineTo(x - 2.5, y + 5); ctx.closePath(); }
    ctx.fill(); ctx.restore();
    hit[key] = bounds;
  }
  const bar = (x, y, w, part, colour) => { box(x, y, w, 4, 2, 'rgba(255,255,255,.1)'); if (part > 0) box(x, y, Math.max(4, w * Math.min(1, part)), 4, 2, colour); };
  // Home (Coucou feel): two dark cards. Left: Claude, with white Robo, the status and a mini terminal that shows
  // the real work (the code Claude changes in red/green, or what the terminal said). Right: app buttons with
  // little Robo faces as icons.
  function cardBox(x, y, w, h, key) {
    const bounds = { x, y, width: w, height: h }, over = key && inside(pointer.x, pointer.y, bounds);
    ctx.save(); ctx.beginPath(); ctx.roundRect(x, y, w, h, 18); ctx.fillStyle = over ? '#191b1d' : '#141517'; ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.06)'; ctx.lineWidth = 1; ctx.stroke(); ctx.restore();
    if (key) hit[key] = bounds; return over;
  }
  // App icon: LumaDock's own line icon on a soft coloured tile.
  // App icons are little Robo stickers: Robo himself does something with each app (headphones for Spotify,
  // a laptop for Claude Code, a stopwatch for Focus, peeking out of a box for the Tray …) on a bright tile.
  // Live bits: music notes dance while a song plays, his eyes turn orange while Claude works, the gear turns,
  // the alarm clock shows the real time.
  const ICON_BG = { music: ['#5be38c', '#1fae55'], terminal: ['#ffb38a', '#e8744a'], timer: ['#ffd27a', '#ff9a3d'], tray: ['#8fb8ff', '#4c7ff0'], copy: ['#7fe6d8', '#22b3a3'],
    note: ['#ffe58a', '#f5b92e'], gear: ['#c9b3ff', '#8b6cf0'], clock: ['#9fc2ff', '#6c7ff0'], home: ['#d8f5a8', '#9fd45a'], pen: ['#ffb3d6', '#f0609e'],
    cpu: ['#8ae8ff', '#2b95d6'], picker: ['#ffb3d6', '#e2498a'],
    weather: ['#ffe38a', '#f59f2e'], net: ['#8affcf', '#1eb980'], market: ['#c9ff8a', '#55b83c'], dev: ['#ffbe8a', '#e86a3a'], command: ['#d8f5a8', '#7ac74f'],
    github: ['#d8f5a8', '#459e36'], ports: ['#ffbe8a', '#e86a3a'], translate: ['#9ec2ff', '#427be8'], devtools: ['#d4b3ff', '#7b4be8'], vault: ['#8affdf', '#1aa878'],
    mixer: ['#8ae8ff', '#2b95d6'], pin: ['#ffb3b8', '#e65564'], shield: ['#ffe58a', '#d89b26'] };
  // Hover: Robo climbs a bit out of his tile, grows and looks ready (happy eyes, glowing light).
  // Click: he squashes and bounces back with a few sparkles.
  const iconAnim = new Map();
  canvas.addEventListener('pointerdown', e => {
    const t = performance.now();
    for (const a of iconAnim.values()) if (a.rect && t - a.seen < 120 && inside(e.clientX, e.clientY, a.rect)) { a.pressAt = t; window.__lumadockIconPressAt = t; }
  }, true);
  function appIcon(x, y, size, icon, colour, hot) {
    const c = ctx, now = performance.now(), u = size / 48, bg = ICON_BG[icon] || ICON_BG.home;
    const key = icon + ':' + Math.round(x / 4) + ':' + Math.round(y / 4);
    let st = iconAnim.get(key); if (!st) { st = { h: 0, pressAt: -1e9, seen: 0 }; iconAnim.set(key, st); }
    const hotRect = hot && typeof hot === 'object' ? hot : { x, y, width: size, height: size };
    const over = Boolean(hot) && !homeEdit && pointer.known && inside(pointer.x, pointer.y, hotRect);
    st.h += ((over ? 1 : 0) - st.h) * 0.2; st.rect = hot ? hotRect : null; st.seen = now;
    const h = st.h, since = now - st.pressAt, press = since < 700 ? Math.exp(-since / 170) * Math.sin(since / 38) : 0, tilePress = since < 220 ? Math.sin(Math.min(1, since / 220) * Math.PI) : 0;
    const p = icon === 'terminal' ? top() : null, working = p && busy(p), playing = icon === 'music' && music() && Boolean(window.__lumadockHearing); // notes only bob when sound really plays here
    c.save(); c.translate(x, y); c.scale(u, u);
    if (tilePress) { c.translate(24, 24); c.scale(1 - 0.12 * tilePress, 1 - 0.12 * tilePress); c.translate(-24, -24); }
    // tile
    c.save(); c.shadowColor = 'rgba(0,0,0,.45)'; c.shadowBlur = 6; c.shadowOffsetY = 2;
    const g = c.createLinearGradient(0, 0, 0, 48); g.addColorStop(0, bg[0]); g.addColorStop(1, bg[1]);
    c.beginPath(); c.roundRect(0, 0, 48, 48, 13); c.fillStyle = g; c.fill(); c.restore();
    c.save(); c.beginPath(); c.roundRect(0, 0, 48, 48, 13); c.clip(); c.fillStyle = 'rgba(255,255,255,.22)'; c.beginPath(); c.ellipse(16, 4, 26, 14, -0.2, 0, Math.PI * 2); c.fill(); c.restore();
    const ink = '#1d1b26', hx = 24, hy = icon === 'terminal' ? 23 : icon === 'tray' ? 27 : 26;
    const look = window.__lumadockLook?.() || {};
    const shell1 = look.shell1 || '#ffffff';
    const shell2 = look.shell2 || '#dbe7e2';
    const wear = window.__lumadockCurrentOutfit?.() || null;
    const hexLum = hxStr => {
      const m = /^#([0-9a-f]{6})$/i.exec(String(hxStr || '').trim());
      if (!m) return 220;
      const n = parseInt(m[1], 16);
      return ((n >> 16) & 255) * 0.299 + ((n >> 8) & 255) * 0.587 + (n & 255) * 0.114;
    };
    const darkShell = hexLum(shell1) < 130;
    const eyesCol = icon === 'terminal' && working ? '#ff9a3d' : (look.eye || '#5fd0ff');
    // Robo's head (synced live to user's main Robo chassis colour, eye visor colour & wardrobe gear)
    const head = () => {
      if (!['music', 'home'].includes(icon)) {
        const antTop = ['hat', 'horns', 'crown', 'santa', 'witch'].includes(wear) ? hy - 20 : hy - 15;
        c.strokeStyle = darkShell ? 'rgba(255,255,255,.7)' : '#e8efec';
        c.lineWidth = 1.8; c.lineCap = 'round';
        c.beginPath(); c.moveTo(hx, hy - 10); c.lineTo(hx, antTop); c.stroke();
        c.beginPath(); c.arc(hx, antTop - 1.5, 2.2 + 0.6 * h, 0, Math.PI * 2);
        c.fillStyle = working ? '#ff9a3d' : (look.eye || '#c6e994');
        c.shadowColor = c.fillStyle; c.shadowBlur = 8 * h; c.fill(); c.shadowBlur = 0;
      }
      c.fillStyle = shell2;
      c.beginPath(); c.roundRect(hx - 15.5, hy - 2, 3, 6, 1.5); c.roundRect(hx + 12.5, hy - 2, 3, 6, 1.5); c.fill();
      c.strokeStyle = darkShell ? 'rgba(255,255,255,.22)' : 'rgba(0,0,0,.14)'; c.lineWidth = 0.7; c.stroke();
      const hg = c.createLinearGradient(0, hy - 12, 0, hy + 12); hg.addColorStop(0, shell1); hg.addColorStop(1, shell2);
      c.beginPath(); c.ellipse(hx, hy, 14, 11.5, 0, 0, Math.PI * 2); c.fillStyle = hg; c.fill();
      c.strokeStyle = darkShell ? 'rgba(255,255,255,.26)' : 'rgba(0,0,0,.14)'; c.lineWidth = 0.85; c.stroke();
      c.beginPath(); c.roundRect(hx - 10, hy - 5.5, 20, 12, 5.5); c.fillStyle = '#0c0d12'; c.fill();
      c.fillStyle = eyesCol; c.strokeStyle = eyesCol; c.lineWidth = 1.6; c.lineCap = 'round';
      const blink = Math.floor(now / 3200 + size) % 7 === 0 && (now % 3200) < 140;
      for (const s of [-1, 1]) {
        const ex = hx + s * 4.3, ey = hy + 0.5;
        if (icon === 'music' || st.ready) { c.beginPath(); c.arc(ex, ey + 1.6, 2.2, Math.PI * 1.1, Math.PI * 1.9); c.stroke(); }
        else if (icon === 'timer' || icon === 'terminal') { c.beginPath(); c.ellipse(ex, ey, 2, 1.3, 0, 0, Math.PI * 2); c.fill(); }
        else if (blink) { c.beginPath(); c.moveTo(ex - 2, ey); c.lineTo(ex + 2, ey); c.stroke(); }
        else { c.beginPath(); c.ellipse(ex, ey, 1.7, 2.7, 0, 0, Math.PI * 2); c.fill(); }
      }
      // Equipped wardrobe gear scaled to mini Robo
      if (wear === 'shades') {
        const vg = c.createLinearGradient(hx - 10, hy - 3, hx + 10, hy + 2);
        vg.addColorStop(0, '#ff2a85'); vg.addColorStop(0.5, '#7b2cbf'); vg.addColorStop(1, '#00e5ff');
        c.save(); c.fillStyle = vg; c.strokeStyle = '#ffffff'; c.lineWidth = 0.9;
        c.beginPath(); c.roundRect(hx - 10.5, hy - 3.6, 21, 5.2, 2); c.fill(); c.stroke(); c.restore();
      } else if (wear === 'hat') {
        const hover = Math.sin(now / 320) * 0.8;
        c.save(); c.strokeStyle = '#00e5ff'; c.shadowColor = '#00e5ff'; c.shadowBlur = 6; c.lineWidth = 2;
        c.beginPath(); c.ellipse(hx, hy - 14.5 + hover, 9.5, 2.5, 0, 0, Math.PI * 2); c.stroke();
        c.strokeStyle = '#fff'; c.lineWidth = 0.8; c.beginPath(); c.ellipse(hx, hy - 14.5 + hover, 9.5, 2.5, 0, 0, Math.PI); c.stroke(); c.restore();
      } else if (wear === 'horns') {
        c.save(); c.strokeStyle = '#ff7aa2'; c.lineWidth = 0.9;
        for (const s of [-1, 1]) {
          const hg2 = c.createLinearGradient(hx, hy - 10, hx + s * 11, hy - 18);
          hg2.addColorStop(0, '#1e293b'); hg2.addColorStop(1, '#ff3b6b');
          c.fillStyle = hg2; c.beginPath(); c.moveTo(hx + s * 5, hy - 9.5); c.lineTo(hx + s * 12, hy - 18.5); c.lineTo(hx + s * 10, hy - 8); c.closePath(); c.fill(); c.stroke();
        }
        c.restore();
      } else if (wear === 'crown') {
        c.save(); c.fillStyle = '#ffd23f'; c.shadowColor = '#ffd23f'; c.shadowBlur = 5;
        c.beginPath(); c.moveTo(hx - 8, hy - 9.5); c.lineTo(hx - 9, hy - 17); c.lineTo(hx - 4, hy - 13); c.lineTo(hx, hy - 19); c.lineTo(hx + 4, hy - 13); c.lineTo(hx + 9, hy - 17); c.lineTo(hx + 8, hy - 9.5); c.closePath(); c.fill();
        c.shadowBlur = 0; c.fillStyle = '#00e5ff'; c.beginPath(); c.arc(hx, hy - 12.5, 1.5, 0, Math.PI * 2); c.fill(); c.restore();
      } else if (wear === 'santa') {
        c.save(); c.fillStyle = '#e63946'; c.beginPath(); c.moveTo(hx - 10, hy - 9); c.quadraticCurveTo(hx - 2, hy - 22, hx + 11, hy - 17); c.lineTo(hx + 8, hy - 9); c.closePath(); c.fill();
        c.fillStyle = '#fff'; c.beginPath(); c.roundRect(hx - 11, hy - 11.5, 21, 3.6, 1.8); c.fill(); c.beginPath(); c.arc(hx + 11.5, hy - 17, 2.5, 0, Math.PI * 2); c.fill(); c.restore();
      } else if (wear === 'witch') {
        c.save(); c.fillStyle = '#2b1d3a'; c.beginPath(); c.ellipse(hx, hy - 10, 14, 2.5, 0, 0, Math.PI * 2); c.fill();
        c.beginPath(); c.moveTo(hx - 7, hy - 10.5); c.lineTo(hx + 7, hy - 10.5); c.lineTo(hx + 4, hy - 20); c.lineTo(hx + 8, hy - 24); c.lineTo(hx, hy - 20); c.closePath(); c.fill();
        c.fillStyle = '#ff9a1f'; c.fillRect(hx - 6.5, hy - 12.5, 13, 2.2); c.restore();
      } else if (wear === 'headphones' && icon !== 'music') {
        c.save(); c.strokeStyle = '#1e293b'; c.lineWidth = 2.4; c.lineCap = 'round';
        c.beginPath(); c.arc(hx, hy, 15.2, Math.PI * 1.1, Math.PI * 1.9); c.stroke();
        c.strokeStyle = '#38f8b2'; c.lineWidth = 1; c.beginPath(); c.arc(hx, hy, 15.2, Math.PI * 1.2, Math.PI * 1.8); c.stroke();
        for (const s of [-1, 1]) { c.fillStyle = '#0f172a'; c.strokeStyle = '#38f8b2'; c.lineWidth = 1; c.beginPath(); c.roundRect(hx + s * 15 - 2.3, hy - 3.5, 4.6, 8, 2); c.fill(); c.stroke(); }
        c.restore();
      }
    };
    if (h > 0.02) { c.save(); c.fillStyle = 'rgba(0,0,0,' + (0.22 * h) + ')'; c.beginPath(); c.ellipse(24, 43, 13 + 3 * h, 2.5, 0, 0, Math.PI * 2); c.fill(); c.restore(); }
    c.save(); // everything below is "Robo": it climbs out of the frame on hover and squashes on click
    const lift = 9 * h + Math.sin(now / 260) * 0.8 * h, grow = 1 + 0.2 * h;
    c.translate(24, 44); c.scale(grow * (1 + 0.26 * press), grow * (1 - 0.26 * press)); c.translate(-24, -44 - lift / grow);
    if (h > 0.55 && !['music', 'timer', 'terminal'].includes(icon)) st.ready = true; else st.ready = false;
    head();
    if (icon === 'tray') { // peeking out of a box
      c.fillStyle = '#2f5fc4'; c.beginPath(); c.roundRect(7, 30, 34, 14, 3); c.fill(); c.fillStyle = '#3d70dc'; c.beginPath(); c.roundRect(5, 28, 38, 5, 2); c.fill();
      c.fillStyle = 'rgba(255,255,255,.55)'; c.beginPath(); c.roundRect(19, 36, 10, 2.5, 1.2); c.fill();
    }
    if (icon === 'music') { // headphones + dancing notes
      c.strokeStyle = ink; c.lineWidth = 3; c.lineCap = 'round'; c.beginPath(); c.arc(hx, hy + 2, 15.5, Math.PI * 1.08, Math.PI * 1.92); c.stroke();
      c.fillStyle = '#1aa34c'; c.strokeStyle = ink; c.lineWidth = 1.2; for (const s of [-1, 1]) { c.beginPath(); c.roundRect(hx + s * 15.5 - 3, hy - 3, 6, 10, 3); c.fill(); c.stroke(); }
      const bob = playing ? Math.sin(now / 180) * 2 : 0, bob2 = playing ? Math.sin(now / 180 + 2) * 2 : 0;
      c.fillStyle = '#ffffff'; c.strokeStyle = '#ffffff'; c.lineWidth = 1.4;
      c.beginPath(); c.ellipse(39, 12 + bob, 2.2, 1.7, -0.4, 0, Math.PI * 2); c.fill(); c.beginPath(); c.moveTo(41, 11.5 + bob); c.lineTo(41, 5 + bob); c.lineTo(44, 6 + bob); c.stroke();
      c.globalAlpha = 0.85; c.beginPath(); c.ellipse(8, 9 + bob2, 1.8, 1.4, -0.4, 0, Math.PI * 2); c.fill(); c.beginPath(); c.moveTo(9.6, 8.6 + bob2); c.lineTo(9.6, 3.5 + bob2); c.stroke(); c.globalAlpha = 1;
    }
    if (icon === 'terminal') { // a little laptop in front of him
      c.fillStyle = '#2b2a35'; c.beginPath(); c.roundRect(12, 30, 24, 13, 2); c.fill();
      c.fillStyle = '#ff9a3d'; c.font = 'bold 8px Consolas, monospace'; c.textBaseline = 'middle'; c.fillText('>_', 16, 36.5);
      c.fillStyle = '#c9c7d6'; c.beginPath(); c.moveTo(8, 43); c.lineTo(40, 43); c.lineTo(38, 46); c.lineTo(10, 46); c.closePath(); c.fill();
    }
    if (icon === 'timer') { // stopwatch
      const sx = 35.5, sy = 36; c.fillStyle = '#ffffff'; c.strokeStyle = '#e8743a'; c.lineWidth = 2; c.beginPath(); c.arc(sx, sy, 7.5, 0, Math.PI * 2); c.fill(); c.stroke();
      c.fillStyle = '#e8743a'; c.beginPath(); c.roundRect(sx - 1.5, sy - 11.5, 3, 3, 1); c.fill();
      const f = window.__lumadockFocus, part = f?.active() ? 1 - f.left() / (f.length() || 1) : (now / 6000) % 1;
      c.strokeStyle = ink; c.lineWidth = 1.4; c.beginPath(); c.moveTo(sx, sy); c.lineTo(sx + Math.sin(part * Math.PI * 2) * 5, sy - Math.cos(part * Math.PI * 2) * 5); c.stroke();
    }
    if (icon === 'copy') { // holding a clipboard
      c.fillStyle = '#8a5a2b'; c.beginPath(); c.roundRect(14, 30, 20, 16, 2.5); c.fill(); c.fillStyle = '#ffffff'; c.beginPath(); c.roundRect(16, 32.5, 16, 12, 1.5); c.fill();
      c.fillStyle = '#9aa3a8'; c.beginPath(); c.roundRect(20, 28.5, 8, 4, 1.5); c.fill(); c.fillStyle = '#22b3a3'; for (let i = 0; i < 3; i++) c.fillRect(18, 35 + i * 3, 12 - i * 3, 1.2);
    }
    if (icon === 'note') { // a sheet of paper and a pencil
      c.save(); c.translate(24, 38); c.rotate(-0.08); c.fillStyle = '#fffdf2'; c.beginPath(); c.roundRect(-10, -7, 20, 13, 1.5); c.fill(); c.fillStyle = '#e6c25a'; for (let i = 0; i < 3; i++) c.fillRect(-7, -4 + i * 3, 13 - (i === 2 ? 5 : 0), 1); c.restore();
      c.save(); c.translate(36, 33); c.rotate(0.7); c.fillStyle = '#ff6b6b'; c.fillRect(-1.6, -9, 3.2, 3); c.fillStyle = '#ffcc33'; c.fillRect(-1.6, -6, 3.2, 10); c.fillStyle = '#f2d7b0'; c.beginPath(); c.moveTo(-1.6, 4); c.lineTo(1.6, 4); c.lineTo(0, 7.5); c.closePath(); c.fill(); c.restore();
    }
    if (icon === 'gear') { // a turning gear corner badge so Robo's customized look/outfit stays intact
      c.save(); c.translate(35.5, 36); c.rotate(now / 1400);
      c.shadowColor = 'rgba(0,0,0,.35)'; c.shadowBlur = 4; c.fillStyle = '#ffffff'; c.beginPath();
      for (let i = 0; i < 16; i++) { const ang = i / 16 * Math.PI * 2, r = i % 2 ? 5.2 : 7.4; c.lineTo(Math.cos(ang) * r, Math.sin(ang) * r); } c.closePath(); c.fill();
      c.shadowBlur = 0; c.fillStyle = '#8b6cf0'; c.beginPath(); c.arc(0, 0, 2.4, 0, Math.PI * 2); c.fill(); c.restore();
    }
    if (icon === 'clock') { // alarm clock with the real time
      const cx2 = 35.5, cy2 = 36, d = new Date(); c.fillStyle = '#ff6b6b'; c.beginPath(); c.arc(cx2 - 5, cy2 - 7, 2.5, 0, Math.PI * 2); c.arc(cx2 + 5, cy2 - 7, 2.5, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#ffffff'; c.strokeStyle = '#ff6b6b'; c.lineWidth = 2; c.beginPath(); c.arc(cx2, cy2, 7.5, 0, Math.PI * 2); c.fill(); c.stroke();
      const hand = (ang, len, w) => { c.lineWidth = w; c.beginPath(); c.moveTo(cx2, cy2); c.lineTo(cx2 + Math.sin(ang) * len, cy2 - Math.cos(ang) * len); c.stroke(); };
      c.strokeStyle = ink; c.lineCap = 'round'; hand(((d.getHours() % 12) + d.getMinutes() / 60) / 12 * Math.PI * 2, 3.5, 1.6); hand(d.getMinutes() / 60 * Math.PI * 2, 5.2, 1.1);
    }
    if (icon === 'home') { // a little roof as a hat
      c.fillStyle = '#e4572e'; c.beginPath(); c.moveTo(hx - 13, hy - 9); c.lineTo(hx, hy - 20); c.lineTo(hx + 13, hy - 9); c.closePath(); c.fill(); c.fillStyle = '#b8401f'; c.fillRect(hx + 5, hy - 19, 3, 6);
    }
    if (icon === 'cpu') { // mini microchip badge + CPU bar
      const st = window.__lumadockStats?.();
      const load = Math.min(1, Math.max(0.1, (st?.cpuPct || 15) / 100));
      c.fillStyle = '#142636'; c.beginPath(); c.roundRect(14, 32, 20, 11, 2.5); c.fill();
      c.fillStyle = load > 0.8 ? '#ff7b72' : '#7fd8ff'; c.beginPath(); c.roundRect(16, 34, Math.max(3, 16 * load), 7, 1.5); c.fill();
    }
    if (icon === 'picker') { // color swatch in front of Robo
      c.fillStyle = lastPickedColour || '#ff85b3'; c.strokeStyle = '#fff'; c.lineWidth = 1.6;
      c.beginPath(); c.arc(36, 36, 6.5, 0, Math.PI * 2); c.fill(); c.stroke();
    }
    c.restore(); // end of Robo
    if (since < 380) { // sparkles
      const k = since / 380; c.fillStyle = '#ffffff';
      for (let i = 0; i < 7; i++) { const ang = i / 7 * Math.PI * 2 + 0.3, rr = 18 + 16 * k; c.globalAlpha = 1 - k; c.beginPath(); c.arc(24 + Math.cos(ang) * rr, 26 + Math.sin(ang) * rr, 2.2 * (1 - k) + 0.6, 0, Math.PI * 2); c.fill(); }
      c.globalAlpha = 1;
    }
    c.restore();
  }
  window.__lumadockAppIcon = appIcon;
  function mono(str, x, y, size, colour, maxW) {
    ctx.save(); ctx.font = `${size}px "Cascadia Code", Consolas, monospace`; ctx.fillStyle = colour; ctx.textBaseline = 'alphabetic';
    let s = String(str ?? ''); if (maxW) while (s.length > 1 && ctx.measureText(s).width > maxW) s = s.slice(0, -2) + '…';
    ctx.fillText(s, x, y); ctx.restore();
  }
  // ---- Home = widgets. Every app is a widget: Small (1x1), Wide (2x1) or Big (2x2), on a 4 x 2 grid.
  // So 8 small ones, 2 big ones, or anything in between. Press + to edit: everything wiggles,
  // - removes, the arrow badge changes the size, hold and drag to move, empty spots get a + to add a widget.
  const SIZES = { S: [1, 1], W: [2, 1], L: [2, 2] }, COLS = 4, ROWS = 2;
  const sizeName = s => t('home.sizes.' + s);
  const PRESETS = [
    { id: 'default', list: [['claude', 'L'], ['spotify', 'S'], ['focus', 'S'], ['tray', 'S'], ['settings', 'S']] },
    { id: 'eightSmall', list: ['claude', 'spotify', 'focus', 'clock', 'tray', 'clips', 'note', 'settings'].map(id => [id, 'S']) },
    { id: 'twoBig', list: [['claude', 'L'], ['spotify', 'L']] },
    { id: 'fourWide', list: [['claude', 'W'], ['spotify', 'W'], ['focus', 'W'], ['note', 'W']] },
    { id: 'music', list: [['spotify', 'L'], ['claude', 'W'], ['clock', 'S'], ['focus', 'S']] }
  ];
  let homeEdit = false, gallery = null, drag = null, swallowClick = false, longPress = null, homeGeo = null, widgets = null, cell = { w: 171, h: 64, gap: 8 };
  const anim = {};
  // Lay widgets out: everyone keeps their spot if it is free, the rest fill the first free spot (like iPhone).
  function arrange(list, fixedId) {
    const used = Array.from({ length: ROWS }, () => Array(COLS).fill(false));
    const free = (c, r, w, h) => { if (c == null || r == null || c < 0 || r < 0 || c + w > COLS || r + h > ROWS) return false; for (let y = r; y < r + h; y++) for (let x = c; x < c + w; x++) if (used[y][x]) return false; return true; };
    const take = (c, r, w, h) => { for (let y = r; y < r + h; y++) for (let x = c; x < c + w; x++) used[y][x] = true; };
    const out = list.map(w => ({ id: w.id, size: w.size, c: w.c, r: w.r, cw: SIZES[w.size][0], ch: SIZES[w.size][1] }));
    const order = [...out.filter(w => w.id === fixedId), ...out.filter(w => w.id !== fixedId)];
    for (const w of order) if (free(w.c, w.r, w.cw, w.ch)) { take(w.c, w.r, w.cw, w.ch); w.ok = true; }
    for (const w of order) {
      if (w.ok) continue;
      let spot = null;
      for (let r = 0; r <= ROWS - w.ch && !spot; r++) for (let c = 0; c <= COLS - w.cw && !spot; c++) if (free(c, r, w.cw, w.ch)) spot = { c, r };
      if (spot) { w.c = spot.c; w.r = spot.r; take(spot.c, spot.r, w.cw, w.ch); w.ok = true; } else w.hidden = true;
    }
    return { placed: out, used, ok: out.every(w => !w.hidden) };
  }
  function loadWidgets() {
    try { const v = JSON.parse(localStorage.getItem('lumadock:widgets')); if (Array.isArray(v)) return arrange(v.filter(w => APPS[w.id] && SIZES[w.size])).placed.filter(w => !w.hidden); } catch {}
    // first time: start from the old home (Claude big + your shortcuts, on the side you chose)
    const old = shortcuts().filter(id => id !== 'claude').map(id => ({ id, size: 'S' }));
    let swap = false; try { swap = localStorage.getItem('lumadock:homeSwap') === '1'; } catch {}
    const claude = { id: 'claude', size: 'L' };
    return arrange(swap ? [...old.slice(0, 2), claude, ...old.slice(2)] : [claude, ...old]).placed.filter(w => !w.hidden);
  }
  const getWidgets = () => widgets || (widgets = loadWidgets());
  window.__lumadockActiveWidgetIds = () => getWidgets().map(w => w.id);
  function saveWidgets(placed) {
    widgets = placed.filter(w => !w.hidden).map(({ id, size, c, r }) => ({ id, size, c, r }));
    try { localStorage.setItem('lumadock:widgets', JSON.stringify(widgets)); } catch {}
  }
  const presetLayout = p => arrange(p.list.filter(([id]) => APPS[id]).map(([id, size]) => ({ id, size })));

  window.__lumadockHomeEdit = on => { homeEdit = on ?? !homeEdit; setGallery(null); drag = null; sound('click'); };
  window.__lumadockHomeEditing = () => homeEdit;
  window.__lumadockWidgetsReload = () => { widgets = null; }; // after the saved layout changed outside the app
  window.__lumadockGallery = () => openGallery();
  window.__lumadockGalleryOpen = () => Boolean(gallery);
  setInterval(() => { if ((homeEdit || gallery) && (currentView !== 'home' || mode !== 'expanded')) { homeEdit = false; setGallery(null); drag = null; } }, 300);

  // live data for the note and clipboard widgets
  let noteText = '', clipList = [];
  function refreshWidgetData() {
    const on = getWidgets().map(w => w.id).concat(gallery ? [gallery.pick] : []);
    if (on.includes('note')) api?.noteGet?.().then(r => { if (r?.ok) noteText = r.text || ''; }).catch(() => {});
    if (on.includes('clips')) api?.clipsGet?.().then(r => { if (r?.ok) clipList = (r.clips || []).map(c => c.text || ''); }).catch(() => {});
  }
  setInterval(() => { if (currentView === 'home' && mode === 'expanded') refreshWidgetData(); }, 2500);
  api?.onClips?.(r => { clipList = (r?.clips || []).map(c => c.text || ''); });

  // ---- drawing helpers ----
  const wiggle = seed => homeEdit && !gallery ? Math.sin(performance.now() / 65 + seed * 1.9) * 0.012 : 0;
  function withWiggle(r, seed, fn) { ctx.save(); ctx.translate(r.x + r.width / 2, r.y + r.height / 2); ctx.rotate(wiggle(seed)); ctx.translate(-(r.x + r.width / 2), -(r.y + r.height / 2)); fn(); ctx.restore(); }
  function widgetBg(r, key) {
    const over = key && inside(pointer.x, pointer.y, r);
    ctx.save(); ctx.beginPath(); ctx.roundRect(r.x, r.y, r.width, r.height, 16); ctx.fillStyle = over ? '#1b1d20' : '#141517'; ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.06)'; ctx.lineWidth = 1; ctx.stroke(); ctx.restore();
    if (key) hit[key] = r;
  }
  function wbtn(x, y, rad, kind, key, primary, live) {
    const b = { x: x - rad, y: y - rad, width: rad * 2, height: rad * 2 }, over = live && inside(pointer.x, pointer.y, b);
    ctx.save(); ctx.beginPath(); ctx.arc(x, y, rad, 0, Math.PI * 2); ctx.fillStyle = primary ? (over ? '#ffffff' : '#eef2ec') : over ? 'rgba(255,255,255,.16)' : 'rgba(255,255,255,.07)'; ctx.fill(); ctx.restore();
    const ink = primary ? '#0b0c0d' : '#e8ece6';
    if (kind === 'stop') { ctx.save(); ctx.fillStyle = ink; ctx.beginPath(); ctx.roundRect(x - rad * 0.3, y - rad * 0.3, rad * 0.6, rad * 0.6, 2); ctx.fill(); ctx.restore(); }
    else window.__lumadockMediaIcon?.(kind, x, y, rad * 0.72, ink);
    if (live) hit[key] = b;
  }
  function wrapLines(str, maxW, size, max) {
    ctx.save(); ctx.font = `500 ${size}px "Segoe UI Variable Text", "Segoe UI", Arial, sans-serif`;
    const out = [];
    for (const para of String(str || '').split('\n')) {
      let line = '';
      for (const word of para.split(/\s+/).filter(Boolean)) {
        const next = line ? line + ' ' + word : word;
        if (ctx.measureText(next).width > maxW && line) { out.push(line); line = word; } else line = next;
        if (out.length >= max) break;
      }
      if (out.length >= max) break;
      if (line) out.push(line);
    }
    ctx.restore(); return out.slice(0, max);
  }
  function smooth(id, t) { // widgets glide to their new spot while you edit
    if (!homeEdit) { anim[id] = { ...t }; return t; }
    const a = anim[id] || (anim[id] = { ...t }), k = 0.28;
    for (const p of ['x', 'y', 'width', 'height']) a[p] += (t[p] - a[p]) * k;
    return { ...a };
  }
  function badge(x, y, kind) { // − / + / resize bubble
    ctx.save(); ctx.beginPath(); ctx.arc(x, y, 9, 0, Math.PI * 2); ctx.fillStyle = kind === '+' ? '#c6e994' : '#3b3e42'; ctx.shadowColor = 'rgba(0,0,0,.5)'; ctx.shadowBlur = 6; ctx.fill(); ctx.restore();
    ctx.save(); ctx.strokeStyle = kind === '+' ? '#10180c' : '#fff'; ctx.lineWidth = 1.8; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.beginPath();
    if (kind === 'size') { ctx.moveTo(x - 3.5, y + 3.5); ctx.lineTo(x + 3.5, y - 3.5); ctx.moveTo(x + 0.5, y - 3.5); ctx.lineTo(x + 3.5, y - 3.5); ctx.lineTo(x + 3.5, y - 0.5); ctx.moveTo(x - 3.5, y + 0.5); ctx.lineTo(x - 3.5, y + 3.5); ctx.lineTo(x - 0.5, y + 3.5); }
    else { ctx.moveTo(x - 4, y); ctx.lineTo(x + 4, y); if (kind === '+') { ctx.moveTo(x, y - 4); ctx.lineTo(x, y + 4); } }
    ctx.stroke(); ctx.restore();
  }

  // ---- the widgets themselves ----
  function claudeInfo() {
    const p = top(), st = p ? (p.permission ? 'question' : p.state) : 'ready';
    const agentName = p?.name || 'AI', project = p?.source?.title && p.source.title !== t('monitor.session.noActiveSession') ? p.source.title : agentName;
    const statusText = !p ? t('status.waitingForAi') : p.permission || st === 'question' ? t('status.waitingForYou') : busy(p) ? (p.detail || t('status.working')) : st === 'done' ? t('status.done') : st === 'error' ? (p.detail || t('status.error')) : t('status.idle');
    const lastLine = p?.code && busy(p) ? '+ ' + (p.code.lines.find(l => l.t !== '-')?.text || p.code.file) : p?.run ? (p.run.out.slice(-1)[0] || '$ ' + p.run.command) : String(p?.lastMessage || '').split('\n').filter(Boolean)[0] || '';
    return { p, st, project, statusText, dot: p ? colourOf(st) : '#4a504c', lastLine };
  }
  function statusIcon(x, y, st, dot, p) {
    if (st === 'done') { ctx.save(); ctx.beginPath(); ctx.arc(x, y, 6, 0, Math.PI * 2); ctx.fillStyle = dot; ctx.fill(); ctx.strokeStyle = '#0d0e0f'; ctx.lineWidth = 1.8; ctx.beginPath(); ctx.moveTo(x - 2.7, y); ctx.lineTo(x - 0.7, y + 2); ctx.lineTo(x + 2.8, y - 2.4); ctx.stroke(); ctx.restore(); }
    else if (p && busy(p)) { ctx.save(); ctx.translate(x, y); ctx.rotate(performance.now() / 160); ctx.beginPath(); ctx.arc(0, 0, 5, 0, Math.PI * 1.4); ctx.strokeStyle = dot; ctx.lineWidth = 1.8; ctx.lineCap = 'round'; ctx.stroke(); ctx.restore(); }
    else { ctx.save(); ctx.beginPath(); ctx.arc(x, y, 4, 0, Math.PI * 2); ctx.strokeStyle = dot; ctx.lineWidth = 1.5; ctx.stroke(); ctx.restore(); }
  }
  // Each AI has its own colour (the same as in LumaDock → Connections).
  const AI_COLOUR = { claudecode: '#d97757', codex: '#3b82f6', gemini: '#4285f4', cursor: '#a855f7', claude: '#e8a87c', chatgpt: '#10a37f' };
  // All chats going on at once, across AIs: every Claude Code / Codex / Gemini session, plus the ChatGPT and Claude chats.
  function activeChats() {
    const out = [];
    for (const q of providers().filter(shown)) {
      if (q.kind === 'hooks' && q.list?.length) q.list.forEach(s => out.push({ provider: q.provider, id: s.id, state: s.state, name: q.name, project: s.project }));
      else out.push({ provider: q.provider, id: q.provider, state: q.permission ? 'question' : q.state, name: q.name, project: q.source?.title || '' });
    }
    return out.sort((a, b) => PRIORITY.indexOf(a.state) - PRIORITY.indexOf(b.state));
  }
  // A small bot in an AI's colour with a status light on its cheek (it bobs while that AI works).
  function miniBot(x, y, w, colour, lamp, working, current) {
    const h = w * 0.8, bob = working ? Math.sin(performance.now() / 180 + x) * 1.5 : 0;
    ctx.save(); ctx.translate(0, bob);
    ctx.beginPath(); ctx.roundRect(x, y, w, h, h * 0.42); ctx.fillStyle = colour; ctx.fill();
    if (current) { ctx.lineWidth = 1.5; ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.stroke(); }
    ctx.fillStyle = '#141414';
    for (const ex of [0.36, 0.64]) { ctx.beginPath(); ctx.roundRect(x + w * ex - 1.4, y + h * 0.34, 2.8, h * 0.32, 1.4); ctx.fill(); }
    ctx.beginPath(); ctx.arc(x + w - 1, y + h - 1, 3.2, 0, Math.PI * 2); ctx.fillStyle = lamp; ctx.shadowColor = lamp; ctx.shadowBlur = 5; ctx.fill();
    ctx.restore();
  }
  const chatWord = s => ({
    running: t('status.busy'),
    sending: t('status.sending'),
    question: t('status.waitingForYou'),
    done: t('status.done'),
    error: t('status.error'),
    ready: t('status.idle')
  }[s] || '');
  // Nothing going on: which AIs Robo is watching (or where to connect one).
  function drawIdleAi(tx, y, tw, h, live) {
    const watching = providers().filter(q => q.connected || q.hooksInstalled), last = state.history?.[0];
    const hungry = window.__lumadockHomeTitle?.(); // "I'm hungry... finish a task" (lumadock-fun.js) instead of "Idle"
    text(hungry || t('status.idle'), tx, y + 30, hungry ? 13 : 14, hungry ? '#ffc27a' : '#f2f5ef', 700, 'left', tw);
    if (last) { // the last job, so a quiet card still tells you something (click it for the whole list)
      const word = { done: t('status.doneCheck'), question: t('status.questionDot'), error: t('status.errorCross') }[last.result] || '', colour = { done: '#7ef0a4', question: '#ffc27a', error: '#ff9a9a' }[last.result] || '#aab2ad';
      const at = new Date(last.at).toLocaleTimeString(loc(), { hour: '2-digit', minute: '2-digit' });
      text(`${t('home.last')}: ${last.prompt}`, tx, y + 50, 11, '#c9d0cb', 600, 'left', tw - 70);
      text(word, tx + tw, y + 50, 10.5, colour, 700, 'right');
      text(`${at}${last.project ? ' · ' + last.project : ''}`, tx, y + 65, 10, '#7d847f', 500, 'left', tw);
    } else text(watching.length ? t('home.roboAlertsWhenDone') : t('home.connectAiHint'), tx, y + 50, 11, '#8a918c', 500, 'left', tw);
    watching.slice(0, 4).forEach((q, i) => {
      const bx = tx + i * 70, by = y + h - 44;
      miniBot(bx, by, 20, AI_COLOUR[q.provider] || '#aaa', q.connected ? colourOf(q.state === 'disconnected' ? 'ready' : q.state) : '#4a504c', false, false);
      text(q.name, bx + 26, by + 12, 10, '#aab2ad', 600, 'left', 44);
    });
  }
  // ChatGPT or Claude (the app or the website): the chat's name, one status line,
  // and a dark box with the start of the answer, so you see it's really following your chat.
  function drawChatApp(p, st, tx, y, tw, h) {
    const lamp = colourOf(st), name = p.name || 'AI', title = p.source?.title || name;
    ctx.save(); ctx.beginPath(); ctx.arc(tx + 4, y + 21, 3.6, 0, Math.PI * 2); ctx.fillStyle = lamp; ctx.shadowColor = lamp; ctx.shadowBlur = 6; ctx.fill(); ctx.restore();
    text(title, tx + 14, y + 25, 12.5, '#f2f5ef', 700, 'left', tw * 0.62);
    text(name, tx + tw, y + 25, 11, '#7d847f', 600, 'right', tw * 0.3);
    const line = st === 'question' ? t('home.asking', { name }) : st === 'done' ? t('home.doneAnswerReady') : busy(p) ? t('home.writing', { name }) : st === 'error' ? t('buddy.chat.wrong') : st === 'login' ? t('status.signIn') : t('monitor.session.followingChat');
    statusIcon(tx + 7, y + 40, st, lamp, p);
    text(line, tx + 18, y + 44, 11.5, st === 'done' ? lamp : '#e8ece6', 700, 'left', tw - 60);
    if (busy(p) && p.elapsed) text(p.elapsed + ' s', tx + tw, y + 44, 10.5, '#7d847f', 600, 'right');
    const bx = tx, by = y + 54, bw = tw, bh = h - 66;
    if (bh < 20) return;
    ctx.save(); ctx.beginPath(); ctx.roundRect(bx, by, bw, bh, 10); ctx.fillStyle = '#0b0c0d'; ctx.fill(); ctx.strokeStyle = 'rgba(255,255,255,.05)'; ctx.stroke(); ctx.clip();
    const said = String(st === 'question' && p.question ? p.question : p.preview || '').replace(/\s+/g, ' ').trim();
    const lines = said ? wrapLines(busy(p) ? said.slice(-400) : said.slice(0, 400), bw - 20, 10, Math.max(1, Math.floor((bh - 10) / 13))) : [];
    if (lines.length) lines.forEach((l, i) => text(l, bx + 10, by + 16 + i * 13, 10, '#aab2ad', 500, 'left', bw - 20));
    else text(busy(p) ? t('home.answerComing') : t('home.askInFollow', { name }), bx + 10, by + 16, 10, '#5d6460', 500, 'left', bw - 20);
    ctx.restore();
  }
  // Several chats at once (two Claude Code sessions, Codex and ChatGPT…): a short summary and one row each.
  function drawChatList(chats, tx, y, tw, h, live) {
    const count = s => chats.filter(c => (s === 'busy' ? busy(c) : c.state === s)).length;
    const parts = [
      count('busy') ? t('home.chatsBusy', { count: count('busy') }) : '',
      count('question') ? t('home.chatsWaiting', { count: count('question') }) : '',
      count('done') ? t('home.chatsDone', { count: count('done') }) : ''
    ].filter(Boolean);
    text(t('home.chatsCount', { count: chats.length }), tx, y + 29, 14, '#f2f5ef', 700, 'left', tw * 0.4);
    text(parts.join(' · '), tx + tw, y + 29, 11, '#8a918c', 600, 'right', tw * 0.6);
    const top = y + 42, rowH = Math.max(22, Math.min(28, (h - 54) / Math.min(chats.length, 4))), rows = Math.max(1, Math.floor((h - 50) / rowH));
    chats.slice(0, rows).forEach((c, i) => {
      const ry = top + i * rowH, over = live && inside(pointer.x, pointer.y, { x: tx - 6, y: ry, width: tw + 6, height: rowH });
      if (over) { ctx.save(); ctx.beginPath(); ctx.roundRect(tx - 6, ry, tw + 6, rowH - 2, 8); ctx.fillStyle = 'rgba(255,255,255,.06)'; ctx.fill(); ctx.restore(); }
      miniBot(tx, ry + rowH / 2 - 8, 20, AI_COLOUR[c.provider] || '#aaa', colourOf(c.state), busy(c), false);
      text(c.project && c.project !== c.name ? c.project : c.name, tx + 30, ry + rowH / 2 + 4, 11.5, '#e8ece6', 650, 'left', tw * 0.45);
      if (c.project && c.project !== c.name) text(c.name, tx + 30 + Math.min(tw * 0.45, c.project.length * 6.6) + 6, ry + rowH / 2 + 4, 10, '#7d847f', 600, 'left', tw * 0.2);
      text(chatWord(c.state), tx + tw, ry + rowH / 2 + 4, 10.5, colourOf(c.state), 700, 'right');
      if (live) hit['aichip_' + i] = { x: tx - 6, y: ry, width: tw + 6, height: rowH, provider: c.provider };
    });
    if (chats.length > rows) text(t('home.moreCount', { count: chats.length - rows }), tx + tw, y + h - 8, 10, '#6b726e', 600, 'right');
  }
  function drawClaudeCard(lx, y, leftW, h, live) {
    const { p, st, project, statusText, dot } = claudeInfo(), agentName = p?.name || 'AI';
    cardBox(lx, y, leftW, h, live ? 'monitor_claudecode' : null);
    const robo = Math.min(70, h * 0.55);
    drawGhost(lx + 52, y + h / 2 - 2, robo);
    if (live) hit.ghost = { x: lx + 14, y: y + 18, width: 76, height: h - 36 };
    const tx = lx + 100, tw = leftW - 112;
    for (const key of Object.keys(hit)) if (key.startsWith('aichip_')) delete hit[key];
    // Three calm versions of this card: nothing going on, a chat app (ChatGPT / Claude), or several chats at once.
    const chats = activeChats();
    if (chats.length > 1) return drawChatList(chats, tx, y, tw, h, live);
    if (!p) return drawIdleAi(tx, y, tw, h, live);
    if (p.kind !== 'hooks') return drawChatApp(p, st, tx, y, tw, h);
    ctx.save(); ctx.beginPath(); ctx.arc(tx + 4, y + 21, 3.6, 0, Math.PI * 2); ctx.fillStyle = dot; if (p) { ctx.shadowColor = dot; ctx.shadowBlur = 6; } ctx.fill(); ctx.restore();
    text(project, tx + 14, y + 25, 12.5, '#f2f5ef', 700, 'left', tw * 0.55);
    if (project !== agentName) text(agentName, tx + 14 + Math.min(tw * 0.55, project.length * 7.4) + 8, y + 25, 11, '#7d847f', 500, 'left', tw * 0.35);
    const steps = p?.steps || [], doneSteps = steps.filter(s => s.state === 'done').length;
    if (steps.length) text(`${doneSteps}/${steps.length}`, tx + tw, y + 25, 10.5, '#7d847f', 600, 'right');
    const sx = tx + 2, sy = y + 44;
    statusIcon(sx + 5, sy - 4, st, dot, p);
    const summary = st === 'done' && p?.run?.out?.length ? (p.run.out.find(l => /pass|passed|ok|success/i.test(l)) || '') : '';
    text(statusText, sx + 16, sy, 11.5, p ? (st === 'done' ? dot : '#e8ece6') : '#8a918c', 700, 'left', tw * 0.5);
    // your 5-hour Claude limit, once it starts to matter
    const lim = usage().fiveHour;
    if (lim && lim.used >= 50) {
      const c = ringColour(lim.used), bw = 74, bx = tx + tw - bw, pulse = lim.used >= 90 ? 0.65 + 0.35 * Math.cos(performance.now() / 260) : 1;
      ctx.save(); ctx.globalAlpha = pulse; text(`${t('home.limitWord')} ${lim.used}%`, tx + tw, sy - 2, 10.5, c, 800, 'right');
      ctx.fillStyle = 'rgba(255,255,255,.1)'; ctx.beginPath(); ctx.roundRect(bx, sy + 3, bw, 3, 1.5); ctx.fill();
      ctx.fillStyle = c; ctx.beginPath(); ctx.roundRect(bx, sy + 3, bw * Math.min(1, lim.used / 100), 3, 1.5); ctx.fill(); ctx.restore();
    }
    if (summary.trim()) text(summary.trim(), sx + 16 + Math.min(tw * 0.5, statusText.length * 7) + 8, sy, 11, '#aab2ad', 500, 'left', tw * 0.45);
    const bx = tx, by = y + 54, bw = tw, bh = h - 66;
    if (bh < 20) return;
    ctx.save(); ctx.beginPath(); ctx.roundRect(bx, by, bw, bh, 10); ctx.fillStyle = '#0b0c0d'; ctx.fill(); ctx.strokeStyle = 'rgba(255,255,255,.05)'; ctx.stroke(); ctx.restore();
    ctx.save(); ctx.beginPath(); ctx.roundRect(bx, by, bw, bh, 10); ctx.clip();
    const lh = 13, mx = bx + 10;
    if (p?.code && busy(p)) {
      mono(p.code.file, mx, by + 14, 9.5, '#7ab8ff', bw - 20);
      p.code.lines.slice(0, Math.floor((bh - 22) / lh)).forEach((l, i) => {
        const ly = by + 22 + i * lh;
        ctx.fillStyle = l.t === '-' ? 'rgba(255,80,80,.14)' : 'rgba(60,220,120,.13)'; ctx.fillRect(bx + 4, ly - 1, bw - 8, lh);
        mono((l.t === '-' ? '- ' : '+ ') + l.text, mx, ly + 9.5, 9.5, l.t === '-' ? '#ff8f8f' : '#7ee6a2', bw - 20);
      });
    } else if (p?.run) {
      mono('$ ' + p.run.command, mx, by + 14, 9.5, '#cfd5d1', bw - 20);
      p.run.out.slice(-Math.floor((bh - 20) / lh)).forEach((l, i) => {
        const good = /\bpass(ed)?\b|✓|success/i.test(l), bad = /\bfail(ed)?\b|error|✕/i.test(l);
        mono(l, mx, by + 28 + i * lh, 9.5, good ? '#7ee6a2' : bad ? '#ff8f8f' : '#8a918c', bw - 20);
      });
    } else if (p?.lastMessage) {
      String(p.lastMessage).split('\n').filter(Boolean).slice(0, Math.floor((bh - 8) / lh)).forEach((l, i) => mono(l, mx, by + 15 + i * lh, 9.5, '#aab2ad', bw - 20));
    } else {
      mono(p ? '…' : '$ claude', mx, by + 15, 9.5, '#5d6460', bw - 20);
      if (!p) mono(t('home.followAuto'), mx, by + 28, 9.5, '#3f4542', bw - 20);
    }
    ctx.restore();
  }
  function claudeWidget(w, r) {
    const { p, st, project, statusText, dot, lastLine } = claudeInfo(), small = w.size === 'S';
    const rs = small ? Math.min(34, r.height * 0.5) : Math.min(44, r.height * 0.62);
    drawGhost(r.x + (small ? 28 : 36), r.y + r.height / 2, rs);
    const tx = r.x + (small ? 54 : 70), tw = r.x + r.width - tx - 12, my = r.y + r.height / 2;
    if (small) {
      text(project, tx, my - 3, 12, '#f2f5ef', 700, 'left', tw);
      text(statusText, tx, my + 13, 10.5, p ? (st === 'done' ? dot : '#c9d0cb') : '#8a918c', 600, 'left', tw);
      return;
    }
    ctx.save(); ctx.beginPath(); ctx.arc(tx + 4, my - 15, 3.6, 0, Math.PI * 2); ctx.fillStyle = dot; ctx.fill(); ctx.restore();
    text(project, tx + 14, my - 11, 12.5, '#f2f5ef', 700, 'left', tw - 14);
    statusIcon(tx + 5, my + 2, st, dot, p);
    text(statusText, tx + 16, my + 6, 11.5, p ? (st === 'done' ? dot : '#e8ece6') : '#8a918c', 700, 'left', tw - 16);
    if (lastLine && r.height > 56) mono(lastLine, tx, my + 22, 9.5, '#7d847f', tw);
  }
  function cover(x, y, s, rad) {
    const art = albumImage?.complete && albumImage.naturalWidth;
    ctx.save(); ctx.beginPath(); ctx.roundRect(x, y, s, s, rad); ctx.clip();
    if (art) ctx.drawImage(albumImage, x, y, s, s);
    else { ctx.fillStyle = APPS.spotify.tint(); ctx.globalAlpha = 0.22; ctx.fillRect(x, y, s, s); }
    ctx.restore();
    if (!art) window.__lumadockIcon?.('music', x + s / 2, y + s / 2, s * 0.5, '#f4f7f2');
  }
  function spotifyWidget(w, r, live) {
    const t = spotifyState.track;
    if (!t) return genericWidget(w, r);
    const artist = t.artist || (Array.isArray(t.artists) ? t.artists.map(a => a.name || a).join(', ') : '');
    const playing = spotifyState.is_playing, part = spotifyState.duration_ms ? Math.min(1, ((spotifyState.progress_ms || 0) + (playing ? performance.now() - spotifySyncAt : 0)) / spotifyState.duration_ms) : 0;
    if (w.size === 'S') {
      const s = Math.min(40, r.height - 20); cover(r.x + 12, r.y + (r.height - s) / 2, s, 9);
      text(t.name, r.x + s + 22, r.y + r.height / 2 - 2, 12, '#f2f5ef', 700, 'left', r.width - s - 30);
      text(artist, r.x + s + 22, r.y + r.height / 2 + 13, 10.5, '#8f998d', 500, 'left', r.width - s - 30);
      return;
    }
    if (w.size === 'W') {
      const s = r.height - 18; cover(r.x + 9, r.y + 9, s, 10);
      const tx = r.x + s + 22, tw = r.width - s - 22 - 90;
      text(t.name, tx, r.y + r.height / 2 - 2, 13, '#f2f5ef', 700, 'left', tw);
      text(artist, tx, r.y + r.height / 2 + 14, 11, '#8f998d', 500, 'left', tw);
      wbtn(r.x + r.width - 62, r.y + r.height / 2, 12, 'next', 'hmNext', false, live);
      wbtn(r.x + r.width - 28, r.y + r.height / 2, 16, playing ? 'pause' : 'play', 'homePlay', true, live);
      return;
    }
    const s = Math.min(r.height - 20, r.width * 0.42); cover(r.x + 10, r.y + 10, s, 14);
    const tx = r.x + s + 24, tw = r.x + r.width - tx - 14;
    text(t.name, tx, r.y + 30, 14.5, '#fff', 700, 'left', tw);
    text(artist, tx, r.y + 48, 11.5, '#9aa596', 500, 'left', tw);
    if (spotifyState.device && !spotifyState.device.here) text(t('home.playingOn', { device: spotifyState.device.name }), tx, r.y + 68, 10.5, window.__lumadockAlbumColour || '#1ed760', 600, 'left', tw); // where it plays (no fake sound wave)
    const py = r.y + r.height - 50;
    ctx.save(); ctx.fillStyle = 'rgba(255,255,255,.12)'; ctx.beginPath(); ctx.roundRect(tx, py, tw, 4, 2); ctx.fill(); ctx.fillStyle = '#f4f7f0'; ctx.beginPath(); ctx.roundRect(tx, py, Math.max(4, tw * part), 4, 2); ctx.fill(); ctx.restore();
    const cy = r.y + r.height - 24, mid = tx + tw / 2;
    wbtn(mid - 42, cy, 13, 'previous', 'hmPrev', false, live);
    wbtn(mid, cy, 17, playing ? 'pause' : 'play', 'homePlay', true, live);
    wbtn(mid + 42, cy, 13, 'next', 'hmNext', false, live);
  }
  function focusWidget(w, r, live) {
    const f = window.__lumadockFocus; if (!f) return genericWidget(w, r);
    const on = f.active(), part = on ? Math.min(1, Math.max(0, 1 - f.left() / (f.length() || 1))) : 0, label = on ? f.label() : `${f.minutes()}:00`;
    const ring = (cx, cy, rad, lw) => {
      ctx.save(); ctx.lineWidth = lw; ctx.lineCap = 'round'; ctx.strokeStyle = 'rgba(255,179,92,.16)'; ctx.beginPath(); ctx.arc(cx, cy, rad, 0, Math.PI * 2); ctx.stroke();
      if (part > 0) { ctx.strokeStyle = '#ffb35c'; ctx.beginPath(); ctx.arc(cx, cy, rad, -Math.PI / 2, -Math.PI / 2 + part * Math.PI * 2); ctx.stroke(); }
      ctx.restore();
    };
    if (w.size === 'S') {
      ring(r.x + 30, r.y + r.height / 2, 17, 3.5); window.__lumadockIcon?.('timer', r.x + 30, r.y + r.height / 2, 16, '#ffd3a1');
      text(label, r.x + 58, r.y + r.height / 2 - 1, 15, '#fff', 700, 'left', r.width - 66);
      text(on ? t('home.focusRunning') : t('focus.title'), r.x + 58, r.y + r.height / 2 + 14, 10.5, '#8f998d', 500, 'left', r.width - 66);
      return;
    }
    if (w.size === 'W') {
      const rad = r.height / 2 - 12; ring(r.x + 14 + rad, r.y + r.height / 2, rad, 4); window.__lumadockIcon?.('timer', r.x + 14 + rad, r.y + r.height / 2, 18, '#ffd3a1');
      text(label, r.x + rad * 2 + 30, r.y + r.height / 2 + 2, 20, '#fff', 700);
      text(on ? t('home.stayFocused') : t('focus.title'), r.x + rad * 2 + 30, r.y + r.height / 2 + 17, 10.5, '#8f998d', 500);
      wbtn(r.x + r.width - 28, r.y + r.height / 2, 16, on ? 'stop' : 'play', 'focusQuick', true, live);
      return;
    }
    const rad = Math.min(r.height / 2 - 14, r.width * 0.2), cx = r.x + 18 + rad, cy = r.y + r.height / 2;
    ring(cx, cy, rad, 6);
    text(label, cx, cy + 7, 21, '#fff', 700, 'center');
    const tx = cx + rad + 22;
    text(t('focus.title'), tx, r.y + 36, 15, '#fff', 700);
    text(on ? t('home.stayFocusedWatching') : t('home.readyToStart'), tx, r.y + 54, 11, '#8f998d', 500, 'left', r.x + r.width - tx - 12);
    wbtn(tx + 18, r.y + r.height - 32, 18, on ? 'stop' : 'play', 'focusQuick', true, live);
  }
  function noteWidget(w, r) {
    if (w.size === 'S') return genericWidget(w, r);
    window.__lumadockIcon?.('note', r.x + 22, r.y + 20, 16, '#ffd166');
    text(t('toolsPage.noteTitle'), r.x + 36, r.y + 25, 12, '#f2f5ef', 700);
    const lines = wrapLines(noteText, r.width - 32, 11.5, Math.max(1, Math.floor((r.height - 38) / 16)));
    if (!lines.length) { text(t('home.tapToWrite'), r.x + 16, r.y + 46, 11.5, '#6f7a6b', 500); return; }
    lines.forEach((l, i) => text(l, r.x + 16, r.y + 46 + i * 16, 11.5, '#d9dfd4', 500, 'left', r.width - 32));
  }
  function clipsWidget(w, r) {
    if (w.size === 'S') return genericWidget(w, r);
    window.__lumadockIcon?.('copy', r.x + 22, r.y + 20, 16, '#5ad1c4');
    text(t('toolsPage.clipboardTitle'), r.x + 36, r.y + 25, 12, '#f2f5ef', 700);
    if (clipList.length) text(String(clipList.length), r.x + r.width - 16, r.y + 25, 11, '#7d847f', 600, 'right');
    const max = Math.max(1, Math.floor((r.height - 36) / 17));
    if (!clipList.length) { text(t('home.copySomethingHint'), r.x + 16, r.y + 46, 11.5, '#6f7a6b', 500); return; }
    clipList.slice(0, max).forEach((c, i) => {
      const ly = r.y + 36 + i * 17;
      if (i) { ctx.fillStyle = 'rgba(255,255,255,.05)'; ctx.fillRect(r.x + 14, ly - 2, r.width - 28, 1); }
      mono(String(c).replace(/\s+/g, ' ').trim(), r.x + 16, ly + 11, 10, '#cfd5d1', r.width - 32);
    });
  }
  function clockWidget(w, r) {
    const d = new Date(), time = d.toLocaleTimeString(loc(), { hour: '2-digit', minute: '2-digit' });
    const day = d.toLocaleDateString(loc(), w.size === 'S' ? { weekday: 'short', day: 'numeric', month: 'short' } : { weekday: 'long', day: 'numeric', month: 'long' });
    const sec = (d.getSeconds() + d.getMilliseconds() / 1000) / 60;
    if (w.size === 'L') {
      text(time, r.x + r.width / 2, r.y + r.height / 2 + 10, 44, '#fff', 700, 'center');
      text(day, r.x + r.width / 2, r.y + r.height / 2 + 34, 12.5, '#9aa596', 500, 'center');
    } else if (w.size === 'W') {
      text(time, r.x + 18, r.y + r.height / 2 + 11, 30, '#fff', 700);
      text(day, r.x + r.width - 18, r.y + r.height / 2 + 5, 12, '#9aa596', 500, 'right', r.width / 2 - 20);
    } else {
      text(time, r.x + 16, r.y + r.height / 2 + 3, 22, '#fff', 700);
      text(day, r.x + 16, r.y + r.height / 2 + 19, 10.5, '#8f998d', 500, 'left', r.width - 28);
    }
    ctx.save(); ctx.fillStyle = 'rgba(138,180,255,.6)'; ctx.fillRect(r.x + 16, r.y + r.height - 6, (r.width - 32) * sec, 2); ctx.restore();
  }
  function genericWidget(w, r) {
    const a = APPS[w.id], status = appStatus(w.id), my = r.y + r.height / 2;
    if (w.size === 'S') {
      appIcon(r.x + 12, my - 15, 30, a.icon, a.tint(), r);
      text(a.label, r.x + 52, my - 2, 12, '#f2f5ef', 700, 'left', r.width - 60);
      text(status, r.x + 52, my + 13, 10.5, '#8f998d', 500, 'left', r.width - 60);
    } else if (w.size === 'W') {
      appIcon(r.x + 14, my - 19, 38, a.icon, a.tint(), r);
      text(a.label, r.x + 64, my - 2, 14, '#f2f5ef', 700, 'left', r.width - 76);
      text(status, r.x + 64, my + 15, 11.5, '#8f998d', 500, 'left', r.width - 76);
    } else {
      appIcon(r.x + 16, r.y + 16, 46, a.icon, a.tint(), r);
      text(a.label, r.x + 18, r.y + r.height - 36, 16, '#fff', 700, 'left', r.width - 36);
      text(status, r.x + 18, r.y + r.height - 18, 11.5, '#8f998d', 500, 'left', r.width - 36);
    }
  }
  function cpuWidget(w, r) {
    const st = window.__lumadockStats?.() || { cpuPct: 0, memPct: 0, memUsedGb: 0, memTotalGb: 0, history: [] };
    if (w.size === 'S') return genericWidget(w, r);
    const barRow = (lbl, valTxt, part, y, col) => {
      text(lbl, r.x + 16, y, 11, '#9aa596', 600, 'left', 44);
      text(valTxt, r.x + r.width - 16, y, 11, '#f2f5ef', 700, 'right', r.width - 80);
      ctx.save(); ctx.fillStyle = 'rgba(255,255,255,.1)'; ctx.beginPath(); ctx.roundRect(r.x + 16, y + 6, r.width - 32, 4, 2); ctx.fill();
      ctx.fillStyle = col; ctx.beginPath(); ctx.roundRect(r.x + 16, y + 6, Math.max(4, (r.width - 32) * Math.min(1, part)), 4, 2); ctx.fill(); ctx.restore();
    };
    window.__lumadockIcon?.('cpu', r.x + 22, r.y + 19, 15, '#7fd8ff');
    text(t('home.appsLabels.system'), r.x + 36, r.y + 23, 12, '#f2f5ef', 700);
    if (w.size === 'W') {
      barRow('CPU', `${st.cpuPct}%`, st.cpuPct / 100, r.y + 42, st.cpuPct > 80 ? '#ff7b72' : '#7fd8ff');
      barRow('RAM', `${st.memPct}% · ${st.memUsedGb}G`, st.memPct / 100, r.y + 62, '#c6e994');
      return;
    }
    barRow('CPU', `${st.cpuPct}%`, st.cpuPct / 100, r.y + 46, st.cpuPct > 80 ? '#ff7b72' : '#7fd8ff');
    barRow('RAM', `${st.memUsedGb}/${st.memTotalGb} GB (${st.memPct}%)`, st.memPct / 100, r.y + 74, '#c6e994');
    const hist = st.history || [];
    if (hist.length > 1) {
      const sx = r.x + 16, sy = r.y + r.height - 16, sw = r.width - 32, sh = 24;
      ctx.save(); ctx.strokeStyle = 'rgba(127,216,255,.7)'; ctx.lineWidth = 1.6; ctx.beginPath();
      hist.forEach((v, i) => {
        const px = sx + (i / (hist.length - 1)) * sw, py = sy - (Math.min(100, v) / 100) * sh;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      });
      ctx.stroke(); ctx.restore();
    }
  }
  function weatherWidget(w, r, live) {
    const wx = window.__lumadockWeather?.(), meet = window.__lumadockCalendarRaw?.();
    const wxTag = c => c === 0 ? 'CLR' : c <= 3 ? 'CLD' : c <= 48 ? 'FOG' : c <= 67 ? 'RAIN' : c <= 77 ? 'SNOW' : c <= 82 ? 'SHW' : 'STM';
    const tempTxt = wx ? `${wx.temp}°` : '--°';
    const cityTxt = wx?.place || t('weatherPage.noCityShort');
    if (w.size === 'S') {
      window.__lumadockIcon?.('weather', r.x + 22, r.y + 20, 15, '#ffd470');
      text(tempTxt, r.x + 40, r.y + 24, 18, '#fff', 700, 'left', r.width - 50);
      text(meet ? meet.title : cityTxt, r.x + 14, r.y + r.height - 15, 10, '#9aa596', 500, 'left', r.width - 24);
      return;
    }
    window.__lumadockIcon?.('weather', r.x + 22, r.y + 22, 16, '#ffd470');
    text(tempTxt, r.x + 42, r.y + 30, 22, '#fff', 700);
    text(`${cityTxt}${wx ? ' · ' + wxTag(wx.code) : ''}`, r.x + 16, r.y + 47, 10.5, '#9aa596', 500, 'left', r.width / 2 - 12);
    if (meet) {
      const mins = Math.round((meet.start - Date.now()) / 60000);
      const when = mins <= 0 ? t('header.nowWord') : mins < 60 ? `${mins}m` : new Date(meet.start).toLocaleTimeString(loc(), { hour: '2-digit', minute: '2-digit' });
      text(meet.title || t('header.meetingDefault'), r.x + r.width - 14, r.y + (w.size === 'W' ? 28 : 74), 11, '#e8ece6', 600, 'right', r.width * 0.52);
      text(when, r.x + r.width - 14, r.y + (w.size === 'W' ? 45 : 90), 10.5, mins <= 15 ? '#22e05a' : '#8f998d', 700, 'right');
      if (w.size === 'L' && meet.url && live) {
        const jb = { x: r.x + 16, y: r.y + r.height - 34, width: 78, height: 22 };
        ctx.save(); ctx.fillStyle = '#22e05a'; ctx.beginPath(); ctx.roundRect(jb.x, jb.y, jb.width, jb.height, 11); ctx.fill(); ctx.restore();
        text(t('header.join'), jb.x + jb.width / 2, jb.y + 15, 10.5, '#09150c', 700, 'center');
        hit.wxJoin = { ...jb, url: meet.url };
      }
    } else if (w.size === 'L' && wx?.forecast?.length) {
      wx.forecast.slice(0, 3).forEach((f, i) => {
        const fx = r.x + 16 + i * ((r.width - 32) / 3);
        text(new Date(f.date).toLocaleDateString(loc(), { weekday: 'short' }), fx, r.y + r.height - 30, 10, '#8f998d', 600);
        text(`${wxTag(f.code)} ${f.max}°`, fx, r.y + r.height - 14, 11.5, '#f2f5ef', 700);
      });
    }
  }
  function netWidget(w, r) {
    const tel = window.__lumadockTelemetry?.() || { rxBps: 0, txBps: 0, diskPct: 0, diskFreeGb: 0, rxHistory: [] };
    const st = window.__lumadockStats?.() || { cpuPct: 0, memPct: 0 };
    const spd = b => b >= 1048576 ? `${(b / 1048576).toFixed(1)}M` : b >= 1024 ? `${Math.round(b / 1024)}K` : `${b || 0}B`;
    if (w.size === 'S') {
      window.__lumadockIcon?.('net', r.x + 22, r.y + 20, 15, '#5ef2b6');
      text(`↓${spd(tel.rxBps)}`, r.x + 42, r.y + 24, 12.5, '#fff', 700, 'left', r.width - 50);
      text(`CPU ${st.cpuPct}% · RAM ${st.memPct}%`, r.x + 14, r.y + r.height - 15, 10.5, '#9aa596', 600, 'left', r.width - 24);
      return;
    }
    window.__lumadockIcon?.('net', r.x + 22, r.y + 19, 15, '#5ef2b6');
    text(t('home.appsLabels.net'), r.x + 36, r.y + 23, 12, '#f2f5ef', 700);
    text(`CPU ${st.cpuPct}% · RAM ${st.memPct}% · ↓ ${spd(tel.rxBps)}/s`, r.x + 16, r.y + 44, 11.5, '#dff8ba', 700, 'left', r.width - 32);
    text(`Disk ${tel.diskPct}% (${tel.diskFreeGb || 0}G free)${tel.gpuPct != null ? ` · GPU ${tel.gpuPct}%` : ''}`, r.x + 16, r.y + 61, 10, '#8f998d', 500, 'left', r.width - 32);
    if (w.size === 'L' && tel.rxHistory?.length > 1) {
      const sx = r.x + 16, sy = r.y + r.height - 14, sw = r.width - 32, sh = 28;
      const peak = Math.max(4096, ...tel.rxHistory);
      ctx.save(); ctx.strokeStyle = 'rgba(94,242,182,.75)'; ctx.lineWidth = 1.7; ctx.beginPath();
      tel.rxHistory.forEach((v, i) => {
        const px = sx + (i / (tel.rxHistory.length - 1)) * sw, py = sy - Math.min(1, v / peak) * sh;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      });
      ctx.stroke(); ctx.restore();
    }
  }
  function marketWidget(w, r) {
    const items = window.__lumadockMarket?.()?.items || [];
    if (!items.length) return genericWidget(w, r);
    if (w.size === 'S') {
      const first = items[0];
      text(first.pair, r.x + 14, r.y + 24, 10.5, '#9aa596', 600);
      text(`${first.symbol}${first.price}`, r.x + 14, r.y + 46, 17, '#a8ff78', 700, 'left', r.width - 24);
      return;
    }
    window.__lumadockIcon?.('market', r.x + 22, r.y + 19, 15, '#a8ff78');
    text(t('home.appsLabels.market'), r.x + 36, r.y + 23, 12, '#f2f5ef', 700);
    const maxRows = w.size === 'W' ? 2 : 4;
    items.slice(0, maxRows).forEach((m, i) => {
      const y = r.y + 42 + i * 22;
      text(m.pair, r.x + 16, y, 11, '#9aa596', 600);
      text(`${m.symbol}${m.price}`, r.x + r.width - 16, y, 12, '#e8ece6', 700, 'right');
    });
  }
  function devWidget(w, r) {
    const git = window.__lumadockGit?.(), ports = window.__lumadockPorts?.() || [];
    if (w.size === 'S') {
      window.__lumadockIcon?.('dev', r.x + 22, r.y + 20, 15, '#ff9d6c');
      text(git?.branch || t('home.appsLabels.dev'), r.x + 40, r.y + 24, 11.5, '#f2f5ef', 700, 'left', r.width - 48);
      text(ports.length ? ports.slice(0, 2).map(p => ':' + p.port).join(' ') : (git ? `${git.dirty} Δ` : t('devPage.noPortsShort')), r.x + 14, r.y + r.height - 15, 10.5, '#9aa596', 600, 'left', r.width - 24);
      return;
    }
    window.__lumadockIcon?.('dev', r.x + 22, r.y + 19, 15, '#ff9d6c');
    text(t('home.appsLabels.dev'), r.x + 36, r.y + 23, 12, '#f2f5ef', 700);
    text(git ? `⌥ ${git.branch} · ${git.dirty} Δ` : t('devPage.noGit'), r.x + 16, r.y + 44, 11, '#ffd7ab', 600, 'left', r.width - 32);
    const pTxt = ports.length ? ports.slice(0, 4).map(p => `:${p.port}`).join('  ') : t('devPage.noPortsShort');
    mono(pTxt, r.x + 16, r.y + 62, 10.5, ports.length ? '#8fd65a' : '#7f8a7a', r.width - 32);
  }
  function commandWidget(w, r) {
    const cols = window.__lumadockColors?.() || [];
    if (w.size === 'S') return genericWidget(w, r);
    window.__lumadockIcon?.('command', r.x + 22, r.y + 19, 15, '#c6e994');
    text(t('home.appsLabels.command'), r.x + 36, r.y + 23, 12, '#f2f5ef', 700);
    text('Ctrl + Alt + Space', r.x + r.width - 16, r.y + 23, 10, '#7f8a7a', 600, 'right');
    cols.slice(0, 6).forEach((c, i) => {
      ctx.save(); ctx.fillStyle = c.hex; ctx.beginPath(); ctx.arc(r.x + 24 + i * 24, r.y + 50, 8, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,.25)'; ctx.lineWidth = 1; ctx.stroke(); ctx.restore();
    });
    if (!cols.length) text(t('command.placeholder'), r.x + 16, r.y + 50, 10.5, '#7f8a7a', 500, 'left', r.width - 32);
  }
  const RENDER = { claude: claudeWidget, spotify: spotifyWidget, focus: focusWidget, note: noteWidget, clips: clipsWidget, clock: clockWidget, cpu: cpuWidget, weather: weatherWidget, net: netWidget, market: marketWidget, dev: devWidget, github: devWidget, ports: devWidget, command: commandWidget };
  function drawWidget(w, r, live) {
    if (w.id === 'claude' && w.size === 'L') return drawClaudeCard(r.x, r.y, r.width, r.height, live);
    widgetBg(r, live ? APPS[w.id].key : null);
    ctx.save(); ctx.beginPath(); ctx.roundRect(r.x, r.y, r.width, r.height, 16); ctx.clip();
    try { (RENDER[w.id] || genericWidget)(w, r, live); } finally { ctx.restore(); }
  }

  // ---- the grid ----
  function gridGeo(area) {
    const gap = 8, x = area.x, y = area.y, cw = (area.width - gap * (COLS - 1)) / COLS, ch = (area.height - 2 - gap * (ROWS - 1)) / ROWS;
    return { gap, x, y, cw, ch, rect: (c, r, w = 1, h = 1) => ({ x: x + c * (cw + gap), y: y + r * (ch + gap), width: w * cw + (w - 1) * gap, height: h * ch + (h - 1) * gap }) };
  }
  function dragPlan(g) { // where would everything go if you dropped it here?
    const list = getWidgets(), me = list.find(w => w.id === drag.id); if (!me) return null;
    const [sw, sh] = SIZES[me.size], left = drag.px - drag.dx, topY = drag.py - drag.dy;
    const c = Math.max(0, Math.min(COLS - sw, Math.round((left - g.x) / (g.cw + g.gap)))), r = Math.max(0, Math.min(ROWS - sh, Math.round((topY - g.y) / (g.ch + g.gap))));
    if (c === me.c && r === me.r) return null;
    const plan = arrange(list.map(w => w.id === me.id ? { ...w, c, r } : w), me.id);
    if (plan.ok) return plan;
    // no room around it: swap places with what is there
    const other = list.find(w => w.id !== me.id && w.c === c && w.r === r && w.size === me.size);
    if (other) { const swapped = arrange(list.map(w => w.id === me.id ? { ...w, c, r } : w.id === other.id ? { ...w, c: me.c, r: me.r } : w), me.id); if (swapped.ok) return swapped; }
    return null;
  }
  drawHome = function (area) {
    if (gallery) { drawGallery(area); return; }
    const g = gridGeo(area);
    cell = { w: g.cw, h: g.ch, gap: g.gap };
    const plan = drag?.moved ? dragPlan(g) : null;
    if (drag) drag.plan = plan;
    const { placed, used } = plan || arrange(getWidgets());
    homeGeo = { area, g };
    placed.forEach((w, i) => {
      if (w.hidden) return;
      const target = g.rect(w.c, w.r, w.cw, w.ch);
      if (drag?.moved && drag.id === w.id) { anim[w.id] = { ...target }; return; } // drawn on top, below
      const r = smooth(w.id, target);
      withWiggle(r, i + 1, () => { drawWidget(w, r, !homeEdit); if (homeEdit) { badge(r.x + 6, r.y + 6, '-'); badge(r.x + r.width - 6, r.y + r.height - 6, 'size'); } });
      hit['hmW_' + w.id] = target;
      if (homeEdit) { hit['hmMinus_' + w.id] = { x: r.x - 6, y: r.y - 6, width: 24, height: 24 }; hit['hmSize_' + w.id] = { x: r.x + r.width - 18, y: r.y + r.height - 18, width: 24, height: 24 }; }
    });
    // empty spots: a + to add a widget there
    if (!drag?.moved) for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      if (used[r][c]) continue;
      const b = g.rect(c, r);
      ctx.save(); ctx.setLineDash([4, 4]); ctx.beginPath(); ctx.roundRect(b.x + 0.5, b.y + 0.5, b.width - 1, b.height - 1, 15.5); ctx.strokeStyle = homeEdit ? 'rgba(255,255,255,.16)' : 'rgba(255,255,255,.07)'; ctx.stroke(); ctx.restore();
      if (homeEdit) badge(b.x + b.width / 2, b.y + b.height / 2, '+');
      else window.__lumadockIcon?.('plus', b.x + b.width / 2, b.y + b.height / 2, 18, inside(pointer.x, pointer.y, b) ? '#c6e994' : '#4a504c');
      hit[`hmAdd_${c}_${r}`] = b;
    }
    // the widget you are dragging follows the mouse, a bit bigger
    if (drag?.moved) {
      const w = getWidgets().find(x => x.id === drag.id);
      if (w) {
        const [sw, sh] = SIZES[w.size], rw = sw * g.cw + (sw - 1) * g.gap, rh = sh * g.ch + (sh - 1) * g.gap, r = { x: drag.px - drag.dx, y: drag.py - drag.dy, width: rw, height: rh };
        ctx.save(); ctx.translate(r.x + rw / 2, r.y + rh / 2); ctx.scale(1.05, 1.05); ctx.translate(-(r.x + rw / 2), -(r.y + rh / 2));
        ctx.shadowColor = 'rgba(0,0,0,.65)'; ctx.shadowBlur = 22; ctx.shadowOffsetY = 8; ctx.fillStyle = '#141517'; ctx.beginPath(); ctx.roundRect(r.x, r.y, rw, rh, 16); ctx.fill(); ctx.shadowColor = 'transparent';
        drawWidget(w, r, false); ctx.restore();
      }
    }
    delete hit.todayApp; delete hit.assistantApp; delete hit.projectApp;
  };

  // ---- the + menu: a widget gallery with a live preview, sizes and ready-made layouts ----
  function openGallery(c, r) {
    homeEdit = true; drag = null;
    const on = getWidgets().map(w => w.id), pick = Object.keys(APPS).find(id => !on.includes(id)) || 'claude';
    gallery = { pick, size: getWidgets().find(w => w.id === pick)?.size || 'S', c, r };
    refreshWidgetData(); sound('click'); setMode('expanded', false);
  }
  function setGallery(v) { const was = Boolean(gallery); gallery = v; if (was !== Boolean(v) && mode === 'expanded') setMode('expanded', false); }
  function galleryResult() { // what would happen if you press the button
    const list = getWidgets(), mine = list.find(w => w.id === gallery.pick);
    if (mine && mine.size === gallery.size) return { label: t('home.alreadyThere'), ok: false };
    const item = { id: gallery.pick, size: gallery.size, c: mine ? mine.c : gallery.c, r: mine ? mine.r : gallery.r };
    const rest = list.filter(w => w.id !== gallery.pick);
    let plan = arrange([...rest, item], item.id);
    if (!plan.ok) plan = arrange([...rest, { ...item, c: undefined, r: undefined }]);
    if (!plan.ok) return { label: t('home.noRoom'), ok: false, hint: t('home.makeSmallerFirst') };
    return { label: mine ? t('home.makeSized', { size: sizeName(gallery.size).toLowerCase() }) : t('home.addWidget'), ok: true, plan };
  }
  function chip(x, y, w, h, label, on, key) {
    const b = { x, y, width: w, height: h }, over = inside(pointer.x, pointer.y, b);
    ctx.save(); ctx.beginPath(); ctx.roundRect(x, y, w, h, h / 2); ctx.fillStyle = on ? '#c6e994' : over ? '#24272a' : '#1a1c1e'; ctx.fill(); ctx.restore();
    text(label, x + w / 2, y + h / 2 + 4, 11.5, on ? '#10180c' : '#e8ece6', 700, 'center');
    hit[key] = b;
  }
  function drawGallery(area) {
    const x = area.x, y = area.y, W = area.width;
    text(t('home.widgets'), x + 4, y + 20, 16, '#fff', 700);
    text(t('home.pickLayoutHint'), x + 78, y + 20, 11, '#8f998d', 500, 'left', W - 200);
    chip(x + W - 74, y + 4, 74, 26, t('header.doneBtn'), true, 'hmGalClose');
    // ready-made layouts, each with a tiny picture of the grid
    const py = y + 32, pw = (W - 4 * 8) / 5, ph = 40;
    PRESETS.forEach((p, i) => {
      const bx = x + i * (pw + 8), b = { x: bx, y: py, width: pw, height: ph }, over = inside(pointer.x, pointer.y, b);
      ctx.save(); ctx.beginPath(); ctx.roundRect(bx, py, pw, ph, 12); ctx.fillStyle = over ? '#202326' : '#16181a'; ctx.fill(); ctx.strokeStyle = 'rgba(255,255,255,.07)'; ctx.stroke(); ctx.restore();
      const tw = 40, th = 22, tx = bx + 10, ty = py + (ph - th) / 2, tg = 2, tcw = (tw - tg * 3) / 4, tch = (th - tg) / 2;
      presetLayout(p).placed.forEach(w => { if (w.hidden) return; ctx.save(); ctx.beginPath(); ctx.roundRect(tx + w.c * (tcw + tg), ty + w.r * (tch + tg), w.cw * tcw + (w.cw - 1) * tg, w.ch * tch + (w.ch - 1) * tg, 3); ctx.fillStyle = APPS[w.id].tint(); ctx.globalAlpha = 0.75; ctx.fill(); ctx.restore(); });
      text(t('home.presets.' + p.id), tx + tw + 10, py + ph / 2 + 4, 11.5, '#e8ece6', 700, 'left', pw - tw - 26);
      hit['hmPreset_' + i] = b;
    });
    // left: all apps (3 compact columns so 18+ apps fit comfortably)
    const by = py + ph + 8, colW = 90, rowH = 23, colsG = 3, onHome = getWidgets().map(w => w.id);
    Object.keys(APPS).filter(id => installed(id)).forEach((id, i) => {
      const a = APPS[id], bx = x + (i % colsG) * (colW + 4), byy = by + Math.floor(i / colsG) * (rowH + 3), b = { x: bx, y: byy, width: colW, height: rowH }, sel = gallery.pick === id, over = inside(pointer.x, pointer.y, b);
      ctx.save(); ctx.beginPath(); ctx.roundRect(bx, byy, colW, rowH, 8); ctx.fillStyle = sel ? 'rgba(198,233,148,.14)' : over ? '#202326' : '#16181a'; ctx.fill(); if (sel) { ctx.strokeStyle = 'rgba(198,233,148,.6)'; ctx.stroke(); } ctx.restore();
      appIcon(bx + 4, byy + 3, 17, a.icon, a.tint(), b);
      text(a.label, bx + 25, byy + 15, 10, '#eef2ec', 600, 'left', colW - 36);
      if (onHome.includes(id)) { ctx.save(); ctx.beginPath(); ctx.arc(bx + colW - 8, byy + rowH / 2, 3, 0, Math.PI * 2); ctx.fillStyle = '#c6e994'; ctx.fill(); ctx.restore(); }
      hit['hmGalApp_' + id] = b;
    });
    // right: sizes + live preview + button
    const rx = x + colW * colsG + 20, rw = x + W - rx, sy = by;
    ['S', 'W', 'L'].forEach((s, i) => chip(rx + i * 80, sy, 72, 26, sizeName(s), gallery.size === s, 'hmGalSize_' + s));
    const res = galleryResult();
    const bw = 130, bb = { x: x + W - bw, y: sy, width: bw, height: 26 };
    ctx.save(); ctx.beginPath(); ctx.roundRect(bb.x, bb.y, bw, 26, 13); ctx.fillStyle = res.ok ? (inside(pointer.x, pointer.y, bb) ? '#d9f7b3' : '#c6e994') : '#2a2d30'; ctx.fill(); ctx.restore();
    text(res.label, bb.x + bw / 2, bb.y + 17, 11.5, res.ok ? '#10180c' : '#8f998d', 700, 'center');
    hit.hmGalAdd = bb;
    const [sw, sh] = SIZES[gallery.size], pwid = sw * cell.w + (sw - 1) * cell.gap, phei = sh * cell.h + (sh - 1) * cell.gap;
    const availH = area.y + area.height - (sy + 38) - (res.hint ? 16 : 2), scale = Math.min(1, rw / pwid, availH / phei);
    const prx = rx + (rw - pwid * scale) / 2, pry = sy + 36 + (availH - phei * scale) / 2;
    ctx.save(); ctx.translate(prx, pry); ctx.scale(scale, scale);
    drawWidget({ id: gallery.pick, size: gallery.size }, { x: 0, y: 0, width: pwid, height: phei }, false);
    ctx.restore();
    if (res.hint) text(res.hint, rx + rw / 2, area.y + area.height - 4, 10.5, '#ffb35c', 600, 'center');
  }

  // ---- mouse: hold a widget (iPhone) → edit mode; drag to move ----
  const onHome = () => currentView === 'home' && mode === 'expanded';
  canvas.addEventListener('pointerdown', e => {
    swallowClick = false;
    if (!onHome() || gallery || !homeGeo) return;
    if (homeEdit && getWidgets().some(w => inside(e.clientX, e.clientY, hit['hmMinus_' + w.id]) || inside(e.clientX, e.clientY, hit['hmSize_' + w.id]))) return;
    if (Object.keys(hit).some(k => /^(homePlay|hmPrev|hmNext|focusQuick)$/.test(k) && inside(e.clientX, e.clientY, hit[k]))) return;
    const w = getWidgets().find(x => inside(e.clientX, e.clientY, hit['hmW_' + x.id]));
    if (!w) return;
    const r = homeGeo.g.rect(w.c, w.r);
    drag = { id: w.id, x0: e.clientX, y0: e.clientY, px: e.clientX, py: e.clientY, dx: e.clientX - r.x, dy: e.clientY - r.y, moved: false };
    if (!homeEdit) { clearTimeout(longPress); longPress = setTimeout(() => { if (drag && !drag.moved) { window.__lumadockHomeEdit(true); drag = { ...drag }; swallowClick = true; } }, 500); }
    try { canvas.setPointerCapture(e.pointerId); } catch {}
  });
  canvas.addEventListener('pointermove', e => {
    if (!drag) return;
    drag.px = e.clientX; drag.py = e.clientY;
    if (Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) > 6) { if (homeEdit) drag.moved = true; else { clearTimeout(longPress); drag = null; } }
  });
  canvas.addEventListener('pointerup', () => {
    clearTimeout(longPress);
    if (!drag) return;
    const d = drag; drag = null;
    if (!d.moved) return;
    swallowClick = true;
    if (d.plan) { saveWidgets(d.plan.placed); sound('click'); }
  });
  canvas.addEventListener('click', e => {
    if (!onHome()) return;
    const at = b => inside(e.clientX, e.clientY, b), stop = () => { e.preventDefault(); e.stopImmediatePropagation(); };
    if (swallowClick) { swallowClick = false; stop(); return; }
    if (e.clientY < 36) return; // the header has its own buttons
    if (gallery) {
      stop();
      if (at(hit.hmGalClose)) { setGallery(null); sound('click'); return; }
      for (let i = 0; i < PRESETS.length; i++) if (at(hit['hmPreset_' + i])) { saveWidgets(presetLayout(PRESETS[i]).placed); setGallery(null); window.__lumadockKick?.(0.04); sound('click'); return; }
      for (const id of Object.keys(APPS)) if (at(hit['hmGalApp_' + id])) { gallery.pick = id; gallery.size = getWidgets().find(w => w.id === id)?.size || gallery.size; sound('click'); return; }
      for (const s of Object.keys(SIZES)) if (at(hit['hmGalSize_' + s])) { gallery.size = s; sound('click'); return; }
      if (at(hit.hmGalAdd)) { const res = galleryResult(); if (res.ok) { saveWidgets(res.plan.placed); setGallery(null); window.__lumadockKick?.(0.03); sound('click'); } else window.__lumadockFlash?.(res.hint || res.label, 1200); }
      return;
    }
    for (const k of Object.keys(hit)) if (k.startsWith('hmAdd_') && at(hit[k])) { stop(); const [, c, r] = k.split('_'); openGallery(+c, +r); return; }
    if (!homeEdit) return;
    stop(); // in edit mode a tap never opens apps
    for (const w of getWidgets()) {
      if (at(hit['hmMinus_' + w.id])) { saveWidgets(getWidgets().filter(x => x.id !== w.id)); sound('click'); return; }
      if (at(hit['hmSize_' + w.id])) {
        const order = ['S', 'W', 'L'], list = getWidgets();
        for (let k = 1; k < 3; k++) {
          const size = order[(order.indexOf(w.size) + k) % 3], plan = arrange(list.map(x => x.id === w.id ? { ...x, size, c: Math.min(x.c, COLS - SIZES[size][0]), r: Math.min(x.r, ROWS - SIZES[size][1]) } : x), w.id);
          if (plan.ok) { saveWidgets(plan.placed); window.__lumadockFlash?.(sizeName(size), 700); sound('click'); return; }
        }
        window.__lumadockFlash?.(t('home.noRoomToGrow'), 1200); return;
      }
    }
  }, true);

  // Quick buttons on the home widgets (play/pause music, start focus) — before the card's own click.
  canvas.addEventListener('click', event => {
    if (currentView !== 'home' || mode !== 'expanded') return;
    const stop = () => { event.preventDefault(); event.stopImmediatePropagation(); };
    if (inside(event.clientX, event.clientY, hit.homePlay)) {
      stop(); const next = spotifyState.is_playing ? 'pause' : 'play';
      spotifyState.is_playing = next === 'play'; spotifySyncAt = performance.now();
      api.spotifyControl?.(next).catch(() => {}); setTimeout(() => refreshSpotify(), 400); sound('click');
    } else if (inside(event.clientX, event.clientY, hit.hmPrev) || inside(event.clientX, event.clientY, hit.hmNext)) {
      stop(); api.spotifyControl?.(inside(event.clientX, event.clientY, hit.hmNext) ? 'next' : 'previous').catch(() => {}); setTimeout(() => refreshSpotify(), 500); sound('click');
    } else if (inside(event.clientX, event.clientY, hit.focusQuick)) { stop(); window.__lumadockFocus?.toggle(); }
  }, true);

  // ---- Apps: spacious 3-column vector Robo tiles with smooth wheel scroll so every full name & sub-tools read clearly ----
  const TILE_TINT = { music: '#1ed760', terminal: '#c6e994', timer: '#ffb35c', tray: '#8ab4ff', gear: '#b9c2b4' };
  let appsScroll = 0, appsMaxScroll = 0;
  canvas.addEventListener('wheel', e => {
    if (currentView === 'apps' && mode === 'expanded' && appsMaxScroll > 0) {
      appsScroll = Math.max(0, Math.min(appsMaxScroll, appsScroll + e.deltaY * 0.6));
      e.preventDefault();
    }
  }, { passive: false });

  function tile(x, y, w, h, iconName, name, status, key, tint) {
    const over = card(x, y, w, h, key, tint);
    const sz = Math.min(36, Math.max(28, h - 16));
    const iy = y + (h - sz) / 2;
    appIcon(x + 11, iy, sz, iconName, tint, { x, y, width: w, height: h });
    const tx = x + sz + 20;
    text(name, tx, y + h / 2 - 3, 12.5, '#fff', 700, 'left', Math.max(60, w - (sz + 34)));
    text(status, tx, y + h / 2 + 14, 10, '#8f998d', 500, 'left', Math.max(60, w - (sz + 30)));
    if (over) text('›', x + w - 13, y + h / 2 + 5, 16, 'rgba(255,255,255,.55)', 400, 'center');
  }
  drawApps = function (area) {
    const PAGE = window.__lumadockPage, focus = window.__lumadockFocus, p = top();
    PAGE.title(area, t('home.allApps'), t('appsDir.subtitle'));
    const tray = window.__lumadockTrayCount?.() || 0;
    const st = window.__lumadockStats?.();
    const wx = window.__lumadockWeather?.(), tel = window.__lumadockTelemetry?.(), mkt = window.__lumadockMarket?.()?.items?.[0], git = window.__lumadockGit?.(), ports = window.__lumadockPorts?.() || [];
    const spd = b => b >= 1048576 ? `${(b / 1048576).toFixed(1)}M` : b >= 1024 ? `${Math.round(b / 1024)}K` : `${b || 0}B`;
    const gh = window.__lumadockGitHubData?.();
    const tiles = [
      ['music', 'Spotify / Medya', spotifyState.track ? short(spotifyState.track.name, 22) : (spotifyConnected ? t('home.noMusic') : t('status.notConnected')), 'spotifyApp', window.__lumadockAlbumColour || TILE_TINT.music],
      ['terminal', t('appsDir.aiName'), p ? p.name + ' · ' + (p.detail || stateLabel(p.state)) : 'Claude, Codex, Antigravity', 'monitor_claudecode', p ? colourOf(p.state) : TILE_TINT.terminal],
      ['timer', t('appsDir.focusName'), focus?.active() ? `${focus.label()}` : t('appsDir.focusShort'), 'focusApp', TILE_TINT.timer],
      ['tray', t('appsDir.trayName'), tray ? tn('monitor.files', tray) : t('appsDir.trayShort'), 'trayApp', TILE_TINT.tray],
      ['copy', t('appsDir.clipsName'), t('appsDir.clipsShort'), 'clipsApp', '#5ad1c4'],
      ['note', t('appsDir.noteName'), t('appsDir.noteShort'), 'noteApp', '#ffd166'],
      ['mixer', t('appsDir.mixerName'), window.__lumadockContextState?.()?.ducked ? t('studio.duckShort') : t('studio.mixerShort'), 'mixerApp', '#7fd8ff'],
      ['pin', t('appsDir.studioName'), t('appsDir.studioShort'), 'studioApp', '#ff9a9e'],
      ['shield', t('appsDir.relayName'), t('appsDir.relayShort'), 'relayApp', '#ffd166'],
      ['net', t('appsDir.sysNetName'), st && tel ? `${st.cpuPct}% CPU · ${st.memPct}% RAM · D ${spd(tel.rxBps)}` : 'System & Net', 'netApp', '#5ef2b6'],
      ['github', t('appsDir.githubName'), gh?.ok ? `${gh.currentStreak || 0}d streak · ${(gh.prs || []).length} PR` : (git ? `${git.branch}` : 'Streak, PR, Git'), 'githubApp', '#c6e994'],
      ['ports', t('appsDir.portsName'), ports.length ? `${ports.length} ports` : t('appsDir.portsShort'), 'portsApp', '#ff9d6c'],
      ['translate', t('appsDir.translateName'), t('appsDir.translateShort'), 'translateApp', '#7fb2ff'],
      ['devtools', t('appsDir.devtoolsName'), t('appsDir.devtoolsShort'), 'devtoolsApp', '#b98cff'],
      ['vault', t('appsDir.vaultName'), t('appsDir.vaultShort'), 'vaultApp', '#38f8b2'],
      ['weather', t('appsDir.weatherName'), wx ? `${wx.temp}° ${wx.place}` : t('weatherPage.noCityShort'), 'weatherApp', '#ffd470'],
      ['market', t('appsDir.marketName'), mkt ? `${mkt.pair} ${mkt.symbol}${mkt.price}` : 'FX & Crypto', 'marketApp', '#a8ff78'],
      ['command', t('appsDir.commandName'), 'Ctrl+Alt+Space', 'commandApp', '#c6e994'],
      ['picker', t('appsDir.pickerName'), lastPickedColour || t('home.pickScreenColor'), 'pickerApp', lastPickedColour || '#ff85b3'],
      ['gear', t('home.appsLabels.settings'), t('home.colorsSoundMore'), 'settingsApp', TILE_TINT.gear]
    ];
    // apps you removed in LumaDock Settings -> Apps are not here (Settings itself always is)
    const off = window.__lumadockAppsOff?.() || new Set(), shown = tiles.filter(tileItem => !off.has(APP_OF_KEY[tileItem[3]]));
    for (const tileItem of tiles) if (!shown.includes(tileItem)) delete hit[tileItem[3]];
    const cols = 3;
    const x = area.x + PAGE.contentX, gap = 10, w = Math.floor((area.width - PAGE.contentX * 2 - gap * (cols - 1)) / cols);
    const rows = Math.max(2, Math.ceil((shown.length + 1) / cols));
    const h = 52;
    const bodyTop = area.y + PAGE.bodyY;
    const viewH = Math.max(100, area.y + area.height - bodyTop - 6);
    const totalH = rows * h + (rows - 1) * gap;
    appsMaxScroll = Math.max(0, totalH - viewH);
    appsScroll = Math.max(0, Math.min(appsMaxScroll, appsScroll));

    ctx.save();
    ctx.beginPath();
    ctx.rect(x - 4, bodyTop - 2, area.width - PAGE.contentX * 2 + 8, viewH + 4);
    ctx.clip();

    shown.forEach(([icon, name, status, key, tint], i) => {
      const ty = bodyTop + Math.floor(i / cols) * (h + gap) - appsScroll;
      if (ty + h < bodyTop - 4 || ty > bodyTop + viewH + 4) { delete hit[key]; return; }
      tile(x + (i % cols) * (w + gap), ty, w, h, icon, name, status, key, tint);
      const hb = hit[key];
      if (hb) {
        const clippedTop = Math.max(bodyTop, hb.y);
        const clippedBottom = Math.min(bodyTop + viewH, hb.y + hb.height);
        if (clippedBottom > clippedTop) hit[key] = { ...hb, y: clippedTop, height: clippedBottom - clippedTop };
        else delete hit[key];
      }
    });

    // Tip card at end
    const tipIdx = shown.length;
    const tx = x + (tipIdx % cols) * (w + gap), ty = bodyTop + Math.floor(tipIdx / cols) * (h + gap) - appsScroll;
    if (ty + h >= bodyTop - 4 && ty <= bodyTop + viewH + 4) {
      ctx.save(); ctx.setLineDash([4, 4]); ctx.beginPath(); ctx.roundRect(tx + 0.5, ty + 0.5, w - 1, h - 1, 15.5); ctx.strokeStyle = 'rgba(255,255,255,.1)'; ctx.stroke(); ctx.restore();
      text(t('home.tip'), tx + 14, ty + 16, 9, '#c6e994', 700);
      text('Ctrl+Alt+Space / S / P', tx + 14, ty + 32, 11.5, '#fff', 700, 'left', w - 28);
      text(t('home.openAnywhere'), tx + 14, ty + 45, 9.5, '#8f998d', 500, 'left', w - 28);
    }
    ctx.restore();

    if (appsMaxScroll > 2) {
      const sbX = area.x + area.width - PAGE.contentX + 6;
      const thumbH = Math.max(24, Math.round((viewH / totalH) * viewH));
      const thumbY = bodyTop + Math.round((appsScroll / appsMaxScroll) * (viewH - thumbH));
      ctx.save();
      ctx.beginPath(); ctx.roundRect(sbX, bodyTop, 3, viewH, 2); ctx.fillStyle = 'rgba(255,255,255,.07)'; ctx.fill();
      ctx.beginPath(); ctx.roundRect(sbX, thumbY, 3, thumbH, 2); ctx.fillStyle = 'rgba(198,233,148,.45)'; ctx.fill();
      ctx.restore();
    }
    delete hit.todayApp; delete hit.assistantApp; delete hit.projectApp;
  };
  // ---- Your shortcuts (the + button): you choose which apps are here (max 4). The same apps are on the home card. ----
  const APPS = {
    spotify: { icon: 'music', label: 'Spotify', key: 'spotifyApp', tint: () => window.__lumadockAlbumColour || '#1ed760' },
    claude: { icon: 'terminal', label: 'AI', key: 'monitor_claudecode', tint: () => '#c6e994' },
    focus: { icon: 'timer', get label() { return t('focus.title'); }, key: 'focusApp', tint: () => '#ffb35c' },
    tray: { icon: 'tray', get label() { return t('home.appsLabels.tray'); }, key: 'trayApp', tint: () => '#7ab8ff' },
    clips: { icon: 'copy', get label() { return t('home.appsLabels.clips'); }, key: 'clipsApp', tint: () => '#5ad1c4' },
    note: { icon: 'note', get label() { return t('home.appsLabels.note'); }, key: 'noteApp', tint: () => '#ffd166' },
    net: { icon: 'net', get label() { return t('home.appsLabels.net'); }, key: 'netApp', tint: () => '#5ef2b6' },
    github: { icon: 'github', get label() { return t('appsDir.githubName'); }, key: 'githubApp', tint: () => '#c6e994' },
    ports: { icon: 'ports', get label() { return t('appsDir.portsName'); }, key: 'portsApp', tint: () => '#ff9d6c' },
    translate: { icon: 'translate', get label() { return t('appsDir.translateName'); }, key: 'translateApp', tint: () => '#7fb2ff' },
    devtools: { icon: 'devtools', get label() { return t('appsDir.devtoolsName'); }, key: 'devtoolsApp', tint: () => '#b98cff' },
    vault: { icon: 'vault', get label() { return t('appsDir.vaultName'); }, key: 'vaultApp', tint: () => '#38f8b2' },
    weather: { icon: 'weather', get label() { return t('home.appsLabels.weather'); }, key: 'weatherApp', tint: () => '#ffd470' },
    market: { icon: 'market', get label() { return t('home.appsLabels.market'); }, key: 'marketApp', tint: () => '#a8ff78' },
    command: { icon: 'command', get label() { return t('home.appsLabels.command'); }, key: 'commandApp', tint: () => '#c6e994' },
    mixer: { icon: 'mixer', get label() { return t('home.appsLabels.mixer'); }, key: 'mixerApp', tint: () => '#7fd8ff' },
    studio: { icon: 'pin', get label() { return t('home.appsLabels.studio'); }, key: 'studioApp', tint: () => '#ff9a9e' },
    relay: { icon: 'shield', get label() { return t('home.appsLabels.relay'); }, key: 'relayApp', tint: () => '#ffd166' },
    picker: { icon: 'picker', get label() { return t('home.appsLabels.picker'); }, key: 'pickerApp', tint: () => lastPickedColour || '#ff85b3' },
    settings: { icon: 'gear', get label() { return t('home.appsLabels.settings'); }, key: 'settingsApp', tint: () => '#b98cff' },
    clock: { icon: 'clock', get label() { return t('home.appsLabels.clock'); }, key: 'clockApp', tint: () => '#8ab4ff' }
  };
  const APP_ALIAS = { cpu: 'net', dev: 'github' };
  const APP_OF_KEY = Object.fromEntries(Object.entries(APPS).map(([id, a]) => [a.key, id]));
  const MAX_SHORTCUTS = 4, DEFAULT_SHORTCUTS = ['spotify', 'focus', 'tray', 'settings'];
  const installed = id => !(window.__lumadockAppsOff?.() || new Set()).has(APP_ALIAS[id] || id);
  const shortcuts = () => { try { const v = JSON.parse(localStorage.getItem('lumadock:shortcuts')); if (Array.isArray(v) && v.length) return [...new Set(v.map(id => APP_ALIAS[id] || id))].filter(id => APPS[id] && installed(id)).slice(0, MAX_SHORTCUTS); } catch {} return DEFAULT_SHORTCUTS.filter(installed); };
  const saveShortcuts = list => { try { localStorage.setItem('lumadock:shortcuts', JSON.stringify(list)); } catch {} };
  window.__lumadockShortcuts = shortcuts;
  let editShortcuts = false;
  function appStatus(id) {
    const focus = window.__lumadockFocus, p = top(), tray = window.__lumadockTrayCount?.() || 0, st = window.__lumadockStats?.();
    if (id === 'spotify') return spotifyState.track ? short(spotifyState.track.name, 20) : t('home.appsLabels.music');
    if (id === 'claude') return p ? p.detail || stateLabel(p.state) : t('status.idle');
    if (id === 'focus') return focus?.active() ? focus.label() : t('focus.minutesUnit', { n: focus?.minutes?.() || 25 });
    if (id === 'tray') return tray ? tn('monitor.files', tray) : t('home.empty');
    if (id === 'clips') return t('home.recentClips');
    if (id === 'note') return t('home.writeNote');
    if (id === 'net') { const tel = window.__lumadockTelemetry?.(); return st && tel ? `CPU ${st.cpuPct}% · Disk ${tel.diskPct}%` : 'System & Net'; }
    if (id === 'github') { const gh = window.__lumadockGitHubData?.(); return gh?.ok ? `${gh.currentStreak || 0}d · ${(gh.prs || []).length} PR` : 'GitHub & Git'; }
    if (id === 'ports') { const pts = window.__lumadockPorts?.() || []; return pts.length ? `${pts.length} ports` : t('appsDir.portsShort'); }
    if (id === 'translate') return t('appsDir.translateShort');
    if (id === 'devtools') return t('appsDir.devtoolsShort');
    if (id === 'vault') return t('appsDir.vaultShort');
    if (id === 'weather') { const wx = window.__lumadockWeather?.(); return wx ? `${wx.temp}° ${wx.place}` : t('weatherPage.noCityShort'); }
    if (id === 'market') { const mkt = window.__lumadockMarket?.()?.items?.[0]; return mkt ? `${mkt.pair} ${mkt.symbol}${mkt.price}` : 'FX & Crypto'; }
    if (id === 'command') return 'Ctrl+Alt+Space';
    if (id === 'mixer') return t('studio.mixerShort');
    if (id === 'studio') return 'Snip & Pin';
    if (id === 'relay') return 'AI & Build';
    if (id === 'picker') return lastPickedColour || t('home.pickColor');
    if (id === 'clock') return new Date().toLocaleTimeString(loc(), { hour: '2-digit', minute: '2-digit' });
    return t('home.colorsAndSound');
  }
  function drawShortcuts(area) {
    const PAGE = window.__lumadockPage, list = shortcuts();
    PAGE.title(area, t('home.shortcuts'), editShortcuts ? t('home.shortcutsEditSub', { max: MAX_SHORTCUTS }) : t('home.shortcutsSub'));
    // edit / done button (top right)
    const bw = 104, bx = area.x + area.width - PAGE.contentX - bw, by = area.y + 10, overB = inside(pointer.x, pointer.y, { x: bx, y: by, width: bw, height: 32 });
    ctx.save(); ctx.beginPath(); ctx.roundRect(bx, by, bw, 32, 16); ctx.fillStyle = editShortcuts ? (overB ? '#d9f7b3' : '#c6e994') : (overB ? '#24272a' : '#1a1c1e'); ctx.fill(); ctx.restore();
    text(editShortcuts ? t('header.doneBtn') : t('common.edit'), bx + bw / 2, by + 21, 12, editShortcuts ? '#10180c' : '#e8ece6', 700, 'center');
    hit.scEdit = { x: bx, y: by, width: bw, height: 32 };
    const x = area.x + PAGE.contentX, w = area.width - PAGE.contentX * 2, y = area.y + PAGE.bodyY;
    if (!editShortcuts) {
      const gap = 10, tw = Math.floor((w - gap * (MAX_SHORTCUTS - 1)) / MAX_SHORTCUTS), th = 92;
      list.forEach((id, i) => { const a = APPS[id]; tile(x + i * (tw + gap), y, tw, th, a.icon, a.label, appStatus(id), a.key, a.tint()); });
      for (let i = list.length; i < MAX_SHORTCUTS; i++) { // empty spot
        const tx = x + i * (tw + gap); ctx.save(); ctx.setLineDash([4, 4]); ctx.beginPath(); ctx.roundRect(tx + 0.5, y + 0.5, tw - 1, th - 1, 15.5); ctx.strokeStyle = 'rgba(255,255,255,.12)'; ctx.stroke(); ctx.restore();
        text(t('home.emptySpot'), tx + tw / 2, y + th / 2 + 4, 11.5, '#6f7a6b', 600, 'center');
      }
      text(t('home.shortcutsKeyTip'), x, y + th + 28, 11, '#6f7a6b', 500);
      return;
    }
    // edit mode: every app as a toggle; chosen ones are lit and numbered
    const cols = 4, gap = 10, cw = Math.floor((w - gap * (cols - 1)) / cols), ch = 52;
    Object.entries(APPS).filter(([id]) => installed(id)).forEach(([id, a], i) => {
      const cx = x + (i % cols) * (cw + gap), cy = y + Math.floor(i / cols) * (ch + gap), on = list.indexOf(id), bounds = { x: cx, y: cy, width: cw, height: ch }, over = inside(pointer.x, pointer.y, bounds);
      ctx.save(); ctx.beginPath(); ctx.roundRect(cx, cy, cw, ch, 14); ctx.fillStyle = on >= 0 ? 'rgba(198,233,148,.12)' : over ? '#1d2021' : '#141617'; ctx.fill();
      ctx.strokeStyle = on >= 0 ? 'rgba(198,233,148,.55)' : 'rgba(255,255,255,.07)'; ctx.lineWidth = 1.2; ctx.stroke(); ctx.restore();
      appIcon(cx + 10, cy + 13, 26, a.icon, a.tint(), bounds);
      text(a.label, cx + 46, cy + 31, 12, '#eef2ec', 600, 'left', cw - 82);
      // check badge
      ctx.save(); ctx.beginPath(); ctx.arc(cx + cw - 18, cy + ch / 2, 9, 0, Math.PI * 2);
      if (on >= 0) { ctx.fillStyle = '#c6e994'; ctx.fill(); ctx.restore(); text(String(on + 1), cx + cw - 18, cy + ch / 2 + 4, 10.5, '#10180c', 800, 'center'); }
      else { ctx.strokeStyle = 'rgba(255,255,255,.25)'; ctx.lineWidth = 1.5; ctx.stroke(); ctx.restore(); }
      hit['scToggle_' + id] = bounds;
    });
    text(list.length >= MAX_SHORTCUTS ? t('home.shortcutsFull', { max: MAX_SHORTCUTS }) : t('home.shortcutsPicked', { count: list.length, max: MAX_SHORTCUTS }), x, y + 2 * (ch + gap) + 18, 11, '#7f8a7a', 600);
  }
  canvas.addEventListener('click', event => {
    if (currentView !== 'shortcuts' || mode !== 'expanded') return;
    const stop = () => { event.preventDefault(); event.stopImmediatePropagation(); };
    if (inside(event.clientX, event.clientY, hit.scEdit)) { stop(); editShortcuts = !editShortcuts; sound('click'); return; }
    if (!editShortcuts) return;
    for (const id of Object.keys(APPS)) {
      if (!inside(event.clientX, event.clientY, hit['scToggle_' + id])) continue;
      stop(); let list = shortcuts();
      if (list.includes(id)) list = list.filter(x => x !== id);
      else if (list.length < MAX_SHORTCUTS) list.push(id);
      else { window.__lumadockFlash?.(t('home.maxFourHint'), 1200); return; }
      saveShortcuts(list); sound('click'); return;
    }
  }, true);

  // ---- Usage ring: fills with how much of your 5-hour Claude limit you used ----
  const usage = () => providers().find(p => p.provider === 'claudecode')?.usage || {};
  const ringColour = used => used >= 85 ? '#ff3b3b' : used >= 60 ? '#ff9a1f' : '#22e05a';
  function drawUsageRing(x, y, r) {
    const w = usage().fiveHour; if (!w) return;
    const used = w.used / 100, start = -Math.PI / 2;
    ctx.save(); ctx.lineWidth = 4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.strokeStyle = 'rgba(255,255,255,.08)'; ctx.stroke();
    if (used > 0) {
      ctx.beginPath(); ctx.arc(x, y, r, start, start + Math.PI * 2 * Math.min(1, used));
      ctx.strokeStyle = ringColour(w.used); ctx.shadowColor = ctx.strokeStyle; ctx.shadowBlur = 8; ctx.stroke();
    }
    ctx.restore();
    text(w.used + '%', x - 10, y + r + 16, 10, '#d9e2d3', 600);
  }
  canvas.addEventListener('click', event => {
    // A tap on Robo himself is for Robo (he hops, gets angry, gets dizzy), not for the card he stands on.
    if (mode === 'expanded' && inside(event.clientX, event.clientY, hit.ghost)) return;
    if (mode === 'expanded' && !['home', 'apps', 'shortcuts'].includes(currentView)) return;
    if (mode === 'expanded' && inside(event.clientX, event.clientY, hit.pickerApp)) {
      event.preventDefault(); event.stopImmediatePropagation(); sound('click');
      const runPicker = api.eyedropperStart ? api.eyedropperStart('picker') : api.buddyPickColor?.();
      runPicker?.then(res => {
        if (res?.ok && res.hex) {
          lastPickedColour = res.hex;
          window.dispatchEvent(new CustomEvent('lumadock:badge', { detail: 'picker_pro' }));
          window.__lumadockFlash?.(t('home.copiedColor', { hex: res.hex }), 2500);
          window.__lumadockChime?.('pop');
        }
      }).catch(() => {});
      return;
    }
    if (mode === 'expanded' && inside(event.clientX, event.clientY, hit.cpuApp)) {
      event.preventDefault(); event.stopImmediatePropagation(); sound('click');
      setView('net');
      return;
    }
    if (mode === 'expanded' && hit.wxJoin?.url && inside(event.clientX, event.clientY, hit.wxJoin)) {
      event.preventDefault(); event.stopImmediatePropagation(); sound('click');
      api.openExternalUrl?.(hit.wxJoin.url);
      return;
    }
    for (const [k, v] of [
      ['weatherApp', 'weather'], ['netApp', 'net'], ['marketApp', 'market'],
      ['githubApp', 'github'], ['portsApp', 'ports'], ['devApp', 'ports'],
      ['translateApp', 'translate'], ['devtoolsApp', 'devtools'], ['vaultApp', 'vault'],
      ['commandApp', 'command'], ['mixerApp', 'mixer'], ['studioApp', 'studio'], ['relayApp', 'relay']
    ]) {
      if (mode === 'expanded' && inside(event.clientX, event.clientY, hit[k])) {
        event.preventDefault(); event.stopImmediatePropagation(); sound('click');
        setView(v);
        return;
      }
    }
    // one of the little bots on the AI card: open that chat
    for (const [key, box] of Object.entries(hit)) {
      if (key.startsWith('aichip_') && inside(event.clientX, event.clientY, box)) { event.preventDefault(); event.stopImmediatePropagation(); open(box.provider, true); return; }
    }
    for (const provider of Object.keys(names)) {
      if (inside(event.clientX, event.clientY, hit['monitor_' + provider])) { event.preventDefault(); event.stopImmediatePropagation(); open(provider); return; }
    }
    // Answer from the compact island (Allow / Deny / View).
    if (mode === 'compact') {
      const p = top(), stop = () => { event.preventDefault(); event.stopImmediatePropagation(); };
      if (p && inside(event.clientX, event.clientY, hit.cAllow)) { stop(); hooks('aiMonitorHooksDecide', p.sessionId, 'allow'); sound('click'); return; }
      if (p && inside(event.clientX, event.clientY, hit.cDeny)) { stop(); hooks('aiMonitorHooksDecide', p.sessionId, 'deny'); sound('click'); return; }
      if (p && inside(event.clientX, event.clientY, hit.cOpen)) { stop(); open(p.provider); return; }
    }
    // Click the small or medium island while the eyes show a colour: open that status.
    if (active() && mode !== 'expanded' && inside(event.clientX, event.clientY, islandBounds)) {
      event.preventDefault(); event.stopImmediatePropagation();
      const p = top();
      // Claude is done or wants you: go straight to the Claude Code window (the page only if that fails).
      if (p?.kind === 'hooks' && p.canJump && ['done', 'error'].includes(p.state) && !p.ask && !p.plan && !p.permission) { // a question opens the page, so you can read it
        api.aiMonitorHooksJump(p.sessionId).then(result => {
          if (!result?.ok) return open(p.provider);
          if (p.state !== 'question') api.aiMonitorHooksSeen?.().then(update).catch(() => {});
          sound('click');
        }).catch(() => open(p.provider));
        return;
      }
      open(p?.provider);
    }
  }, true);
  window.addEventListener('keydown', event => {
    if (event.key === 'Escape' && ['monitor', 'assistant'].includes(currentView)) { event.preventDefault(); event.stopImmediatePropagation(); small(); }
  }, true);
  api.onAiMonitorState(update); api.onAiMonitorOpen(({ provider }) => open(provider));
  api.aiMonitorGet().then(update).catch(failure => { error = failure.message; render(); });
  function position() {
    const show = ['monitor', 'assistant'].includes(currentView) && mode === 'expanded' && visual.width > 600 && visual.height > 245;
    const display = show ? 'block' : 'none'; if (root.style.display !== display) root.style.display = display;
    if (show) {
      const p = current(), stage = Boolean(p?.kind === 'hooks' && p.connected && window.__lumadockPlaceOnStage);
      root.classList.toggle('cc-stage', stage);
      root.classList.toggle('cc-codex', stage && p.agent === 'codex'); // Codex: blue
      root.classList.toggle('cc-antigravity', stage && p.agent === 'antigravity'); // Antigravity: cyan
      if (stage) window.__lumadockPlaceOnStage(root, contentRect()); else window.__lumadockPage.place(root, contentRect());
    }
    requestAnimationFrame(position);
  }
  window.addEventListener('lumadock:prefs', () => { lastSignature = ''; render(); });
  window.__lumadockI18n?.onChange?.(() => { if (errorKey) error = t(errorKey); lastSignature = ''; render(); });
  window.__lumadockMonitor = Object.freeze({ open, small, state: () => state, refresh: () => { lastSignature = ''; update(state); } }); render(); requestAnimationFrame(position);
})();
