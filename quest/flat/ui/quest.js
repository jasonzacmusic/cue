// Cue for Quest: desktop Cue's main process, the part the sidebar talks to, rebuilt small for the
// headset. ui.js (desktop Cue's own interface, unchanged) calls window.cue exactly as it does on
// the Mac; this answers it. Folders, Spaces, tabs, groups, split view and settings are kept here,
// in this page's own storage. Each tab's page is a GeckoView the app lays over this page where
// desktop Cue puts its page views (see CueWindow.java), and the app reports back on each one.
//
// What is not on the Quest (WhatsApp tools, OBS, the agent port, AI drive, passwords, Chrome
// import, the updater, bills, Boards, the live class) is left out, not faked: see
// quest/README.md for the list.
(() => {
  'use strict';
  const H = window.questHost;
  const STORE = 'cue.quest.v1';
  const START = new URL('start.html', location.href).href;
  const isStart = (u) => !u || String(u).startsWith(START);
  const GAP = 8; const TOOLBAR = 52; const SIDE_MIN = 64; const SIDE_MAX = 420; const SIDE_EDGE = 8;
  const SPLITS = { single: 1, cols2: 2, rows2: 2, cols3: 3, grid4: 4 };
  const SPACE_TINTS = ['rose', 'indigo', 'gold', 'green', 'blue', 'plum', 'teal', 'slate'];
  const FOLDER_COLORS = ['#2A64CC', '#C2410C', '#2E7D4F', '#8A6A1F', '#1F6F8B', '#B4235A', '#6B5BD2', '#5B6670'];
  const ENGINES = {
    google: 'https://www.google.com/search?q=',
    images: 'https://www.google.com/search?udm=2&q=',
    youtube: 'https://www.youtube.com/results?search_query=',
    pinterest: 'https://www.pinterest.com/search/pins/?q=',
    github: 'https://github.com/search?type=repositories&q=',
    claude: 'https://claude.ai/new?q=',
    chatgpt: 'https://chatgpt.com/?q=',
  };
  const PREFIX = { yt: 'youtube', i: 'images', img: 'images', p: 'pinterest', pin: 'pinterest', gh: 'github', c: 'claude', ai: 'claude', gpt: 'chatgpt' };
  const LOGOS = [
    ['studio.youtube.com', 'youtube-studio.png'], ['youtube.com', 'youtube.png'], ['instagram.com', 'instagram.png'],
    ['pinterest.com', 'pinterest.png'], ['mail.google.com', 'gmail.png'], ['claude.ai', 'claude.png'],
    ['chatgpt.com', 'chatgpt.png'], ['github.com', 'github.svg'],
  ];
  // Settings rooms and parts of rooms that only make sense on a Mac.
  const HIDE = ['room:notes', 'room:keys', 'room:pw', 'room:ext', 'room:live', 'room:ai', 'room:disk', 'room:setup',
    'share', 'otherBrowsers', 'passcode', 'agents', 'carry'];
  const DEFAULTS = {
    sideWidth: 248, sideHidden: false, aiWidth: 440, autoGroup: true, onePlayer: false, syncScroll: false, syncPlay: false,
    originalSound: false, defaultIdentity: 'personal', sleepMinutes: 15, archiveDays: 0, tempClear: 'quit', linksJustForNow: false,
    reuseHomepages: true, blockAds: true, warnDangerous: true, httpsFirst: true, hideRealIP: true, adsAllowed: [],
    newTabPlace: 'next', videoSwitch: 'both', vanishOnePlayer: false, vanishNewTab: 'go', vanishNewTabPlace: 'next',
    vanishPauseOnBlur: false, vanishHideFromCapture: true, vanishFullScreen: false, showDownloads: false, quietSites: [],
    muteSites: [], openOn: 'last', homeApp: '', alwaysPinned: [], everyday: [], spaceLogins: {}, quickKeys: [],
    kits: { teacher: false, music: false, creator: false, designer: false, video: false, business: false },
    obs: { host: '', port: 0, password: '' }, masterMuted: false,
  };

  // ------------------------------------------------------------ the saved world
  const blank = () => ({
    folders: [{ id: 'personal', name: 'Personal', color: '#2A64CC', picture: 'folder-personal.png', email: '' }],
    folder: 'personal', space: 'Home', spaces: [{ name: 'Home', tint: 'rose' }],
    split: { mode: 'single', ids: [] }, spaceSplit: {}, collapsed: {}, settings: {}, tabs: [], nextId: 1, activeId: null, history: {},
  });
  let D;
  try { D = { ...blank(), ...JSON.parse(localStorage.getItem(STORE) || '{}') }; } catch { D = blank(); }
  if (!Array.isArray(D.folders) || !D.folders.length) D.folders = blank().folders;
  D.settings = { ...DEFAULTS, ...D.settings, kits: { ...DEFAULTS.kits } };
  // Just for now tabs never outlive the app unless they were given hours.
  if (D.settings.tempClear === 'quit') D.tabs = D.tabs.filter((t) => !t.temp);
  else D.tabs = D.tabs.filter((t) => !t.temp || Date.now() - (t.tempAt || 0) < Number(D.settings.tempClear) * 3600e3);
  let saveTimer = null;
  const persist = () => { clearTimeout(saveTimer); saveTimer = setTimeout(() => { try { localStorage.setItem(STORE, JSON.stringify(D)); } catch {} }, 300); };
  const S = () => D.settings;

  // Each tab as the app knows it. Not saved: whether it is awake, loading, playing and so on.
  const live = new Map(); // id -> { loading, canBack, canFwd, playing, crashed, blocked, favicon }
  const info = (t) => { let x = live.get(t.id); if (!x) { x = { awake: false }; live.set(t.id, x); } return x; };
  const tabs = () => D.tabs;
  const byId = (id) => D.tabs.find((t) => t.id === id) || null;
  let activeId = D.activeId;
  let overlayUi = false; let menuOpen = false; let sideReveal = false;
  let masterMuted = !!S().masterMuted;
  let allowedHosts = new Set(S().adsAllowed || []);

  // ------------------------------------------------------------ small helpers
  const hostOf = (u) => { try { return new URL(u).hostname.toLowerCase(); } catch { return ''; } };
  const bare = (h) => String(h || '').replace(/^www\./, '');
  const within = (host, rule) => host === rule || host.endsWith('.' + rule);
  const folderById = (id) => D.folders.find((f) => f.id === id) || null;
  const isFolder = (id) => !!folderById(id);
  const openFolder = () => (isFolder(D.folder) ? D.folder : D.folders[0].id);
  const ctxOf = (id) => (id === 'personal' ? '' : `cue-${id}`);
  const spaceList = () => {
    const out = [];
    (D.spaces || []).forEach((x, i) => {
      const name = String((x && x.name) || x || '').trim().slice(0, 18);
      if (name && !out.some((o) => o.name === name)) out.push({ name, tint: SPACE_TINTS.includes(x && x.tint) ? x.tint : SPACE_TINTS[i % 8] });
    });
    return out.length ? out : [{ name: 'Home', tint: 'rose' }];
  };
  const spaces = () => spaceList().map((x) => x.name);
  if (!spaces().includes(D.space)) D.space = spaces()[0];
  const sideWidth = () => Math.max(SIDE_MIN, Math.min(SIDE_MAX, S().sideWidth || 248));
  const sideSpace = () => (S().sideHidden ? SIDE_EDGE : sideWidth());
  const toast = (text) => events.forEach((cb) => cb('toast', text));
  const event = (name, data) => events.forEach((cb) => cb(name, data));
  const G = window.QUEST_GROUPS || { list: [{ id: 'other', name: 'Tabs' }], rules: [] };
  function groupFor(url) {
    let u; try { u = new URL(url); } catch { return 'other'; }
    if (!/^https?:$/.test(u.protocol)) return 'other';
    const host = bare(u.hostname);
    for (const g of G.rules) {
      if (g.paths && g.paths.some(([h, p]) => within(host, h) && u.pathname.startsWith(p))) return g.id;
      if (g.hosts.some((h) => within(host, h))) return g.id;
    }
    return 'other';
  }
  const groupOf = (t) => t.groupOverride || (S().autoGroup ? groupFor(t.url) : 'other');
  const tidyTitle = (title) => {
    let t = String(title || '').replace(/^\s*\(\d+\+?\)\s*/, '').trim();
    const head = t.split(/\s+[|·•–—]\s+|\s+-\s+/)[0].trim();
    if (head.length >= 3) t = head;
    const colon = t.match(/^([^:]{2,28}):\s+\S/);
    return colon ? colon[1].trim() : t;
  };
  const tabName = (t) => t.name || (isStart(t.url) ? 'New tab' : tidyTitle(t.title) || bare(hostOf(t.url)) || 'New tab');
  const siteLogo = (t) => { const h = bare(hostOf(t.url)); const hit = h && LOGOS.find(([r]) => within(h, r)); return hit ? hit[1] : null; };
  function resolveInput(text, engine) {
    const q = String(text || '').trim();
    if (!q) return START;
    if (engine && ENGINES[engine]) return ENGINES[engine] + encodeURIComponent(q);
    const m = q.match(/^(\w+)\s+(.+)$/);
    if (m && PREFIX[m[1].toLowerCase()]) return ENGINES[PREFIX[m[1].toLowerCase()]] + encodeURIComponent(m[2]);
    if (/^[a-z][\w+.-]*:\/\//i.test(q) || /^(about|data|mailto):/i.test(q)) return q;
    if (/^localhost(:\d+)?(\/.*)?$/i.test(q) || /^\d{1,3}(\.\d{1,3}){3}(:\d+)?(\/.*)?$/.test(q)) return 'http://' + q;
    if (!/\s/.test(q) && /^[^/]+\.[a-z]{2,}(:\d+)?(\/.*)?$/i.test(q)) return 'https://' + q;
    return ENGINES.google + encodeURIComponent(q);
  }
  const secure = (url) => (S().httpsFirst !== false && /^http:\/\//i.test(url) && !/^http:\/\/(localhost|\d+\.\d+\.\d+\.\d+)/i.test(url) ? url.replace(/^http:/i, 'https:') : url);
  // Google opens as the folder's own address, as in desktop Cue.
  const GOOGLE_PER_ACCOUNT = /^(?:(?:mail|calendar|drive|docs|contacts|photos|keep)\.google\.com|(?:www|studio|music)\.youtube\.com)$/i;
  function googleForFolder(url, id) {
    const who = (folderById(id) || {}).email;
    if (!who || !/@/.test(who)) return url;
    try {
      const u = new URL(url);
      if (u.protocol !== 'https:' || !GOOGLE_PER_ACCOUNT.test(u.hostname) || u.searchParams.has('authuser')) return url;
      if (/^\/(mail|drive)\/u\/\d+(?:\/|$)/.test(u.pathname)) return url;
      u.searchParams.set('authuser', who);
      return u.toString();
    } catch { return url; }
  }

  // ------------------------------------------------------------ talking to the app
  function wake(t) {
    const x = info(t);
    if (x.awake) return;
    x.awake = true;
    H.post({ t: 'tab', op: 'create', id: t.id, url: isStart(t.url) ? START : t.url, ctx: ctxOf(t.identity), muted: !!t.muted || masterMuted });
  }
  function sleep(t) {
    const x = info(t);
    if (!x.awake || t.id === activeId) return;
    x.awake = false; x.loading = false; x.playing = false;
    H.post({ t: 'tab', op: 'sleep', id: t.id });
  }
  const tabCmd = (t, op, extra) => { if (t) { wake(t); H.post({ t: 'tab', op, id: t.id, ...extra }); } };

  // ------------------------------------------------------------ order, folders, Spaces
  function sidebarOrder() {
    const order = G.list.map((g) => g.id);
    return D.tabs.slice().sort((a, b) => (b.pinned - a.pinned) || (order.indexOf(groupOf(a)) - order.indexOf(groupOf(b))) || (a.order - b.order));
  }
  const spaceOrder = () => sidebarOrder().filter((t) => t.space === D.space);
  function makeTab({ url, identity, temp, after, pinned }) {
    const id = D.nextId++;
    if (D.nextId >= 1000000) D.nextId = 1;
    const t = { id, url: url || START, title: '', name: null, identity, space: D.space, pinned: !!pinned, order: Date.now(), lastActive: Date.now(), muted: false };
    const host = bare(hostOf(t.url));
    if ((S().muteSites || []).some((s) => within(host, s))) t.muted = true;
    if (temp && !pinned) { t.temp = true; t.tempAt = Date.now(); }
    const place = S().newTabPlace;
    if (after && place === 'next') { t.order = after.order + 0.001; t.pinned = false; }
    else if (place === 'start') t.order = Math.min(0, ...D.tabs.map((x) => x.order)) - 1;
    D.tabs.push(t);
    return t;
  }
  function matchingHomepage(url, who, temp) {
    if (S().reuseHomepages === false) return null;
    let u; try { u = new URL(url); } catch { return null; }
    if (!/^https?:$/.test(u.protocol) || (u.pathname !== '/' && u.pathname !== '') || u.search) return null;
    return D.tabs.find((t) => t.identity === who && !!t.temp === !!temp && hostOf(t.url) === u.hostname && (() => { try { const p = new URL(t.url).pathname; return p === '/' || p === ''; } catch { return false; } })()) || null;
  }
  function openTab({ url, identity, background, after, temp, pinned } = {}) {
    const who = isFolder(identity) ? identity : openFolder();
    const target = url ? secure(url) : START;
    const only = url && matchingHomepage(target, who, !!temp);
    if (only) { if (!background) activate(only.id); return only; }
    const t = makeTab({ url: target, identity: who, temp: temp ?? !!(after && after.temp), after, pinned });
    if (background) wake(t); else activate(t.id);
    push(); persist();
    return t;
  }
  function activate(id) {
    const t = byId(id); if (!t) return;
    if (t.space !== D.space) enterSpace(t.space);
    if (isFolder(t.identity)) D.folder = t.identity;
    activeId = id; D.activeId = id; t.lastActive = Date.now();
    wake(t);
    const sp = D.split;
    if (sp.mode !== 'single' && !sp.ids.includes(id)) sp.ids = [id];
    sp.ids.forEach((x) => { const o = byId(x); if (o) wake(o); });
    push(); persist();
  }
  function closeTab(id) {
    const i = D.tabs.findIndex((t) => t.id === id); if (i < 0) return;
    const t = D.tabs[i];
    D.tabs.splice(i, 1);
    if (info(t).awake) H.post({ t: 'tab', op: 'close', id });
    live.delete(id);
    D.split.ids = D.split.ids.filter((x) => x !== id); fitSplit(D.split);
    if (activeId === id) {
      activeId = null;
      const next = byId(D.split.ids[0]) || spaceOrder().filter((x) => x.identity === t.identity).sort((a, b) => b.lastActive - a.lastActive)[0];
      if (next) activate(next.id); else openTab({ identity: t.identity });
    }
    push(); persist();
  }
  function enterSpace(name) {
    if (!spaces().includes(name) || name === D.space) return;
    D.spaceSplit[D.space] = D.split;
    D.space = name;
    const saved = D.spaceSplit[name] || { mode: 'single', ids: [] };
    D.split = fitSplit({ mode: saved.mode, ids: (saved.ids || []).filter((x) => byId(x)), fr: saved.fr, fx: saved.fx, fy: saved.fy });
  }
  function switchSpace(name) {
    if (name === D.space || !spaces().includes(name)) return;
    enterSpace(name);
    const list = D.tabs.filter((t) => t.space === name).sort((a, b) => b.lastActive - a.lastActive);
    const first = list.find((t) => D.split.ids.includes(t.id)) || list[0];
    if (first) activate(first.id);
    else {
      const usual = S().spaceLogins[name];
      if (isFolder(usual)) D.folder = usual;
      openTab({});
    }
    push(); persist();
  }
  function setFolder(id) {
    if (!isFolder(id)) return;
    const leaving = byId(activeId);
    D.folder = id;
    const site = leaving ? hostOf(leaving.url) : '';
    const mine = spaceOrder().filter((t) => t.identity === id).sort((a, b) => b.lastActive - a.lastActive);
    const same = site && mine.find((t) => hostOf(t.url) === site);
    const go = same || mine[0];
    if (go) activate(go.id); else openTab({ identity: id });
    push(); persist();
  }
  function fitSplit(sp) {
    const n = sp.ids.length; const was = sp.mode;
    if (n <= 1) sp.mode = 'single';
    else if (n < SPLITS[sp.mode]) sp.mode = n === 3 ? 'cols3' : (sp.mode === 'rows2' ? 'rows2' : 'cols2');
    if (sp.mode !== was) { delete sp.fr; delete sp.fx; delete sp.fy; }
    return sp;
  }
  function setSplit(mode) {
    if (!SPLITS[mode]) return;
    const sp = D.split; if (sp.mode !== mode) { delete sp.fr; delete sp.fx; delete sp.fy; } sp.mode = mode;
    if (mode === 'single') sp.ids = [activeId];
    else {
      const ids = [activeId, ...sp.ids.filter((x) => x !== activeId && byId(x))];
      for (const t of spaceOrder()) { if (ids.length >= SPLITS[mode]) break; if (!ids.includes(t.id)) ids.push(t.id); }
      sp.ids = ids.slice(0, SPLITS[mode]);
      sp.ids.forEach((x) => wake(byId(x)));
    }
    push(); persist();
  }
  function addToSplit(id) {
    const sp = D.split;
    if (sp.mode === 'single') { sp.mode = 'cols2'; sp.ids = [activeId]; }
    if (sp.ids.includes(id)) sp.ids = sp.ids.filter((x) => x !== id);
    else {
      if (sp.ids.length >= SPLITS[sp.mode]) sp.mode = sp.ids.length + 1 >= 4 ? 'grid4' : sp.ids.length + 1 === 3 ? 'cols3' : 'cols2';
      sp.ids.push(id);
    }
    if (sp.ids.length <= 1) sp.mode = 'single';
    const t = byId(id); if (t) wake(t);
    push(); persist();
  }

  // ------------------------------------------------------------ where the pages go
  function contentRect() {
    const w = window.innerWidth; const h = window.innerHeight; const x = sideSpace();
    return { x, y: TOOLBAR, width: Math.max(0, w - x), height: Math.max(0, h - TOOLBAR) };
  }
  function splitRects(mode, r, sp = {}) {
    const g = GAP; const out = [];
    const cols = (n) => {
      const room = r.width - g * (n + 1); const fr = sp.fr && sp.fr.length === n ? sp.fr : Array(n).fill(1 / n); let x = r.x + g;
      for (let i = 0; i < n; i++) { const w = room * fr[i]; out.push({ x, y: r.y, width: w, height: r.height - g }); x += w + g; }
    };
    if (mode === 'cols2') cols(2);
    else if (mode === 'cols3') cols(3);
    else if (mode === 'rows2') {
      const room = r.height - g * 2; const fr = sp.fr && sp.fr.length === 2 ? sp.fr : [0.5, 0.5]; let y = r.y;
      for (let i = 0; i < 2; i++) { const h = room * fr[i]; out.push({ x: r.x + g, y, width: r.width - g * 2, height: h }); y += h + g; }
    } else if (mode === 'grid4') {
      const rx = r.width - g * 3; const ry = r.height - g * 2; const fx = sp.fx || 0.5; const fy = sp.fy || 0.5;
      const xs = [r.x + g, r.x + g * 2 + rx * fx]; const ws = [rx * fx, rx * (1 - fx)];
      const ys = [r.y, r.y + g + ry * fy]; const hs = [ry * fy, ry * (1 - fy)];
      for (let i = 0; i < 4; i++) out.push({ x: xs[i % 2], y: ys[Math.floor(i / 2)], width: ws[i % 2], height: hs[Math.floor(i / 2)] });
    } else out.push({ ...r });
    return out.map((b) => ({ x: Math.round(b.x), y: Math.round(b.y), width: Math.max(0, Math.round(b.width)), height: Math.max(0, Math.round(b.height)) }));
  }
  function splitGutters(rects, mode) {
    const out = [];
    if (mode === 'cols2' || mode === 'cols3') rects.slice(0, -1).forEach((b, i) => out.push({ i, axis: 'x', x: b.x + b.width, y: b.y, width: GAP, height: b.height }));
    else if (mode === 'rows2') out.push({ i: 0, axis: 'y', x: rects[0].x, y: rects[0].y + rects[0].height, width: rects[0].width, height: GAP });
    else if (mode === 'grid4') {
      out.push({ i: 0, axis: 'x', x: rects[0].x + rects[0].width, y: rects[0].y, width: GAP, height: rects[2].y + rects[2].height - rects[0].y });
      out.push({ i: 0, axis: 'y', x: rects[0].x, y: rects[0].y + rects[0].height, width: rects[1].x + rects[1].width - rects[0].x, height: GAP });
    }
    return out;
  }
  function resizeSplit({ i, axis, pos }) {
    const sp = D.split; const r = contentRect(); const n = SPLITS[sp.mode];
    const clamp = (v) => Math.max(0.14, Math.min(0.86, v));
    if (sp.mode === 'grid4') { if (axis === 'x') sp.fx = clamp((pos - r.x) / r.width); else sp.fy = clamp((pos - r.y) / r.height); }
    else if (sp.mode !== 'single') {
      const size = axis === 'x' ? r.width : r.height; const from = axis === 'x' ? r.x : r.y;
      const fr = sp.fr && sp.fr.length === n ? [...sp.fr] : Array(n).fill(1 / n);
      const before = fr.slice(0, i).reduce((a, b) => a + b, 0); const pair = fr[i] + fr[i + 1];
      const left = Math.max(0.14, Math.min(pair - 0.14, (pos - from) / size - before));
      fr[i] = left; fr[i + 1] = pair - left; sp.fr = fr;
    }
    push(); persist();
  }
  let panes = []; let gutters = [];
  function layout() {
    const sp = D.split;
    let ids = sp.mode !== 'single' && sp.ids.includes(activeId) ? sp.ids.filter((x) => byId(x)) : [activeId];
    ids = ids.filter((x) => byId(x));
    const rects = splitRects(ids.length > 1 ? sp.mode : 'single', contentRect(), sp);
    gutters = ids.length > 1 ? splitGutters(rects, sp.mode) : [];
    panes = ids.map((id, k) => ({ id, rect: rects[k] })).filter((p) => p.rect);
  }
  let lastLayout = '';
  let shots = null;
  const overlayOn = () => overlayUi || menuOpen || sideReveal;
  async function sendLayout(force) {
    const on = overlayOn();
    // While Cue's own menus and sheets are up, the pages sit behind this page as still pictures.
    if (on && !shots) {
      shots = document.createElement('div'); shots.id = 'questshots';
      document.body.append(shots);
      const got = await H.ask({ t: 'capture', ids: panes.map((p) => p.id) }, 500);
      if (shots) {
        for (const p of panes) {
          const src = got && got[String(p.id)];
          const img = document.createElement(src ? 'img' : 'div');
          if (src) img.src = src;
          Object.assign(img.style, { left: `${p.rect.x}px`, top: `${p.rect.y}px`, width: `${p.rect.width}px`, height: `${p.rect.height}px` });
          shots.append(img);
        }
      }
    }
    const msg = { t: 'layout', panes: panes.map((p) => ({ id: p.id, x: p.rect.x, y: p.rect.y, w: p.rect.width, h: p.rect.height })), dpr: window.devicePixelRatio || 1, overlay: overlayOn(), active: activeId };
    const key = JSON.stringify(msg);
    if (key !== lastLayout || force) { lastLayout = key; H.post(msg); }
    if (!overlayOn() && shots) { const s = shots; shots = null; setTimeout(() => s.remove(), 120); }
  }
  window.addEventListener('resize', () => push());

  // ------------------------------------------------------------ the state ui.js draws
  const states = []; const events = [];
  let pushQueued = false;
  function push() {
    if (pushQueued) return;
    pushQueued = true;
    Promise.resolve().then(() => { pushQueued = false; layout(); const s = state(); states.forEach((cb) => cb(s)); sendLayout(); });
  }
  function folderFaces(here) {
    const ids = D.folders.map((f) => f.id);
    const identities = { vanish: { name: 'Vanish', color: '#8A939C' } };
    const finfo = {};
    for (const f of D.folders) {
      identities[f.id] = { name: f.name, color: f.color || '#5B6670', picture: f.picture || '', locked: false, ...(f.id === here ? { about: f.about || '' } : {}) };
      const mine = D.tabs.filter((t) => t.identity === f.id);
      finfo[f.id] = { tabs: mine.length, here: mine.filter((t) => t.space === D.space).length, unread: 0 };
    }
    return { ids, identities, info: finfo };
  }
  function state() {
    const here = openFolder();
    const faces = folderFaces(here);
    const s = S();
    const f = folderById(here) || {};
    const mine = sidebarOrder().filter((t) => t.identity === here);
    return {
      tabs: mine.map((t) => {
        const x = info(t);
        return {
          id: t.id, url: isStart(t.url) ? '' : t.url, title: t.title || tabName(t), name: t.name || null, favicon: x.favicon || null, identity: t.identity,
          pinned: !!t.pinned, siteName: tabName(t), siteLogo: siteLogo(t), group: groupOf(t), volume: t.muted ? 0 : 1, muted: !!t.muted,
          private: false, obsScene: '', agent: false, aiAllowed: false, aiOk: false, aiSite: null, aiHanded: false,
          playing: !!x.playing, audible: !!x.playing && !t.muted && !masterMuted, loading: !!x.loading, sleeping: !x.awake, host: 'main', mini: false,
          canBack: !!x.canBack, canFwd: !!x.canFwd, crashed: !!x.crashed, space: t.space, badge: 0, lastActive: t.lastActive,
          temp: !!t.temp, tempAt: t.tempAt || 0, aiBusy: false, blocked: x.blocked || 0,
          adsOk: !!(t.url && [...allowedHosts].some((h) => within(bare(hostOf(t.url)), h))),
        };
      }),
      space: D.space, spaces: spaces(), spaceList: spaceList(), spaceTints: SPACE_TINTS, kits: {},
      preset: null, peek: null, ai: null, strip: false, recording: null, alertCount: 0, billCount: 0, canCarryFromChrome: false,
      activeId, programId: null, live: false, cue: [], cueNext: null, stageIds: [], groups: G.list.slice().sort((a, b) => {
        const order = Array.isArray(f.groupOrder) ? f.groupOrder : [];
        const rank = (id) => (order.includes(id) ? order.indexOf(id) : order.length);
        return rank(a.id) - rank(b.id);
      }),
      identities: faces.identities, labels: { [here]: f.email || '' },
      folder: here, folderLocked: false, folders: faces.ids, pickFolders: faces.ids, folderInfo: faces.info,
      aiPaused: false, aiCount: 0, whose: { [here]: {} },
      split: D.split, panes, gutters, sideReveal, sideWidth: sideWidth(), aiWidth: 440,
      settings: { ...s, identityLabels: undefined, quickKeys: [], masterMuted },
      recordHistory: !f.historyOff, collapsed: D.collapsed, obs: { connected: false }, downloads: [],
      agent: { port: 0, on: false, listening: false, last: null, sites: [] }, update: null, vanishKeys: [],
    };
  }

  // ------------------------------------------------------------ menus (the Mac's native ones)
  let menuEl = null;
  function closeMenu() {
    if (!menuEl) return;
    menuEl.remove(); menuEl = null; menuOpen = false; push();
  }
  function showMenu(items, at) {
    closeMenu();
    const box = document.createElement('div');
    box.className = 'qmenu'; box.setAttribute('role', 'menu');
    const veil = document.createElement('div'); veil.className = 'qveil';
    veil.onclick = closeMenu; veil.oncontextmenu = (e) => { e.preventDefault(); closeMenu(); };
    for (const it of items) {
      if (it === '-') { box.append(Object.assign(document.createElement('hr'), {})); continue; }
      const b = document.createElement('button');
      b.type = 'button'; b.textContent = (it.checked ? '✓ ' : '') + it.label; b.disabled = it.enabled === false;
      b.setAttribute('role', 'menuitem');
      b.onclick = () => { closeMenu(); it.click(); };
      box.append(b);
    }
    const wrap = document.createElement('div'); wrap.className = 'qmenuwrap';
    wrap.append(veil, box);
    document.body.append(wrap);
    menuEl = wrap; menuOpen = true;
    const pt = at || lastPointer;
    const r = box.getBoundingClientRect();
    box.style.left = `${Math.max(6, Math.min(pt.x, window.innerWidth - r.width - 6))}px`;
    box.style.top = `${Math.max(6, Math.min(pt.y, window.innerHeight - r.height - 6))}px`;
    push();
  }
  let lastPointer = { x: 80, y: 80 };
  document.addEventListener('pointerdown', (e) => { lastPointer = { x: e.clientX, y: e.clientY }; }, true);
  document.addEventListener('contextmenu', (e) => { lastPointer = { x: e.clientX, y: e.clientY }; }, true);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && menuEl) { e.stopPropagation(); closeMenu(); } }, true);

  function tabMenu(t) {
    if (!t) return;
    const others = D.folders.filter((f) => f.id !== t.identity);
    const items = [
      { label: t.pinned ? 'Unpin' : 'Pin', click: () => { t.pinned = !t.pinned; if (t.pinned) { delete t.temp; delete t.tempAt; } push(); persist(); } },
      t.temp ? { label: 'Keep this tab', click: () => { delete t.temp; delete t.tempAt; push(); persist(); } }
        : { label: 'Just for now', click: () => { if (!t.pinned) { t.temp = true; t.tempAt = Date.now(); push(); persist(); } } },
      { label: t.muted ? 'Unmute' : 'Mute', click: () => setMuted(t, !t.muted) },
      { label: 'Duplicate', click: () => openTab({ url: t.url, identity: t.identity, after: t }) },
      { label: 'Add to split view', click: () => addToSplit(t.id) },
      { label: 'Open in the immersive view (VR)', enabled: /^https?:/.test(t.url), click: () => immersive(t) },
      '-',
      ...others.map((f) => ({ label: `Move to ${f.name}`, click: () => moveToFolder(t, f.id) })),
      ...others.map((f) => ({ label: `Open a copy in ${f.name}`, click: () => openTab({ url: t.url, identity: f.id }) })),
      ...(spaces().length > 1 ? ['-', ...spaces().map((n) => ({ label: `Space: ${n}`, checked: t.space === n, click: () => moveToSpace(t, n) }))] : []),
      '-',
      { label: 'Close', click: () => closeTab(t.id) },
    ];
    showMenu(items);
  }
  function moveToSpace(t, n) {
    t.space = n;
    D.split.ids = D.split.ids.filter((x) => x !== t.id); fitSplit(D.split);
    if (t.id === activeId) { const o = spaceOrder().filter((x) => x.id !== t.id)[0]; if (o) activate(o.id); else openTab({}); }
    push(); persist();
  }
  // A folder is its own cookie jar, so the page is opened again there (same address and place).
  function moveToFolder(t, to) {
    if (!isFolder(to) || to === t.identity) return;
    const wasActive = t.id === activeId;
    if (info(t).awake) { H.post({ t: 'tab', op: 'close', id: t.id }); info(t).awake = false; }
    t.identity = to;
    if (wasActive) { D.folder = to; activate(t.id); } else wake(t);
    toast(`Moved to ${folderById(to).name}.`);
    push(); persist();
  }
  function setMuted(t, on) { t.muted = !!on; tabCmd(t, 'mute', { on: t.muted || masterMuted }); push(); persist(); }
  function immersive(t) {
    if (!t || !/^https?:/.test(t.url)) { toast('Open a web page first.'); return; }
    toast('Opening the immersive view…');
    H.post({ t: 'vr', url: t.url });
  }
  function folderMenu(id) {
    showMenu([{ label: 'Folders and accounts…', click: () => event('open-settings', 'folders') }]);
  }
  function accountMenu() {
    const cur = openFolder();
    const a = byId(activeId);
    const url = a && /^https?:\/\//i.test(a.url || '') ? a.url : '';
    const items = D.folders.map((f) => ({ label: f.id === cur ? `${f.name} (current)` : `Switch to ${f.name}`, checked: f.id === cur, click: () => setFolder(f.id) }));
    const others = D.folders.filter((f) => f.id !== cur);
    if (url && others.length) { items.push('-'); for (const f of others) items.push({ label: `Open this page in ${f.name}`, click: () => openTab({ url, identity: f.id }) }); }
    items.push('-', { label: 'Accounts…', click: () => event('open-settings', 'folders') });
    showMenu(items);
  }

  // ------------------------------------------------------------ folders and Spaces from Settings
  function folderCommand(cmd, a) {
    const f = folderById(a.id);
    switch (cmd) {
      case 'folder.add': {
        const name = String(a.name || '').trim().slice(0, 40);
        if (!name) return { error: 'A folder needs a name.' };
        if (D.folders.length >= 12) return { error: 'Twelve folders is the most Cue keeps on the Quest.' };
        const used = new Set(D.folders.map((x) => x.color));
        const nf = { id: `f${Date.now().toString(36)}`, name, color: FOLDER_COLORS.find((c) => !used.has(c)) || FOLDER_COLORS[D.folders.length % 8], picture: '', email: '' };
        D.folders.push(nf);
        persist();
        if (a.open !== false) setFolder(nf.id);
        push();
        return { ok: true, folder: nf };
      }
      case 'folder.rename': {
        const name = String(a.name || '').trim().slice(0, 40);
        if (!f) return { error: 'That folder is no longer available.' };
        if (!name) return { error: 'A folder needs a name.' };
        f.name = name; push(); persist(); return { ok: true };
      }
      case 'folder.color': if (f && /^#[0-9a-f]{6}$/i.test(a.color)) { f.color = a.color; push(); persist(); } return { ok: true };
      case 'folder.email': if (f) { f.email = String(a.email || '').trim(); push(); persist(); } return { ok: true };
      case 'folder.reorder': {
        if (!f) return null;
        const list = D.folders.filter((x) => x !== f);
        const at = a.beforeId ? list.findIndex((x) => x.id === a.beforeId) : list.length;
        list.splice(at < 0 ? list.length : at, 0, f);
        D.folders = list; push(); persist(); return { ok: true };
      }
      case 'folder.open-url': if (isFolder(a.to) && /^https?:\/\//i.test(a.url || '')) { D.folder = a.to; openTab({ url: a.url, identity: a.to }); } return { ok: true };
      case 'folder.remove': {
        if (!f) return { error: 'That folder is no longer available.' };
        if (D.folders.length <= 1) return { error: 'The last folder stays.' };
        for (const t of D.tabs.filter((x) => x.identity === f.id)) { if (info(t).awake) H.post({ t: 'tab', op: 'close', id: t.id }); live.delete(t.id); }
        D.tabs = D.tabs.filter((x) => x.identity !== f.id);
        D.folders = D.folders.filter((x) => x !== f);
        delete D.history[f.id];
        if (f.id !== 'personal') H.post({ t: 'clear', ctx: ctxOf(f.id) });
        if (D.folder === f.id) setFolder(D.folders[0].id);
        push(); persist();
        return { ok: true };
      }
      case 'folder.lock-now': case 'folder.share': case 'folder.agents': case 'folder.touchid':
        return { error: 'Not on the Quest yet.' };
      default: return null;
    }
  }
  function spaceCommand(cmd, a = {}) {
    const list = spaceList();
    const at = (n) => list.findIndex((x) => x.name === n);
    const save = (next) => { D.spaces = next; push(); persist(); };
    const clean = (v) => String(v || '').replace(/\s+/g, ' ').trim().slice(0, 18);
    switch (cmd) {
      case 'space.rename': {
        const i = at(a.from); const to = clean(a.name);
        if (i < 0) return { error: 'That Space is not there any more.' };
        if (!to) return { error: 'A Space needs a name.' };
        if (to === a.from) return { ok: true, said: '' };
        if (at(to) >= 0) return { error: `You already have a Space called ${to}.` };
        list[i] = { ...list[i], name: to };
        for (const t of D.tabs) if (t.space === a.from) t.space = to;
        for (const box of [D.spaceSplit, S().spaceLogins, D.collapsed]) if (box && a.from in box) { box[to] = box[a.from]; delete box[a.from]; }
        if (D.space === a.from) D.space = to;
        save(list);
        return { ok: true, said: `That Space is called ${to} now.` };
      }
      case 'space.tint': { const i = at(a.name); if (i < 0 || !SPACE_TINTS.includes(a.tint)) return { error: 'That colour is not one of the swatches.' }; list[i] = { ...list[i], tint: a.tint }; save(list); return { ok: true, said: '' }; }
      case 'space.move': {
        const i = at(a.name); const j = i + (Number(a.dir) < 0 ? -1 : 1);
        if (i < 0 || j < 0 || j >= list.length) return { ok: true, said: '' };
        [list[i], list[j]] = [list[j], list[i]]; save(list);
        return { ok: true, said: `${a.name} is number ${j + 1} now.` };
      }
      case 'space.add': {
        if (list.length >= 9) return { error: 'Nine Spaces is the most Cue keeps.' };
        const to = clean(a.name) || `Space ${list.length + 1}`;
        if (at(to) >= 0) return { error: `You already have a Space called ${to}.` };
        const used = new Set(list.map((x) => x.tint));
        list.push({ name: to, tint: SPACE_TINTS.find((x) => !used.has(x)) || SPACE_TINTS[list.length % 8] }); save(list);
        return { ok: true, said: `${to} is ready. Click it in the sidebar to work there.` };
      }
      case 'space.remove': {
        const i = at(a.name);
        if (i < 0) return { error: 'That Space is not there any more.' };
        if (list.length <= 1) return { error: 'The last Space stays.' };
        list.splice(i, 1);
        const home = list[0].name; let moved = 0;
        for (const t of D.tabs) if (t.space === a.name) { t.space = home; moved++; }
        delete D.spaceSplit[a.name]; delete D.collapsed[a.name]; delete S().spaceLogins[a.name];
        if (D.space === a.name) D.space = home;
        save(list);
        return { ok: true, said: moved ? `${a.name} is gone. Its ${moved} tab${moved === 1 ? '' : 's'} moved to ${home}.` : `${a.name} is gone.` };
      }
      default: return { error: 'Unknown Space command.' };
    }
  }
  function setSetting(key, value) {
    const s = S();
    if (key.startsWith('kit.') || key.startsWith('obs.') || key.startsWith('quick.') || key.startsWith('agentSites.') || key.startsWith('label.')) return;
    if (key.startsWith('spaceLogin.')) { if (isFolder(value)) s.spaceLogins[key.slice(11)] = value; }
    else if (key === 'muteSites' || key === 'quietSites') s[key] = String(value || '').split(/[\n,]/).map((x) => x.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/.*$/, '')).filter(Boolean);
    else if (key === 'tempClear') s.tempClear = [1, 4, 12, 24].includes(Number(value)) ? Number(value) : 'quit';
    else if (key === 'archiveDays') s.archiveDays = Math.max(0, Math.round(Number(value) || 0));
    else if (key === 'sleepMinutes') s.sleepMinutes = Math.max(1, Math.round(Number(value) || 15));
    else s[key] = value;
    if (key === 'blockAds' || key === 'warnDangerous') H.post({ t: 'shield', op: 'switches', ads: s.blockAds !== false, danger: s.warnDangerous !== false });
    push(); persist();
  }

  // ------------------------------------------------------------ ui.js -> here
  function command(cmd, a = {}) {
    let t = a.id ? byId(a.id) : byId(activeId);
    if (cmd.startsWith('folder.')) { const r = folderCommand(cmd, a); if (r && r.error) toast(r.error); return r; }
    switch (cmd) {
      case 'navigate': {
        const typed = resolveInput(a.text, a.engine);
        const url = secure(typed);
        const cur = byId(activeId);
        if (a.newTab || !cur) { openTab({ url: googleForFolder(url, a.identity || openFolder()), identity: a.identity }); break; }
        const go = googleForFolder(url, cur.identity);
        if (isStart(cur.url) && !cur.pinned) {
          const existing = matchingHomepage(go, cur.identity, !!cur.temp);
          if (existing && existing !== cur) { activate(existing.id); closeTab(cur.id); break; }
        }
        cur.url = go; tabCmd(cur, 'load', { url: go });
        push(); persist();
        break;
      }
      case 'activate': activate(a.id); break;
      case 'app-open': openTab({ url: a.url }); break;
      case 'close': if (a.id) closeTab(a.id); break;
      case 'new-tab':
        if (a.identity === 'vanish') { H.post({ t: 'vanish', op: 'open', url: a.url && !isStart(a.url) ? a.url : undefined }); break; }
        openTab({ identity: a.identity, url: a.url, after: t && t.space === D.space ? t : undefined, temp: !!a.temp });
        event('focus-omnibox');
        break;
      case 'back': tabCmd(t, 'back'); break;
      case 'forward': tabCmd(t, 'forward'); break;
      case 'reload': tabCmd(t, 'reload'); break;
      case 'stop': tabCmd(t, 'stop'); break;
      case 'mute': if (t) setMuted(t, !t.muted); break;
      case 'volume': if (t) setMuted(t, Number(a.value) === 0); break;
      case 'media': tabCmd(t, 'media', { cmd: a.cmd || 'toggle' }); break;
      case 'rename': if (t) { t.name = String(a.name || '').trim().slice(0, 60) || null; push(); persist(); } break;
      case 'tab-menu': tabMenu(t); break;
      case 'reorder': {
        if (!t) break;
        if (a.group && a.group !== groupOf(t)) t.groupOverride = a.group;
        const b = a.beforeId && byId(a.beforeId);
        if (b) {
          const list = sidebarOrder().filter((x) => groupOf(x) === groupOf(b) && x !== t);
          const i = list.indexOf(b); const prev = list[i - 1];
          t.order = prev ? (prev.order + b.order) / 2 : b.order - 1;
          if (b.pinned !== t.pinned) t.pinned = b.pinned;
          if (t.pinned) { delete t.temp; delete t.tempAt; }
        } else t.order = Date.now();
        push(); persist(); break;
      }
      case 'move-tab': {
        if (!t || !a.dir) break;
        const list = sidebarOrder().filter((x) => groupOf(x) === groupOf(t) && x.pinned === t.pinned);
        const j = list.indexOf(t) + (a.dir < 0 ? -1 : 1);
        if (j < 0 || j >= list.length) break;
        const o = t.order; t.order = list[j].order; list[j].order = o;
        push(); persist(); break;
      }
      case 'pin': if (t) { t.pinned = a.on === undefined ? !t.pinned : !!a.on; t.order = Date.now(); if (t.pinned) { delete t.temp; delete t.tempAt; } push(); persist(); } break;
      case 'tab-temp': if (t) { const on = a.on === undefined ? !t.temp : !!a.on; if (on && !t.pinned) { t.temp = true; t.tempAt = Date.now(); } else { delete t.temp; delete t.tempAt; } push(); persist(); } break;
      case 'temp-clear': for (const x of D.tabs.filter((y) => y.temp && y.identity === openFolder())) closeTab(x.id); break;
      case 'split': setSplit(a.mode); break;
      case 'split-add': addToSplit(a.id); break;
      case 'split-size': resizeSplit(a); break;
      case 'split-even': delete D.split.fr; delete D.split.fx; delete D.split.fy; push(); persist(); break;
      case 'overlay': overlayUi = !!a.on; push(); break;
      case 'side-width': S().sideWidth = a.w; push(); persist(); break;
      case 'side-hide': S().sideHidden = !S().sideHidden; sideReveal = false; push(); persist(); break;
      case 'side-reveal': if (S().sideHidden || !a.on) { sideReveal = !!a.on && !!S().sideHidden; push(); } break;
      case 'history-record': { const f = folderById(openFolder()); if (f) { f.historyOff = !a.on; push(); persist(); } break; }
      case 'master-mute':
        masterMuted = !masterMuted; S().masterMuted = masterMuted;
        H.post({ t: 'mastermute', on: masterMuted });
        push(); persist(); break;
      case 'collapse': D.collapsed[a.group] = !D.collapsed[a.group]; push(); persist(); break;
      case 'group-order': {
        const f = folderById(openFolder());
        if (!f || a.folder !== f.id) break;
        const order = state().groups.map((g) => g.id);
        if (!order.includes(a.group) || !order.includes(a.target) || a.group === a.target) break;
        order.splice(order.indexOf(a.group), 1);
        order.splice(order.indexOf(a.target) + (a.after ? 1 : 0), 0, a.group);
        f.groupOrder = order; push(); persist(); break;
      }
      case 'setting': setSetting(a.key, a.value); break;
      case 'find':
        if (!t) break;
        if (a.stop || !a.text) tabCmd(t, 'find', { stop: true });
        else tabCmd(t, 'find', { text: a.text, back: a.forward === false });
        break;
      case 'ads-here': {
        if (!t) break;
        const host = bare(hostOf(t.url)); if (!host) break;
        const allow = !allowedHosts.has(host);
        if (allow) allowedHosts.add(host); else allowedHosts.delete(host);
        S().adsAllowed = [...allowedHosts];
        H.post({ t: 'shield', host, allowed: allow });
        toast(allow ? `Ads are allowed on ${host}. Reloading.` : `Ads are blocked on ${host} again. Reloading.`);
        tabCmd(t, 'reload');
        push(); persist(); break;
      }
      case 'space': switchSpace(a.name); break;
      case 'space-rename': case 'space-add': case 'space-remove': { const r = spaceCommand(cmd.replace('-', '.'), a); if (r.error || r.said) toast(r.error || r.said); break; }
      case 'folder': setFolder(a.name); break;
      case 'folder-menu': folderMenu(a.id); break;
      case 'omni-account-menu': accountMenu(); break;
      case 'move-folder': if (t) moveToFolder(t, a.to); break;
      case 'signin.google': if (isFolder(a.identity)) { D.folder = a.identity; openTab({ url: 'https://accounts.google.com/AddSession', identity: a.identity }); } break;
      case 'tidy-dupes': toast(tidyDupes()); break;
      case 'quest-vr': immersive(byId(activeId)); break;
      case 'activity-open': case 'practice-hover': case 'strip-height': case 'follow-track': break;
      default:
        if (['tool', 'ai', 'live', 'take', 'music', 'mini', 'popout', 'strip', 'copy-picture-menu', 'open-page', 'make-default', 'ai-door', 'agent-copy', 'update-check'].includes(cmd)) toast('That part of Cue is on the Mac only.');
        break;
    }
    return null;
  }
  function tidyDupes() {
    const seen = new Map(); let n = 0;
    for (const t of sidebarOrder()) {
      if (t.pinned || t.space !== D.space || D.split.ids.includes(t.id) || t.id === activeId) continue;
      let u; try { u = new URL(t.url); } catch { continue; }
      if (u.pathname !== '/' || u.search) continue;
      const k = `${t.identity}|${u.host}`;
      if (seen.has(k)) { closeTab(t.id); n++; } else seen.set(k, t);
    }
    return n ? `Closed ${n} duplicate${n === 1 ? '' : 's'}.` : 'Nothing to tidy: you already have one of each.';
  }
  async function invoke(cmd, a = {}) {
    if (cmd.startsWith('space.')) return spaceCommand(cmd, a);
    if (cmd.startsWith('folder.')) return folderCommand(cmd, a);
    switch (cmd) {
      case 'suggest': {
        const q = String(a.q || '').toLowerCase();
        const seen = new Set(); const hits = [];
        for (const h of (D.history[openFolder()] || []).slice().reverse()) {
          if (hits.length >= 6) break;
          if (seen.has(h.url) || !(`${h.title} ${h.url}`.toLowerCase().includes(q))) continue;
          seen.add(h.url); hits.push({ url: h.url, title: h.title });
        }
        return { bookmarks: [], history: hits, boards: [], apps: [], repos: [] };
      }
      case 'folders': return {
        rows: D.folders.map((f) => ({ id: f.id, name: f.name, color: f.color, email: f.email || '', agents: false, locked: false, open: f.id === openFolder(), hasLock: false, canTouchId: false, touchId: false, shared: [] })),
        lockMinutes: 0,
      };
      case 'shield.status': return { on: S().blockAds !== false, allowed: [...allowedHosts], said: S().blockAds === false ? 'The shield is off. Nothing is being blocked.' : `On. The same EasyList and EasyPrivacy rules as Cue on the Mac, built into this app.${allowedHosts.size ? ` Ads allowed by hand on ${[...allowedHosts].join(', ')}.` : ''}`, noRefresh: true };
      case 'shield.refresh': return { ok: true };
      case 'tidy-dupes': return { said: tidyDupes() };
      case 'presets': return { list: [], active: null };
      default: return null;
    }
  }

  // ------------------------------------------------------------ the app -> here
  function recordHistory(t) {
    const f = folderById(t.identity);
    if (!f || f.historyOff || t.temp || !/^https?:/.test(t.url)) return;
    const list = D.history[f.id] || (D.history[f.id] = []);
    const last = list[list.length - 1];
    if (last && last.url === t.url) { last.title = t.title || last.title; return; }
    list.push({ url: t.url, title: t.title || '', at: Date.now() });
    if (list.length > 400) list.splice(0, list.length - 400);
  }
  H.on((m) => {
    if (m.t === 'tab') {
      if (m.ev === 'spawned') {
        // A page opened a window (a link with target=_blank, window.open): a new tab beside it.
        const from = byId(m.opener);
        const t = { id: m.id, url: m.url || START, title: '', name: null, identity: from ? from.identity : openFolder(), space: from ? from.space : D.space, pinned: false, order: from ? from.order + 0.001 : Date.now(), lastActive: Date.now(), muted: false };
        if (from && from.temp) { t.temp = true; t.tempAt = Date.now(); }
        D.tabs.push(t);
        info(t).awake = true;
        activate(t.id);
        return;
      }
      const t = byId(m.id); if (!t) return;
      const x = info(t);
      switch (m.ev) {
        case 'url': if (m.url && !m.url.startsWith('about:blank')) { t.url = m.url; x.favicon = null; recordHistory(t); persist(); } break;
        case 'title': t.title = m.title || ''; recordHistory(t); persist(); break;
        case 'loading': x.loading = !!m.on; if (m.on) x.crashed = false; break;
        case 'nav': x.canBack = !!m.back; x.canFwd = !!m.fwd; break;
        case 'media':
          x.playing = !!m.playing;
          if (m.playing && S().onePlayer) for (const o of D.tabs) if (o !== t && info(o).playing) tabCmd(o, 'media', { cmd: 'pause' });
          break;
        case 'close': closeTab(t.id); return;
        case 'crash': x.crashed = true; break;
        case 'find': event('find-result', { total: m.total, active: m.current }); return;
        case 'xr': immersive(t); return;
        case 'fullscreen': x.fullscreen = !!m.on; break;
        default: return;
      }
      push();
    } else if (m.t === 'open') {
      if (m.vanish) { H.post({ t: 'vanish', op: 'open', url: m.url }); return; }
      const from = m.from && byId(m.from);
      openTab({ url: m.url, identity: from ? from.identity : undefined, after: from || undefined, background: !!m.background, temp: !from && !!S().linksJustForNow });
    } else if (m.t === 'toast') toast(m.text);
    else if (m.t === 'key' && m.key === 'Escape') {
      if (menuEl) closeMenu();
      else document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    } else if (m.t === 'blocked') {
      for (const b of m.list || []) {
        if (b.private) continue;
        for (const t of D.tabs) if (t.url === b.page) { info(t).blocked = b.n; event('blocked', { id: t.id, n: b.n }); }
      }
    }
  });

  // Unused tabs give their memory back, as on the Mac. Anything playing, or on show, stays awake.
  setInterval(() => {
    const mins = Number(S().sleepMinutes) || 15;
    const shown = new Set(panes.map((p) => p.id));
    for (const t of D.tabs) if (info(t).awake && !shown.has(t.id) && !info(t).playing && Date.now() - t.lastActive > mins * 60e3) { sleep(t); push(); }
  }, 60e3);

  // Keys the Mac's menu gives, for a keyboard paired with the headset.
  document.addEventListener('keydown', (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
    const k = e.key.toLowerCase();
    if (k === 't') { e.preventDefault(); command('new-tab', e.shiftKey ? { identity: 'vanish' } : {}); }
    else if (k === 'w') { e.preventDefault(); if (activeId) closeTab(activeId); }
    else if (k === 'l') { e.preventDefault(); event('focus-omnibox'); }
    else if (k === 'f') { e.preventDefault(); event('focus-find'); }
    else if (k === 'r') { e.preventDefault(); command('reload'); }
  });

  // ------------------------------------------------------------ window.cue, as the Mac's preload gives it
  window.cue = {
    send: (cmd, args) => { try { command(cmd, args || {}); } catch (e) { console.error('Cue:', cmd, e); } },
    invoke: (cmd, args) => invoke(cmd, args || {}),
    onState: (cb) => { states.push(cb); push(); },
    onEvent: (cb) => events.push(cb),
    platform: 'android',
    hide: HIDE,
  };

  // Start: the app learns which tab ids are taken, then the tab in front wakes up.
  H.ask({ t: 'hello', maxId: Math.max(0, ...D.tabs.map((t) => t.id)) }, 4000).then((v) => {
    if (v && Array.isArray(v.allowed)) { allowedHosts = new Set(v.allowed); S().adsAllowed = v.allowed; }
    H.post({ t: 'shield', op: 'switches', ads: S().blockAds !== false, danger: S().warnDangerous !== false });
    if (masterMuted) H.post({ t: 'mastermute', on: true });
    const a = byId(activeId) && byId(activeId).space === D.space ? byId(activeId) : spaceOrder().filter((t) => t.identity === openFolder())[0];
    if (v && v.open) openTab({ url: v.open, temp: !!S().linksJustForNow });
    else if (a) activate(a.id); else openTab({});
    // The quiet button that hands the page in front to the immersive view.
    const vr = document.createElement('button');
    vr.id = 'questvr'; vr.className = 'icon nodrag'; vr.type = 'button'; vr.textContent = 'VR';
    vr.title = 'Open this page in the immersive view, for WebXR and 180/360 video';
    vr.setAttribute('aria-label', 'Open this page in the immersive view');
    vr.onclick = () => command('quest-vr');
    const before = document.getElementById('mastermute');
    if (before) before.before(vr);
    push();
  });
})();
