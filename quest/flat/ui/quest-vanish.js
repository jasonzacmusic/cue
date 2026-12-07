// Cue for Quest: the Vanish window's side of desktop Cue's main process (src/main/vanish.js),
// rebuilt small. vanish.js (desktop Cue's own toolbar, unchanged) calls window.vanish as it does
// on the Mac. Every tab here is private: the app opens them in GeckoView's private mode, so
// nothing is written to the headset, and closing the window (or its last tab) ends Vanish.
// Nothing about these tabs is kept in this page's storage either.
(() => {
  'use strict';
  const H = window.questHost;
  const BAR = 86; // tab strip + address bar, as in desktop Cue
  const START = new URL('vanish-start.html', location.href).href;
  const isStart = (u) => !u || String(u).startsWith(START);
  const ENGINE = 'https://www.google.com/search?q=';
  let settings = {};
  try { settings = (JSON.parse(localStorage.getItem('cue.quest.v1') || '{}').settings) || {}; } catch {}
  const tabs = []; let activeId = null; let nextId = 1;
  const byId = (id) => tabs.find((t) => t.id === id);
  const cbs = { state: [], focus: [], note: [], findOpen: [], findResult: [] };
  const fire = (k, v) => cbs[k].forEach((cb) => cb(v));

  function resolve(text) {
    const q = String(text || '').trim();
    if (/^[a-z][\w+.-]*:\/\//i.test(q)) return q;
    if (!/\s/.test(q) && /^[^/]+\.[a-z]{2,}(:\d+)?(\/.*)?$/i.test(q)) return 'https://' + q;
    return ENGINE + encodeURIComponent(q);
  }
  function icons(t) {
    try { const o = new URL(t.url).origin; return /^https?:/.test(t.url) ? [`${o}/favicon.ico`, `${o}/apple-touch-icon.png`] : []; } catch { return []; }
  }
  let queued = false;
  function push() {
    if (queued) return; queued = true;
    Promise.resolve().then(() => {
      queued = false;
      const a = byId(activeId);
      fire('state', {
        tabs: tabs.map((t) => ({ id: t.id, title: isStart(t.url) ? 'New tab' : (t.title || t.url), icons: icons(t), active: t.id === activeId, loading: !!t.loading, muted: !!t.muted })),
        url: a && !isStart(a.url) ? a.url : '', canBack: !!(a && a.canBack), canFwd: !!(a && a.canFwd),
      });
      H.post({ t: 'layout', panes: a ? [{ id: a.id, x: 0, y: BAR, w: window.innerWidth, h: Math.max(0, window.innerHeight - BAR) }] : [], dpr: window.devicePixelRatio || 1, overlay: false, active: activeId });
    });
  }
  window.addEventListener('resize', push);
  function add(url, background) {
    const t = { id: nextId++, url: url || START, title: '' };
    const a = byId(activeId);
    const at = a && settings.vanishNewTabPlace !== 'end' ? tabs.indexOf(a) + 1 : tabs.length;
    tabs.splice(at, 0, t);
    H.post({ t: 'tab', op: 'create', id: t.id, url: t.url, priv: true });
    if (!background || !a) activate(t.id);
    push();
    return t;
  }
  function activate(id) { if (byId(id)) { activeId = id; push(); } }
  function close(id) {
    const i = tabs.findIndex((t) => t.id === id); if (i < 0) return;
    tabs.splice(i, 1);
    H.post({ t: 'tab', op: 'close', id, last: tabs.length === 0 });
    if (!tabs.length) { H.post({ t: 'vanish', op: 'end' }); return; }
    if (activeId === id) activate((tabs[i] || tabs[i - 1]).id);
    push();
  }
  const cmd = (op, extra) => { if (activeId) H.post({ t: 'tab', op, id: activeId, ...extra }); };

  window.vanish = {
    send: (c, a = {}) => {
      switch (c) {
        case 'activate': activate(a.id); break;
        case 'close': close(a.id); break;
        case 'new': add(); fire('focus'); break;
        case 'back': cmd('back'); break;
        case 'forward': cmd('forward'); break;
        case 'reload': cmd('reload'); break;
        case 'navigate': { const t = byId(activeId); if (t) { t.url = resolve(a.text); cmd('load', { url: t.url }); push(); } break; }
        case 'move': {
          const t = byId(a.id); const to = Math.max(0, Math.min(tabs.length - 1, Number(a.to)));
          if (!t) break; tabs.splice(tabs.indexOf(t), 1); tabs.splice(to, 0, t); push(); break;
        }
        case 'find': cmd('find', { text: a.text, back: !!a.back }); break;
        case 'find-close': cmd('find', { stop: true }); fire('findResult', { closed: true }); break;
        default: break;
      }
    },
    onState: (cb) => { cbs.state.push(cb); push(); },
    onFocus: (cb) => cbs.focus.push(cb),
    onNote: (cb) => cbs.note.push(cb),
    onFindOpen: (cb) => cbs.findOpen.push(cb),
    onFindResult: (cb) => cbs.findResult.push(cb),
  };

  H.on((m) => {
    if (m.t === 'tab') {
      if (m.ev === 'spawned') {
        const t = { id: m.id, url: m.url || START, title: '' };
        const from = byId(m.opener);
        tabs.splice(from ? tabs.indexOf(from) + 1 : tabs.length, 0, t);
        if (settings.vanishNewTab !== 'stay') activate(t.id);
        push(); return;
      }
      const t = byId(m.id); if (!t) return;
      switch (m.ev) {
        case 'url': t.url = m.url || t.url; break;
        case 'title': t.title = m.title || ''; break;
        case 'loading': t.loading = !!m.on; break;
        case 'nav': t.canBack = !!m.back; t.canFwd = !!m.fwd; break;
        case 'close': close(t.id); return;
        case 'find': fire('findResult', { total: m.total, active: m.current }); return;
        case 'xr': fire('note', 'The immersive view is not private, so Vanish keeps this page here.'); return;
        default: return;
      }
      push();
    } else if (m.t === 'open') add(m.url, !!m.background);
    else if (m.t === 'toast') fire('note', m.text);
  });

  document.addEventListener('keydown', (e) => {
    if (!(e.ctrlKey || e.metaKey)) return;
    const k = e.key.toLowerCase();
    if (k === 't') { e.preventDefault(); add(); fire('focus'); }
    else if (k === 'w') { e.preventDefault(); if (activeId) close(activeId); }
    else if (k === 'l') { e.preventDefault(); fire('focus'); }
    else if (k === 'f') { e.preventDefault(); fire('findOpen'); }
  });

  H.ask({ t: 'hello', maxId: 0 }, 4000).then((v) => { if (!tabs.length) add(v && v.open); push(); });
})();
