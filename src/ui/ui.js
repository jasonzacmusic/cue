// Cue sidebar + toolbar. Renders the state the main process sends and turns clicks into commands.
const $ = (s) => document.querySelector(s);
const send = (cmd, args) => window.cue.send(cmd, args);
let S = null;
let editingOmni = false;
let activityOpen = false;
let downloadsRequested = false;

// A small screen with a smaller screen in its corner: the mini player.
const MINI = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"><rect x="1.3" y="3" width="13.4" height="10" rx="1.7"/><rect x="8" y="7.6" width="5.3" height="4" rx="1" fill="currentColor" stroke="none"/></svg>';
const SPK = {
  on: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 6h2.2L8 3.2v9.6L4.7 10H2.5z" fill="currentColor"/><path d="M10.6 5.6a3.4 3.4 0 0 1 0 4.8M12.3 3.9a5.8 5.8 0 0 1 0 8.2"/></svg>',
  off: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 6h2.2L8 3.2v9.6L4.7 10H2.5z" fill="currentColor"/><path d="M10.5 6l4 4M14.5 6l-4 4"/></svg>',
};

function el(tag, cls, html) { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
function esc(s) { return String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
function hostOf(u) { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } }
function ringColor(t) { return t.identity === 'vanish' ? 'var(--muted)' : (S.identities[t.identity] || {}).color; }
// The people's folders that are open to pick from right now (not the AI agent lane, not locked ones).
const personFolders = () => (S.folders || []).filter((k) => k !== 'agent' && S.identities[k] && !S.identities[k].locked);

const ICON = (d) => `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ICONS = {
  plus: ICON('<path d="M8 3v10M3 8h10"/>'),
  find: ICON('<circle cx="7" cy="7" r="4.2"/><path d="m10.2 10.2 3.3 3.3"/>'),
  boards: ICON('<rect x="2.5" y="2.5" width="4.5" height="6" rx="1"/><rect x="9" y="2.5" width="4.5" height="3.5" rx="1"/><rect x="9" y="8" width="4.5" height="5.5" rx="1"/><rect x="2.5" y="10.5" width="4.5" height="3" rx="1"/>'),
  library: ICON('<path d="M3 2.5v11M6 2.5v11M9.2 2.8l3.6 10.4"/>'),
  bills: ICON('<path d="M4 6.5a4 4 0 0 1 8 0c0 3.6 1.3 4.6 1.3 4.6H2.7S4 10.100 4 6.500zM6.700 13.300h2.600"/>'),
  settings: ICON('<path d="M3 4.500h6M12 4.500h1M3 11.500h1M7 11.500h6"/><circle cx="10.500" cy="4.500" r="1.500"/><circle cx="5.500" cy="11.500" r="1.500"/>'),
  hide: ICON('<rect x="2" y="3" width="12" height="10" rx="2"/><path d="M6 3v10"/>'),
  keep: ICON('<path d="M3 3v10M13.500 8H6.500M9.200 5 6.200 8l3 3"/>'),
};
$('#copyshot').innerHTML = ICON('<rect x="1.5" y="4" width="13" height="10" rx="2"/><path d="m4.5 4 1-2h5l1 2"/><circle cx="8" cy="9" r="2.5"/>');
$('#copyshot').onclick = () => send('copy-picture-menu');
$('#mastermute').onclick = () => send('master-mute');
$('#newtab').innerHTML = ICONS.plus;
$('#sidehide').innerHTML = ICONS.hide;
$('#findany').innerHTML = ICONS.find;
$('#openboards').innerHTML = ICONS.boards;
$('#openlibrary').innerHTML = ICONS.library;
$('#openbills').insertAdjacentHTML('afterbegin', ICONS.bills);
$('#opensettings').innerHTML = ICONS.settings;

// ---------------------------------------------------------------- tooltips
// One quiet label of Cue's own, instead of the system's slow yellow box: it knows
// the dark theme, it never covers what you are pointing at, and it can carry a
// second line telling you what the thing does.
const tipBox = el('div', 'tip'); tipBox.hidden = true; document.body.append(tipBox);
let tipTimer = null;
// Off a Mac, the Mac's key symbols in a hint are written as words: ⌥⌘T is Ctrl+Alt+T,
// ⇧⌘L is Ctrl+Shift+L. Command is Ctrl there, as it is in the menus (CmdOrCtrl).
const IS_MAC = window.cue.platform === 'darwin';
const KEY_WORDS = { '↩': 'Enter', '↑': 'Up', '↓': 'Down', '←': 'Left', '→': 'Right' };
function keysFor(text) {
  if (IS_MAC || !text) return text;
  return String(text).replace(/([⌃⌥⇧⌘]+)([^\s⌃⌥⇧⌘·),]*)/g, (_, mods, key) => {
    const words = [];
    if (/[⌃⌘]/.test(mods)) words.push('Ctrl');
    if (mods.includes('⌥')) words.push('Alt');
    if (mods.includes('⇧')) words.push('Shift');
    return [...words, KEY_WORDS[key] || key].filter(Boolean).join('+');
  });
}
// The buttons index.html gives a title to say their keys the Mac's way; fix them up once, here.
if (!IS_MAC) document.querySelectorAll('[title]').forEach((n) => { n.title = keysFor(n.title); });
function tip(node, text, sub) {
  text = keysFor(text); sub = keysFor(sub);
  node.removeAttribute('title');
  node.dataset.tip = text || '';
  if (sub) node.dataset.tipsub = sub; else delete node.dataset.tipsub;
  // The label is the tooltip, so it has to follow it. Leaving the first one in
  // place made the shield announce "nothing to block" over a page where it had
  // just stopped fifteen things.
  if (text) node.setAttribute('aria-label', text);
  return node;
}
function showTip(node) {
  if (!node.isConnected || !node.dataset.tip) return;
  tipBox.innerHTML = `<b>${esc(node.dataset.tip)}</b>${node.dataset.tipsub ? `<span>${esc(node.dataset.tipsub)}</span>` : ''}`;
  tipBox.hidden = false;
  const r = node.getBoundingClientRect(); const b = tipBox.getBoundingClientRect();
  const x = Math.max(6, Math.min(innerWidth - b.width - 6, r.left + r.width / 2 - b.width / 2));
  const below = r.bottom + 8;
  tipBox.style.left = `${Math.round(x)}px`;
  tipBox.style.top = `${Math.round(below + b.height > innerHeight - 6 ? r.top - b.height - 8 : below)}px`;
}
const hideTip = () => { clearTimeout(tipTimer); tipBox.hidden = true; };
document.addEventListener('mouseover', (e) => {
  const node = e.target.closest && e.target.closest('[data-tip]');
  clearTimeout(tipTimer);
  if (!node) { tipBox.hidden = true; return; }
  tipTimer = setTimeout(() => showTip(node), 380);
});
document.addEventListener('mouseout', hideTip);
document.addEventListener('mousedown', hideTip, true);
addEventListener('blur', hideTip);

// ---------------------------------------------------------------- tab names
// A page title is written for a search engine — "Chord Trees - Interactive Chord
// Visualization | Learn Music Theory" — and in a narrow column all you ever see is
// the part that says nothing. Cue keeps the piece that names the thing. Rename a
// tab yourself (double-click it) and your name always wins.
const TITLE_SPLIT = /\s+[|–—·•]\s+|\s+-\s+/;
function shortName(t) {
  if (t.name) return t.name;
  // Cue's main side knows the site by name - an NSM app by its own name from the app list, a
  // service by what he calls it - and strips the unread count the badge already shows. Fall back
  // to trimming the page title only for a site it has never heard of.
  if (t.siteName) return t.siteName;
  const full = (t.title || '').trim();
  if (!full) return hostOf(t.url) || 'New tab';
  let head = full.split(TITLE_SPLIT)[0].trim();
  const colon = head.match(/^([^:]{2,28}):\s+\S/); // "Pitara: piano, tuner, metronome…"
  if (colon) head = colon[1].trim();
  if (head.length < 3) head = full; // a bare "Home" or "(3)" tells you nothing
  return head.length > 46 ? `${head.slice(0, 45).trimEnd()}…` : head;
}

// Where to look for a site's logo: the one the page gave us, then the places sites
// usually keep one, on the site itself. Never a third party: asking Google's icon
// service told Google every site the person opened.
// Cue's main side fetches a logo through the tab's own folder and sends it here once (icons.js);
// that picture is used before anything else is tried.
const siteIcons = new Map();
function iconSources(t) {
  const kept = t.iconKey && siteIcons.get(t.iconKey);
  if (kept && !t.siteLogo) return [kept];
  const bundled = t.siteLogo && '../../assets/logos/' + t.siteLogo;
  const tries = t.siteLogo === 'nsm-apps.png' ? [kept,t.favicon,bundled] : [bundled,kept,t.favicon];
  if (/^https?:/.test(t.url || '') && t.identity !== 'vanish') {
    try {
      const u = new URL(t.url);
      tries.push(`${u.origin}/favicon.ico`, `${u.origin}/apple-touch-icon.png`, `${u.origin}/favicon.png`);
    } catch {}
  }
  return tries.filter(Boolean);
}
// An image that quietly tries the next source, and falls back to a letter.
const iconResults = new Map();
function iconImg(srcs, onGiveUp) {
  const i = new Image(); i.alt = '';
  const key = JSON.stringify(srcs);
  const cached = iconResults.get(key);
  const list = [...new Set(srcs)];
  if (cached && Date.now() < cached.until) {
    if (!cached.url) { i.hidden = true; onGiveUp(); return i; }
    list.splice(list.indexOf(cached.url), 1); list.unshift(cached.url);
  }
  function remember(url) {
    if (iconResults.size >= 512) iconResults.delete(iconResults.keys().next().value);
    iconResults.set(key, { url, until: Date.now() + (url ? 3600000 : 60000) });
  }
  i.onload = () => remember(list[0]);
  i.onerror = () => {
    list.shift();
    if (list.length) i.src = list[0]; else { remember(null); i.remove(); onGiveUp(); }
  };
  i.src = list[0]; return i;
}
// A tab is marked only when it is signed in somewhere other than the folder you
// have open — otherwise every row in the folder carried the same mark.
function offLogin(t) {
  return t.agent || t.identity !== S.folder;
}

// A colour of its own for each site, always the same one, for the few that have no logo at all.
function hueOf(text) { let h = 0; for (const c of String(text)) h = (h * 31 + c.charCodeAt(0)) % 360; return h; }
function letterTile(t) {
  const l = el('i', 'ltr'); const name = shortName(t) || hostOf(t.url) || '?';
  const words = name.match(/[\p{L}\p{N}]+/gu) || [];
  l.textContent = words.length>1 ? words.slice(0,2).map(w=>Array.from(w)[0]).join('').toUpperCase() : (name.match(/[\p{L}\p{N}]/u) || ['?'])[0].toUpperCase();
  if (l.textContent.length>1) l.classList.add('pair');
  l.style.setProperty('--h', hueOf(hostOf(t.url) || name));
  return l;
}
// A file on this computer has no logo to fetch: it is a page, a PDF, a picture or a sound.
const DOC_KINDS = [[/\.html?$/i, 'WEB', '#176D78'], [/\.docx?$/i,'DOC','#305795'], [/\.xlsx?$/i,'XLS','#18704B'], [/\.pdf$/i, 'PDF', '#C0392B'], [/\.(png|jpe?g|gif|webp|svg|avif|heic)$/i, 'IMG', '#2E7D4F'], [/\.(mp3|wav|m4a|aac|flac|ogg|aiff?)$/i, '♪', '#1F6F8B'], [/\.(mp4|mov|m4v|webm|mkv)$/i, '▶', '#C2410C'], [/\.(txt|md|csv|json|log)$/i, 'TXT', '#5A646F']];
function docTile(t) {
  let file = ''; try { file = decodeURIComponent(new URL(t.url).pathname); } catch {}
  const k = DOC_KINDS.find(([re]) => re.test(file));
  const name = shortName(t) || '?';
  const d = el('i', 'doc' + (k && k[1].length > 1 ? ' wide' : ''), k ? k[1] : esc((name.match(/[\p{L}\p{N}]/u) || [''])[0].toUpperCase()));
  d.style.setProperty('--d', k ? k[2] : `hsl(${hueOf(name)} 42% 44%)`);
  return d;
}
const isFile = (t) => /^file:/i.test(t.url || '') && !(t.iconKey && siteIcons.has(t.iconKey));
function favEl(t) {
  const f = el('span', 'fav');
  const showRing = offLogin(t);
  // A site's own logo, drawn as the site drew it. The login it belongs to is a
  // small dot in the corner, not a ring around the icon: a ring on every row
  // turned the whole sidebar orange and hid the logos it was meant to mark.
  const letter = () => f.prepend(letterTile(t));
  // Internal pages and files use local symbols. No third-party favicon lookup.
  const page = /^cue:\/\/(\w+)/.exec(t.url || '');
  const srcs = iconSources(t);
  if (!t.url) f.innerHTML = ICON('<circle cx="8" cy="8" r="6"/><path d="M2 8h12M8 2q-5 6 0 12M8 2q5 6 0 12"/>');
  else if (page && ICONS[page[1]]) f.innerHTML = ICONS[page[1]];
  else if (isFile(t)) f.append(docTile(t));
  else if (srcs.length) f.append(iconImg(srcs, letter));
  else letter();
  if (showRing) { const d = el('i', 'idot'); d.style.background = t.agent ? 'var(--agent)' : ringColor(t); f.append(d); }
  // Muted has to be readable at a glance and without relying on colour, because
  // red already means on air. A crossed-out speaker says it outright, and it is
  // the same mark wherever the tab appears.
  if (t.muted) f.append(el('b', 'favsound off', SPK.off));
  else if (t.audible) f.append(el('b', 'favsound'));
  return f;
}

// ---------------------------------------------------------------- render

const inSpace = (t) => t.space === S.space;
// The two axes, kept apart on purpose: WHOSE account (the folder) and WHICH
// job (the Space). A tab shows in the sidebar when it is in both.
const inFolder = (t) => t.identity === S.folder;
// With the AI row switched on, the two axes step aside: you are looking at
// what the agents have, wherever it lives.
const here = (t) => (aiFilter ? !!t.aiHanded : inSpace(t) && inFolder(t));

// Typing a name into the sidebar is the one thing in this window that must not
// be interrupted. The sidebar is rebuilt from scratch on every state push - a
// page loading, a tab waking, an ad being blocked - and that was quietly
// throwing away whatever had been typed. While a name is being edited, the
// parts that would destroy the box are left alone.
let editingName = 0;
let draggingSidebar = false;
$('#side').addEventListener('dragstart', () => { draggingSidebar = true; });
document.addEventListener('dragend', () => { if (draggingSidebar) { draggingSidebar = false; render(); } });
function inlineEdit({ hide, value, place, save, cls = 'rename', max = 60 }) {
  hideTip();
  const inp = el('input', cls);
  inp.value = value; inp.maxLength = max;
  let done = false;
  const finish = (keep) => {
    if (done) return;
    done = true; editingName = Math.max(0, editingName - 1);
    inp.remove(); hide.hidden = false;
    if (keep) save(inp.value.trim());
    render();
  };
  inp.onclick = (ev) => ev.stopPropagation();
  inp.ondblclick = (ev) => ev.stopPropagation();
  inp.onkeydown = (ev) => {
    ev.stopPropagation();
    if (ev.key === 'Enter') finish(true);
    if (ev.key === 'Escape') finish(false);
  };
  inp.onblur = () => finish(true);
  editingName += 1;
  hide.hidden = true;
  place(inp);
  inp.focus(); inp.select();
}

const topStrip = () => S.settings.topTabs !== false;
let sidebarSignature = '';
function sidebarChanged() {
  // Network counters, navigation progress and toolbar changes do not change a sidebar row.
  const tabs = S.tabs.map(({ blocked, loading, adsOk, canBack, canFwd, ...row }) => row);
  const key = JSON.stringify([tabs, S.activeId, S.folder, S.folderInfo, S.identities, S.labels, S.whose,
    S.folders, S.pickFolders, S.space, S.spaces, S.spaceList, S.groups, S.collapsed, S.split, S.live,
    S.programId, S.settings.tempClear, S.settings.topTabs, S.settings.reusePages, S.settings.simpleTabs, S.settings.simpleGroup, S.settings.kits, S.aiCount, S.aiPaused, aiFilter, S.sideWidth]);
  if (sidebarSignature === key) return false;
  sidebarSignature = key;
  return true;
}

function render() {
  if (!S) return;
  if (reviewId && (S.folderLocked || S.folder !== reviewId.identity)) closeModal();
  document.body.dataset.live = S.live ? '1' : '';
  document.body.classList.toggle('mac', IS_MAC);
  document.body.classList.toggle('toptabs', topStrip());
  document.body.dataset.space = S.space;
  // The sidebar's colour is the Space's own tint (Settings > Spaces), never read off its name.
  document.body.dataset.tint = ((S.spaceList || []).find((x) => x.name === S.space) || {}).tint || 'rose';
  applySide();
  document.body.classList.toggle('one-sidebar', !!S.settings.simpleTabs);
  $('.newrow').hidden = !!S.settings.simpleTabs && topStrip();
  $('#newtab').title = topStrip() ? 'New tab to keep' : 'New tab';
  if (!editingName && !draggingSidebar && sidebarChanged()) { renderSpaces(); renderFolders(); renderAI(); renderPins(); renderGroups(); renderElsewhere(); if (VP.id != null) refreshVolPop(); }
  renderTopStrip();
  renderUpdate();
  renderBar();
  renderContent();
  renderGutters();
  renderLive();
  renderDownloads();
  renderShelf();
  renderPayBar();
  renderPreviewHead();
  renderExtras();
  const a = S.agent;
  const portBusy = a.last && a.last.tool === 'port';
  $('#agentline').innerHTML = !a.listening && !a.on ? ''
    : portBusy ? 'AI agents: another Cue has the door'
    : a.last ? `<b>${esc(a.last.agent)}</b> · ${esc(a.last.tool)}${a.last.ok ? '' : ' (stopped)'}`
    : (a.on ? 'AI agents ready' : 'AI agents off');
}

// The sidebar has three shapes: full, an icon rail, and hidden until the mouse reaches the left edge.
const RAIL_AT = 132;
function applySide(width = S.sideWidth) {
  const hidden = !!S.settings.sideHidden; const root = document.documentElement.style;
  root.setProperty('--side-w', `${width}px`);
  root.setProperty('--bar-left', hidden ? '0px' : `${width}px`);
  root.setProperty('--content-left', hidden ? '8px' : `${width}px`);
  root.setProperty('--ai-w', `${S.aiWidth}px`);
  document.body.classList.toggle('rail', width < RAIL_AT);
  document.body.classList.toggle('sidehidden', hidden);
  document.body.classList.toggle('peeking', !!S.sideReveal);
  $('#sideshow').hidden = !hidden;
  $('#sidehide').setAttribute('aria-expanded', String(!hidden));
  $('#sidehide').title = keysFor(hidden ? 'Keep the sidebar open (⌘\\)' : 'Hide the sidebar (⌘\\)');
}

// A drag is a button held down, from the press to the release, and nothing else.
// It used to listen on the handle itself, and the handle is thrown away and drawn
// again on every state push - which a resize itself causes. The press was captured
// on an element that no longer existed by the time the mouse moved, so the release
// never arrived and the divider went on following the mouse with nothing held down.
// The window outlives every redraw, so the whole gesture is tracked there, pinned
// to the one finger or button that started it.
let dragging = 0;
function grip(handle, axis, onMove, onEnd) {
  handle.onpointerdown = (e) => {
    if (e.button !== 0 || dragging) return;   // left button only, one drag at a time
    e.preventDefault(); handle.classList.add('drag-on');
    const id = e.pointerId; dragging = id;
    const move = (m) => { if (m.pointerId === id) onMove(axis === 'x' ? m.clientX : m.clientY); };
    const up = (m) => {
      if (m && m.pointerId !== id) return;
      dragging = 0; handle.classList.remove('drag-on');
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      if (onEnd) onEnd();
      render();                                // redraw whatever was held back
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  };
}
const snapSide = (x) => (x < 96 ? 64 : Math.min(420, Math.round(x)));
grip($('#sidegrip'), 'x', (x) => { const w = snapSide(x); applySide(w); send('side-width', { w }); });
$('#sidegrip').ondblclick = () => send('side-width', { w: S.sideWidth < RAIL_AT ? 248 : 64 });
grip($('#pvgrip'), 'x', (x) => { const r = S.preview?.rect; if (r) send('preview-width', { w: r.x + r.width - x }); });
grip($('#aigrip'), 'x', (x) => send('ai-width', { w: Math.max(320, Math.min(720, Math.round(innerWidth - x))) }));
$('#sideshow').innerHTML = ICONS.hide;
$('#sideshow').onclick = () => send('side-hide');
$('#sidehide').onclick = () => send('side-hide');
let hideTimer = null;
$('#edge').onmouseenter = () => { clearTimeout(hideTimer); send('side-reveal', { on: true }); };
$('#side').onmouseenter = () => clearTimeout(hideTimer);
$('#side').onmouseleave = () => { hideTimer = setTimeout(() => send('side-reveal', { on: false }), 280); };

function renderGutters() {
  // Never pull the divider out from under a drag in progress.
  if (dragging) return;
  const box = $('#gutters'); box.innerHTML = '';
  for (const g of S.gutters) {
    const d = el('div', `gutter ${g.axis}`);
    Object.assign(d.style, { left: `${g.x}px`, top: `${g.y}px`, width: `${g.width}px`, height: `${g.height}px` });
    d.setAttribute('role', 'separator'); d.title = 'Drag to resize';
    grip(d, g.axis, (pos) => send('split-size', { i: g.i, axis: g.axis, pos }));
    d.ondblclick = () => send('split-even');
    box.append(d);
  }
  $('#aigrip').hidden = !S.ai;
}

// The three logins, drawn as folders with a picture on them.
//
// This replaces the old "+ P S A" row of initials. A letter is a thing you have
// to decode; a face, the school's N and a plain spark are things you recognise
// without reading. And each folder says in words whose it is, so there is never
// a moment of "which one is S again".
//
// Clicking a folder opens it: the sidebar below shows that folder's tabs, the
// next new tab is born in it, and it is signed in to its own Gmail, Instagram,
// YouTube and WhatsApp — all three at once, nothing to toggle.
// A folder's face: its picture, or the first letter of its name on its own colour.
function folderFace(v) {
  const face = el('span', 'fface');
  const letter = () => face.prepend(el('i', 'fltr', esc((v.name || '?')[0].toUpperCase())));
  if (v.picture) {
    const img = el('img', 'fpic'); img.src = `../../assets/logos/${v.picture}`; img.alt = '';
    img.onerror = () => { img.remove(); letter(); };
    face.append(img);
  } else letter();
  return face;
}
const LOCK = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="7" width="9" height="6.5" rx="1.5"/><path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2"/></svg>';

function renderFolders() {
  const box = $('#folders'); box.innerHTML = '';
  const list = S.pickFolders || S.folders;
  box.classList.toggle('many', list.length >= 4);
  for (const id of list) {
    const v = S.identities[id]; if (!v) continue;
    const mine = id === S.folder;
    const info = (S.folderInfo || {})[id] || {};
    // Another folder is a name, a colour and counts. A locked one is not even counted.
    const all = info.tabs || 0;
    const b = el('button', `folder${mine ? ' on' : ''}${v.locked ? ' locked' : ''}`);
    b.style.setProperty('--c', v.color);
    b.dataset.who = id;
    b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', mine);

    const face = folderFace(v);
    const txt = el('span', 'ftext');
    const top = el('span', 'frow');
    top.append(el('b', '', esc(v.name)));
    if (v.locked) top.append(el('span', 'flock', LOCK));
    else if (all) top.append(el('span', 'fct', String(all)));
    txt.append(top);
    // Whose it is, in words, under the name - for the folder that is open. No one should have
    // to remember that "School" means music@nathanielschool.com. Another person's folder never
    // shows the account it holds.
    const acct = mine ? (S.labels[id] || v.about || '') : '';
    if (acct) txt.append(el('span', 'facct', esc(acct)));
    // The accounts this folder is holding, one mark each, read off the pages
    // themselves. They stay on the folder after the tab is closed, so you can
    // see at a glance which Instagram is signed in here without opening it.
    const who = (S.whose || {})[id] || {};
    const live = Object.entries(who).filter(([, x]) => x && x.who);
    if (live.length) {
      const row = el('span', 'fwho');
      for (const [key, x] of live) {
        // The handle itself, not just a mark: knowing it is Instagram is no use,
        // knowing it is @jasonzac is the whole point. An address loses its
        // domain, which is already on the line above.
        const short = /^[^@]+@/.test(x.who) ? x.who.replace(/@.*$/, '') : x.who;
        const chip = el('i', `fchip ${key}`);
        chip.append(el('u', 'fdot'), document.createTextNode(short));
        chip.title = `${x.label} \u00b7 ${x.who}`;
        row.append(chip);
      }
      txt.append(row);
    }
    face.append(txt);
    b.append(face);

    const held = live.map(([, x]) => `${x.label}: ${x.who}`).join(' · ');
    const unread = info.unread ? ` · ${info.unread} unread` : '';
    tip(b, `${v.name}${acct ? ` · ${acct}` : ''}`,
      v.locked ? 'Locked. Click to unlock.'
        : `${held ? `${held}\n` : ''}${mine ? `Open. ${all} tab${all === 1 ? '' : 's'} in here, and new tabs are born in it.`
          : `${all} tab${all === 1 ? '' : 's'} in here${unread}. Click to switch account — new tabs go in it and it stays signed in as its own account.`}${id !== 'agent' ? '\nRight-click to lock it now. Drag to reorder.' : ''}`);
    b.onclick = () => send('folder', { name: id });
    if (id !== 'agent') {
      b.oncontextmenu = (e) => { e.preventDefault(); send('folder-menu', { id }); };
      b.draggable = true;
      b.ondragstart = (e) => { e.dataTransfer.setData('text/cue-folder', id); b.classList.add('dragging'); };
      b.ondragend = () => b.classList.remove('dragging');
      b.ondragover = (e) => { if (e.dataTransfer.types.includes('text/cue-folder')) { e.preventDefault(); b.classList.add('dropbefore'); } };
      b.ondragleave = () => b.classList.remove('dropbefore');
      b.ondrop = (e) => {
        b.classList.remove('dropbefore');
        const dragged = e.dataTransfer.getData('text/cue-folder');
        if (!dragged || dragged === id) return;
        e.preventDefault(); e.stopPropagation();
        send('folder.reorder', { id: dragged, beforeId: id });
      };
    }
    box.append(b);
  }
  const foot = el('div', 'fbottom');
  // A new account gets a folder of its own: own sign-ins, WhatsApp, Google, tabs,
  // history and passwords. Click, type a name, press Enter.
  const add = el('button', 'addperson', `${ICONS.plus}<span class="ap">Add account</span>`);
  tip(add, 'Add account', 'A separate account folder with its own sign-ins, tabs, history, passwords and optional passcode');
  add.onclick = () => {
    if (add.querySelector('input')) return;
    inlineEdit({
      hide: add.querySelector('.ap'), value: '', cls: 'rename newperson', max: 40,
      place: (inp) => { inp.placeholder = 'Account name'; add.append(inp); },
      save: (name) => { if (name) send('folder.add', { name }); },
    });
  };
  foot.append(add);
  // Vanish is not a folder: it keeps nothing, so it holds no tabs and stays
  // signed in to nothing. It is a window you open, so it stays a button - a
  // dashed circle, where adding an account is a plain labelled button beside it.
  const van = el('button', 'vanish');
  van.style.setProperty('--c', (S.identities.vanish || {}).color || 'var(--muted)');
  tip(van, 'Vanish window', 'A window that saves nothing — no history, no cookies, no files');
  van.setAttribute('aria-label', 'Open a Vanish window');
  van.onclick = () => send('new-tab', { identity: 'vanish' });
  foot.append(van);
  box.append(foot);
}

// Tabs in this Space that are sitting in one of the other folders. The folder
// filters the list, so this line is what stops a tab ever looking lost: it
// names where the rest are and takes you there in one click.
function renderElsewhere() {
  const box = $('#elsewhere'); box.innerHTML = '';
  // Counts only: the main side sends a number for each other folder, never its tabs.
  const others = (S.pickFolders || S.folders)
    .filter((id) => id !== S.folder)
    .map((id) => ({ id, n: ((S.folderInfo || {})[id] || {}).here || 0 }))
    .filter((x) => x.n);
  box.hidden = !others.length;
  if (!others.length) return;
  box.append(el('i', '', 'Also in this Space:'));
  for (const o of others) {
    const b = el('button', '', `${esc(S.identities[o.id].name)} ${o.n}`);
    b.style.setProperty('--c', S.identities[o.id].color);
    tip(b, `${o.n} tab${o.n === 1 ? '' : 's'} in ${S.identities[o.id].name}`, 'Click to open that folder');
    b.onclick = () => send('folder', { name: o.id });
    box.append(b);
  }
}

let showSpaces = false;
function renderSpaces() {
  // Two levels, not one wrapped row: the Space you are in is the heading, the
  // others are a quiet row underneath you can tab across.
  const box = $('#spaces'); box.innerHTML = '';
  // One Space is no choice at all, so the row stays out of the way until there is a second.
  box.hidden = S.spaces.length <= 1;
  if (box.hidden) return;
  const rest = el('div', 'spacerow', '');
  rest.setAttribute('role', 'tablist');
  S.spaces.forEach((n, i) => {
    const count = S.tabs.filter((t) => t.space === n && !t.away).length;
    const here = n === S.space;
    const b = el('button', here ? 'on' : '', '');
    b.append(el('span', 'nm', esc(n)));
    if (count) b.append(el('span', 'ct', String(count)));
    tip(b, `${n} · ${count} tab${count === 1 ? '' : 's'}`, `⌃${i + 1} · double-click to rename`);
    b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', here);
    b.onclick = () => send('space', { name: n });
    // Call them what you actually do. Double-click, type, Enter.
    b.ondblclick = (e) => {
      e.preventDefault(); e.stopPropagation();
      const nm = b.querySelector('.nm');
      inlineEdit({
        hide: nm, value: n, cls: 'spacename', max: 18,
        place: (inp) => b.prepend(inp),
        save: (to) => { if (to && to !== n) send('space-rename', { from: n, name: to }); },
      });
    };
    (here ? box : rest).append(b);
  });
  if (S.settings.simpleTabs) {
    const toggle = el('button', 'space-more', 'Spaces ▾');
    toggle.type = 'button';
    tip(toggle,'Switch Space', 'Choose a different set of tabs');
    rest.hidden = !showSpaces;
    toggle.setAttribute('aria-expanded', String(showSpaces));
    toggle.onclick = () => { showSpaces = !showSpaces; renderSpaces(); };
    box.append(toggle);
  }
  box.append(rest);
}

function renderUpdate() {
  const u = S.update; const bar = $('#updatebar');
  if (!u || u.state === 'idle' || u.state === 'checking') { bar.hidden = true; return; }
  bar.hidden = false; bar.innerHTML = ''; bar.title = '';
  const say = el('span', 'u-say', '');
  const act = el('div', 'u-act', '');
  if (u.state === 'available') {
    say.textContent = `Cue ${u.latest} is ready.`;
    const get = el('button', '', 'Update'); get.onclick = () => send('update-get');
    const what = el('button', 'ghost', "What's new"); what.onclick = () => send('update-notes');
    act.append(get, what);
  } else if (u.state === 'downloading') {
    say.textContent = `Getting Cue ${u.latest}… ${u.percent}%`;
  } else if (u.state === 'ready') {
    say.textContent = `Cue ${u.latest} is ready to install.`;
    const go = el('button', '', 'Install and reopen'); go.onclick = () => send('update-install', { version: u.latest });
    act.append(go);
    if (u.notes) {
      const notes = el('details'); notes.append(el('summary', '', 'What’s new'), el('p', '', u.notes));
      act.append(notes);
    }
  } else if (u.state === 'installing') {
    say.textContent = `Installing Cue ${u.latest} and reopening…`;
  } else if (u.state === 'error') {
    say.textContent = u.error || 'Cue could not check for a new version just now. It will try again later.';
    const again = el('button', 'ghost', 'Try again'); again.onclick = () => send('update-check');
    const ok = el('button', 'ghost', 'OK'); ok.onclick = () => send('update-dismiss');
    act.append(again, ok);
  }
  bar.append(say, act);
  if (u.state === 'ready' && u.error) bar.append(el('span', 'u-wait', u.error));
}

function renderExtras() {
  const k = S.settings.kits;
  const bb = $('#billbadge'); const n = S.alertCount;
  const label = `Bills and alerts · ${n} unread alert${n === 1 ? '' : 's'} · ${S.billCount} bill${S.billCount === 1 ? '' : 's'} to review`;
  $('#openbills').title = label; $('#openbills').setAttribute('aria-label', label);
  bb.hidden = !n; bb.textContent = n > 99 ? '99+' : n;
  bb.classList.toggle('bad', S.billCount > 0);
  $('#openbills').hidden = false;
  $('#openboards').hidden = !k.designer;
  $('#musicbtn').hidden = !k.music && !k.video;
  document.querySelector('label.live').hidden = !k.teacher;
  renderMusicVisibility();
  $('#strip').hidden = !S.strip;
  $('#musicbtn').classList.toggle('on', !!S.strip);
  $('#aihead').hidden = !S.ai;
  $('#aibtn').classList.toggle('on', !!S.ai);
  if (S.ai && $('#aiswitch')) $('#aiswitch').value = S.ai.which;
  // Say whose login the panel is using, so you are never guessing which account Gemini, Claude or Codex came up as.
  $('#aiwho').textContent = S.ai && S.ai.folder ? `as ${(S.identities[S.ai.folder] || {}).name || S.ai.folder}` : '';
  $('#aiask').textContent = 'Drive tab';
  $('#peekbar').hidden = !S.peek;
  if (S.peek) $('#peektitle').textContent = S.peek.title;
  $('#recbtn').hidden = !S.recording;
}

// The tabs the strip at the top is drawing right now. They are shown once, up
// there, and never again down in the groups: WhatsApp used to appear twice at
// the same time - as an icon at the top AND as a row under Social - because the
// strip shows an app whichever folder pinned it, while the row below belonged
// to the folder you were in. One app, one place.
let stripIds = new Set();

const pinNodes = new Map();
function syncChildren(box, nodes) {
  const keep = new Set(nodes);
  for (const child of [...box.children]) if (!keep.has(child)) child.remove();
  nodes.forEach((node, index) => { if (box.children[index] !== node) box.insertBefore(node, box.children[index] || null); });
}
function renderPins() {
  const box = $('#pins'); const nodes = [];
  stripIds = new Set();
  // Dropping a tab on the strip pins it. Everywhere else in the sidebar you can
  // drag a row where you want it, and this row used to be the one place you
  // could not.
  box.ondragover = (e) => { e.preventDefault(); box.classList.add('drop'); };
  box.ondragleave = () => box.classList.remove('drop');
  box.ondrop = (e) => {
    e.preventDefault(); box.classList.remove('drop');
    const id = Number(e.dataTransfer.getData('text/cue-tab'));
    if (id) send('pin', { id, on: true });
  };
  // An app pinned in any folder shows in every folder. Pinning WhatsApp once
  // used to make it vanish the moment he switched to the school, which is the
  // opposite of what a pin is for: the strip is the apps he uses, and the
  // folder decides whose account opens.
  //
  // Pinning is by SITE, not by tab. School's WhatsApp was pinned and his own
  // was not, so he had a WhatsApp icon at the top and a second WhatsApp row
  // under Social at the same time - two of one thing. Once a site is in the
  // strip it is in the strip for every folder, and the tab drawn is this
  // folder's own, pinned or not. Clicking it is instant: the folder already
  // has that tab open, so it simply comes forward.
  const pinnedHosts = new Set(S.tabs.filter((y) => y.pinned).map((y) => hostOf(y.url)).filter(Boolean));
  const byHost = new Map();
  const better = (x, seen) => {
    if (!seen || here(x) !== here(seen)) return !seen || here(x);
    if (S.settings.simpleTabs && !!x.pinned !== !!seen.pinned) return x.pinned;
    return x.lastActive > seen.lastActive;
  };
  for (const x of S.tabs) {
    const host = hostOf(x.url);
    const key = x.pinned && !host ? `tab:${x.id}` : host;
    if ((S.settings.simpleTabs && !x.pinned && (x.temp || x.agent)) || !key || (!x.pinned && !pinnedHosts.has(key))) continue;
    if (better(x, byHost.get(key))) byHost.set(key, x);
  }
  for (const t of byHost.values()) {
    const { blocked, loading, adsOk, canBack, canFwd, lastActive, ...tile } = t;
    const key = JSON.stringify([tile, S.activeId === t.id, S.programId === t.id, here(t), S.folder, S.identities]);
    const prev = pinNodes.get(t.id);
    if (prev?.key === key) { stripIds.add(t.id); nodes.push(prev.node); continue; }
    const p = el('div', 'pin');
    p.draggable = true;
    p.ondragstart = (e) => { e.dataTransfer.setData('text/cue-tab', String(t.id)); p.classList.add('dragging'); };
    p.ondragend = () => p.classList.remove('dragging');
    p.ondragover = (e) => { e.preventDefault(); e.stopPropagation(); p.classList.add('dropon'); };
    p.ondragleave = () => p.classList.remove('dropon');
    p.ondrop = (e) => {
      e.preventDefault(); e.stopPropagation(); p.classList.remove('dropon');
      const id = Number(e.dataTransfer.getData('text/cue-tab'));
      if (id && id !== t.id) send('reorder', { id, beforeId: t.id });
    };
    p.dataset.id = t.id;
    const v = volOf(t);
    const where = here(t) ? (hostOf(t.url) || '') : `Opens as ${(S.identities[S.folder] || {}).name || 'this folder'}`;
    tip(p, `${shortName(t)}${t.muted ? ' \u00b7 muted' : v < 1 ? ` \u00b7 ${pctOf(v)}%` : ''}`,
      `${where ? `${where} \u00b7 ` : ''}${OPT}-scroll to change volume \u00b7 ${OPT}-click to mute`);
    if (t.id === S.activeId) p.classList.add('active');
    if (t.id === S.programId) p.classList.add('onair');
    const letter = () => p.prepend(el('i', 'ltr', esc((shortName(t)[0] || '?').toUpperCase())));
    const page = /^cue:\/\/(\w+)/.exec(t.url || '');
    const srcs = iconSources(t);
    if (page && ICONS[page[1]]) p.innerHTML = ICONS[page[1]];
    else if (isFile(t)) p.append(docTile(t));
    else if (srcs.length) p.append(iconImg(srcs, letter));
    else letter();
    if (offLogin(t)) { const d = el('span', 'dot'); d.style.setProperty('--ring', t.agent ? 'var(--agent)' : ringColor(t)); p.append(d); }
    // The strip is where he looks first, so a muted app says so here too - and
    // the badge is a real button, because the whole point of seeing it is being
    // able to silence WhatsApp without first hunting for its row.
    // Muted, it is the same crossed-out speaker the tab rows carry (.favsound.off),
    // so one look - and one test - finds a muted app wherever it is drawn.
    const pm = el('button', 'pinmute' + (t.muted ? ' off favsound' : ''), t.muted ? SPK.off : SPK.on);
    tip(pm, t.muted ? `Unmute ${shortName(t)}` : `Mute ${shortName(t)}`, t.muted ? 'Click to hear it again' : 'Click the speaker');
    pm.onclick = (e) => { e.preventDefault(); e.stopPropagation(); send('mute', { id: t.id }); };
    pm.onmousedown = (e) => e.stopPropagation();
    p.append(pm);
    if (here(t) && (t.mediaCapable || t.playing || t.audible)) p.append(mediaControl(t, true));
    if (here(t) && t.mediaEffects?.length) p.append(processingBadge(t, true));
    // The level: a thin bar along the bottom edge, as long as the volume is loud.
    // Drawn while the app is making sound or is set below 100%; a quiet app at
    // full volume carries nothing extra. A shape, not a colour - red means on air.
    if (!t.muted && (t.audible || v < 1)) {
      const lv = el('i', 'lvl', '<i></i>');
      lv.style.setProperty('--lvl', String(v));
      p.append(lv);
    }
    if (t.muted) p.classList.add('ismuted');
    else if (t.audible) p.classList.add('issounding');
    if (!here(t)) p.classList.add('elsewhere');
    // Option-click silences or wakes the app without opening it.
    p.onclick = (e) => {
      if (e.altKey) { e.preventDefault(); send('mute', { id: t.id }); return; }
      if (here(t)) logoClick(e, t, () => send('activate', { id:t.id })); else send('app-open', { url: t.url });
    };
    p.oncontextmenu = (e) => { e.preventDefault(); send('tab-menu', { id: t.id }); };
    p.addEventListener('wheel', altWheel(t), { passive: false });
    // Resting on an app that is playing brings up its volume, close to the tile
    // but never over it, so the click you were aiming still lands on the app.
    p.addEventListener('mouseenter', () => {
      clearTimeout(VP.openT);
      if (VP.id === t.id) return;
      if (t.audible || t.playing) VP.openT = setTimeout(() => openVolPop(t.id, 'hover'), 450);
    });
    p.addEventListener('mouseleave', () => clearTimeout(VP.openT));
    p.addEventListener('mousedown', () => clearTimeout(VP.openT));
    stripIds.add(t.id);
    pinNodes.set(t.id, { key, node: p }); nodes.push(p);
  }
  for (const id of pinNodes.keys()) if (!stripIds.has(id)) pinNodes.delete(id);
  syncChildren(box, nodes);
  // The strip is rebuilt on every state push; the open volume control is not, so
  // it follows the new tile and shows the new level.

}

// ---------------------------------------------------------------- volume on the pinned apps
// The key is called Option on a Mac and Alt everywhere else, and the words say so.
const OPT = window.cue.platform === 'darwin' ? 'Option' : 'Alt';
const pctOf = (v) => Math.round((v ?? 1) * 100);
// What he has just asked for, ahead of the state push that confirms it, so five
// quick scroll steps are five steps and not the same step five times.
const volAsked = new Map();
function volOf(t) {
  const a = volAsked.get(t.id);
  return a && Date.now() - a.at < 1500 ? a.v : (t.volume ?? 1);
}
function setVol(t, v) {
  v = Math.max(0, Math.min(1, Math.round(v * 100) / 100));
  volAsked.set(t.id, { v, at: Date.now() });
  send('volume', { id: t.id, value: v });
  const lv = document.querySelector(`.pin[data-id="${t.id}"] .lvl`);
  if (lv) lv.style.setProperty('--lvl', String(v));
  if (VP.id === t.id) fillVolPop(t, v);
}
// One step is 5%, landing on the 5% marks, so 37% goes to 40% or 35%.
function stepVol(t, dir) { setVol(t, Math.round((pctOf(volOf(t)) + dir * 5) / 5) * 5 / 100); }

// Option + scroll over a tile (or a tab row) changes that tab's volume. A plain
// scroll is left alone so the sidebar still scrolls. A trackpad sends dozens of
// tiny deltas and a mouse wheel a few big ones, so small ones are added up first.
const wheelAcc = new Map();
const altWheel = (t) => (e) => { if (e.altKey) wheelStep(t, e); };
function wheelStep(t, e) {
  e.preventDefault(); e.stopPropagation();
  const dy = (e.deltaMode === 1 ? 40 : 1) * (Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX);
  const w = wheelAcc.get(t.id) || { acc: 0, at: 0 };
  if (Date.now() - w.at > 400) w.acc = 0;
  w.at = Date.now();
  let dir = 0;
  if (Math.abs(dy) >= 50) { dir = Math.sign(dy); w.acc = 0; } else { w.acc += dy; if (Math.abs(w.acc) >= 50) { dir = Math.sign(w.acc); w.acc = 0; } }
  wheelAcc.set(t.id, w);
  if (dir) stepVol(t, -dir); // scrolling up is louder
}

// The volume control for one pinned app: speaker (mute), slider, the number,
// and a way back to 100%. One of them, made once, anchored under the tile.
const VP = { id: null, mode: null, openT: 0, closeT: 0, dragging: false, entered: false };
const vpEl = el('div', 'tvol');
vpEl.hidden = true;
vpEl.setAttribute('role', 'dialog');
vpEl.innerHTML = `<div class="tv-row"><button class="tv-spk" type="button"></button><input class="tv-range" type="range" min="0" max="100" step="1"><span class="tv-pct"></span><button class="tv-reset" type="button">100%</button></div>
  <div class="tv-hint">${OPT}-scroll the app · M mutes · Esc</div>`;
document.body.append(vpEl);
const vpSpk = vpEl.querySelector('.tv-spk'); const vpRange = vpEl.querySelector('.tv-range');
const vpPct = vpEl.querySelector('.tv-pct'); const vpReset = vpEl.querySelector('.tv-reset');
const vpTab = () => S && S.tabs.find((x) => x.id === VP.id);
const vpTile = () => (VP.id == null ? null : document.querySelector(`.pin[data-id="${VP.id}"], .tab[data-id="${VP.id}"]`));

function fillVolPop(t, v = volOf(t)) {
  const n = pctOf(v);
  vpSpk.innerHTML = t.muted ? SPK.off : SPK.on;
  vpSpk.classList.toggle('off', !!t.muted);
  vpSpk.setAttribute('aria-label', t.muted ? `Unmute ${shortName(t)}` : `Mute ${shortName(t)}`);
  if (!VP.dragging) vpRange.value = n;
  vpRange.setAttribute('aria-label', `Volume for ${shortName(t)}`);
  vpRange.style.setProperty('--fill', `${n}%`);
  vpPct.textContent = t.muted ? 'Muted' : `${n}%`;
  vpReset.disabled = n === 100 && !t.muted;
  vpReset.setAttribute('aria-label', 'Back to 100%');
  vpEl.setAttribute('aria-label', `Volume for ${shortName(t)}`);
}
function placeVolPop() {
  const tile = vpTile();
  if (!tile) { closeVolPop(); return; }
  const r = tile.getBoundingClientRect();
  const side = $('#side').getBoundingClientRect();
  const w = vpEl.offsetWidth;
  const x = Math.max(side.left + 6, Math.min(side.right - w - 6, r.left + r.width / 2 - w / 2));
  vpEl.style.left = `${Math.round(x)}px`;
  vpEl.style.top = `${Math.round(Math.min(r.bottom + 6, innerHeight - vpEl.offsetHeight - 6))}px`;
  document.querySelectorAll('.volopen').forEach((p) => { if (p !== tile) p.classList.remove('volopen'); });
  tile.classList.add('volopen');
}
function openVolPop(id, mode) {
  const t = S && S.tabs.find((x) => x.id === id);
  if (!t) return;
  clearTimeout(VP.closeT); VP.closeT = 0;
  VP.id = id; VP.mode = mode; VP.entered = mode === 'hover';
  hideTip();
  fillVolPop(t);
  vpEl.hidden = false;
  placeVolPop();
  // Opened on purpose (the menu), it takes the keyboard; opened by resting the
  // pointer, it leaves the keyboard with the page he is typing in.
  VP.at = Date.now();
  if (mode === 'held') vpRange.focus();
}
function closeVolPop() {
  clearTimeout(VP.closeT); clearTimeout(VP.openT); VP.closeT = 0;
  VP.id = null; VP.mode = null; VP.dragging = false;
  vpEl.hidden = true;
  document.querySelectorAll('.volopen').forEach((p) => p.classList.remove('volopen'));
}
function refreshVolPop() {
  const t = vpTab();
  if (!t) { closeVolPop(); return; }
  fillVolPop(t); placeVolPop();
}
vpSpk.onclick = () => { const t = vpTab(); if (t) send('mute', { id: t.id }); };
// Back to 100% also unmutes: main's setVolume switches the sound back on for any level above 0.
vpReset.onclick = () => { const t = vpTab(); if (t) setVol(t, 1); };
vpRange.addEventListener('pointerdown', () => { VP.dragging = true; });
addEventListener('pointerup', () => { VP.dragging = false; });
vpRange.oninput = () => { const t = vpTab(); if (t) setVol(t, Number(vpRange.value) / 100); };
// On the document, not the control: pressing 100% disables that button and the
// keyboard falls back to the page body, and Esc must still close it.
document.addEventListener('keydown', (e) => {
  const t = vpTab();
  if (!t) return;
  const f = document.activeElement;
  if (!(vpEl.contains(f) || !f || f === document.body)) return;
  const k = e.key;
  if (k === 'Escape') { e.preventDefault(); closeVolPop(); return; }
  if (k === 'ArrowUp' || k === 'ArrowRight') { e.preventDefault(); stepVol(t, 1); return; }
  if (k === 'ArrowDown' || k === 'ArrowLeft') { e.preventDefault(); stepVol(t, -1); return; }
  if (k === 'm' || k === 'M') { e.preventDefault(); send('mute', { id: t.id }); }
});
vpEl.addEventListener('wheel', (e) => { const t = vpTab(); if (t) wheelStep(t, e); }, { passive: false });
// It closes when the pointer has left both the tile and the control. Measured
// against where they are drawn rather than with enter/leave events, because the
// tile under the pointer is replaced on every state push.
const inRect = (r, x, y, pad) => x >= r.left - pad && x <= r.right + pad && y >= r.top - pad && y <= r.bottom + pad;
function overVol(x, y) {
  const tile = vpTile();
  const a = tile && inRect(tile.getBoundingClientRect(), x, y, 4);
  const b = inRect(vpEl.getBoundingClientRect(), x, y, 6);
  if (b) VP.entered = true;
  return a || b;
}
const closeSoon = () => { if (VP.id != null && !VP.closeT) VP.closeT = setTimeout(closeVolPop, 300); };
document.addEventListener('mousemove', (e) => {
  if (VP.id == null || VP.dragging) return;
  if (overVol(e.clientX, e.clientY)) { clearTimeout(VP.closeT); VP.closeT = 0; return; }
  // Opened from the menu, the pointer may start anywhere; it closes once it has
  // been in the control and left, or on Esc, or on a click somewhere else.
  if (VP.mode === 'held') return;
  closeSoon();
});
document.addEventListener('mouseout', (e) => { if (!e.relatedTarget && VP.mode === 'hover') closeSoon(); });
document.addEventListener('mousedown', (e) => {
  if (VP.id == null) return;
  if (vpEl.contains(e.target) || (vpTile() && vpTile().contains(e.target))) return;
  closeVolPop();
}, true);
// A click on a page moves the keyboard away from the sidebar: that closes it too
// (but not the focus shuffle of the menu that has just opened it).
addEventListener('blur', () => { if (VP.id != null && Date.now() - (VP.at || 0) > 400) closeVolPop(); });
addEventListener('resize', () => { if (VP.id != null) placeVolPop(); });

const groupNodes = new Map();
// Old tabs stay open and retain their position. Only mount folded rows on demand.
const expandedLists = new Set();
const foldedCopies = new Set();
function simpleList(box, splitIds, aiTabs) {
  const sections = [], files = [], earlier = [], open = [], extra = [];
  const cutoff = Date.now() - 7 * 86400000;
  const local = S.tabs.filter(t => here(t) && !t.away && (!t.agent || aiFilter));
  const protectedRow = t => t.name || t.keepLeft || t.stayTop || t.ownCopy || t.private || t.aiBusy ||
    aiFilter || t.id === S.activeId || t.id === S.programId || t.busyTab || t.audible || t.playing ||
    t.mini || t.host !== 'main' || splitIds.includes(t.id);
  // Rank only to choose membership. Keep the actual rows in drag order.
  // An explicit Duplicate stays visible alongside the original.
  const seen = new Set(local.filter(t => !t.ownCopy && (stripIds.has(t.id) || protectedRow(t))).map(t => t.url));
  const frequent = new Set();
  const ranked = local.filter(t => !stripIds.has(t.id) && !protectedRow(t))
    .sort((a,b) => Number(a.temp) - Number(b.temp) || b.returns - a.returns || b.lastActive - a.lastActive);
  for (const t of ranked) {
    if (S.settings.reusePages !== false && /^(https?|file):/.test(t.url) && seen.has(t.url)) {
      foldedCopies.add(t.id);
      continue;
    }
    seen.add(t.url);
    if (!t.temp && t.lastActive >= cutoff && t.returns >= 3 && frequent.size < 6 && /^https?:/.test(t.url)) frequent.add(t);
  }
  for (const t of local) {
    if (stripIds.has(t.id)) continue;
    if (foldedCopies.has(t.id)) extra.push(t);
    else if (topStrip() && t.temp) continue;
    else if (protectedRow(t) || t.temp) open.push(t);
    else if (t.url.startsWith('file:')) files.push(t);
    else if (topStrip() ? frequent.has(t) : t.lastActive >= cutoff) open.push(t);
    else earlier.push(t);
  }
  const add = (label, rows, fold) => {
    if (!rows.length) return;
    const key = JSON.stringify([S.folder, S.space, label]);
    const shown = !fold || expandedLists.has(key);
    const sec = el('section', 'group simple-list');
    const head = el(fold ? 'button' : 'div', 'ghead', (fold ? (shown ? '▾ ' : '▸ ') : '') + esc(label) + '<span class="n">' + rows.length + '</span>');
    if (fold) {
      [head.dataset.label,head.dataset.symbol] = ({
        'Recent files':['Files','▤'], 'Earlier tabs':['Earlier','◷'], 'Other copies':['Copies','▣']
      })[label];
      tip(head, label + ' · ' + rows.length, shown ? 'Fold this list' : 'Show these tabs');
      head.type = 'button'; head.setAttribute('aria-expanded', String(shown));
      head.onclick = () => {
        if (shown) expandedLists.delete(key); else expandedLists.add(key);
        renderGroups();
        [...box.querySelectorAll('button.ghead')].find(x => x.dataset.key === key)?.focus({ preventScroll: true });
      };
      head.dataset.key = key;
    }
    sec.append(head);
    if (shown) {
      const ul = el('div', 'tablist');
      for (const t of rows) {
        const row = tabRow(t, splitIds);
        if (t.temp) {
          const keep = el('button', 'once-keep', 'Keep');
          tip(keep, 'Keep this temporary tab', 'Otherwise it clears ' + clearsWhen());
          keep.onclick = e => { e.stopPropagation(); send('tab-temp', {id:t.id, on:false}); };
          row.querySelector('.title').after(keep);
        }
        ul.append(row);
      }
      sec.append(ul);
    }
    sections.push(sec);
  };
  add(topStrip() ? 'Kept & frequent' : 'Open tabs', open, false);
  const newest = (a,b) => b.lastActive - a.lastActive;
  add('Recent files', files.sort(newest), true);
  add('Earlier tabs', earlier.sort(newest), true);
  add('Other copies', extra.sort(newest), true);
  if (aiTabs.length) sections.push(aiSection(aiTabs, splitIds));
  if (!sections.length && !S.folderLocked) sections.push(el('div','note',topStrip() ? 'Drag a tab here to keep it' : 'Open a tab with +'));
  box.replaceChildren(...sections);
}
function renderGroups() {
  foldedCopies.clear();
  const box = $('#groups');
  const scroll = box.scrollTop;
  const next = [];
  const used = new Set();
  const splitIds = S.split.mode !== 'single' ? S.split.ids : [];
  const aiTabs = aiFilter ? [] : S.tabs.filter((t) => t.agent && inFolder(t) && !t.pinned && !stripIds.has(t.id));
  if (S.settings.simpleTabs && !S.settings.simpleGroup) {
    box.ondragover = e => { e.preventDefault(); box.classList.add('drop'); };
    box.ondragleave = e => { if (!box.contains(e.relatedTarget)) box.classList.remove('drop'); };
    box.ondrop = e => {
      e.preventDefault(); box.classList.remove('drop');
      const id = Number(e.dataTransfer.getData('text/cue-tab'));
      const t = S.tabs.find(x => x.id === id);
      if (t?.temp) send('tab-temp', {id, on:false});
      else if (t?.agent) send('ai-tab-keep', {id});
      else if (t?.pinned) send('pin', {id, on:false});
    };
    simpleList(box, splitIds, aiTabs);
    box.scrollTop = scroll;
    return;
  }
  const byAI = new Set(aiTabs.map((t) => t.id));
  // With the strip on, the tabs you were just in are across the top, so this row has nothing to add.
  const recent = topStrip() || S.settings.simpleTabs ? [] : S.tabs.filter((t) => here(t) && !t.agent && !t.temp && !stripIds.has(t.id) && t.id !== S.activeId && /^https?:/.test(t.url))
    .sort((a, b) => b.lastActive - a.lastActive).slice(0, 3);
  if (recent.length) {
    const nav = el('nav', 'recent-tabs');
    nav.setAttribute('aria-label', 'Recent tabs');
    nav.append(el('span', '', 'Recent'));
    for (const t of recent) {
      const button = el('button', '', esc(shortName(t)));
      button.title = t.title || t.url;
      button.onclick = () => send('activate', { id: t.id });
      nav.append(button);
    }
    next.push(nav);
  }
  for (const g of S.groups) {
    const list = S.tabs.filter((t) => !t.pinned && !t.temp && !byAI.has(t.id) && !stripIds.has(t.id) && t.group === g.id && here(t));
    if (!list.length) continue;
    const groupKey = JSON.stringify([S.folder, S.space, S.live, list.some((t) => t.id === S.programId) && S.programId,
      list.some((t) => t.id === S.activeId) && S.activeId, g.name, S.collapsed[g.id], splitIds, S.identities,
      list.map(({ blocked, loading, adsOk, canBack, canFwd, ...row }) => row)]);
    used.add(g.id);
    const previous = groupNodes.get(g.id);
    if (previous?.key === groupKey) { next.push(previous.node); continue; }
    const wrap = el('section', 'group' + (S.collapsed[g.id] ? ' closed' : ''));
    const head = el('div', 'ghead', `<span class="caret">▾</span>${esc(g.name)}<span class="n">${list.length}</span>`);
    const anyAudio = list.some((t) => t.audible || t.playing);
    if (anyAudio) {
      const gm = el('button', 'gm', '■'); gm.title = 'Mute every tab in this group';
      gm.onclick = (e) => { e.stopPropagation(); list.forEach((t) => { if (!t.muted) send('mute', { id: t.id }); }); };
      head.insertBefore(gm, head.querySelector('.n'));
    }
    head.draggable = true;
    head.tabIndex = 0;
    head.setAttribute('role', 'button');
    head.setAttribute('aria-expanded', String(!S.collapsed[g.id]));
    head.title = 'Drag to reorder · Option/Alt + ↑ or ↓ to move';
    head.ondragstart = (e) => e.dataTransfer.setData('text/cue-group', g.id);
    head.onkeydown = (e) => {
      if (e.target !== head) return;
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); head.click(); }
      if (!e.altKey || !['ArrowUp', 'ArrowDown'].includes(e.key)) return;
      e.preventDefault();
      const target = e.key === 'ArrowUp' ? wrap.previousElementSibling : wrap.nextElementSibling;
      if (target?.dataset.group) send('group-order', { folder: S.folder, group: g.id, target: target.dataset.group, after: e.key === 'ArrowDown' });
    };
    wrap.dataset.group = g.id;
    head.onclick = () => send('collapse', { group: g.id });
    head.ondragover = (e) => { e.preventDefault(); head.classList.add('drop'); };
    head.ondragleave = () => head.classList.remove('drop');
    // Dragging a pinned tab down onto a group takes it off the strip again.
    head.ondrop = (e) => { e.preventDefault(); e.stopPropagation(); head.classList.remove('drop');
      const group = e.dataTransfer.getData('text/cue-group');
      if (group) { const r = head.getBoundingClientRect(); send('group-order', { folder: S.folder, group, target: g.id, after: e.clientY > r.top + r.height / 2 }); return; }
      const id = Number(e.dataTransfer.getData('text/cue-tab')); if (!id) return; const d = S.tabs.find((x) => x.id === id); if (d && d.pinned) send('pin', { id, on: false }); if (d && d.temp) send('tab-temp', { id, on: false }); if (d && d.agent) send('ai-tab-keep', { id }); send('reorder', { id, group: g.id }); };
    wrap.append(head);
    const ul = el('div', 'tablist');
    for (const t of list) ul.append(tabRow(t, splitIds));
    wrap.append(ul);
    groupNodes.set(g.id, { key: groupKey, node: wrap }); next.push(wrap);
  }
  if (!topStrip()) next.push(tempSection(splitIds));
  if (aiTabs.length) next.push(aiSection(aiTabs, splitIds));
  if (topStrip() && !next.length && !S.folderLocked) next.push(el('div', 'note', 'Tabs you keep live here. Drag one down from the top, or press the arrow on it.'));
  // Dropping a passing tab anywhere in the list keeps it.
  box.ondragover = (e) => { e.preventDefault(); box.classList.add('drop'); };
  box.ondragleave = (e) => { if (!box.contains(e.relatedTarget)) box.classList.remove('drop'); };
  box.ondrop = (e) => {
    e.preventDefault(); box.classList.remove('drop');
    const id = Number(e.dataTransfer.getData('text/cue-tab')); const d = S.tabs.find((x) => x.id === id);
    if (d && d.temp) send('tab-temp', { id, on: false });
  };
  for (const id of groupNodes.keys()) if (!used.has(id)) groupNodes.delete(id);
  syncChildren(box, next);
  box.scrollTop = scroll;
}

// Tabs an AI agent opened, in every Space of this folder, folded into one line at the end of the
// list. They used to be mixed in with the person's own and, never being closed, came to outnumber
// them. The one in front of you, and any an agent is busy in, show even while it is folded.
function aiSection(list, splitIds) {
  const aiKey = S.settings.simpleTabs ? 'sidebar-ai-open' : 'ai-open';
  const open = !!S.collapsed[aiKey];
  const sec = el('section', 'group aisec'); sec.dataset.section = 'ai';
  const head = el('div', 'ghead', `<span class="caret">▾</span>Opened by AI<span class="n">${list.length}</span>`);
  head.tabIndex = 0; head.setAttribute('role', 'button'); head.setAttribute('aria-expanded', String(open));
  const days = Number(S.settings.aiTabDays) || 0;
  tip(head, open ? 'Fold these away' : `Show the ${list.length} tab${list.length === 1 ? '' : 's'} AI agents opened`, days ? `One left alone for ${days} days goes to Library > Archived` : 'They stay until you close them');
  head.onclick = () => send('collapse', { group: aiKey });
  head.onkeydown = (e) => { if (e.target === head && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); head.click(); } };
  const clr = el('button', 'aiclear', 'Put away'); clr.type = 'button';
  tip(clr, 'Put all of these away', 'They go to Library > Archived. Any in use stay.');
  clr.onclick = (e) => { e.stopPropagation(); send('ai-tabs-clear'); };
  head.append(clr); sec.append(head);
  const ul = el('div', 'tablist');
  for (const t of list) if (open || t.id === S.activeId || t.aiBusy) ul.append(tabRow(t, splitIds));
  sec.append(ul);
  return sec;
}

// The second tier: tabs that are just for now. Same folder and sign-ins as the tabs above, but
// cleared when Cue closes (or after the hours set in Settings > Keeping tabs) and never archived.
// Drag a tab here to make it just for now; drag it up into the groups, pin it, or right-click >
// Keep this tab to keep it.
function tempSection(splitIds) {
  const list = S.tabs.filter((t) => t.temp && !t.pinned && !stripIds.has(t.id) && here(t));
  const sec = el('section', 'tempsec' + (list.length ? '' : ' empty'));
  sec.setAttribute('aria-label', 'Just for now');
  const head = el('div', 'thead');
  const title = el('span', 'tt', 'Just for now');
  head.append(title);
  if (list.length) head.append(el('span', 'n', String(list.length)));
  const add = el('button', 'tadd', ICONS.plus || '+'); add.type = 'button';
  tip(add, 'New tab just for now', `${/Mac/i.test(navigator.platform || '') ? '⌥⌘T' : 'Ctrl+Alt+T'} · cleared when its time is up, never archived`);
  add.onclick = (e) => { e.stopPropagation(); send('new-tab', { temp: true }); };
  head.append(add);
  if (list.length) {
    const clr = el('button', 'tclear', 'Clear'); clr.type = 'button';
    tip(clr, `Close these ${list.length} tab${list.length === 1 ? '' : 's'} now`, 'Only idle tabs here close. Reopen Closed Tab restores them.');
    clr.onclick = (e) => { e.stopPropagation(); send('temp-clear', { ids: list.map(t=>t.id) }); };
    head.append(clr);
  }
  sec.append(head);
  const hours = S.settings.tempClear;
  const when = hours === 'quit' || hours == null ? 'cleared when Cue closes' : `cleared after ${hours} hour${Number(hours) === 1 ? '' : 's'}`;
  const sub = el('div', 'tsub', esc(when));
  tip(sub, 'Just for now', 'Change when in Settings > Keeping tabs');
  sec.append(sub);
  const ul = el('div', 'tablist');
  for (const t of list) ul.append(tabRow(t, splitIds));
  sec.append(ul);
  sec.ondragover = (e) => { e.preventDefault(); sec.classList.add('drop'); };
  sec.ondragleave = (e) => { if (!sec.contains(e.relatedTarget)) sec.classList.remove('drop'); };
  sec.ondrop = (e) => {
    e.preventDefault(); sec.classList.remove('drop');
    const id = Number(e.dataTransfer.getData('text/cue-tab'));
    const d = S.tabs.find((x) => x.id === id);
    if (d && !d.temp) send('tab-temp', { id, on: true });
  };
  return sec;
}

// Activation redraws an inactive row. Track its first logo click by tab ID so the
// second click can still rename it after Chromium replaces the DOM node.
let lastLogoClick = null;
function logoClick(e, t, activateTab) {
  e.stopPropagation();
  const now = performance.now();
  const twice = lastLogoClick?.id === t.id && now - lastLogoClick.at < 500 &&
    Math.abs(e.clientX-lastLogoClick.x) < 5 && Math.abs(e.clientY-lastLogoClick.y) < 5;
  lastLogoClick = { id:t.id, at:now, x:e.clientX, y:e.clientY };
  if (!twice && e.detail !== 2) { activateTab(); return; }
  lastLogoClick = null;
  openModal(sheet => {
    sheet.classList.add('tab-rename-sheet');
    const label = el('label', '', 'Rename tab'); label.htmlFor = 'tab-rename-field';
    const form = el('form'), input = el('input'); input.id = 'tab-rename-field'; input.value = t.name || shortName(t); input.maxLength = 60;
    const save = el('button', 'btn', 'Save'); save.type = 'submit';
    form.append(label, input, save); form.onsubmit = ev => { ev.preventDefault(); send('rename', { id:t.id, name:input.value.trim() }); closeModal(); };
    sheet.append(form); setTimeout(() => { input.focus(); input.select(); }, 40);
  });
}
function mediaControl(t, pin = false) {
  const button = el('button', pin ? 'pin-transport' : 'media', t.playing ? '❚❚' : '▶');
  if (t.playing || t.audible) button.classList.add('playing');
  const label = `${t.playing ? 'Pause' : 'Play'} ${shortName(t)}`;
  button.setAttribute('aria-label', label);
  tip(button, label);
  button.onclick = (e) => { e.preventDefault(); e.stopPropagation(); send('media', { id: t.id, cmd: 'toggle' }); };
  return button;
}
function processingBadge(t, pinned = false) {
  const effects = t.mediaEffects;
  const label = effects.map((effect) => effect.label).join(', ');
  const button = el('button', pinned ? 'tab-processing pin-processing' : 'tab-processing');
  button.setAttribute('aria-label', `Music controls for ${shortName(t)}: ${label}`);
  tip(button, label, 'Open the music controls for this tab');
  button.append(el('span', 'processing-label', pinned ? 'FX' : esc(effects.map((effect) => effect.short).join(' · '))));
  button.onclick = (event) => { event.preventDefault(); event.stopPropagation(); send('open-music-tab', { id: t.id }); };
  return button;
}
function tabRow(t, splitIds) {
  const row = el('div', 'tab');
  row.dataset.id = t.id;
  if (t.id === S.activeId) row.classList.add('active');
  if (splitIds.includes(t.id)) row.classList.add('insplit');
  if (t.sleeping) row.classList.add('sleeping');
  if (t.mini) row.classList.add('inmini');
  if (S.live && t.id === S.programId) row.classList.add('onair');
  else if (S.live && t.id === S.activeId) row.classList.add('cued');
  const logo = favEl(t); row.append(logo);
  tip(logo, shortName(t), 'Double-click the logo to rename');
  logo.onclick = e => { if (!e.metaKey && !e.ctrlKey && !e.altKey) logoClick(e, t, () => send('activate', { id:t.id })); };
  const title = el('span', 'title', esc(shortName(t)));
  tip(title, t.title || shortName(t), t.name ? 'Your name for this tab · double-click to change it' : 'Double-click to rename');
  title.ondblclick = (e) => {
    e.stopPropagation();
    inlineEdit({
      hide: title, value: t.name || shortName(t),
      place: (inp) => title.after(inp),
      save: (name) => send('rename', { id: t.id, name }),
    });
  };
  if (t.mediaEffects?.length) {
    row.classList.add('with-processing');
    const label = el('span', 'tab-label');
    label.append(title, processingBadge(t));
    row.append(label);
  } else row.append(title);

  const ctl = el('span', 'ctl');
  if (t.badge) ctl.append(el('span', 'badge', t.badge > 99 ? '99+' : String(t.badge)));
  if (S.live && t.id === S.programId) ctl.append(el('span', 'tally on', 'ON AIR'));
  else if (S.live && t.id === S.activeId) ctl.append(el('span', 'tally cue', 'CUED'));
  else if (t.private) ctl.append(tip(el('span', 'tally priv', 'OFF AIR'), 'Off air', 'This tab is never shown to the class. Right-click to change.'));

  // Handing a tab to Claude Code or Codex used to mean finding a checkbox three levels into a
  // right-click menu, so nobody did it. It is a button on the row now: lit means agents may work
  // in this tab, faint means only he can. A tab an agent opened itself is always lit and cannot be
  // switched off from here - closing it is how you take it back.
  if (!t.private && t.identity !== 'vanish' && !String(t.url || '').startsWith('cue://')) {
    const fixed = t.agent || t.aiSite;
    // The mark used to sit on every row all day and say only "this tab is
    // ALLOWED to be used by an agent", which is not news. Lit now means an agent
    // is working in this tab at this moment. Otherwise it waits out of sight and
    // appears when you point at the row, so the sidebar is tab names and nothing
    // else until you reach for something.
    const ai = el('button', 'aitog' + (t.aiBusy ? ' busy' : t.aiOk ? ' on' : ' idle'), 'AI');
    tip(ai, t.aiBusy ? 'An AI agent is working in this tab right now'
      : t.agent ? 'An AI agent opened this tab, so it can work here'
      : t.aiSite ? `${t.aiSite} is handed to agents for every folder \u00b7 change that in Settings`
      : t.aiOk ? 'Gemini, Claude and Codex may work in this tab \u00b7 click to take it back'
               : 'Only you can use this tab \u00b7 click to hand it to Gemini, Claude and Codex');
    if (fixed) ai.disabled = true;
    else ai.onclick = (e) => { e.stopPropagation(); send('ai-tab', { id: t.id }); };
    ctl.append(ai);
  }

  if (t.mediaCapable || t.playing || t.audible) ctl.append(mediaControl(t));
  // Anything that plays can go into the small floating window, and anything
  // already in it comes back the same way.
  if (t.playing || t.audible || t.mini) {
    const mn = el('button', 'mini' + (t.mini ? ' on' : ''), MINI);
    tip(mn, t.mini ? 'Bring it back into Cue' : 'Mini player \u00b7 keeps playing while you work', '⌃⌘M');
    mn.onclick = (e) => { e.stopPropagation(); send('mini', { id: t.id }); };
    ctl.append(mn);
  }
  const hasSound = t.audible || t.muted || t.playing || t.volume < 1;
  const spk = el('button', 'spk' + (t.muted ? ' muted' : t.audible ? ' live' : ''), t.muted ? SPK.off : SPK.on);
  tip(spk, 'Adjust volume', 'Click for volume and mute');
  spk.setAttribute('aria-label', `Adjust volume for ${shortName(t)}`);
  if (!hasSound) spk.classList.add('idle');
  spk.onclick = (e) => { e.stopPropagation(); openVolPop(t.id, 'held'); };
  spk.onwheel = (e) => wheelStep(t, e);
  row.addEventListener('wheel', altWheel(t), { passive: false });
  ctl.append(spk);

  const up = el('button', 'movet', '↑'); tip(up, 'Move up', '⌥⌘↑');
  up.setAttribute('aria-label', `Move ${shortName(t)} up`);
  up.onclick = (e) => { e.stopPropagation(); send('move-tab', { id: t.id, dir: -1 }); };
  const dn = el('button', 'movet', '↓'); tip(dn, 'Move down', '⌥⌘↓');
  dn.setAttribute('aria-label', `Move ${shortName(t)} down`);
  dn.onclick = (e) => { e.stopPropagation(); send('move-tab', { id: t.id, dir: 1 }); };
  ctl.append(up, dn);

  const x = el('button', 'close', '×'); tip(x, 'Close tab', '⌘W');
  x.onclick = (e) => { e.stopPropagation(); send('close', { id: t.id }); };
  ctl.append(x);
  row.append(ctl);

  row.onclick = (e) => { if (e.metaKey || e.ctrlKey) send('split-add', { id: t.id }); else send('activate', { id: t.id }); };
  row.onauxclick = (e) => { if (e.button === 1) send('close', { id: t.id }); };
  row.oncontextmenu = (e) => { e.preventDefault(); send('tab-menu', { id: t.id }); };
  row.draggable = true;
  row.ondragstart = (e) => { e.dataTransfer.setData('text/cue-tab', String(t.id)); row.classList.add('dragging'); };
  row.ondragend = () => row.classList.remove('dragging');
  row.ondragover = (e) => { e.preventDefault(); row.classList.add('dropbefore'); };
  row.ondragleave = () => row.classList.remove('dropbefore');
  row.ondrop = (e) => {
    e.preventDefault(); e.stopPropagation(); row.classList.remove('dropbefore');
    $('#groups').classList.remove('drop');
    const id = Number(e.dataTransfer.getData('text/cue-tab')); if (!id || id === t.id) return;
    // Dropping between the two tiers moves the tab into that tier.
    const d = S.tabs.find((x) => x.id === id);
    if (d && d.agent && !t.agent) send('ai-tab-keep', { id });
    if (d && !!d.temp !== !!t.temp) send('tab-temp', { id, on: !!t.temp });
    send('reorder', { id, beforeId: t.id });
  };
  return row;
}

// ---------------------------------------------------------------- the top strip
// Tabs that are just for now, across the top. Everything you keep stays on the left. The strip is
// redrawn only when something in it changed, and never while a tab is being dragged along it.
let stripSig = ''; let stripDrag = false;
const stripTabs = () => S.tabs.filter((t) => t.temp && !t.pinned && !t.away && !foldedCopies.has(t.id) && !stripIds.has(t.id) && inSpace(t) && inFolder(t));
function clearsWhen() {
  const h = Number(S.settings.tempClear) || 0;
  return !h ? 'when Cue closes' : h === 24 ? 'a day after you last use them' : `${h} hour${h === 1 ? '' : 's'} after you last use them`;
}
function stripTab(t) {
  const n = el('div', 'ts' + (t.id === S.activeId ? ' active' : '') + (t.sleeping ? ' sleeping' : '') + (t.loading ? ' loading' : ''));
  if (S.live && t.id === S.programId) n.classList.add('onair'); else if (S.live && t.id === S.activeId) n.classList.add('cued');
  n.dataset.id = t.id; n.draggable = true; n.tabIndex = 0;
  n.setAttribute('role', 'tab'); n.setAttribute('aria-selected', String(t.id === S.activeId));
  n.append(favEl(t));
  const title = el('span', 'title', esc(shortName(t))); n.append(title);
  tip(n, t.title || shortName(t), t.muted ? 'Muted' : hostOf(t.url));
  if (t.badge) n.append(el('span', 'badge', t.badge > 99 ? '99+' : String(t.badge)));
  if (t.mediaCapable || t.playing || t.audible) n.append(mediaControl(t));
  if (t.mediaEffects?.length) n.append(processingBadge(t));
  if (t.playing || t.audible || t.muted) {
    const m = el('button', 'ts-btn', t.muted ? SPK.off : SPK.on); m.type = 'button'; m.style.display = 'grid';
    tip(m, t.muted ? `Unmute ${shortName(t)}` : `Mute ${shortName(t)}`);
    m.onclick = (e) => { e.stopPropagation(); send('mute', { id: t.id }); };
    n.append(m);
  }
  const keep = el('button', 'ts-btn ts-keep', ICONS.keep); keep.type = 'button';
  tip(keep, 'Keep this tab', 'It moves to the left and stays until you close it');
  keep.onclick = (e) => { e.stopPropagation(); send('tab-temp', { id: t.id, on: false }); };
  const x = el('button', 'ts-btn ts-close', '×'); x.type = 'button'; tip(x, 'Close tab', '⌘W');
  x.onclick = (e) => { e.stopPropagation(); send('close', { id: t.id }); };
  n.append(keep, x);
  n.onclick = (e) => { if (e.metaKey || e.ctrlKey) send('split-add', { id: t.id }); else send('activate', { id: t.id }); };
  n.onkeydown = (e) => {
    if (e.target !== n) return;
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); send('activate', { id: t.id }); }
    if (e.key === 'ArrowRight' && n.nextElementSibling) n.nextElementSibling.focus();
    if (e.key === 'ArrowLeft' && n.previousElementSibling) n.previousElementSibling.focus();
  };
  n.onauxclick = (e) => { if (e.button === 1) send('close', { id: t.id }); };
  n.oncontextmenu = (e) => { e.preventDefault(); send('tab-menu', { id: t.id }); };
  n.ondragstart = (e) => { stripDrag = true; e.dataTransfer.setData('text/cue-tab', String(t.id)); n.classList.add('dragging'); };
  n.ondragend = () => { stripDrag = false; n.classList.remove('dragging'); stripSig = ''; render(); };
  const after = (e) => { const r = n.getBoundingClientRect(); return e.clientX > r.left + r.width / 2; };
  n.ondragover = (e) => { e.preventDefault(); const a = after(e); n.classList.toggle('dropafter', a); n.classList.toggle('dropbefore', !a); };
  n.ondragleave = () => n.classList.remove('dropbefore', 'dropafter');
  n.ondrop = (e) => {
    e.preventDefault(); e.stopPropagation(); n.classList.remove('dropbefore', 'dropafter');
    $('#tabstrip').classList.remove('drop'); $('#tabstrip').classList.remove('drop');
    const id = Number(e.dataTransfer.getData('text/cue-tab')); if (!id || id === t.id) return;
    const d = S.tabs.find((y) => y.id === id);
    if (d && d.agent) send('ai-tab-keep', { id });
    if (d && !d.temp) send('tab-temp', { id, on: true });
    const next = after(e) ? n.nextElementSibling : n;
    if (next && Number(next.dataset.id) === id) return;
    send('reorder', { id, beforeId: next ? Number(next.dataset.id) : undefined });
  };
  return n;
}
function renderTopStrip() {
  const bar = $('#tabstrip'); const on = topStrip();
  bar.hidden = !on;
  if (!on || stripDrag) { if (!on) stripSig = ''; return; }
  const list = stripTabs();
  const hint = !S.settings.simpleTabs && !S.settings.topTabsHint && !S.folderLocked;
  const sig = JSON.stringify([list.map(({ blocked, adsOk, canBack, canFwd, lastActive, ...t }) => t), S.activeId, S.live, S.programId, S.folderLocked, S.folder, S.identities, S.settings.tempClear, hint]);
  if (sig === stripSig) return;
  stripSig = sig;
  const row = $('#ts-row'); const at = row.scrollLeft; const focused = document.activeElement?.closest?.('.ts')?.dataset.id;
  row.replaceChildren(...list.map(stripTab));
  row.classList.toggle('tight', list.length > 0 && row.clientWidth / list.length < 96);
  row.scrollLeft = at;
  const active = row.querySelector('.ts.active');
  if (active && (active.offsetLeft < row.scrollLeft || active.offsetLeft + active.offsetWidth > row.scrollLeft + row.clientWidth)) active.scrollIntoView({ inline: 'nearest', block: 'nearest' });
  if (focused) row.querySelector(`.ts[data-id="${focused}"]`)?.focus({ preventScroll: true });
  const add = $('#ts-add'); add.disabled = !!S.folderLocked;
  const clr = $('#ts-clear'); clr.hidden = list.length < 2;
  clr.textContent = 'Close idle';
  tip(clr, `Close idle tabs in this Space`, `Left alone, they clear ${clearsWhen()}`);
  const h = $('#ts-hint'); h.hidden = !hint;
  if (hint) {
    h.replaceChildren(el('span', '', `New tabs open here and clear ${esc(clearsWhen())}. Press the arrow on one to keep it on the left.`));
    const ok = el('button', '', 'Got it'); ok.type = 'button'; ok.onclick = () => send('setting', { key: 'topTabsHint', value: true });
    h.append(ok);
  }
}
$('#ts-add').innerHTML = ICONS.plus;
tip($('#ts-add'), 'New tab', '⌘T · just for now, until you keep it');
$('#ts-add').onclick = () => send('new-tab', { temp: true });
$('#ts-clear').onclick = () => send('temp-clear', { ids: stripTabs().map(t=>t.id) });
$('#ts-row').addEventListener('wheel', (e) => { if (!e.deltaX && e.deltaY) { $('#ts-row').scrollLeft += e.deltaY; e.preventDefault(); } }, { passive: false });
$('#tabstrip').ondragover = (e) => { e.preventDefault(); $('#tabstrip').classList.add('drop'); };
$('#tabstrip').ondragleave = (e) => { if (!$('#tabstrip').contains(e.relatedTarget)) $('#tabstrip').classList.remove('drop'); };
$('#tabstrip').ondrop = (e) => {
  e.preventDefault(); $('#tabstrip').classList.remove('drop');
  const id = Number(e.dataTransfer.getData('text/cue-tab')); const d = S.tabs.find((y) => y.id === id); if (!d) return;
  if (d.agent) send('ai-tab-keep', { id });
  if (!d.temp) send('tab-temp', { id, on: true });
  send('reorder', { id });
};

function renderBar() {
  const a = S.tabs.find((t) => t.id === S.activeId);
  $('#back').disabled = !(a && a.canBack);
  $('#fwd').disabled = !(a && a.canFwd);
  if (!editingOmni) $('#omnibox').value = a ? a.url : '';
  const open = !!a && /^http:\/\//i.test(a.url) && !/^http:\/\/(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|\[::1\]|[^/.]+(?:[:/]|$)|[^/:]+\.local(?:[:/]|$))/i.test(a.url);
  $('#notsafe').hidden = !open;
  const oid = $('#omni-id');
  const idKey = a ? a.identity : S.folder;
  const idInfo = S.identities[idKey];
  oid.className = 'omni-id' + (idKey === 'vanish' ? ' vanish' : '');
  oid.style.setProperty('--ring', a ? (a.agent ? 'var(--agent)' : ringColor(a)) : (idInfo ? idInfo.color : ''));
  oid.innerHTML = idInfo ? `<span>${esc(idInfo.name)}</span>` : '';
  oid.title = idInfo ? `${idInfo.name}${S.labels[idKey] ? ` · ${S.labels[idKey]}` : ''} — click to switch account or open this page in another account` : 'Switch account';
  oid.setAttribute('aria-label', oid.title);
  document.querySelectorAll('[data-split]').forEach((b) => b.classList.toggle('on', b.dataset.split === S.split.mode));
  $('#syncscroll').classList.toggle('on', !!S.settings.syncScroll);
  $('#syncplay').classList.toggle('on', !!S.settings.syncPlay);
  const activity = $('#activity');
  const busy = S.downloads.filter((d) => d.state === 'progressing').length;
  const activityLabel = S.live ? (S.settings.showDownloads !== false ? 'Queue & downloads' : 'Queue') : 'Downloads';
  activity.textContent = `${activityLabel}${busy ? ` (${busy})` : ''} ${activityOpen ? '▴' : '▾'}`;
  activity.setAttribute('aria-label', activityLabel);
  const mute = $('#mastermute'), muted = !!S.settings.masterMuted;
  if (mute.dataset.muted !== String(muted)) {
    mute.dataset.muted = String(muted);
    mute.setAttribute('aria-pressed', String(muted));
    mute.title = muted ? 'Unmute Cue' : 'Mute all Cue audio';
    mute.setAttribute('aria-label', mute.title);
    mute.innerHTML = ICON('<path d="M2 6h3l4-3v10l-4-3H2z"/>' + (muted ? '<path d="m11 6 4 4m0-4-4 4"/>' : '<path d="M11.5 5.5q2 2.5 0 5"/>'));
  }
  activity.classList.toggle('on-air', S.live);
  activity.classList.toggle('busy', busy > 0);
  activity.setAttribute('aria-expanded', String(activityOpen));
  $('#livetoggle').checked = S.live;
  $('#take').hidden = !S.live;
  renderShield(a);
}

// The shield in the address bar. It is the only place you ever find out that
// any of the blocking is happening, so it carries the real number for the page
// in front of you and goes grey, not invisible, when nothing was blocked.
function renderShield(a) {
  const btn = $('#shield');
  const on = S.settings.blockAds !== false;
  const show = !!(a && a.url && /^https?:/.test(a.url));
  btn.hidden = !show;
  if (!show) { closeShieldPop(); return; }
  const n = a.blocked || 0;
  btn.classList.toggle('quiet', !n);
  btn.classList.toggle('off', !on || a.adsOk);
  $('#shieldn').textContent = on && !a.adsOk && n ? String(n) : '';
  const site = hostOf(a.url);
  tip(btn, !on ? 'The shield is off' : a.adsOk ? `Ads are allowed on ${site}` : n ? `${n} ad${n === 1 ? '' : 's'} and tracker${n === 1 ? '' : 's'} blocked here` : 'Nothing to block on this page',
    'Click for this site');
}

function closeShieldPop() {
  const pop = $('#shieldpop');
  if (pop.hidden) return;
  pop.hidden = true;
  overlay(false);   // the page is a view of its own, stacked over this one
}

function openShieldPop() {
  const pop = $('#shieldpop');
  if (!pop.hidden) { closeShieldPop(); return; }
  const a = S.tabs.find((t) => t.id === S.activeId);
  if (!a || !a.url) return;
  const site = hostOf(a.url);
  const on = S.settings.blockAds !== false;
  pop.replaceChildren();
  pop.append(el('div', 'sp-n', on && !a.adsOk ? String(a.blocked || 0) : '—'));
  pop.append(el('div', 'sp-what', on && !a.adsOk ? `ads and trackers blocked on this page` : a.adsOk ? `ads are allowed on ${site}` : 'the shield is off'));
  const row = el('label', 'sp-row');
  const box = el('input'); box.type = 'checkbox'; box.checked = !a.adsOk;
  box.onchange = () => { send('ads-here', { block: box.checked, id: a.id }); closeShieldPop(); };
  row.append(box, el('span', '', `Block ads on ${site}`));
  pop.append(row);
  pop.append(el('div', 'note', 'Switch this off if the site breaks. Every other site stays protected.'));
  const more = el('button', 'btn small', 'Shield settings');
  more.onclick = () => { closeShieldPop(); openSettings(); };
  pop.append(more);
  pop.hidden = false;
  overlay(true);
}

function renderContent() {
  const fr = $('#frames'); fr.innerHTML = '';
  const side = S.settings.sideHidden ? 8 : S.sideWidth; const bar = 52 + (topStrip() ? 38 : 0);
  if (S.panes.length > 1) {
    for (const p of S.panes) {
      const f = el('div', 'frame' + (p.id === S.activeId ? ' active' : ''));
      Object.assign(f.style, { left: `${p.rect.x - side}px`, top: `${p.rect.y - bar}px`, width: `${p.rect.width}px`, height: `${p.rect.height}px` });
      fr.append(f);
    }
  }
  const ph = $('#placeholder');
  const a = S.tabs.find((t) => t.id === S.activeId);
  if (S.folderLocked && !a) {
    const nm = folderName(S.folder);
    ph.hidden = false;
    ph.innerHTML = `<div><b style="color:var(--ink)">${esc(nm)} is locked</b>Unlock this account or pick another in the sidebar.<br><button id="ph-unlock" class="btn" type="button" style="margin-top:10px">Unlock ${esc(nm)}</button></div>`;
    const ub = $('#ph-unlock');
    if (ub) ub.onclick = () => send('folder', { name: S.folder });
  }
  else if (S.live && a && (a.id === S.programId || a.host === 'stage')) ph.hidden = true; // shown live below
  else if (a && a.host === 'popout') { ph.hidden = false; ph.innerHTML = '<div><b style="color:var(--ink)">Popped out</b>This tab is in its own window, ready for Zoom or OBS.<br>Close that window to bring it back.</div>'; }
  else ph.hidden = true;
  srSync(S.live && a && !S.folderLocked && (a.id === S.programId || a.host === 'stage') ? a.id : null);
}

// ---------- the tab on air, live and clickable (main/stage-remote.js) ----------
// The page stays in the Stage window for the class; this is its picture, and
// every click, wheel turn and key on the picture goes to the real page.
const SR = { id: null, size: '', moveQueued: null };
const srBox = $('#stageremote'); const srPic = $('#sr-pic'); const srImg = $('#sr-img'); const srKeys = $('#sr-keys');
function srSize() {
  const r = srPic.getBoundingClientRect(); const d = window.devicePixelRatio || 1;
  return { w: Math.round(r.width * d), h: Math.round(r.height * d) };
}
function srSync(id) {
  if (!id) {
    if (SR.id) { send('stage-remote', { id: null }); SR.id = null; SR.size = ''; }
    srBox.hidden = true; srImg.removeAttribute('src'); return;
  }
  srBox.hidden = false;
  const size = srSize(); const key = `${size.w}x${size.h}`;
  if (id !== SR.id) { srImg.removeAttribute('src'); $('#sr-wait').hidden = false; }
  if (id !== SR.id || key !== SR.size) { SR.id = id; SR.size = key; send('stage-remote', { id, size }); }
}
addEventListener('resize', () => { if (SR.id) srSync(SR.id); });
// Where on the picture, as fractions of the picture itself (it is letterboxed
// to keep the Stage's shape, so the black bars do not count).
function srPoint(e) {
  const r = srImg.getBoundingClientRect();
  const nw = srImg.naturalWidth || r.width; const nh = srImg.naturalHeight || r.height;
  const s = Math.min(r.width / nw, r.height / nh); const w = nw * s; const h = nh * s;
  const x0 = r.left + (r.width - w) / 2; const y0 = r.top + (r.height - h) / 2;
  return { fx: (e.clientX - x0) / w, fy: (e.clientY - y0) / h };
}
const srMods = (e) => ({ alt: e.altKey, ctrl: e.ctrlKey, meta: e.metaKey, shift: e.shiftKey });
const srSend = (ev) => { if (SR.id) send('stage-input', { id: SR.id, ev }); };
srImg.addEventListener('pointerdown', (e) => {
  if (!srImg.getAttribute('src')) return;
  e.preventDefault();
  srImg.setPointerCapture(e.pointerId);
  srKeys.focus({ preventScroll: true });
  srSend({ type: 'down', ...srPoint(e), button: e.button, clicks: e.detail || 1, mods: srMods(e) });
});
srImg.addEventListener('pointermove', (e) => {
  if (!srImg.getAttribute('src')) return;
  const queued = !!SR.moveQueued;
  SR.moveQueued = { type: 'move', ...srPoint(e), held: e.buttons & 1 ? 1 : 0, button: 0, mods: srMods(e) };
  if (!queued) requestAnimationFrame(() => { const m = SR.moveQueued; SR.moveQueued = null; if (m) srSend(m); });
});
srImg.addEventListener('pointerup', (e) => {
  if (!srImg.getAttribute('src')) return;
  SR.moveQueued = null;
  srSend({ type: 'up', ...srPoint(e), button: e.button, clicks: e.detail || 1, mods: srMods(e) });
});
srImg.addEventListener('wheel', (e) => {
  e.preventDefault();
  const k = e.deltaMode === 1 ? 40 : e.deltaMode === 2 ? 800 : 1;
  srSend({ type: 'wheel', ...srPoint(e), dx: e.deltaX * k, dy: e.deltaY * k, mods: srMods(e) });
}, { passive: false });
srImg.addEventListener('contextmenu', (e) => e.preventDefault());
srImg.addEventListener('dragstart', (e) => e.preventDefault());
srKeys.addEventListener('focus', () => srPic.classList.add('focus'));
srKeys.addEventListener('blur', () => srPic.classList.remove('focus'));
srKeys.addEventListener('keydown', (e) => {
  e.stopPropagation();
  if (e.isComposing) return;
  // Paste (and dictation, which pastes) arrives as the paste event below.
  if ((e.metaKey || e.ctrlKey) && (e.key === 'v' || e.key === 'V')) return;
  e.preventDefault();
  srSend({ type: 'key', key: e.key, code: e.code, keyCode: e.keyCode, mods: srMods(e) });
});
srKeys.addEventListener('keyup', (e) => {
  e.stopPropagation(); e.preventDefault();
  srSend({ type: 'key', up: true, key: e.key, code: e.code, keyCode: e.keyCode, mods: srMods(e) });
});
srKeys.addEventListener('paste', (e) => {
  e.preventDefault();
  const text = e.clipboardData && e.clipboardData.getData('text/plain');
  if (text) srSend({ type: 'text', text });
});
// Anything typed some other way (dictation, an input method) still reaches the page.
srKeys.addEventListener('input', () => { const v = srKeys.value; srKeys.value = ''; if (v) srSend({ type: 'text', text: v }); });

function renderLive() {
  const box = $('#livebox');
  // Always there, always ready. Off air it is a landing strip: drop a tab on it
  // and that tab goes up, which is the whole gesture — no switch to find first.
  box.hidden = !activityOpen || !S.live;
  if (box.hidden) { $('#lb-title').textContent = ''; $('#lb-thumb').removeAttribute('src'); $('#lb-cue').replaceChildren(); return; } // the Teacher kit off takes the on-air box with it
  box.classList.toggle('off', !S.live);
  const p = S.tabs.find((t) => t.id === S.programId);
  const cued = (S.cue || []).map((id) => S.tabs.find((t) => t.id === id)).filter(Boolean);
  $('#lb-title').textContent = S.live ? (p ? p.title : 'Nothing up yet') : 'Off air';
  $('#lb-end').hidden = !S.live;
  // The picture is what the class is seeing. With nothing up there is nothing
  // to show, and an empty black panel the height of the sidebar says nothing.
  $('#lb-thumb').hidden = !p;
  if (!p) $('#lb-thumb').removeAttribute('src');

  // The cue: the tabs he has lined up, in his order. Drag one in, press TAKE.
  const list = $('#lb-cue'); list.innerHTML = '';
  cued.forEach((t, i) => {
    const row = el('div', 'cu' + (t.id === S.programId ? ' onair' : '') + (t.id === S.cueNext ? ' next' : ''));
    row.append(el('b', 'cun', String(i + 1)));
    row.append(el('span', 'cut', esc(shortName(t) || t.title)));
    const x = el('button', 'cux', '×');
    tip(x, 'Take it out of the cue', 'The tab stays open.');
    x.onclick = (e) => { e.stopPropagation(); send('cue-remove', { id: t.id }); };
    row.append(x);
    tip(row, t.id === S.programId ? 'On air now' : `Cue ${i + 1} · ⇧⌘${i + 1}`,
      t.id === S.programId ? '' : 'Click to put it on air. It is kept awake, so the switch is instant.');
    row.onclick = () => send('take', { id: t.id });
    row.draggable = true;
    row.ondragstart = (e) => e.dataTransfer.setData('text/cue-tab', String(t.id));
    list.append(row);
  });
  if (!cued.length) list.append(el('div', 'cuempty', 'Drag the tabs for this class in here, then press TAKE.'));
  const active = S.tabs.find((t) => t.id === S.activeId);
  $('#queue-add').disabled = !active || active.private || active.agent || cued.some((t) => t.id === active.id);
  $('#queue-add').textContent = cued.some((t) => t.id === S.activeId) ? 'Tab queued' : 'Add current tab';
  $('#lb-take').hidden = false;
  $('#lb-take').disabled = !cued.length && !S.live;

  // How many of the cued tabs share the stage. One is the ordinary stage;
  // two or three put the app beside the notation for the class.
  const lay = $('#lb-lay'); lay.innerHTML = '';
  const on = (S.stageIds || []).length || 1;
  [1, 2, 3].forEach((n) => {
    const b = el('button', on === n && S.live ? 'on' : '', String(n));
    tip(b, n === 1 ? 'One tab on air' : `${n} cued tabs side by side`,
      n === 1 ? '' : `Cue ${Array.from({ length: n }, (_, i) => i + 1).join(', ')} go up together.`);
    b.disabled = cued.length < n;
    b.onclick = () => send('stage-split', { n });
    lay.append(b);
  });
}

// Dropping a tab on the On-air box puts that tab up, turning Live on if it is
// off. The same box, live or not, so the gesture never changes.
(() => {
  const box = $('#livebox');
  box.ondragover = (e) => { e.preventDefault(); box.classList.add('drop'); };
  box.ondragleave = () => box.classList.remove('drop');
  box.ondrop = (e) => {
    e.preventDefault(); box.classList.remove('drop');
    const id = Number(e.dataTransfer.getData('text/cue-tab'));
    // Dropping CUES it. It does not go on air behind his back — TAKE is still
    // the moment the class sees something, and it stays his to press.
    if (id) send('cue-add', { id });
  };
})();

// The AI row. Not a folder and not an account: a filter over the tabs agents
// may work in, wherever they live, with one switch that stops them all.
let aiFilter = false;
function renderAI() {
  const box = $('#airow');
  const n = S.aiCount || 0;
  box.innerHTML = '';
  const b = el('button', 'aifilter' + (aiFilter ? ' on' : ''), '');
  b.append(el('span', 'nm', 'AI agents'));
  b.append(el('span', 'ct', String(n)));
  tip(b, aiFilter ? 'Showing the tabs agents work in' : `${n} tab${n === 1 ? '' : 's'} handed to Claude Code and Codex`,
    'Click to see just those tabs, wherever they live. They are your tabs — agents work in them beside you.');
  b.onclick = () => { aiFilter = !aiFilter; render(); };
  const p = el('button', 'aipause' + (S.aiPaused ? ' on' : ''), S.aiPaused ? 'Resume AI' : 'Pause AI');
  tip(p, S.aiPaused ? 'Agents are on hold' : 'Stop every agent where it stands',
    S.aiPaused ? 'Nothing was taken away. Resume and they carry on in the same tabs.'
      : 'They stop at once and the tabs stay yours. Nothing has to be set up again when you resume.');
  p.onclick = () => send('setting', { key: 'aiPaused', value: !S.aiPaused });
  b.dataset.short = 'AI'; p.dataset.short = S.aiPaused ? '▶' : 'Ⅱ';
  box.append(b, p);
  // Nothing about agents shows until AI tools are switched on in Settings (the port is listening).
  box.hidden = !S.agent.listening || (!n && !S.aiPaused);
}

function renderDownloads() {
  const box = $('#downloads');
  const show = !S.folderLocked && activityOpen && (downloadsRequested || !S.live || S.settings.showDownloads !== false);
  box.hidden = !show;
  box.replaceChildren();
  if (!show) return;
  const busy = S.downloads.filter((d) => d.state === 'progressing');
  const head = el('div', 'dl-head');
  head.append(el('span', 'dl-title', busy.length ? `Downloading ${busy.length}` : 'Downloads'));
  const clear = el('button', 'dl-clear', 'Clear');
  tip(clear, 'Clear this list', 'The files stay in your Downloads folder');
  clear.onclick = () => send('downloads-clear');
  clear.hidden = !S.downloads.some((d) => d.state !== 'progressing');
  const folder = el('button', 'dl-clear', 'Open Downloads');
  folder.onclick = () => send('downloads-folder');
  const actions = el('div', 'dl-acts');
  actions.append(folder, clear);
  head.append(actions);
  box.append(head);

  if (!S.downloads.length) box.append(el('span', 'note', 'No recent downloads'));
  for (const d of S.downloads) {
    const pct = d.total ? Math.min(100, Math.round((d.received / d.total) * 100)) : 0;
    const done = d.state === 'completed';
    const bad = d.state === 'interrupted' || d.state === 'cancelled';
    const r = el('div', `dl${done ? ' done' : ''}${bad ? ' bad' : ''}`);

    const chip = el('span', 'dl-chip', esc(kindShort(d)));
    chip.style.setProperty('--k', KIND_COLOUR[d.kind] || 'var(--muted)');
    r.append(chip);

    const mid = el('span', 'dl-mid');
    mid.append(el('span', 'nm', esc(d.name)));
    mid.append(el('span', 'dl-sub', esc(
      bad ? (d.state === 'cancelled' ? 'Cancelled' : 'Did not finish')
        : done ? `${size(d.total || d.received)} · ${d.kind}`
          : d.total ? `${size(d.received)} of ${size(d.total)}` : size(d.received),
    )));
    if (!done && !bad) {
      const bar = el('span', 'dl-bar');
      const fill = el('span', 'dl-fill');
      // A download whose total nobody knows still has to look alive, so the bar
      // sweeps instead of lying about a percentage.
      if (d.total) fill.style.width = `${pct}%`; else bar.classList.add('unknown');
      bar.append(fill); mid.append(bar);
    }
    r.append(mid);

    const acts = el('span', 'dl-acts');
    if (done) {
      r.title = d.file;
      if (d.look) {
        const look = el('button', 'dl-btn', 'Preview');
        tip(look, 'Look at it here', d.look === 'quicklook' ? 'In Quick Look' : 'In a pane beside the page');
        look.onclick = (e) => { e.stopPropagation(); send('download-preview', { id: d.id }); };
        acts.append(look);
      }
      const open = el('button', 'dl-btn', d.kind === 'Installers' ? 'Install' : 'Open');
      tip(open, d.kind === 'Installers' ? 'Open the installer' : 'Open this file',
        d.kind === 'Installers' ? 'It moves to the Trash a day later' : '');
      open.onclick = (e) => { e.stopPropagation(); send('download-run', { id: d.id }); };
      acts.append(open);
      const show2 = el('button', 'dl-btn', IS_MAC ? 'Show in Finder' : 'Show in folder');
      show2.setAttribute('aria-label', `${show2.textContent}: ${d.name}`);
      show2.onclick = (e) => { e.stopPropagation(); send('download-open', { id: d.id }); };
      acts.append(show2);
    } else if (!bad) acts.append(el('span', 'dl-pct', d.total ? `${pct}%` : ''));
    r.append(acts);
    if (done) r.onclick = () => send('download-open', { id: d.id });
    box.append(r);
  }
}

// ---- the bar that rises under the page when a file arrives, and the preview's title row
const place = (n, r) => Object.assign(n.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.width}px`, height: `${r.height}px` });
const showIn = () => (IS_MAC ? 'Show in Finder' : 'Show in folder');
function fileChip(d) {
  const chip = el('span', 'dl-chip', esc(kindShort(d)));
  chip.style.setProperty('--k', KIND_COLOUR[d.kind] || 'var(--muted)');
  return chip;
}
const dragFile = (n, id) => { n.draggable = true; n.ondragstart = (e) => { e.preventDefault(); send('download-drag', { id }); }; };
function renderPayBar() {
  const p = S.paying; const box = $('#paybar');
  box.hidden = !p; if (!p) return;
  place(box, p.rect); box.dataset.level = p.where.level;
  $('#pb-name').textContent = p.name;
  let sum = ''; if (p.amount != null) { try { sum = new Intl.NumberFormat(undefined, { style: 'currency', currency: p.currency }).format(p.amount); } catch { sum = `${p.currency} ${p.amount}`; } }
  const day = p.renews ? new Date(`${p.renews}T00:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : '';
  $('#pb-due').textContent = [sum, day && `due ${day}`].filter(Boolean).join(' · ');
  $('#pb-where').textContent = p.done ? 'This page says the payment went through. Check it, then mark it paid.' : p.where.text;
  $('#pb-done').classList.toggle('main', p.done);
}
$('#pb-done').onclick = () => send('pay-done');
$('#pb-x').onclick = () => send('pay-close');
tip($('#pb-done'), 'Mark this bill as paid', 'Cue never pays for you. A monthly bill comes back next month.');
let shelfSig = '';
function renderShelf() {
  const box = $('#shelf'); const s = S.shelf;
  box.hidden = !s; if (!s) { shelfSig = ''; return; }
  place(box, s.rect);
  const list = s.ids.map((id) => S.downloads.find((d) => d.id === id)).filter(Boolean);
  const sig = JSON.stringify([list.map((d) => [d.id, d.state, d.total ? Math.round(d.received / d.total * 200) : d.received >> 18]), S.preview?.id]);
  if (sig === shelfSig) return;
  shelfSig = sig;
  $('#shelf-row').replaceChildren(...list.map((d) => {
    const done = d.state === 'completed'; const bad = d.state === 'interrupted' || d.state === 'cancelled';
    const n = el('div', 'sf' + (done ? ' fresh' : '')); n.dataset.id = d.id;
    n.append(fileChip(d));
    const mid = el('span', 'mid'); mid.append(el('span', 'nm', esc(d.name)));
    if (done || bad) mid.append(el('span', 'sub', esc(bad ? (d.state === 'cancelled' ? 'Cancelled' : 'Did not finish') : `${size(d.total || d.received)} · in Downloads`)));
    else {
      const bar = el('span', 'dl-bar'); const fill = el('span', 'dl-fill');
      if (d.total) fill.style.width = `${Math.min(100, d.received / d.total * 100)}%`; else bar.classList.add('unknown');
      bar.append(fill); mid.append(bar, el('span', 'sub', esc(d.total ? `${size(d.received) || '0 KB'} of ${size(d.total)}` : size(d.received) || 'Starting')));
    }
    n.append(mid);
    const act = (label, cls, fn, hint) => { const b = el('button', `shelf-btn ${cls}`, label); b.type = 'button'; b.setAttribute('aria-label', `${label}: ${d.name}`); if (hint) tip(b, hint); b.onclick = fn; n.append(b); };
    if (done) {
      if (d.look && S.preview?.id !== d.id) act('Preview', 'main', () => send('download-preview', { id: d.id }), 'Look at it beside the page');
      else act(d.kind === 'Installers' ? 'Install' : 'Open', d.look ? '' : 'main', () => send('download-run', { id: d.id }));
      act(showIn(), '', () => send('download-open', { id: d.id }));
      dragFile(n, d.id);
    } else if (!bad) act('Cancel', '', () => send('download-cancel', { id: d.id }));
    const x = el('button', 'shelf-x', '×'); x.type = 'button'; x.setAttribute('aria-label', `Take ${d.name} off this bar`); x.onclick = () => send('shelf-close', { id: d.id });
    if (done || bad) n.append(x);
    return n;
  }));
}
$('#shelf-x').onclick = () => send('shelf-close');
$('#shelf-all').onclick = () => send('downloads-folder');
tip($('#shelf-x'), 'Close this bar', 'Your files stay in the Downloads folder');
function renderPreviewHead() {
  const p = S.preview; const h = $('#pvhead'); const g = $('#pvgrip');
  h.hidden = g.hidden = !p; if (!p) return;
  place(g, { x: p.rect.x, y: p.rect.y, width: 8, height: p.rect.height });
  place(h, { x: p.rect.x + 8, y: p.rect.y, width: p.rect.width - 8, height: 40 });
  const d = S.downloads.find((x) => x.id === p.id) || { id: p.id, name: p.name, kind: 'Documents' };
  const nm = $('#pvname');
  if (nm.dataset.id !== String(p.id)) { nm.dataset.id = p.id; nm.replaceChildren(fileChip(d), el('span', '', esc(p.name))); dragFile(nm, p.id); tip(nm, p.name, 'Drag it into a chat, a folder or another app'); }
  $('#pvopen').onclick = () => send('download-run', { id: p.id });
  $('#pvshow').textContent = showIn();
  $('#pvshow').onclick = () => send('download-open', { id: p.id });
}
$('#pvclose').onclick = () => send('preview-close');
tip($('#pvopen'), 'Open in its own app');
tip($('#pvclose'), 'Close the preview', 'Escape does the same');

const KIND_COLOUR = {
  Installers: '#5F40CF', Video: '#C2410C', Audio: '#1F6F8B', Images: '#2E7D4F',
  Documents: '#2A64CC', Archives: '#8A6A1F',
};
// Three or four letters is enough to tell a .dmg from a .wav at a glance, and it
// never needs a picture that might not load.
function kindShort(d) {
  const ext = (/\.([a-z0-9]+)$/i.exec(d.name || '') || [, ''])[1].toUpperCase();
  return ext.slice(0, 4) || 'FILE';
}
function size(n) {
  if (!n) return '';
  const mb = n / 1048576;
  if (mb >= 1024) return `${(mb / 1024).toFixed(1)} GB`;
  if (mb >= 1) return `${mb.toFixed(mb < 10 ? 1 : 0)} MB`;
  return `${Math.max(1, Math.round(n / 1024))} KB`;
}

// ---------------------------------------------------------------- omnibox + suggestions
const ENGINE_HOME = { google: 'https://www.google.com/', images: 'https://images.google.com/', youtube: 'https://www.youtube.com/', pinterest: 'https://www.pinterest.com/', github: 'https://github.com/', claude: 'https://claude.ai/new', chatgpt: 'https://chatgpt.com/' };
const ENGINE_NAMES = { google: 'Google', images: 'Images', youtube: 'YouTube', pinterest: 'Pinterest', github: 'GitHub', claude: 'Claude', chatgpt: 'ChatGPT' };
let sugItems = []; let sugSel = 0;

const openUrl = (url) => () => send('navigate', { text: url, newTab: true });
function libraryHits(r) {
  return [
    ...(r.archived || []).map(x => ({ k: 'Archived', v: x.title || x.url, sourceUrl:x.url, run: () => send('restore-archive', { id: x.id }) })),
    ...r.bookmarks.map((x) => ({ k: 'Bookmark', v: x.title || x.url, url: x.url, run: openUrl(x.url) })),
    ...r.history.map((x) => ({ k: 'History', v: x.title || x.url, url: x.url, run: openUrl(x.url) })),
    ...r.boards.map((x) => ({ k: 'Board', v: x.title || x.url, run: openUrl(x.url) })),
    ...r.apps.map((x) => ({ k: (S.preset && S.preset.appLabel) || 'App', v: x.name, icon: new URL('/favicon.ico', x.url).href, run: openUrl(x.url) })),
    ...r.repos.map((x) => ({ k: 'GitHub', v: x.name, icon: 'https://github.com/favicon.ico', run: openUrl(x.url) })),
  ];
}

// No network lookup while typing. Common names should work in a fresh account too.
// Only exact aliases auto-open. Arbitrary prefixes must never turn into lookalike domains.
const webShortcuts = new Map(Object.entries({
  apple:'apple.com', google:'google.com', gmail:'mail.google.com', youtube:'youtube.com',
  instagram:'instagram.com', whatsapp:'web.whatsapp.com', facebook:'facebook.com',
  github:'github.com', chatgpt:'chatgpt.com', claude:'claude.ai', icloud:'icloud.com',
  spotify:'spotify.com', microsoft:'microsoft.com', netflix:'netflix.com'
}));
let suggestionGeneration = 0;
function addressSuggestions(q, library = []) {
  const term = q.toLowerCase();
  const matching = (name, url) => {
    // A local path can contain com~apple~CloudDocs even for an unrelated document.
    let address = url || '';
    if (/^file:/i.test(address)) {
      address = address.split(/[?#]/)[0].split('/').pop();
      try { address = decodeURIComponent(address); } catch {}
      name = String(name || '').split(/[\\/]/).pop();
    }
    return (name + ' ' + address).toLowerCase().includes(term);
  };
  const rows = S.tabs.filter(t => !t.away && !t.private && t.identity === S.folder && t.space === S.space &&
    t.id !== S.activeId && matching(t.name || t.title, t.url))
    .sort((a,b) => b.lastActive-a.lastActive)
    .map(t => ({ k:'Switch to', v:t.name || t.title || hostOf(t.url), url:t.url, run:()=>send('activate',{id:t.id}) }));
  const hits = [...rows, ...library.filter(x => !/^file:/i.test(x.url || x.sourceUrl) || matching(x.v,x.url || x.sourceUrl))];
  const direct = /^(?:[a-z][\w+.-]*:\/\/|(?:about|file|data|mailto):|localhost(?:[:/?#]|$))/i.test(q) ||
    /^[^\s/?#]+\.(?:[a-z]{2,}|\d+)(?::\d+)?(?:[/?#]\S*)?$/i.test(q);
  const alias = webShortcuts.get(term);
  const open = (v, text, k='Open') => ({ k, v, text, run:()=>send('navigate',{text}) });
  const search = { k:'Search', v:q, run:()=>send('navigate',{text:q,engine:'google'}) };
  const out = [direct ? open(q,q,'Go') : alias ? open(alias,'https://'+alias+'/') : open(q,q,'Search')];
  if (alias || direct) out.push(search);
  const seen = new Set();
  const key = url => { try { return new URL(url).href; } catch { return url; } };
  if (alias || direct) seen.add(key(alias ? 'https://'+alias : (/^[a-z][\w+.-]*:/i.test(q) ? q : 'https://'+q)));
  if (!direct && !alias && /^[a-z0-9-]{2,}$/i.test(q)) {
    const shortcuts = [...webShortcuts].filter(([n])=>n.startsWith(term)).map(([,host])=>'https://'+host);
    const urls = hits.map(x=>x.url).filter(url=>/^https:\/\//.test(url) && hostOf(url).startsWith(term));
    for (const url of [...urls,...shortcuts]) {
      const u = new URL(url);
      if (u.username || u.password || seen.has(u.origin+'/')) continue;
      seen.add(u.origin+'/');
      out.push(open(u.host,u.origin+'/'));
      if (out.length === 3) break;
    }
  }
  for (const row of hits) {
    if (row.url && seen.has(key(row.url))) continue;
    if (row.url) seen.add(key(row.url));
    out.push(row);
    if (out.length >= 7) break;
  }
  // Keep keyboard access to every search engine, including in small windows.
  if (!direct) for (const e of Object.keys(ENGINE_NAMES).slice(1)) out.push({k:ENGINE_NAMES[e],v:q,run:()=>send('navigate',{text:q,engine:e})});
  return out;
}

async function showSuggest() {
  const q = omni.value.trim();
  const generation = ++suggestionGeneration;
  if (!q) { hideSuggest(); return; }
  const folder = S.folder, space = S.space;
  // Replace the previous selection immediately. A fast Enter must use this keystroke.
  drawSuggestions(addressSuggestions(q));
  const lib = await window.cue.invoke('suggest', { q });
  if (generation !== suggestionGeneration || omni.value.trim() !== q || S.folder !== folder ||
      S.space !== space || document.activeElement !== omni || sugSel !== 0) return;
  drawSuggestions(addressSuggestions(q,libraryHits(lib)));
}
function drawSuggestions(items) {
  const box = $('#suggest');
  sugItems = items;
  box.scrollTop = 0;
  sugSel = 0;
  box.innerHTML = '';
  sugItems.forEach((it, i) => {
    const r = el('div', 'sg' + (i === sugSel ? ' sel' : ''), `<span class="k">${esc(it.k)}</span><span class="v">${esc(it.v)}</span>`);
    r.onmousedown = (e) => { e.preventDefault(); it.run(); endEdit(); };
    box.append(r);
  });
  const r = $('.omni').getBoundingClientRect();
  Object.assign(box.style, { left: `${r.left}px`, top: `${r.bottom + 6}px`, width: `${r.width}px` });
  if (box.hidden) { box.hidden = false; overlay(true); }
}
function hideSuggest() { suggestionGeneration++; sugItems = []; const box = $('#suggest'); if (!box.hidden) { box.hidden = true; overlay(false); } }
function moveSel(d) {
  if ($('#suggest').hidden) return;
  sugSel = (sugSel + d + sugItems.length) % sugItems.length;
  [...$('#suggest').children].forEach((c, i) => c.classList.toggle('sel', i === sugSel));
  $('#suggest').children[sugSel]?.scrollIntoView({block:'nearest'});
}
function endEdit() { editingOmni = false; hideSuggest(); $('#engines').hidden = true; $('#omnibox').blur(); render(); }

let overlayCount = 0;
function overlay(on) {
  overlayCount = Math.max(0, overlayCount + (on ? 1 : -1));
  document.body.classList.toggle('overlay', overlayCount > 0);
  send('overlay', { on: overlayCount > 0 });
}

const omni = $('#omnibox');
omni.addEventListener('focus', () => { editingOmni = true; omni.select(); $('#engines').hidden = false; });
omni.addEventListener('blur', () => { setTimeout(() => { if (document.activeElement !== omni) { editingOmni = false; hideSuggest(); $('#engines').hidden = true; render(); } }, 120); });
omni.addEventListener('input', showSuggest);
omni.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowDown') { e.preventDefault(); moveSel(1); }
  else if (e.key === 'ArrowUp') { e.preventDefault(); moveSel(-1); }
  else if (e.key === 'Escape') { endEdit(); }
  else if (e.key === 'Enter' && !e.isComposing) {
    e.preventDefault();
    const q = omni.value.trim();
    const newTab = IS_MAC ? e.metaKey : (e.altKey || e.ctrlKey);
    const row = !$('#suggest').hidden && sugItems[sugSel];
    if (newTab && row?.text) send('navigate', {text:row.text, newTab:true});
    else if (row) row.run();
    // A new tab: Cmd+Enter on a Mac, Alt+Enter or Ctrl+Enter elsewhere (as in Chrome and Edge).
    else if (q) send('navigate', { text: q, newTab });
    endEdit();
  }
});
document.querySelectorAll('#engines button').forEach((b) => {
  // With nothing typed (or the box still showing the page's own address) the button opens that site.
  b.onmousedown = (e) => {
    e.preventDefault();
    const q = omni.value.trim();
    const typed = q && !(omni.selectionStart === 0 && omni.selectionEnd === omni.value.length && /^[a-z][\w+.-]*:\/\//i.test(q));
    send('navigate', typed ? { text: q, engine: b.dataset.engine } : { text: ENGINE_HOME[b.dataset.engine] || 'https://www.google.com/' });
    endEdit();
  };
});

// Drop an image on the bar to find where it came from.
omni.addEventListener('dragover', (e) => e.preventDefault());
omni.addEventListener('drop', async (e) => {
  e.preventDefault();
  const f = e.dataTransfer.files[0];
  if (f && f.type.startsWith('image/')) { await window.cue.invoke('lens-file', { name: f.name, type: f.type, bytes: new Uint8Array(await f.arrayBuffer()) }); return; }
  const url = e.dataTransfer.getData('text/uri-list') || e.dataTransfer.getData('text/plain');
  if (/^https?:/.test(url)) send('navigate', { text: `https://lens.google.com/uploadbyurl?url=${encodeURIComponent(url)}`, newTab: true });
});

// ---------------------------------------------------------------- Cmd+K
// What Cmd+K can do. A kit that is off takes its commands with it, the Spaces are the ones you
// have, and a starting setup adds its own (S.preset.commands); with no setup there are none.
function commands() {
  const k = (S && S.settings && S.settings.kits) || {};
  const on = (kit) => k[kit] !== false;
  const active = S && S.tabs && S.tabs.find((t) => t.id === S.activeId);
  const pageUrl = active && /^https?:\/\//i.test(active.url || '') ? active.url : '';
  const acctCmds = ((S && (S.pickFolders || S.folders)) || []).filter((id) => id !== S.folder && S.identities[id]).map((id) => [
    `Switch account: ${S.identities[id].name}${S.identities[id].locked ? ' (locked)' : ''}`,
    () => send('folder', { name: id }),
  ]);
  const openInCmds = pageUrl ? ((S && (S.pickFolders || S.folders)) || [])
    .filter((id) => id !== 'agent' && id !== S.folder && S.identities[id] && !S.identities[id].locked)
    .map((id) => [`Open this page in ${S.identities[id].name}`, () => send('folder.open-url', { to: id, url: pageUrl })]) : [];
  const lockCmd = S && S.folder && S.folder !== 'agent' && !S.folderLocked
    ? [[`Lock ${folderName(S.folder)}`, () => send('folder.lock-now', { id: S.folder })]]
    : [];
  return [
    ...acctCmds, ...openInCmds, ...lockCmd,
    ...(on('teacher') ? [['Go live', () => send('live', { on: !S.live })]] : []), ['New Vanish tab', () => send('new-tab', { identity: 'vanish' })],
    ['New tab just for now', () => send('new-tab', { temp: true })],
    ['Side by side', () => send('split', { mode: 'cols2' })], ['Grid of four', () => send('split', { mode: 'grid4' })], ['One tab', () => send('split', { mode: 'single' })],
    ['Move in from another browser', () => openImport()], ['Settings', () => openSettings()], ...(on('designer') ? [['Boards', () => send('tool', { name: 'boards' })]] : []),
    ['Bookmarks, history and archived tabs', () => send('tool', { name: 'library' })], ['Bills and alerts', () => send('tool', { name: 'bills' })],
    ...(on('creator') ? [['Thumbnail check', () => send('tool', { name: 'thumbcheck' })]] : []), ['AI side panel', () => send('ai')], ['Ask AI about this page', () => send('ai-ask')],
    ...(on('music') ? [['Music bar', () => send('strip')]] : []),
    ...(on('designer') ? [['Pick a colour', () => send('tool', { name: 'colour' })], ['Find a font', () => send('tool', { name: 'font' })], ['Ruler', () => send('tool', { name: 'ruler' })]] : []),
    ...(on('video') ? [['Save whole page as a picture', () => send('tool', { name: 'fullpage' })], ['Record this tab', () => send('tool', { name: 'record' })], ['Make a GIF', () => send('tool', { name: 'gif' })]] : []),
    ...((S && S.preset && S.preset.commands) || []).filter((c) => /^https:\/\//.test(c.url || '')).map((c) => [c.name, () => send('navigate', { text: c.url, newTab: true })]),
    ...((S && S.spaces) || []).map((n) => [`Space: ${n}`, () => send('space', { name: n })]),
  ];
}

function openPalette() {
  openModal((sh) => {
    sh.classList.add('cmdk');
    const box = el('input'); box.type = 'text'; box.placeholder = 'Find a tab, page, bookmark, app or command'; box.setAttribute('aria-label', 'Find anything');
    const list = el('div', 'cmdlist');
    let items = []; let sel = 0;
    const paint = () => {
      list.innerHTML = '';
      items.forEach((it, i) => {
        const r = el('div', 'sg' + (i === sel ? ' sel' : ''), `<span class="k">${esc(it.k)}</span><span class="v">${it.icon ? `<img src="${esc(it.icon)}" alt="" onerror="this.remove()">` : ''}${esc(it.v)}</span>`);
        r.onclick = () => { closeModal(); it.run(); };
        list.append(r);
      });
    };
    const update = async () => {
      const q = box.value.trim(); const ql = q.toLowerCase();
      const tabs = S.tabs.filter((t) => !t.away && ((t.name || '') + ' ' + t.title + ' ' + t.url).toLowerCase().includes(ql)).sort((a,b) => b.lastActive - a.lastActive).slice(0, q ? 6 : 8)
        .map((t) => ({ k: t.space === S.space ? 'Tab' : t.space, v: t.title, run: () => send('activate', { id: t.id }) }));
      const cmds = commands().filter(([n]) => n.toLowerCase().includes(ql)).slice(0, q ? 5 : 3).map(([n, run]) => ({ k: 'Do', v: n, run }));
      const lib = q ? libraryHits(await window.cue.invoke('suggest', { q })) : [];
      if (box.value.trim() !== q) return;
      const web = q ? [{ k: 'Search', v: q, run: () => send('navigate', { text: q, newTab: true }) }, { k: 'GitHub', v: q, run: () => send('navigate', { text: q, engine: 'github', newTab: true }) }] : [];
      items = [...tabs, ...cmds, ...lib, ...web].slice(0, 14); sel = 0; paint();
    };
    box.oninput = update;
    box.onkeydown = (e) => {
      if (e.key === 'ArrowDown') { e.preventDefault(); sel = (sel + 1) % items.length; paint(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); sel = (sel - 1 + items.length) % items.length; paint(); }
      else if (e.key === 'Enter' && items[sel]) { e.preventDefault(); const it = items[sel]; closeModal(); it.run(); }
    };
    sh.append(box, list);
    update();
    setTimeout(() => box.focus(), 30);
  });
}

// ---------------------------------------------------------------- move in
let reviewId = null;
function passwordImport() {
  const card = el('div','impcard');
  const button = el('button','btn','Import Apple or Chrome passwords…');
  button.onclick = () => { closeModal(); openImport('csv'); };
  card.append(button, el('div','note','Preview duplicates and conflicts before copying. Passkeys and verification codes stay with their provider.'));
  return card;
}
async function openImport(initial = '') {
  const identity = S.folder;
  if (S.folderLocked) return toast('Unlock the destination account first.');
  const receipt = await window.cue.invoke('move-receipt',{identity});
  if (S.folder !== identity || S.folderLocked) return;
  openModal(sh => {
    sh.classList.add('movein');
    const dest = folderName(identity);
    const content = el('div','impcard');
    const foot = el('div','foot');
    const result = el('div','note'); result.setAttribute('role','status');
    const btn = (name,fn) => { const b=el('button','btn',esc(name)); b.type='button'; b.onclick=fn; return b; };
    const line = t => el('p','note',esc(t));
    sh.append(el('h2','',esc('Move in to '+dest)),line('Switch accounts first to choose a different destination. Your original browser stays unchanged.'),content,result,foot);
    const done=btn('Done',closeModal);
    const show = (title,items,actions=[])=>{
      content.replaceChildren(el('b','',esc(title)),...items);
      result.textContent='';
      foot.replaceChildren(...actions,done);
    };
    const call=async(cmd,a={})=>{
      const r=await window.cue.invoke(cmd,{...a,identity});
      if (!sh.isConnected || S.folder!==identity || S.folderLocked) return;
      if (r?.error) {result.textContent=r.error;return;}
      return r;
    };
    const offerUndo = rec => btn('Undo last import',()=>show('Undo in '+dest+'?',[
      line('Remove up to '+rec.count+' additions from '+new Date(rec.at).toLocaleString()+'. Edited entries and pages visited since importing will stay.')
    ],[btn('Cancel',start),btn('Undo import',async e=>{
      e.currentTarget.disabled=true;
      const r=await call('move-undo',{id:rec.id});
      if (r) show('Import undone',[line(r.removed+' additions removed.')]);
    })]));
    const preview=async args=>{
      show('Checking for duplicates…',[],[btn('Back',start)]);
      const r=await call('move-preview',args);
      if(!r) return;
      if(r.canceled) return start();
      reviewId={id:r.id,identity};
      const n=r.bookmarks+r.history+r.tabs+r.passwords;
      const items=[line(r.bookmarks+' bookmarks · '+r.history+' history entries · '+r.tabs+' saved tabs · '+r.passwords+' passwords'),
        line(r.duplicates+' duplicates ignored · '+r.skipped+' unsupported or excluded · '+r.conflicts.length+' password conflicts')];
      if(r.conflicts.length) {
        const details=el('details');
        details.append(el('summary','','Review conflicts · nothing overwritten'));
        for(const c of r.conflicts) details.append(line(c.site+' · '+(c.username||'No username')));
        items.push(details,line('Conflicting logins are skipped. To change a password later, use Settings → Passwords.'));
      }
      if(r.note) items.push(line(r.note));
      if(r.tabs) items.push(line('Find these pages in Library → Bookmarks → Imported tabs.'));
      if(r.passwords) items.push(line('Saved in this account. Paired accounts may offer these logins on sites that share sign-ins.'));
      if(n) items.push(line('Preview expires after three minutes. You can undo the latest import in this account.'));
      const actions=[btn('Back',start)];
      if(n) actions.push(btn('Copy into '+dest,async e=>{
        e.currentTarget.disabled=true;
        const copy=await call('move-apply',{id:r.id});
        if(!copy)return;
        reviewId=null;
        show('Copied into '+dest,[line(copy.bookmarks+' bookmarks · '+copy.tabs+' saved tabs · '+copy.history+' history entries · '+copy.passwords+' passwords'),
          line('Sign in to each website yourself. Remove any unencrypted export file after verifying the copy.')],
          copy.count?[offerUndo({count:copy.count,id:r.id,at:Date.now()})]:[]);
      }));
      show(n+' additions for '+dest,items,actions);
    };
    function cancelReview(){
      if(reviewId) window.cue.invoke('move-cancel',reviewId);
      reviewId=null;
    }
    function choose(kind){
      if(kind==='csv') return show('Apple Passwords or Google Password Manager',[
        line('On Mac, use Passwords → File → Export All Passwords to File. In Chrome, export from Google Password Manager → Settings.'),
        line('Select both CSV files together to compare them before importing. Conflicting passwords stay out. Keep exports off cloud storage and delete them after checking the import.'),
        line('Only website, username and password are copied. Passkeys, notes and verification codes stay with their provider.')
      ],[btn('Back',start),btn('Choose password CSV files…',()=>preview({kind}))]);
      const what={};
      const items=[];
      const option=(key,label,on)=>{
        const l=el('label','move-check'); const box=el('input'); box.type='checkbox';
        what[key]=box.checked=on; box.onchange=()=>{what[key]=box.checked;};
        l.append(box,document.createTextNode(' '+label)); items.push(l);
      };
      if(kind==='zip'){
        items.push(line('In Safari, choose File → Export Browsing Data. Keep the ZIP outside cloud storage and delete it after checking the copy.'));
        option('bookmarks','Bookmarks',true);
        if(S.recordHistory) option('history','History from one profile',false);
        option('passwords','Website passwords',false);
        items.push(line('Passkeys, verification codes and cards stay with Apple. Anyone with the export can read it.'));
        return show('Safari export',items,[btn('Back',start),btn('Choose ZIP…',()=>preview({kind,what}))]);
      }
      const {b,p}=kind;
      option('bookmarks','Bookmarks',true);
      if(b.id!=='safari'){
        option('tabs','Save open tabs in a bookmark folder',true);
        if(S.recordHistory)option('history','Browsing history',false);
        if(!/Win/i.test(navigator.platform))option('passwords','Passwords · may prompt for keychain access',false);
      } else items.push(line('If your Mac limits access, choose a Safari export instead.'));
      items.push(line('Sign in again in Cue. For supported sites the separate Chrome sign-in command remains available.'));
      show(b.name+' · '+(p.email||p.name||'Default'),items,[btn('Back',start),btn('Preview',()=>preview({browser:b.id,profile:p.dir,what}))]);
    }
    async function browsers(){
      show('Finding browsers…',[]);
      const list=await call('import-find'); if(!list)return;
      const items=[];
      for(const b of list) for(const p of b.profiles) items.push(btn(b.name+' · '+(p.email||p.name||'Default'),()=>choose({b,p})));
      show('Choose a profile',items.length?items:[line('No supported profile found. Choose a file instead.')],[btn('Back',start)]);
    }
    function start(){
      cancelReview();
      const items=[btn('Browser on this computer',browsers),btn('Apple or Chrome passwords',()=>choose('csv')),btn('Bookmarks HTML…',()=>preview({kind:'html'}))];
      if(IS_MAC)items.push(btn('Safari browsing data…',()=>choose('zip')));
      items.push(line('Preview first. Existing passwords and bookmarks are kept. Active sign-ins are never copied by this assistant.'));
      show('Where are you moving from?',items,receipt?.id?[offerUndo(receipt)]:[]);
    }
    if(initial==='csv') choose('csv'); else start();
  });
}

// ---------------------------------------------------------------- colours
function showPalette(colors) {
  openModal((sh) => {
    sh.append(el('h2', '', colors.length > 1 ? 'Palette' : 'Colour'));
    const row = el('div', 'swatches');
    colors.forEach((c) => {
      const b = el('button', 'swatch', `<i style="background:${esc(c)}"></i><span>${esc(c)}</span>`);
      b.title = 'Copy'; b.onclick = () => { navigator.clipboard.writeText(c); toast(`Copied ${c}`); };
      row.append(b);
    });
    sh.append(row, el('div', 'note', colors.length > 1 ? 'Click a colour to copy it.' : 'Copied. Click to copy again.'));
    const foot = el('div', 'foot'); const done = el('button', 'btn', 'Done'); done.onclick = closeModal; foot.append(done); sh.append(foot);
  });
}

// ---------------------------------------------------------------- tab recording
let rec = null;
async function startRecording() {
  if (rec) { toast('Already recording.'); return; }
  // This call sat outside the try below, so anything it threw killed recording
  // silently: no file, no message, nothing to tell you it had not started.
  let info = null;
  try { info = await window.cue.invoke('rec-start'); }
  catch (e) { toast(`Recording could not start: ${e && e.message ? e.message : e}`); return; }
  if (!info) { toast('Open a tab first.'); return; }
  // The session exists from this moment, so a stop pressed while the capture is
  // still being granted finds something to cancel instead of silently doing
  // nothing and leaving the capture stream running.
  const session = { info, stream: null, recorder: null, chunks: [], stopped: false, startedAt: 0 };
  rec = session;
  try {
    const stream = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 60 }, audio: true });
    session.stream = stream;
    if (session.stopped) { teardown(session); return; }
    const type = ['video/webm;codecs=vp9,opus', 'video/webm', 'video/mp4'].find((x) => MediaRecorder.isTypeSupported(x));
    const recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 12000000, audioBitsPerSecond: 256000 });
    session.recorder = recorder;
    recorder.ondataavailable = (e) => { if (e.data.size) session.chunks.push(e.data); };
    recorder.onerror = (e) => { teardown(session); toast(`Recording stopped: ${e.error ? e.error.name : 'error'}`); };
    recorder.onstop = async () => {
      const tracks = stream.getTracks();
      tracks.forEach((x) => x.stop());
      if (rec === session) rec = null;
      try {
        const blob = new Blob(session.chunks, { type });
        // An mp4 whose only chunk is the header is not a video. Saving it is
        // worse than saying nothing was captured, because the file looks real.
        if (blob.size < 4096) { await window.cue.invoke('rec-cancel'); toast('Nothing was captured — the recording was too short.'); return; }
        const buffer = new Uint8Array(await blob.arrayBuffer());
        await window.cue.invoke('rec-save', { title: session.info.title, buffer, ext: type.startsWith('video/mp4') ? 'mp4' : 'webm' });
      } catch (e) {
        try { await window.cue.invoke('rec-cancel'); } catch {}
        toast(`Could not save the recording: ${e && e.message ? e.message : e}`);
      }
    };
    recorder.start(1000);
    session.startedAt = Date.now();
    toast('Recording this tab with its sound.');
  } catch (e) {
    teardown(session);
    toast(`Recording could not start: ${e && e.message ? e.message : e}`);
  }
}

function teardown(session) {
  session.stopped = true;
  if (session.stream) session.stream.getTracks().forEach((x) => x.stop());
  if (rec === session) rec = null;
  window.cue.invoke('rec-cancel');
}

async function stopRecording() {
  const session = rec;
  if (!session) return;
  session.stopped = true;
  // Capture was asked for but has not been granted yet: there is no recorder to
  // stop, so tear the session down rather than leaving the stream live.
  if (!session.recorder) { teardown(session); toast('Recording cancelled.'); return; }
  if (session.recorder.state === 'inactive') return;
  // MediaRecorder writes an mp4 header first and the frames later. Stopping
  // within that window produced a header-only or audio-only file, so flush
  // what has been encoded and give a very short take time to hold a frame.
  const held = Date.now() - session.startedAt;
  if (held < 1200) await new Promise((r) => setTimeout(r, 1200 - held));
  try { session.recorder.requestData(); } catch {}
  await new Promise((r) => setTimeout(r, 120));
  session.recorder.stop();
}

// ---------------------------------------------------------------- music bar
const M = { speed: 100, semi: 0, loop: false, data: {}, marksOpen: false, dragging: false };
const mediaTime = (value, precise = false) => {
  const seconds = Math.max(0, precise ? Math.round((value || 0) * 10) / 10 : Math.floor(value || 0));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds / 60) % 60;
  const tail = precise ? (seconds % 60).toFixed(1).padStart(4, '0') : String(seconds % 60).padStart(2, '0');
  return (hours ? hours + ':' + String(minutes).padStart(2, '0') : String(minutes)) + ':' + tail;
};
function musicEligible(data = M.data) {
  return !!S?.settings.kits.music && (data.synth || data.kind === 'music' || (data.kind === 'unknown' && data.approved));
}
function renderMusicVisibility() {
  const data = M.data, eligible = musicEligible();
  document.querySelectorAll('.music-group').forEach(group => { group.hidden = !eligible; });
  $('.metro-controls').hidden = !S?.settings.kits.music || (!eligible && !!data.available);
  $('#metro-follow').hidden = !eligible || !data.available;
  $('.practice-timeline').hidden = !data.available || !data.duration || !data.seekable;
  const canChoose = S?.settings.kits.music && data.available && data.kind === 'unknown';
  $('#use-music-controls').hidden = !canChoose;
  $('#use-music-controls').textContent = data.approved ? 'Hide music controls' : 'Use music controls';
  $('#media-note').textContent = data.available && !eligible && S?.settings.kits.music
    ? (data.kind === 'spoken' ? 'Spoken audio' : 'Music type unconfirmed') : '';
  $('[data-t="frame"]').hidden = !S?.settings.kits.video || !data.video;
}
function renderMusicMarks(data) {
  const box = $('#music-marks'), toggle = $('#music-marks-toggle');
  const marks = data.marks || [];
  toggle.hidden = !marks.length;
  toggle.textContent = `Marks (${marks.length})`;
  toggle.setAttribute('aria-expanded', String(M.marksOpen));
  box.hidden = !M.marksOpen || !marks.length;
  const signature = marks.map(m => `${m.time}|${m.url}`).join('\n');
  if (box.dataset.signature === signature) return;
  box.dataset.signature = signature;
  box.replaceChildren(...marks.map((mark) => {
    const go = el('button', 'track-mark', esc(mark.label));
    go.title = 'Jump to ' + mark.label;
    go.onclick = () => { music('seek', mark.time); practiceFeedback('Jumped to ' + mark.label); };
    return go;
  }));
  if (marks.length) {
    const clear = el('button', '', 'Clear marks');
    clear.onclick = () => { send('clear-media-marks'); practiceFeedback('Marks cleared'); };
    box.append(clear);
  }
}
function showMusic(data) {
  if (M.data.key !== data.key) M.marksOpen = false;
  M.data = data;
  const transport = $('#music-transport'), playing = !!data.playing;
  transport.disabled = !data.available;
  transport.textContent = playing ? '❚❚' : '▶';
  transport.classList.toggle('on', playing);
  transport.title = playing ? 'Pause media' : 'Play media';
  transport.setAttribute('aria-label', transport.title);
  $('#music-title').textContent = data.available || data.synth ? (data.title || 'Current media') : 'No media';
  $('#music-description').textContent = data.available ? [data.artist, playing ? 'Playing' : 'Paused'].filter(Boolean).join(' · ') : '';
  M.loop = !!data.loop; M.speed = Math.round((data.speed || 1) * 100); M.semi = data.semis || 0;
  $('#m-speed').textContent = M.speed + '%';
  $('#m-semi').textContent = M.semi ? `${M.semi > 0 ? '+' : '−'}${Math.abs(M.semi)} st` : 'Original';
  $('#m-loop').textContent = M.loop ? 'Loop on' : 'Loop off';
  $('#m-loop').setAttribute('aria-pressed', String(M.loop));
  $('#m-loop').classList.toggle('on', M.loop);
  $('#m-loop').disabled = data.a == null || data.b == null;
  $('[data-m="clear"]').disabled = data.a == null && data.b == null;
  for (const name of ['speed-', 'speed+']) $(`[data-m="${name}"]`).disabled = !data.speedControl;
  for (const name of ['semi-', 'semi+']) $(`[data-m="${name}"]`).disabled = !data.pitchControl && !data.synth;
  for (const point of ['a', 'b']) {
    const button = $(`[data-m="${point}"]`);
    button.textContent = data[point] == null ? 'Set ' + point.toUpperCase() : point.toUpperCase() + ' ' + mediaTime(data[point], true);
    button.disabled = !data.seekable;
  }
  const seek = $('#media-seek'), span = data.duration || 1;
  seek.disabled = !data.seekable;
  if (!M.dragging) { seek.max = span; seek.value = data.position || 0; }
  paintTimeline(Number(seek.value));
  $('#music-duration').textContent = mediaTime(data.duration);
  renderMusicVisibility();
  renderMusicMarks(data);
  metronome.setTrack(musicEligible(data) && !!data.available && !!S?.strip);
}
function paintTimeline(position) {
  const d = M.data, duration = d.duration || 1, relative = (p) => `${100 * Math.min(1, Math.max(0, p / duration))}%`;
  $('#music-position').textContent = mediaTime(position);
  $('.media-track').style.setProperty('--progress', relative(position));
  $('.media-track').style.setProperty('--loop-start', relative(d.a || 0));
  $('.media-track').style.setProperty('--loop-end', relative(d.b || 0));
  $('.loop-region').hidden = d.a == null || d.b == null;
  $('.loop-region').classList.toggle('enabled', !!d.loop);
  $('.point-a').hidden = d.a == null;
  $('.point-b').hidden = d.b == null;
}
let practiceFeedbackTimer;
function practiceFeedback(message) {
  clearTimeout(practiceFeedbackTimer);
  $('#practice-feedback').textContent = message;
  practiceFeedbackTimer = setTimeout(() => { $('#practice-feedback').textContent = ''; }, 2200);
}
function music(op, value) { send('music', { op, value }); }
document.querySelectorAll('[data-m]').forEach((b) => {
  b.onclick = () => {
    const m = b.dataset.m;
    if (m === 'speed-' || m === 'speed+') {
      M.speed = Math.max(25, Math.min(200, M.speed + (m === 'speed+' ? 5 : -5)));
      music('speed', M.speed / 100);
    } else if (m === 'semi-' || m === 'semi+') {
      M.semi = Math.max(-12, Math.min(12, M.semi + (m === 'semi+' ? 1 : -1)));
      music('transpose', M.semi);
    } else if (m === 'loop') music('loop', !M.loop);
    else {
      music(m);
      if (m === 'clear') practiceFeedback('Loop cleared');
      if (m === 'reset') practiceFeedback('Practice settings reset');
    }
  };
});
document.querySelectorAll('[data-t]').forEach((b) => { b.onclick = () => send('tool', { name: b.dataset.t }); });
$('#music-marks-toggle').onclick = () => { M.marksOpen = !M.marksOpen; renderMusicMarks(M.data); };
$('#use-music-controls').onclick = () => music('approve', !M.data.approved);
$('#media-seek').onpointerdown = () => { M.dragging = true; };
$('#media-seek').onpointercancel = () => { M.dragging = false; paintTimeline(M.data.position || 0); };
$('#media-seek').onpointerup = () => { M.dragging = false; };
$('#media-seek').oninput = (e) => paintTimeline(Number(e.target.value));
$('#media-seek').onchange = (e) => { M.dragging = false; music('seek', Number(e.target.value)); };
new ResizeObserver(() => {
  const height = $('#strip').offsetHeight;
  if (height) send('strip-height', { height });
}).observe($('#strip'));
$('#music-transport').onclick = () => music('toggle');
let practiceHover = '';
function setPracticeHover(zone) {
  if (zone === practiceHover) return;
  practiceHover = zone;
  send('practice-hover', { zone });
}
for (const group of document.querySelectorAll('[data-hover]')) {
  group.addEventListener('pointerenter', () => setPracticeHover(group.dataset.hover));
  group.addEventListener('pointerleave', () => setPracticeHover(''));
}
function practiceKey(key) {
  if (!S?.strip || !S.settings.kits.music) return false;
  const zone = document.querySelector('[data-hover]:hover')?.dataset.hover;
  if (zone === 'tempo' && key.toLowerCase() === 't') $('#metro-tap').click();
  else if (zone === 'transpose' && ['+', '=', '-'].includes(key)) {
    document.querySelector(key === '-' ? '[data-m="semi-"]' : '[data-m="semi+"]').click();
  } else return false;
  return true;
}
window.addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey || e.repeat || e.isComposing ||
      e.target.closest?.('input,textarea,select,[contenteditable="true"]')) return;
  if (practiceKey(e.key)) { e.preventDefault(); e.stopImmediatePropagation(); }
}, true);
$('#musicbtn').onclick = () => send('strip');
$('#aibtn').onclick = () => send('ai');
$('#aiclose').onclick = () => send('ai');
$('#aisend').onclick = () => send('ai-send-tab');
$('#aiask').onclick = () => send('ai-ask');
$('#aiswitch').onchange = (e) => send('ai', { which: e.target.value });
$('#peekclose').onclick = () => send('peek-close');
$('#peekkeep').onclick = () => send('peek-keep');
$('#recbtn').onclick = stopRecording;
$('#findany').onclick = openPalette;
$('#openboards').onclick = () => send('tool', { name: 'boards' });
$('#openlibrary').onclick = () => send('tool', { name: 'library' });
$('#openbills').onclick = () => send('tool', { name: 'bills' });

// ---------------------------------------------------------------- save password
let credOverlay = false;
function credBar(d) {
  const box = $('#credbar'); box.innerHTML = ''; box.hidden = false;
  if (S && S.settings && S.settings.sideHidden) send('side-reveal', { on: true });
  const floating = document.body.classList.contains('rail');
  if (floating && !credOverlay) { credOverlay = true; overlay(true); }
  box.append(el('div', '', `Save password for <b>${esc(hostOf(d.origin))}</b>?`));
  if (d.username || d.folder) box.append(el('div', 'note', esc([d.username, d.folder ? `in ${d.folder}` : ''].filter(Boolean).join(' · '))));
  const row = el('div', 'credrow');
  const close = () => {
    box.hidden = true;
    if (credOverlay) { credOverlay = false; overlay(false); }
    if (S && S.settings && S.settings.sideHidden) send('side-reveal', { on: false });
  };
  const yes = el('button', 'btn', 'Save'); yes.onclick = () => { send('cred-save', {}); close(); };
  const auto = el('button', 'btn', 'Save, auto sign-in'); auto.title = 'Cue signs you in on this site by itself'; auto.onclick = () => { send('cred-save', { auto: true }); close(); };
  const no = el('button', 'btn', 'Never'); no.onclick = () => { send('cred-never'); close(); };
  const later = el('button', 'icon', '×'); later.setAttribute('aria-label', 'Not now'); later.onclick = () => { send('cred-dismiss'); close(); };
  row.append(yes, auto, no, later); box.append(row);
}

// ---------------------------------------------------------------- find
const find = $('#findinput');
function openFind() { $('#findbar').hidden = false; find.focus(); find.select(); }
function closeFind() { $('#findbar').hidden = true; $('#findcount').textContent = ''; send('find', { stop: true }); }
find.addEventListener('input', () => send('find', { text: find.value }));
find.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') send('find', { text: find.value, next: true, forward: !e.shiftKey });
  if (e.key === 'Escape') closeFind();
});

// ---------------------------------------------------------------- buttons
// The + on the left opens a tab to keep; the + in the strip at the top opens one just for now.
$('#newtab').onclick = () => send('new-tab', { temp: false });
$('#omni-id').onclick = () => send('omni-account-menu');
$('#back').onclick = () => send('back');
$('#fwd').onclick = () => send('forward');
$('#reload').onclick = () => send('reload');
$('#shield').onclick = (e) => { e.stopPropagation(); hideTip(); openShieldPop(); };
document.addEventListener('click', (e) => {
  const pop = $('#shieldpop');
  if (!pop.hidden && !pop.contains(e.target) && e.target.closest('#shield') === null) closeShieldPop();
});
document.querySelectorAll('[data-split]').forEach((b) => { b.onclick = () => send('split', { mode: b.dataset.split }); });
$('#syncscroll').onclick = () => send('setting', { key: 'syncScroll', value: !S.settings.syncScroll });
$('#syncplay').onclick = () => send('setting', { key: 'syncPlay', value: !S.settings.syncPlay });
$('#activity').onclick = () => {
  activityOpen = !activityOpen;
  downloadsRequested = false;
  send('activity-open', { on: activityOpen });
  if (activityOpen && (S.settings.sideHidden || document.body.classList.contains('rail'))) {
    send('setting', { key: 'sideHidden', value: false });
    if (document.body.classList.contains('rail')) send('side-width', { w: 260 });
  }
  render();
};
$('#livetoggle').onchange = (e) => send('live', { on: e.target.checked });
$('#take').onclick = () => send('take');
$('#queue-add').onclick = () => send('cue-add', { id: S.activeId });
$('#lb-take').onclick = () => send('take');
$('#lb-end').onclick = () => send('live', { on: false });
$('#opensettings').onclick = () => openSettings();

let toastTimer;
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); if (S && S.settings.sideHidden) { send('side-reveal', { on: true }); clearTimeout(hideTimer); hideTimer = setTimeout(() => send('side-reveal', { on: false }), 3000); } clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 2800); }

// ---------------------------------------------------------------- modals
function openModal(build) {
  const m = $('#modal'); m.innerHTML = '';
  const sheet = el('div', 'sheet'); build(sheet);
  // A panel you cannot see how to shut is a trap. There is a cross in the
  // corner, Escape closes it, and so does clicking the page behind.
  const x = el('button', 'sheetx', '\u00d7');
  tip(x, 'Close', 'Escape also closes this');
  x.onclick = () => closeModal();
  sheet.prepend(x);
  m.append(sheet); m.hidden = false; overlay(true);
  m.onclick = (e) => { if (e.target === m) closeModal(); };
}
function closeModal() {
  if (reviewId) { window.cue.invoke('move-cancel',reviewId); reviewId=null; }
  const m = $('#modal');
  if (m.hidden) return;
  if (sharePending) { send('share-choose', { requestId: sharePending }); sharePending = null; }
  if (authPending) { send('auth-reply', { requestId: authPending, cancel: true }); authPending = null; }
  m.hidden = true; m.innerHTML = ''; overlay(false);
}
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#modal').hidden) { closeModal(); } });

// ---------------------------------------------------------------- settings
// Settings is a list of rooms on the left and one room at a time on the right, sized to fit a
// laptop screen: the room list stays put and only the room scrolls. Every room opens with one
// short line; anything longer waits behind a small "?" that opens in place. The search box above
// the rooms finds a setting by its words in every room at once.
let indexing = false; // true while Settings reads every room for the search box: nothing is asked of the main side
const ask = (cmd, a) => (indexing ? new Promise(() => {}) : window.cue.invoke(cmd, a));
const MAC_KEYS = /Mac/i.test(navigator.platform || '');
let fieldN = 0;
const fieldId = () => `sf${++fieldN}`;

// A small "?" and the words it opens, under the row it belongs to.
function helpPair(text) {
  const b = el('button', 'qhelp', '?'); b.type = 'button';
  b.setAttribute('aria-label', 'More about this'); b.setAttribute('aria-expanded', 'false');
  const n = el('div', 'note help', esc(text)); n.hidden = true;
  b.onclick = (e) => { e.preventDefault(); e.stopPropagation(); n.hidden = !n.hidden; b.classList.toggle('on', !n.hidden); b.setAttribute('aria-expanded', String(!n.hidden)); };
  return [b, n];
}
// The one sentence a room opens with, and its "?".
function intro(p, line, more) {
  const box = el('div', 'intro');
  box.append(el('span', '', esc(line)));
  p.append(box);
  if (more) { const [b, n] = helpPair(more); box.append(b); p.append(n); }
}
const heading = (p, text) => p.append(el('h3', '', esc(text)));
// One setting: its name on the left (and a "?" when there is more to say), the control on the right.
function settingRow(label, input, help, hint) {
  const r = el('div', 'srow unit');
  const left = el('div', 'slab');
  const l = el('label', '', esc(label));
  const field = !input ? null : /^(INPUT|SELECT|TEXTAREA)$/.test(input.tagName) ? input : input.querySelector('input, select, textarea');
  if (field) { field.id = field.id || fieldId(); l.htmlFor = field.id; }
  left.append(l);
  let note = null;
  if (help) { const [b, n] = helpPair(help); left.append(b); note = n; }
  if (hint) left.append(el('div', 'hint', esc(hint)));
  const ctl = el('div', 'sctl');
  if (input) ctl.append(input);
  r.append(left, ctl);
  if (note) r.append(note);
  return r;
}
// An on/off setting is a switch, and switches sit two to a line.
function toggle(key, val, label, help, onChange) {
  const r = el('div', 'tg unit');
  const i = el('input', 'switch'); i.type = 'checkbox'; i.checked = !!val; i.id = fieldId(); i.setAttribute('role', 'switch');
  i.onchange = onChange ? () => onChange(i.checked, i) : () => send('setting', { key, value: i.checked });
  const l = el('label', '', esc(label)); l.htmlFor = i.id;
  r.append(l);
  let note = null;
  if (help) { const [b, n] = helpPair(help); r.append(b); note = n; } else r.append(el('span'));
  r.append(i);
  if (note) r.append(note);
  return r;
}
function toggles(p, ...items) { const g = el('div', 'tgrid'); g.append(...items.filter(Boolean)); p.append(g); return g; }
// The technical knobs, out of the way until asked for.
function advanced(p, build) {
  const d = el('details', 'adv'); d.append(el('summary', '', 'Advanced'));
  const box = el('div', 'advbox'); build(box); d.append(box); p.append(d);
  return d;
}
// A line under an action that says what happened, so Settings never has to close to tell you.
function said(node) {
  const s = el('span', 'said'); s.setAttribute('role', 'status');
  node.append(s);
  return (msg, bad) => { s.textContent = msg || ''; s.classList.toggle('bad', !!bad); };
}
// A button that asks once, in place, before it does something that cannot be undone.
function confirmButton(label, question, run) {
  const b = el('button', 'btn danger', esc(label)); b.type = 'button';
  let sure = false; let timer = null;
  b.onclick = async () => {
    if (!sure) { sure = true; b.textContent = question; b.classList.add('sure'); timer = setTimeout(() => { sure = false; b.textContent = label; b.classList.remove('sure'); }, 5000); return; }
    clearTimeout(timer); b.disabled = true;
    await run();
  };
  return b;
}
function choice(key, val, opts) {
  const c = el('select');
  const numeric = opts.every(([v]) => typeof v === 'number');
  if (!opts.some(([v]) => String(v) === String(val)) && val !== undefined && val !== null && val !== '') opts = [...opts, [val, String(val)]];
  opts.forEach(([v, n]) => { const o = el('option', '', esc(n)); o.value = String(v); o.selected = String(v) === String(val); c.append(o); });
  c.onchange = () => send('setting', { key, value: numeric ? Number(c.value) : c.value });
  return c;
}
function text(key, val, ph, type = 'text', cls = '') {
  const i = el('input', cls); i.type = type; i.value = val ?? ''; i.placeholder = ph || '';
  i.onchange = () => send('setting', { key, value: type === 'number' ? Number(i.value) : i.value });
  return i;
}
// A number with its unit after it: [ 15 ] minutes.
function amount(input, unit) { const w = el('span', 'amount'); w.append(input, el('span', 'unitword', esc(unit))); return w; }
const folderName = (id) => ((S.identities || {})[id] || {}).name || id;

let settingsRoom = 'tabs';
function settingsRooms(lockTarget) {
  const s = S.settings;
  const key = (n) => (MAC_KEYS ? `Command-${n}` : `Ctrl-${n}`);
  return [
    { id: 'tabs', name: 'Tabs and sound', line: 'How new tabs open, and which ones may make a sound.',
      more: 'Pinned apps sit in the strip at the top of the sidebar, one of each per account. Right-click any tab to pin or unpin it.',
      build: (p) => {
        heading(p, 'Sound');
        p.append(settingRow('Apps that open silent', text('muteSites', (s.muteSites || []).join(', '), 'web.whatsapp.com', 'text', 'wide'),
          'Sites listed here open muted. You can still unmute any tab by hand; this only decides how it starts. Separate sites with a comma.'));
        p.append(settingRow('When a new tab opens while a video plays', choice('videoSwitch', s.videoSwitch || 'both', [['both', 'Go to it; both keep playing'], ['switch', 'Pause it and play the new one'], ['stay', 'Stay here; the new tab waits quietly']])));
        toggles(p,
          toggle('onePlayer', s.onePlayer, 'Only one video plays at a time', 'Off is how other browsers behave. Turn it on and starting a video pauses the others. This is the main window only; Vanish has its own setting.'),
          toggle('originalSound', s.originalSound, 'Original sound for music', 'Turns off echo cancelling, noise cutting and automatic volume on your microphone in web calls. Reload the call page after changing it.'));
        heading(p, 'Tabs');
        p.append(settingRow('Tab layout', choice('tabLayout', s.simpleTabs ? (s.topTabs ? 'smart' : 'one') : s.topTabs ? 'strip' : 'classic',
          [['smart','Frequent on left · new on top'],['one','One sidebar'],['strip','Classic · top and left'],['classic','Classic · left only']]),
          'New pages go on top. Returning to a tab three times keeps it on the left when you leave. Drag it back up to keep it temporary. Earlier tabs and files unfold on the left.'));
        if (s.simpleTabs) toggles(p, toggle('reusePages', s.reusePages !== false, 'Return to an open page', 'Match the full address in this account and Space. Use Duplicate for an intentional copy.'));
        toggles(p, toggle('reuseHomepages', s.reuseHomepages !== false, 'Reuse website homepages', 'Opening a homepage again switches to its tab in this folder. Individual videos, files and folders open separately.'));
        p.append(settingRow('New tabs open', choice('newTabPlace', s.newTabPlace || 'next', [['next', 'Next to the current tab'], ['start', 'At the beginning'], ['end', 'At the end']])));
        p.append(settingRow('Let unused tabs sleep after', amount(text('sleepMinutes', s.sleepMinutes, '15', 'number'), 'minutes'),
          'A sleeping tab gives its memory back and wakes when you click it. Anything playing, recording or half-typed stays awake.'));
        toggles(p,
          toggle(s.simpleTabs ? 'simpleGroup' : 'autoGroup', s.simpleTabs ? !!s.simpleGroup : s.autoGroup, 'Group tabs automatically', 'Sorts the sidebar into Google, Shopping, Watch & listen and so on. Right-click a tab to move it to another group.'),
          toggle('syncScroll', s.syncScroll, 'Scroll split tabs together'),
          toggle('syncPlay', s.syncPlay, 'Play and pause split tabs together'));
        const dup = el('span', 'btnline');
        const tb = el('button', 'btn', 'Merge duplicate homepages'); tb.type = 'button';
        const tell = said(dup);
        tb.onclick = async () => { tb.disabled = true; const r = await ask('tidy-dupes'); tell(r && r.said); tb.disabled = false; };
        dup.prepend(tb);
        p.append(settingRow('Copies of the same page', dup, 'Closes idle homepage copies in this account and Space. Use Reopen Closed Tab to undo. Pinned tabs, split views, queued apps and active work stay open.'));
      } },

    { id: 'keep', name: 'Keeping tabs', line: 'Kept tabs stay until you close them; Just for now tabs do not.',
      more: `Pinned apps and ordinary tabs are kept: they come back every time Cue opens, until you close them. Just for now tabs, across the top, use the folder's usual sign-ins and clear themselves after the time below. ${MAC_KEYS ? '⌘T' : 'Ctrl+T'} opens one; the + on the left opens a tab to keep. Press the arrow on a tab, drag it to the left, or pin it to keep it. Right-click a kept tab and choose Just for now to send it back up.`,
      build: (p) => {
        heading(p, 'Browsing history');
        toggles(p, toggle('history-record', S.recordHistory, 'Save browsing history in this folder', '', (on) => send('history-record', { on })));
        const history = el('button', 'btn', 'View or clear history');
        history.onclick = () => { closeModal(); send('navigate', { text: 'cue://library#history', newTab: true }); };
        p.append(history);
        heading(p, 'When Cue opens');
        p.append(settingRow('Go to', choice('openOn', s.openOn || 'home', [['home', 'The app I start in'], ['last', 'The tab I was last on']])));
        p.append(settingRow('The app I start in', text('homeApp', s.homeApp, 'https://web.whatsapp.com/', 'text', 'wide'),
          'The same app in whichever folder you open. If it is not open there yet, Cue lands on the last tab you used in that folder.'));
        heading(p, 'Kept tabs');
        p.append(settingRow('Put away tabs I haven’t used for', choice('archiveDays', Number(s.archiveDays) || 0, [[0, 'Never'], [2, '2 days'], [7, '7 days'], [30, '30 days']]),
          'Put-away tabs wait in Library > Archived, one click from coming back. Pinned, named, playing and on-air tabs are never put away, and neither is the tab in front of you.'));
        heading(p, 'Just for now');
        p.append(settingRow('Clear Just for now tabs', choice('tempClear', s.tempClear ?? 'quit', [['quit', 'When Cue closes'], ['1', 'After 1 hour'], ['4', 'After 4 hours'], ['12', 'After 12 hours'], ['24', 'After a day']]),
          'Counted from the last time you used the tab, so one you keep going back to stays. They come back after a restart until their time is up. When Cue closes: they are never saved at all. The pages stay in your History either way.'));
        toggles(p, toggle('linksJustForNow', s.linksJustForNow, 'Links from other apps start in Just for now', 'A link you click in Mail, a chat app or a document opens just for now instead of among your kept tabs.'));
        heading(p, 'Tabs opened by AI');
        p.append(settingRow('Put them away after', choice('aiTabDays', Number(s.aiTabDays) || 0, [[0, 'Never'], [1, '1 day'], [3, '3 days'], [7, '7 days'], [30, '30 days']]), 'Tabs an AI agent opened sit in their own section at the end of the list. One that neither you nor an agent has used for this long goes to Library > Archived, one click from coming back.'));
      } },

    // Vanish has its own rules; nothing here changes the main window, and nothing there reaches in.
    { id: 'vanish', name: 'Vanish', line: 'A private window that forgets everything when you close it.',
      build: (p) => {
        p.append(settingRow('When a link opens a new Vanish tab', choice('vanishNewTab', s.vanishNewTab || 'go', [['go', 'Go to it'], ['stay', 'Stay where I am']])));
        p.append(settingRow('New Vanish tabs open', choice('vanishNewTabPlace', s.vanishNewTabPlace || 'next', [['next', 'Next to this tab'], ['end', 'At the end']])));
        toggles(p,
          toggle('vanishOnePlayer', s.vanishOnePlayer, 'Only one video plays at a time in Vanish', 'Off: everything in Vanish plays at once, as in other browsers.'),
          toggle('vanishPauseOnBlur', s.vanishPauseOnBlur, 'Pause Vanish when I switch to another window'),
          toggle('vanishHideFromCapture', s.vanishHideFromCapture !== false, 'Hide Vanish from screen sharing and recordings', 'Some capture tools on recent macOS ignore this.'),
          toggle('vanishFullScreen', s.vanishFullScreen, 'Open Vanish in full screen'));
        heading(p, 'Vanish shortcuts');
        const list = el('div', 'vkeys unit');
        for (const k of S.vanishKeys || []) list.append(el('b', '', esc(k.keys)), el('span', '', esc(k.label)));
        p.append(list);
        p.append(el('div', 'hint', 'The same list is in the Window menu, under Vanish.'));
      } },

    { id: 'notes', name: 'Notifications', line: 'Choose which sites may pop a notification up.',
      more: 'Messages still arrive, the count still shows in the sidebar, and every one is kept in Bills & alerts. Nothing pops up at all while you are on air; whatever came in is waiting when you finish.',
      build: (p) => {
        p.append(settingRow('Sites that never pop a notification up', text('quietSites', (s.quietSites || []).join(', '), 'web.whatsapp.com', 'text', 'wide'),
          'Notifications from these sites stay quiet in Bills and alerts instead of popping up. Separate sites with a comma.'));
      } },

    { id: 'keys', name: 'The number keys', line: `${key(1)} to ${key(9)} open these sites in the folder you have open.`,
      more: `Each folder keeps its own nine, so ${key(1)} can be your WhatsApp in your folder and someone else's in theirs. If the site is already open, the key jumps to that tab instead of opening another. Leave the address empty and the key opens a new tab.`,
      build: (p) => {
        const people = personFolders();
        const pick = el('select');
        people.forEach((id) => { const o = el('option', '', esc(folderName(id))); o.value = id; o.selected = id === S.folder; pick.append(o); });
        const rows = el('div', 'kgrid');
        const draw = () => {
          rows.innerHTML = '';
          const head = el('div', 'krow khead'); head.append(el('span', '', 'Key'), el('span', '', 'Name'), el('span', '', 'Web address')); rows.append(head);
          const box = S.settings.quickKeys;
          const mine = (Array.isArray(box) ? box : (box && box[S.folder])) || [];
          for (let i = 0; i < 9; i++) {
            const q = mine[i] || {};
            const r = el('div', 'krow unit');
            r.dataset.words = `${q.name || ''} ${q.url || ''}`;
            const nm = text(`quick.${S.folder}.${i + 1}.name`, q.name, 'What to call it');
            const url = text(`quick.${S.folder}.${i + 1}.url`, q.url, 'Web address, or empty for a new tab');
            nm.setAttribute('aria-label', `${key(i + 1)} name`); url.setAttribute('aria-label', `${key(i + 1)} web address`);
            r.append(el('b', 'kkey', esc(key(i + 1))), nm, url);
            rows.append(r);
          }
        };
        // Only the open folder's nine are ever sent here, so picking another folder opens it.
        pick.onchange = async () => {
          const want = pick.value; send('folder', { name: want });
          for (let i = 0; i < 30 && S.folder !== want; i++) await new Promise((r) => setTimeout(r, 50));
          pick.value = S.folder; draw();
        };
        p.append(settingRow('Keys for', pick, people.length > 1 ? 'Each person’s nine are their own. Choosing another folder here opens that folder.' : ''));
        p.append(rows);
        draw();
      } },

    { id: 'folders', name: 'Folders and accounts', line: 'Each person’s folder is a separate browser with its own sign-ins.',
      more: 'Each folder has its own Google, Instagram, YouTube and WhatsApp sign-ins, tabs, history, bookmarks and saved passwords, and nothing in one shows in another. Click a folder at the top of the sidebar to open it; new tabs are born in the folder that is open. Add people with "Add a person" under the folders.',
      build: (p) => {
        const box = el('div', 'folderroom'); p.append(box);
        const draw = async () => {
          const got = await ask('folders');
          const { rows, lockMinutes } = got || { rows: [], lockMinutes: 15 };
          box.innerHTML = '';
          const byId = Object.fromEntries(rows.map((r) => [r.id, r]));
          const act = async (cmd, a, tell) => { const r = await ask(cmd, a); if (r && r.error && tell) tell(r.error, true); return r; };
          for (const f of rows) {
            const card = el('div', 'fcard unit');
            card.style.setProperty('--c', f.color);
            const head = el('div', 'fchead');
            const col = el('input'); col.type = 'color'; col.value = f.color; col.setAttribute('aria-label', `Colour for ${f.name}`);
            const nm = el('input', 'fname'); nm.type = 'text'; nm.value = f.name; nm.maxLength = 40; nm.setAttribute('aria-label', 'Folder name');
            const sayBox = el('div', 'fcline');
            const told = said(sayBox);
            if (f.locked) { nm.disabled = true; col.disabled = true; }
            nm.onchange = async () => { const v = nm.value.trim(); if (v && v !== f.name) { const r = await act('folder.rename', { id: f.id, name: v }, told); if (r && r.ok) draw(); } };
            col.onchange = async () => { await act('folder.color', { id: f.id, color: col.value }, told); draw(); };
            head.append(col, nm, el('span', 'pill' + (f.open ? ' ok' : ''), esc(f.open ? 'Open now' : f.locked ? 'Locked' : 'Closed')));
            const rm = confirmButton('Remove', 'Remove it and everything in it?', async () => {
              const r = await act('folder.remove', { id: f.id }, told);
              if (r && r.ok) { draw(); return; }
              rm.disabled = false;
            });
            if (rows.length <= 1) { rm.disabled = true; tip(rm, 'The last folder stays'); }
            else if (f.locked) { rm.disabled = true; tip(rm, 'Unlock this account before removing it'); }
            else tip(rm, `Remove ${f.name}`, 'Closes its tabs and removes its sign-ins, history, bookmarks, Boards and passwords from Cue. Its site data goes to the Trash.');
            head.append(rm);
            card.append(head, sayBox);
            if (f.locked) {
              card.append(el('div', 'hint', 'Locked. Click it in the sidebar to unlock with its passcode or Touch ID before changing anything here.'));
              box.append(card);
              continue;
            }
            const email = el('input'); email.type = 'email'; email.value = f.email || ''; email.placeholder = 'you@example.com';
            email.onchange = () => act('folder.email', { id: f.id, email: email.value.trim() }, told);
            const grid = el('div', 'fcgrid');
            grid.append(settingRow('Google address', email, 'Shown on the folder while it is open. Google opens as this address in this folder, and AI agents use it to pick the right account. Optional.'));
            grid.append(toggle('', f.agents, 'AI agents may use this folder', 'Off: Claude Code, Codex and every other agent cannot see this folder, its tabs, its WhatsApp or its Gmail at all.',
              (on) => act('folder.agents', { id: f.id, on }, told)));
            card.append(grid);

            // ---- the passcode: a simple per-account switch, easy to set and change anytime, with optional Touch ID on Mac.
            const lockBox = el('div', 'lockbox');
            const lockRow = el('span', 'btnline');
            const setupAndLock = f.id === lockTarget && !f.hasLock;
            const showLock = (mode) => {
              lockRow.textContent = '';
              if (!mode) { lockRow.style.display = 'none'; return; }
              lockRow.style.display = '';
              if (mode === 'set') {
                const ch = el('button', 'btn', 'Change passcode'); ch.type = 'button'; ch.onclick = () => showLock('change');
                const now = el('button', 'btn', 'Lock now'); now.type = 'button';
                now.onclick = async () => { await act('folder.lock-now', { id: f.id }, told); if (box.isConnected) await draw(); };
                lockRow.append(ch, now);
                return;
              }
              const pw = el('input'); pw.type = 'password'; pw.autocomplete = mode === 'off' ? 'off' : 'new-password'; pw.className = 'short';
              pw.placeholder = mode === 'off' || mode === 'change' ? 'Current passcode' : 'New passcode';
              pw.setAttribute('aria-label', pw.placeholder);
              const nw = el('input'); nw.type = 'password'; nw.autocomplete = 'new-password'; nw.className = 'short'; nw.placeholder = 'New passcode'; nw.setAttribute('aria-label', 'New passcode');
              const cf = el('input'); cf.type = 'password'; cf.autocomplete = 'new-password'; cf.className = 'short'; cf.placeholder = 'Confirm passcode'; cf.setAttribute('aria-label', 'Confirm passcode');
              const inputs = mode === 'on' ? [pw, cf] : mode === 'change' ? [pw, nw, cf] : [pw];
              const eye = el('button', 'btn pw-eye', 'Show'); eye.type = 'button';
              eye.onclick = () => {
                const reveal = pw.type === 'password';
                inputs.forEach((x) => { x.type = reveal ? 'text' : 'password'; });
                eye.textContent = reveal ? 'Hide' : 'Show';
              };
              const go = el('button', 'btn', mode === 'off' ? 'Turn off' : mode === 'change' ? 'Change' : 'Turn on'); go.type = 'button';
              const cancel = el('button', 'btn', 'Cancel'); cancel.type = 'button';
              if (setupAndLock && mode === 'on') go.textContent = 'Set passcode and lock';
              cancel.onclick = () => { if (setupAndLock) { closeModal(); return; } sw.checked = !!f.hasLock; showLock(f.hasLock ? 'set' : null); told(''); };
              go.onclick = async () => {
                const nextCode = mode === 'on' ? pw.value : mode === 'change' ? nw.value : '';
                if (mode !== 'off') {
                  if (nextCode.length < 4) { told('Use at least four characters.', true); return; }
                  if (nextCode !== cf.value) { told('Those two passcodes do not match.', true); cf.focus(); return; }
                }
                const args = mode === 'on' ? { id: f.id, current: '', code: pw.value } : mode === 'off' ? { id: f.id, current: pw.value, code: '' } : { id: f.id, current: pw.value, code: nw.value };
                const r = await act('folder-passcode', args, told);
                if (r?.ok && setupAndLock) {
                  closeModal();
                  await ask('folder.lock-now', { id: f.id });
                  return;
                }
                if (r && r.ok && box.isConnected) await draw();
              };
              pw.onkeydown = (e) => { if (e.key === 'Enter') { if (mode === 'off') go.click(); else (mode === 'on' ? cf : nw).focus(); } };
              nw.onkeydown = (e) => { if (e.key === 'Enter') cf.focus(); };
              cf.onkeydown = (e) => { if (e.key === 'Enter') go.click(); };
              lockRow.append(...inputs, eye, go);
              if ((mode === 'change' || mode === 'off') && f.canTouchId && f.touchId) {
                const tid = el('button', 'btn', mode === 'off' ? 'Turn off with Touch ID' : 'Change with Touch ID'); tid.type = 'button';
                tid.onclick = async () => {
                  const nextCode = mode === 'change' ? nw.value : '';
                  if (mode === 'change') {
                    if (nextCode.length < 4) { told('Type your new passcode first (at least 4 characters).', true); nw.focus(); return; }
                    if (nextCode !== cf.value) { told('Those two new passcodes do not match.', true); cf.focus(); return; }
                  }
                  const r = await act('folder-passcode-touchid', { id: f.id, code: nextCode }, told);
                  if (r && r.ok && box.isConnected) await draw();
                };
                lockRow.append(tid);
              }
              lockRow.append(cancel);
              setTimeout(() => pw.focus(), 0);
            };
            const swRow = toggle('', !!f.hasLock, 'Ask for a passcode to open this folder', 'Off unless you turn it on. Stops someone clicking into an account that is not theirs. Locks again on idle, screen lock, or sleep. Separate computer logins are stronger against file access.',
              (on) => showLock(on ? (f.hasLock ? 'set' : 'on') : (f.hasLock ? 'off' : null)));
            const sw = swRow.querySelector('input');
            lockBox.append(swRow, lockRow);
            if (f.hasLock && f.canTouchId) {
              lockBox.append(toggle('', f.touchId !== false, 'Unlock with Touch ID', 'Use Touch ID on this Mac to unlock this account without typing its passcode.',
                (on) => act('folder.touchid', { id: f.id, on }, told)));
            }
            if (setupAndLock) { sw.checked = true; showLock('on'); }
            else showLock(f.hasLock ? 'set' : null);
            card.append(lockBox);

            // ---- sharing sign-ins: only shown for a pair that is on, or when asked for
            for (const other of f.shared || []) {
              const o = byId[other];
              if (!o || f.id > other) continue; // each pair once
              card.append(toggle('', true, `Shares sign-ins with ${o.name}`, 'A site signed in here is signed in there too, and the other way round. Gmail, YouTube, Instagram, Facebook, GitHub, Slack, AI tools and other two-account sites always stay separate.',
                async (on) => { await act('folder.share', { a: f.id, b: other, on }, told); draw(); }));
            }
            for (const other of f.shared || []) {
              const o = byId[other];
              if (!o || f.id < other) continue;
              card.append(el('div', 'hint', `Shares sign-ins with ${esc(o.name)} (switch it off on ${esc(o.name)}'s card).`));
            }
            const choices = rows.filter((r) => r.id !== f.id && !r.locked && !(f.shared || []).includes(r.id));
            if (choices.length) {
              const pick = el('select');
              pick.append(Object.assign(el('option', '', 'Nobody'), { value: '' }));
              choices.forEach((r) => { const o = el('option', '', esc(r.name)); o.value = r.id; pick.append(o); });
              pick.onchange = async () => { if (pick.value) { await act('folder.share', { a: f.id, b: pick.value, on: true }, told); draw(); } };
              card.append(settingRow('Share sign-ins with', pick, 'Off unless you choose it. Only pair two folders that belong to the same person.'));
            }

            // ---- Google and Meta sign-ins for this folder
            const signs = el('span', 'btnline');
            const g = el('button', 'btn', 'Google'); g.type = 'button';
            g.onclick = () => { send('signin.google', { identity: f.id }); told(`Google’s sign-in page is open in a new tab in ${f.name}. Close Settings to use it.`); };
            const m = el('button', 'btn', 'Instagram and Facebook from Chrome'); m.type = 'button';
            m.onclick = async () => {
              m.disabled = true; told('Bringing them over from Chrome…');
              try {
                const r = await ask('signin.carry-all', { identity: f.id });
                if (r && r.error) told(r.error, true);
                else if (r && r.cancelled) told('Cancelled.');
                else if (r && r.count > 0) told(`Carried ${r.count} sign-in cookies from Chrome. Open Instagram or Facebook in ${f.name} to check.`);
                else told('No signed-in Instagram or Facebook session was found in Chrome.');
              } catch { told('Could not copy sign-ins from Chrome.', true); }
              finally { m.disabled = false; }
            };
            signs.append(g); if (S.canCarryFromChrome) signs.append(m); // only on a Mac that has Chrome
            card.append(settingRow('Sign in', signs, 'Google: opens Google’s sign-in page for this folder, keeping existing Google sign-ins intact. Instagram and Facebook do not always accept a sign-in typed into a new browser, so if Chrome on this Mac is signed in, this copies those two into this folder only. Google is never copied.'));
            box.append(card);
          }
          box.append(settingRow('Lock folders again after', amount(text('lockMinutes', lockMinutes, '15', 'number'), 'idle minutes'),
            'A folder with a passcode asks for it every time Cue opens, after this many idle minutes (0: only then), and when you right-click it and choose Lock now. Separate computer logins, one per person, are stronger.'));
        };
        draw();
        const def = el('select'); [...personFolders(), ...(S.folders.includes('agent') ? ['agent'] : [])].forEach((k) => { const o = el('option', '', esc(folderName(k))); o.value = k; if (k === s.defaultIdentity) o.selected = true; def.append(o); });
        def.onchange = () => send('setting', { key: 'defaultIdentity', value: def.value });
        p.append(settingRow('A new, empty Space opens in', def));
        const mv = el('span', 'btnline');
        const mvb = el('button', 'btn', 'Move in from another browser'); mvb.type = 'button'; mvb.onclick = () => { closeModal(); openImport(); };
        const dfb = el('button', 'btn', 'Make Cue my browser'); dfb.type = 'button';
        const dtell = said(mv);
        dfb.onclick = () => { send('make-default'); dtell('Asked. Your computer may show a box to confirm.'); };
        mv.prepend(mvb, dfb);
        p.append(settingRow('Other browsers', mv));
      } },

    { id: 'spaces', name: 'Spaces', line: 'A Space is the kind of work; a folder is whose account.',
      more: 'Each Space keeps its own tabs, its own layout and the folder it usually opens in. Going to an empty Space opens that folder; a Space with tabs opens the folder of the tab you land on. Up to nine. You can also double-click a Space in the sidebar to rename it.',
      build: (p) => {
        const box = el('div', 'spacelist'); p.append(box);
        const line = el('div', 'spsaid'); const tell = said(line);
        const run = async (cmd, a) => {
          const r = await ask(cmd, a);
          if (r && r.error) tell(r.error, true); else tell((r && r.said) || '');
          // The sidebar is told first; draw from what it was told.
          await new Promise((res) => setTimeout(res, 90));
          draw();
          return r;
        };
        const draw = () => {
          box.innerHTML = '';
          const list = S.spaceList || S.spaces.map((name) => ({ name, tint: 'rose' }));
          list.forEach((sp, i) => {
            const r = el('div', 'sprow unit'); r.dataset.space = sp.name;
            const up = el('button', 'mini2', '↑'); up.type = 'button'; up.disabled = i === 0; tip(up, `Move ${sp.name} up`);
            up.onclick = () => run('space.move', { name: sp.name, dir: -1 });
            const dn = el('button', 'mini2', '↓'); dn.type = 'button'; dn.disabled = i === list.length - 1; tip(dn, `Move ${sp.name} down`);
            dn.onclick = () => run('space.move', { name: sp.name, dir: 1 });
            const sw = el('span', 'swatches'); sw.setAttribute('role', 'radiogroup'); sw.setAttribute('aria-label', `Colour for ${sp.name}`);
            for (const tint of S.spaceTints || []) {
              const b = el('button', 'sw' + (tint === sp.tint ? ' on' : '')); b.type = 'button'; b.dataset.tint = tint;
              b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', String(tint === sp.tint));
              tip(b, `${tint[0].toUpperCase()}${tint.slice(1)}`);
              b.onclick = () => run('space.tint', { name: sp.name, tint });
              sw.append(b);
            }
            const nm = el('input', 'spname'); nm.type = 'text'; nm.value = sp.name; nm.maxLength = 18; nm.setAttribute('aria-label', `Name of ${sp.name}`);
            nm.onkeydown = (e) => { if (e.key === 'Enter') nm.blur(); if (e.key === 'Escape') { nm.value = sp.name; nm.blur(); } };
            nm.onchange = () => { const v = nm.value.trim(); if (v && v !== sp.name) run('space.rename', { from: sp.name, name: v }); else nm.value = sp.name; };
            const pick = el('select'); pick.setAttribute('aria-label', `Folder ${sp.name} opens in`);
            personFolders().forEach((k) => { const o = el('option', '', esc(folderName(k))); o.value = k; o.selected = s.spaceLogins[sp.name] === k; pick.append(o); });
            pick.onchange = () => send('setting', { key: `spaceLogin.${sp.name}`, value: pick.value });
            const opens = el('span', 'spopens'); opens.append(el('span', 'unitword', 'opens in'), pick);
            r.append(up, dn, sw, nm, opens);
            if (list.length > 1) {
              const home = (list[0].name === sp.name ? list[1] : list[0]).name;
              r.append(confirmButton('Remove', `Remove? Tabs go to ${home}`, () => run('space.remove', { name: sp.name })));
            }
            box.append(r);
          });
          if (list.length < 9) {
            const add = el('div', 'sprow spadd unit');
            const nm = el('input', 'spname'); nm.type = 'text'; nm.placeholder = 'Name a new Space'; nm.maxLength = 18; nm.setAttribute('aria-label', 'Name a new Space');
            const go = el('button', 'btn', 'Add this Space'); go.type = 'button';
            const doIt = () => { const v = nm.value.trim(); if (v) run('space.add', { name: v }); };
            go.onclick = doIt;
            nm.onkeydown = (e) => { if (e.key === 'Enter') doIt(); };
            add.append(nm, go);
            box.append(add);
          }
          box.append(line);
        };
        draw();
      } },

    { id: 'look', name: 'What you see', line: 'Hide the parts you never use; nothing is deleted.',
      more: 'Switching a part off takes its buttons out of the toolbar and the sidebar, and switching it back on brings everything straight back. A tab’s own buttons (the speaker, the AI mark, move up and down, close) only appear while the pointer is on its row, except a tab making a sound and a tab an agent is working in.',
      build: (p) => {
        toggles(p, ...Object.entries(S.kits).map(([k, v]) => toggle(`kit.${k}`, s.kits[k], v.name, v.what)));
        toggles(p,
          toggle('downloadBar', s.downloadBar !== false, 'Show a bar under the page when a file arrives', 'It has Preview, Open and Show in Finder on it, and goes a minute after the last file. Never during a class.'),
          toggle('previewPdf', s.previewPdf !== false, 'Open a PDF beside the page as soon as it has downloaded', 'A PDF sent to you on WhatsApp or in an email opens next to the chat, so you keep both in view. Files an AI agent downloads never open.'),
          toggle('showDownloads', s.showDownloads !== false, 'Show downloads in the live queue panel', 'You can still open Downloads from the File menu.'),
          toggle('sideHidden', s.sideHidden, 'Sidebar hidden until you reach for it', keysFor('The whole sidebar slides away (⌘\\).') + ' Move the pointer to the left edge and it comes back.'));
      } },

    { id: 'shield', name: 'Shield', line: 'Ads, trackers and dangerous sites are stopped before they load.',
      build: (p) => {
        toggles(p,
          toggle('blockAds', s.blockAds !== false, 'Block ads and trackers', 'The same filter lists Brave and uBlock use. Ads, tracking scripts and cookie banners never load, so pages are lighter as well as quieter.'),
          toggle('warnDangerous', s.warnDangerous !== false, 'Warn me about dangerous sites', 'A page reported for spreading viruses, or for copying a real sign-in page to collect your password, is stopped with an explanation instead.'),
          toggle('httpsFirst', s.httpsFirst !== false, 'Try the secure address first', 'Cue asks for https:// even when a link says http://, and tells you when a site has no secure address.'),
          toggle('hideRealIP', s.hideRealIP !== false, 'Keep my real address hidden on a VPN', 'Video calling normally hands a page every network address this computer has, which is how a site can read your home address while a VPN is on. Cue offers the public one only. Takes effect on the next page load.'));
        const shieldLine = el('span', 'hint', 'Checking…');
        const refresh = el('button', 'btn', 'Check for new threats now'); refresh.type = 'button';
        const ago = (at) => {
          if (!at) return 'never';
          const d = Math.round((Date.now() - at) / 86400000);
          return d <= 0 ? 'today' : `${d} day${d === 1 ? '' : 's'} ago`;
        };
        const showShield = () => ask('shield.status').then((st) => {
          if (!st) return;
          if (!st.on) { shieldLine.textContent = 'The shield is off. Nothing is being blocked.'; return; }
          const allowed = st.allowed.length ? ` Ads allowed by hand on ${st.allowed.join(', ')}.` : '';
          shieldLine.textContent = `${st.listsMB} MB of rules, refreshed ${ago(st.listsAt)}. ${st.dangerous.toLocaleString()} dangerous sites known, refreshed ${ago(st.dangerAt)}.${allowed}`;
        });
        refresh.onclick = async () => {
          refresh.disabled = true; refresh.textContent = 'Fetching the new lists…';
          const r = await ask('shield.refresh');
          refresh.textContent = r && r.ok === false ? 'Could not reach the lists' : 'Up to date';
          setTimeout(() => { refresh.disabled = false; refresh.textContent = 'Check for new threats now'; }, 4000);
          showShield();
        };
        const r = settingRow('The lists', refresh, 'Cue fetches them by itself every few days; this is for when you want it now.');
        r.querySelector('.slab').append(shieldLine);
        p.append(r);
        showShield();
      } },

    { id: 'pw', name: 'Passwords', line: 'Cue offers to save a password when you sign in, then fills it in.',
      more: 'With “auto” ticked, Cue signs you in to that site by itself when one login matches. Nothing leaves this computer, and nothing is ever filled into a page you did not open yourself. Only the open folder’s passwords are listed.',
      build: (p) => {
        p.append(passwordImport());
        const team = el('span', 'btnline'); const teamBtn = el('button', 'btn', 'Load'); teamBtn.type = 'button';
        const tTell = said(team);
        teamBtn.onclick = async () => { teamBtn.disabled = true; tTell('Loading…'); const r = await ask('team-vault');
          if (r && r.error) tTell(r.error, true);
          else if (r && r.signedIn === false) tTell('Sign in to your team site in the tab that opened, then press Load again.', true);
          else tTell('Loaded.'); teamBtn.disabled = false; };
        team.prepend(teamBtn);
        const pwBox = el('div', 'pwlist'); p.append(pwBox);
        ask('team-offered').then((yes) => { if (yes) pwBox.before(settingRow('Your team’s shared logins', team, 'Loads the shared logins from your team’s site, once. Cards and bank logins stay out.')); });
        const genPass = () => {
          const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%&*-_';
          const bytes = new Uint8Array(18);
          crypto.getRandomValues(bytes);
          return [...bytes].map((b) => abc[b % abc.length]).join('');
        };
        let query = '';
        let showAdd = false;
        const drawPw = async () => {
          const info = await ask('passwords-info');
          if (!info || !pwBox.isConnected) return;
          pwBox.innerHTML = '';
          if (info.weakStorage) {
            pwBox.append(el('div', 'note help', 'Warning: No Linux system keyring (GNOME Keyring / KWallet) was found, so saved passwords are stored with basic protection only.'));
          }
          const tools = el('div', 'pw-tools');
          const search = el('input'); search.type = 'search'; search.placeholder = 'Search saved logins'; search.value = query;
          search.setAttribute('aria-label', 'Search saved logins');
          const addBtn = el('button', 'btn', showAdd ? 'Close' : '+ Add login'); addBtn.type = 'button';
          const expBtn = el('button', 'btn', 'Export CSV'); expBtn.type = 'button';
          const status = el('span', 'note');
          addBtn.onclick = () => { showAdd = !showAdd; drawPw(); };
          expBtn.onclick = async () => {
            expBtn.disabled = true;
            const r = await ask('pw-export-csv');
            expBtn.disabled = false;
            if (r && r.ok) status.textContent = `Exported ${r.count} passwords.`;
            else if (r && r.error) status.textContent = r.error;
          };
          tools.append(search, addBtn, expBtn, status);
          pwBox.append(tools);
          if (showAdd) {
            const form = el('div', 'pw-add');
            const fSite = el('input'); fSite.type = 'text'; fSite.placeholder = 'Website (e.g. example.com)';
            const fUser = el('input'); fUser.type = 'text'; fUser.placeholder = 'Username or email';
            const fPass = el('input'); fPass.type = 'text'; fPass.placeholder = 'Password';
            const actRow = el('div', 'pw-act');
            const gen = el('button', 'btn', 'Generate strong password'); gen.type = 'button';
            gen.onclick = () => { fPass.value = genPass(); fPass.focus(); };
            const saveBtn = el('button', 'btn', 'Save login'); saveBtn.type = 'button';
            const msg = el('span', 'note');
            saveBtn.onclick = async () => {
              const r = await ask('pw-add', { origin: fSite.value, username: fUser.value, password: fPass.value });
              if (r && r.ok) { showAdd = false; drawPw(); }
              else msg.textContent = (r && r.error) || 'Could not save.';
            };
            actRow.append(gen, saveBtn, msg);
            form.append(fSite, fUser, fPass, actRow);
            pwBox.append(form);
            setTimeout(() => fSite.focus(), 0);
          }
          const rowsWrap = el('div', ''); pwBox.append(rowsWrap);
          const renderList = () => {
            rowsWrap.innerHTML = '';
            const ql = query.trim().toLowerCase();
            const list = (info.items || []).filter((x) => !ql || `${hostOf(x.origin)} ${x.username || ''}`.toLowerCase().includes(ql));
            if (!list.length) { rowsWrap.append(el('div', 'hint', ql ? 'No matching saved passwords.' : 'No saved passwords yet.')); return; }
            const same = new Map();
            list.forEach((x) => { const k = `${x.origin}|${x.username}`; same.set(k, [...(same.get(k) || []), x]); });
            const rows = [...same.values()].sort((q, r2) => hostOf(q[0].origin).localeCompare(hostOf(r2[0].origin)));
            rowsWrap.append(el('h3', '', `Saved sign-ins (${rows.length})`));
            rows.forEach((g) => {
              const x = g[0]; const r = el('div', 'srow unit');
              const left = el('div', 'slab');
              left.append(el('span', '', esc(`${hostOf(x.origin)} · ${x.username || 'no username'}`)));
              const secret = el('code', 'pw-secret'); secret.hidden = true;
              left.append(secret);
              let hideTimer = null;
              const copyBtn = el('button', 'btn', 'Copy'); copyBtn.type = 'button';
              copyBtn.onclick = async () => {
                const res = await ask('pw-reveal', { pw: x.id });
                if (res && res.password !== undefined) {
                  await navigator.clipboard.writeText(res.password);
                  copyBtn.textContent = 'Copied';
                  setTimeout(() => { copyBtn.textContent = 'Copy'; }, 1800);
                } else if (res && res.error) toast(res.error);
              };
              const showBtn = el('button', 'btn', 'Show'); showBtn.type = 'button';
              showBtn.onclick = async () => {
                if (!secret.hidden) { secret.hidden = true; secret.textContent = ''; showBtn.textContent = 'Show'; clearTimeout(hideTimer); return; }
                const res = await ask('pw-reveal', { pw: x.id });
                if (res && res.password !== undefined) {
                  secret.textContent = res.password; secret.hidden = false; showBtn.textContent = 'Hide';
                  clearTimeout(hideTimer);
                  hideTimer = setTimeout(() => { secret.hidden = true; secret.textContent = ''; showBtn.textContent = 'Show'; }, 20000);
                } else if (res && res.error) toast(res.error);
              };
              const editBtn = el('button', 'btn', 'Edit'); editBtn.type = 'button';
              editBtn.onclick = () => {
                const existing = r.querySelector('.pw-add');
                if (existing) { existing.remove(); return; }
                const ed = el('div', 'pw-add'); ed.style.gridColumn = '1 / -1'; ed.style.marginTop = '6px';
                const eu = el('input'); eu.type = 'text'; eu.value = x.username || ''; eu.placeholder = 'Username';
                const ep = el('input'); ep.type = 'password'; ep.placeholder = 'New password (leave blank to keep)';
                const act = el('div', 'pw-act');
                const eg = el('button', 'btn', 'Generate'); eg.type = 'button'; eg.onclick = () => { ep.type = 'text'; ep.value = genPass(); };
                const es = el('button', 'btn', 'Save'); es.type = 'button';
                es.onclick = async () => {
                  const res = await ask('pw-update', { pw: x.id, username: eu.value.trim(), password: ep.value || undefined });
                  if (res && res.ok) drawPw();
                };
                const ec = el('button', 'btn', 'Cancel'); ec.type = 'button'; ec.onclick = () => ed.remove();
                act.append(eg, es, ec); ed.append(eu, ep, act); r.append(ed);
              };
              const a2 = el('input', 'switch'); a2.type = 'checkbox'; a2.checked = g.every((i) => i.auto); a2.setAttribute('role', 'switch');
              a2.setAttribute('aria-label', `Sign in to ${hostOf(x.origin)} by itself`);
              a2.onchange = () => g.forEach((i) => send('pw-auto', { pw: i.id, on: a2.checked }));
              const rm = el('button', 'btn', 'Remove'); rm.type = 'button'; rm.onclick = () => { g.forEach((i) => send('pw-remove', { pw: i.id })); r.remove(); };
              const ctl = el('div', 'sctl'); ctl.append(copyBtn, showBtn, editBtn, el('span', 'unitword', 'auto'), a2, rm);
              r.append(left, ctl); rowsWrap.append(r);
            });
          };
          search.oninput = () => { query = search.value; renderList(); };
          renderList();
          if (info.never && info.never.length) {
            pwBox.append(el('h3', '', `Never saved (${info.never.length})`));
            info.never.forEach((orig) => {
              const r = el('div', 'srow unit');
              const left = el('div', 'slab'); left.append(el('span', '', esc(hostOf(orig) || orig)));
              const clr = el('button', 'btn', 'Allow again'); clr.type = 'button';
              clr.onclick = async () => { await ask('pw-never-clear', { origin: orig }); drawPw(); };
              const ctl = el('div', 'sctl'); ctl.append(clr);
              r.append(left, ctl); pwBox.append(r);
            });
          }
        };
        drawPw();
      } },

    { id: 'ext', name: 'Chrome extensions', line: 'Add the extensions you already use in your other browsers.',
      more: 'An extension can read the pages you are signed in to, so each one says what it can do before you add it. They are copied from your other browsers, so they keep their settings. Removing one puts it in the Trash.',
      build: (p) => {
        const exBox = el('div', 'pwlist'); p.append(exBox);
        const extRow = (x, right) => {
          const r = el('div', 'rowtall unit');
          const left = el('div', 'rowtext');
          left.append(el('div', '', esc(x.version ? `${x.name} · ${x.version}` : x.name)));
          if (x.can) left.append(el('div', 'note', esc(x.can)));
          r.append(left, right);
          return r;
        };
        ask('ext-find').then((got) => {
          if (!got) return;
          const { available, installed } = got;
          if (installed.length) exBox.append(el('h3', '', `In Cue now (${installed.length})`));
          installed.forEach((x) => {
            let r = null;
            const b = confirmButton('Remove', 'Remove it?', async () => { await ask('ext-remove', { id: x.id }); r.replaceChildren(el('span', 'note', esc(`${x.name} removed. It is in the Trash.`))); });
            r = extRow({ ...x, name: x.on === false ? `${x.name} · off` : x.name }, b);
            exBox.append(r);
          });
          if (available.length) exBox.append(el('h3', '', `Found in your other browsers (${available.length})`));
          available.forEach((x) => {
            const b = el('button', 'btn', 'Add'); b.type = 'button'; const wrap = el('div', 'rowbtns');
            const st = el('span', 'note', esc(x.from));
            b.onclick = async () => { const res = await ask('ext-add', x); st.textContent = res && res.ok ? 'Added' : 'This one does not work in Cue yet'; b.disabled = true; };
            wrap.append(st, b);
            exBox.append(extRow(x, wrap));
          });
          if (!installed.length && !available.length) exBox.append(el('div', 'hint', 'None found.'));
        });
      } },

    { id: 'live', name: 'Live class', line: 'What the class sees, and how Cue talks to OBS.',
      more: 'Zoom: Share Screen, then pick “Cue Stage — On Air”. OBS: add a Window Capture of the same window.',
      build: (p) => {
        toggles(p, toggle('safeShare', s.safeShare, 'Blur private details on air', 'While a tab is on air, email addresses, phone numbers, amounts of money and keys on the page are blurred.'));
        const size = el('select'); [['1920x1080', '1920 × 1080'], ['1280x720', '1280 × 720']].forEach(([v, n]) => { const o = el('option', '', n); o.value = v; if (v === `${s.stageWidth}x${s.stageHeight}`) o.selected = true; size.append(o); });
        size.onchange = () => { const [w, h] = size.value.split('x').map(Number); send('setting', { key: 'stageWidth', value: w }); send('setting', { key: 'stageHeight', value: h }); };
        p.append(settingRow('Size of the on-air window', size));
        const ob = el('span', 'btnline');
        const status = el('span', 'pill' + (S.obs === 'connected' ? ' ok' : ''), S.obs === 'connected' ? 'Connected' : S.obs === 'connecting' ? 'Connecting…' : 'Not connected');
        const cb = el('button', 'btn', 'Connect'); cb.type = 'button'; cb.onclick = () => { send('obs-connect'); status.textContent = 'Connecting…'; };
        ob.append(status, cb);
        p.append(settingRow('OBS', ob));
        toggles(p, toggle('obs.autoConnect', s.obs.autoConnect !== false, 'Connect to OBS when Cue opens'));
        const a = S.tabs.find((t) => t.id === S.activeId);
        if (a) {
          const inp = el('input', 'wide'); inp.type = 'text'; inp.value = a.obsScene || ''; inp.placeholder = 'Scene name';
          inp.onchange = () => send('set-scene', { id: a.id, scene: inp.value });
          p.append(settingRow(`OBS scene for this tab`, inp, `Switches OBS to this scene when “${String(a.title || '').slice(0, 40)}” goes on air.`));
          ask('obs-scenes').then((list) => { if (list && list.length) { const dl = el('datalist'); dl.id = 'scenes'; list.forEach((n) => { const o = el('option'); o.value = n; dl.append(o); }); p.append(dl); inp.setAttribute('list', 'scenes'); } });
        }
        advanced(p, (box) => {
          box.append(settingRow('Computer OBS runs on', text('obs.host', s.obs.host, '127.0.0.1'), 'Leave as it is when OBS runs on this computer.'));
          box.append(settingRow('OBS connection number (port)', text('obs.port', s.obs.port, '4455', 'number')));
          box.append(settingRow('OBS password', text('obs.password', '', s.obs.password ? 'Saved' : 'From OBS > Tools > WebSocket', 'password')));
        });
      } },

    { id: 'ai', name: 'AI agents', line: 'Let Gemini, Claude, Codex and other AI tools drive Cue tabs.',
      more: 'Connect Gemini CLI, Antigravity, Claude Code, Claude Desktop, Codex, or Cursor in one click, or save a free Google AI Studio API key to drive any tab directly inside Cue with zero installs. Locked accounts, private tabs, Vanish, and On Air tabs always stay off-limits.',
      build: (p) => {
        toggles(p,
          toggle('', !!S.agent.on, 'Let AI agents drive Cue', 'Stays as you leave it, so external AI tools can work in handed-over tabs. While off, nothing external can drive Cue except you.', (on) => send('ai-door', { on })),
          ...(S.agent.sites || []).map((site) => toggle(`agentSites.${site.id}`, (s.agentSites || {})[site.id] !== false, `Let agents use ${site.name}`, site.what)));

        // 1-Click Connect cards for Gemini CLI, Antigravity, Claude Code, Claude Desktop, Codex, Cursor
        const mcpWrap = el('div', 'mcpgrid');
        mcpWrap.append(el('div', 'hint', 'Checking installed AI tools…'));
        const renderClients = (clients) => {
          mcpWrap.innerHTML = '';
          for (const c of clients || []) {
            const card = el('div', 'mcpcard');
            const left = el('div', 'mcpl');
            const top = el('div', 'mcpname');
            top.append(document.createTextNode(c.name));
            const b = el('span', 'mcpbadge' + (c.connected ? ' on' : ''), c.connected ? 'Connected' : c.installed ? c.badge : 'Not installed');
            top.append(b);
            left.append(top, el('div', 'mcphint', c.hint));
            const btn = el('button', 'btn', c.connected ? 'Disconnect' : 'Connect');
            btn.type = 'button';
            btn.onclick = async () => {
              btn.disabled = true;
              try {
                const res = await ask(c.connected ? 'mcp-disconnect' : 'mcp-connect', { id: c.id });
                if (res && res.clients) renderClients(res.clients);
                toast(c.connected ? `Disconnected ${c.name}.` : `Connected ${c.name} to Cue — restart ${c.name} if it is already open.`);
              } catch (err) {
                toast(String(err.message || err).replace(/^.*?Error: /, ''));
                btn.disabled = false;
              }
            };
            card.append(left, btn);
            mcpWrap.append(card);
          }
        };
        p.append(settingRow('One-click AI tool connect', mcpWrap, 'Writes only the “cue” MCP entry into each tool’s config file and turns on Cue’s AI door automatically.'));
        ask('mcp-clients').then((r) => { if (r && r.clients) renderClients(r.clients); }).catch(() => { mcpWrap.textContent = 'Could not read AI tool configs.'; });

        // Built-in Gemini API key (Google AI Studio) for zero-CLI-install tab driving
        const gbox = el('div', 'btnline');
        const gkey = el('input', ''); gkey.type = 'password'; gkey.placeholder = 'Paste free AI Studio key (AIza…)'; gkey.style.minWidth = '210px';
        const gmod = el('select');
        for (const [val, lbl] of [['gemini-2.5-flash', 'Gemini 2.5 Flash'], ['gemini-2.5-pro', 'Gemini 2.5 Pro']]) gmod.add(new Option(lbl, val));
        const gsave = el('button', 'btn', 'Save'); gsave.type = 'button';
        const gclear = el('button', 'btn', 'Clear'); gclear.type = 'button'; gclear.hidden = true;
        const gget = el('button', 'btn', 'Get free key'); gget.type = 'button';
        gget.onclick = () => send('new-tab', { url: 'https://aistudio.google.com/apikey' });
        const gstatus = el('span', 'hint', '');
        const syncGemini = (r) => {
          if (!r) return;
          if (r.geminiModel) gmod.value = r.geminiModel;
          gclear.hidden = !r.hasGeminiKey;
          gkey.placeholder = r.hasGeminiKey ? 'Saved in keychain (paste to replace)' : 'Paste free AI Studio key (AIza…)';
          gstatus.textContent = r.hasGeminiKey ? 'Saved securely in your OS keychain.' : 'Zero installs needed: lets Gemini drive any tab directly inside Cue.';
        };
        gsave.onclick = async () => {
          const r = await ask('ai-gemini-key', { key: gkey.value.trim() || undefined, model: gmod.value });
          gkey.value = ''; syncGemini(r); toast('Gemini settings saved.');
        };
        gmod.onchange = async () => {
          const r = await ask('ai-gemini-key', { model: gmod.value });
          syncGemini(r);
        };
        gclear.onclick = async () => {
          const r = await ask('ai-gemini-key', { key: '' });
          syncGemini(r); toast('Gemini key cleared.');
        };
        gbox.append(gkey, gmod, gsave, gclear, gget);
        const grow = settingRow('Built-in Gemini (Google AI Studio)', gbox, 'Encrypted with your system keychain. Used when you pick “Gemini (AI Studio Key)” in Drive this tab (⌘⇧J).');
        grow.querySelector('.slab')?.append(gstatus);
        p.append(grow);
        ask('ai-providers').then(syncGemini).catch(() => {});

        const cp = el('span', 'btnline'); const cpb = el('button', 'btn', 'Copy AI setup'); cpb.type = 'button';
        const tell = said(cp);
        cpb.onclick = () => { send('agent-copy'); tell('Copied. Paste it into any other MCP client.'); };
        cp.prepend(cpb);
        p.append(settingRow('Other MCP clients', cp, '', S.agent.last ? `Last: ${S.agent.last.agent} used ${S.agent.last.tool}` : 'No external agent has connected yet.'));
        advanced(p, (box) => {
          box.append(settingRow('Address agents connect to', el('code', 'addr', esc(`127.0.0.1:${S.agent.port}`)), 'Only programs on this computer can reach it.'));
        });
      } },

    { id: 'disk', name: 'Storage and updates', line: 'Check for updates and manage stored files.',
      build: (p) => {
        toggles(p,
          toggle('autoUpdate', s.autoUpdate !== false, 'Download updates automatically', 'Cue shows the available version. Choose Install and reopen when you are ready.'),
          toggle('tidyInstallers', s.tidyInstallers, 'Move opened installers to the Trash after a day'));
        if (S.update && S.update.blocked === 'readonly') {
          const ro = el('div', 'hint', 'This copy is in a read-only folder. Click Check for updates to install the newest version into your Applications/home folder, or ');
          const dl = el('a', '', 'open the download page'); dl.href = '#';
          dl.onclick = (e) => { e.preventDefault(); send('new-tab', { url: 'https://labs.nathanielschool.com/products/cue' }); closeModal(); };
          ro.append(dl, '.');
          p.append(ro);
        }
        const upLine = el('span', 'btnline'); const upBtn = el('button', 'btn', 'Check for updates'); upBtn.type = 'button';
        const upText = el('span', 'hint', '');
        upBtn.onclick = () => {
          send('update-check'); upText.textContent = 'Checking…'; upBtn.disabled = true;
          const started = Date.now(); let seenChecking = false;
          const look = setInterval(() => {
            const u = S.update || {};
            if (u.state === 'checking') { seenChecking = true; return; }
            if (!seenChecking && Date.now() - started < 3000) return;
            if (!upText.isConnected || Date.now() - started > 30000) { clearInterval(look); upBtn.disabled = false; return; }
            clearInterval(look); upBtn.disabled = false;
            upText.textContent = u.blocked === 'readonly' ? 'Cue cannot update itself here.'
              : u.state === 'error' ? 'Cue could not check for updates. Try again in a while.'
                : u.state === 'available' ? `Cue ${u.latest || 'a new version'} is ready to fetch: see the bar at the top.`
                  : (u.state === 'ready' || u.state === 'downloading') ? `Cue ${u.latest || 'a new version'} is on its way. Choose Install and reopen when ready.`
                    : 'You have the newest Cue.';
          }, 300);
        };
        upLine.append(upBtn);
        const upRow = settingRow('Look for a new version now', upLine, '');
        const upLab = upRow.querySelector('.slab'); if (upLab) upLab.append(upText); else upRow.append(upText);
        p.append(upRow);
        const used = el('span', 'btnline'); const usedText = el('span', 'hint', 'Measuring…'); const clearBtn = el('button', 'btn', 'Clear cache'); clearBtn.type = 'button';
        clearBtn.onclick = () => { send('clear-cache'); usedText.textContent = 'Cleared. Sign-ins are kept.'; };
        used.append(clearBtn);
        const ur = settingRow('Space Cue uses', used, 'Sites keep copies of pictures and scripts so they load faster. Clearing them is safe: sign-ins are kept.');
        ur.querySelector('.slab').append(usedText);
        p.append(ur);
        ask('storage').then((r) => { if (r) usedText.textContent = `Saved site files ${r.cacheMB} MB. Cue in total ${r.totalMB} MB. Trimmed by itself above ${r.limitMB} MB.`; });
        p.append(settingRow('Warn before downloading when free space falls under', amount(text('lowDiskGB', s.lowDiskGB, '5', 'number'), 'GB')));
        p.append(settingRow('GitHub name for Find anything', text('githubUser', s.githubUser, 'your-github-name'), 'Your GitHub projects then show up in Find anything.'));
        advanced(p, (box) => {
          box.append(settingRow('How much disk space each person’s sites may use', amount(text('cacheCapMB', s.cacheCapMB, '256', 'number'), 'MB'), 'Takes effect the next time Cue opens. Sign-ins are not affected.'));
        });
      } },
  ];
}

// Every word a unit of a room can be found by: its text, its "?" and any words it carries.
// A unit is found by the words on it (each searched word must start a word there), or by its
// "?" text when that holds the whole phrase - so "one video" does not find every help text that
// happens to say "one" somewhere and "video" somewhere else.
const unitWords = (u) => {
  const help = [...u.querySelectorAll('.help')].map((n) => n.textContent).join(' ');
  const all = `${u.textContent} ${u.dataset.words || ''} ${[...u.querySelectorAll('input[placeholder]')].map((i) => i.placeholder).join(' ')}`;
  return { main: (help ? all.split(help).join(' ') : all).toLowerCase(), help: help.toLowerCase() };
};
const wordStart = (text, w) => new RegExp(`(^|[^a-z0-9])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`).test(text);
const matches = (words, q) => {
  if (typeof words === 'string') words = { main: words, help: '' };
  return q.every((w) => wordStart(words.main, w)) || (q.length > 0 && words.help.includes(q.join(' ')));
};

function openSettings(startAt, lockTarget) {
  const rooms = settingsRooms(lockTarget);
  rooms.push({ id: 'setup', name: 'Starting setup', line: 'Plain, or one organisation’s own apps and Spaces on top.', build: startingSetupRoom });
  // A kit that is off takes its room with it.
  { const k = (S.settings && S.settings.kits) || {}; for (const [room, kit] of [['live', 'teacher']]) { const i = rooms.findIndex((r) => r.id === room); if (i >= 0 && k[kit] === false) rooms.splice(i, 1); } }
  // What each room can be found by, read once per opening without asking the main side anything.
  let index = null;
  const buildIndex = () => {
    indexing = true;
    try {
      index = rooms.map((room) => {
        const box = el('div');
        try { room.build(box); } catch {}
        return { id: room.id, head: `${room.name} ${room.line} ${room.more || ''}`.toLowerCase(), units: [...box.querySelectorAll('.unit')].map(unitWords) };
      });
    } finally { indexing = false; }
  };

  openModal((sh) => {
    sh.classList.add('settings');
    sh.append(el('h2', '', 'Settings'));
    const body = el('div', 'sbody');
    const side = el('div', 'sside');
    const search = el('input', 'ssearch'); search.type = 'search'; search.placeholder = 'Search settings'; search.setAttribute('aria-label', 'Search settings');
    const nav = el('div', 'snav'); nav.setAttribute('role', 'tablist');
    side.append(search, nav);
    const pane = el('div', 'spane'); pane.setAttribute('role', 'tabpanel');
    body.append(side, pane);
    sh.append(body);
    const drawRoom = (room, into) => {
      try { room.build(into); }
      catch (e) {
        into.innerHTML = '';
        into.append(el('div', 'note', `This part of Settings could not be drawn: ${esc(e && e.message ? e.message : e)}. Everything else still works and nothing is lost; please report it.`));
      }
    };
    const show = (id) => {
      const room = rooms.find((x) => x.id === id) || rooms[0];
      settingsRoom = room.id;
      pane.innerHTML = ''; pane.classList.remove('results');
      [...nav.children].forEach((b) => { b.classList.toggle('on', b.dataset.id === room.id); b.classList.remove('miss'); b.setAttribute('aria-selected', String(b.dataset.id === room.id)); });
      intro(pane, room.line, room.more);
      drawRoom(room, pane);
      pane.scrollTop = 0;
    };
    // Searching shows every room that has the words, each with only the settings that match,
    // working as they do in their own room. Clicking a room's name goes to the whole room.
    const find = () => {
      const q = search.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
      if (!q.length) { show(settingsRoom); return; }
      if (!index) buildIndex();
      pane.innerHTML = ''; pane.classList.add('results');
      let any = false;
      for (const room of rooms) {
        const ix = index.find((x) => x.id === room.id);
        const whole = matches(ix.head, q);
        const some = ix.units.some((w) => matches(w, q));
        const b = nav.querySelector(`[data-id="${room.id}"]`);
        b.classList.toggle('miss', !whole && !some); b.classList.remove('on');
        if (!whole && !some) continue;
        any = true;
        const sec = el('section', 'sresult'); sec.dataset.room = room.id;
        const go = el('button', 'sroom', `${esc(room.name)} <span>›</span>`); go.type = 'button';
        go.onclick = () => { search.value = ''; show(room.id); };
        sec.append(go);
        const inner = el('div', 'sinner'); drawRoom(room, inner);
        if (!whole) {
          for (const u of inner.querySelectorAll('.unit')) u.hidden = !matches(unitWords(u), q);
          for (const h of inner.querySelectorAll('h3, .hint:not(.unit .hint)')) h.hidden = true;
          for (const g of inner.querySelectorAll('.tgrid')) g.hidden = ![...g.children].some((c) => !c.hidden);
        }
        for (const d of inner.querySelectorAll('details.adv')) if ([...d.querySelectorAll('.unit')].some((u) => !u.hidden)) d.open = true; else if (!whole) d.hidden = true;
        sec.append(inner);
        pane.append(sec);
      }
      if (!any) pane.append(el('div', 'hint', `Nothing in Settings matches “${esc(search.value.trim())}”.`));
      pane.scrollTop = 0;
    };
    search.oninput = find;
    search.onkeydown = (e) => { if (e.key === 'Escape' && search.value) { e.stopPropagation(); search.value = ''; find(); } };
    rooms.forEach((room) => {
      const b = el('button', '', esc(room.name)); b.dataset.id = room.id; b.type = 'button'; b.setAttribute('role', 'tab');
      b.onclick = () => { if (search.value) search.value = ''; show(room.id); };
      nav.append(b);
    });
    show(startAt || settingsRoom);
    const foot = el('div', 'foot'); const done = el('button', 'btn', 'Done'); done.type = 'button'; done.onclick = closeModal; foot.append(done); sh.append(foot);
  });
}
// Settings > Starting setup. Self-contained: it shows which setup is on and switches it, and never
// touches sign-ins, tabs or folders.
function startingSetupRoom(p) {
  const on = S.preset;
  p.append(el('div', 'note', 'Cue starts plain: one Space, empty number keys, nothing pinned. A starting setup adds one organisation’s own things on top. Your sign-ins, tabs and folders are never touched by switching one on or off.'));
  p.append(settingRow('Now', el('span', 'note', esc(on ? on.name : 'Plain'))));
  const list = el('div', ''); p.append(list);
  // Asked for here rather than carried in every state push, so a plain install's sidebar is never
  // told any organisation's name.
  window.cue.invoke('presets').then((all) => {
    for (const x of (all || [])) {
      const row = el('div', 'row');
      const mine = on && on.id === x.id;
      const b = el('button', 'btn', mine ? 'Go back to plain' : `Apply ${esc(x.name)} setup`);
      b.dataset.preset = x.id;
      b.onclick = async () => {
        b.disabled = true;
        const r = await window.cue.invoke(mine ? 'preset.remove' : 'preset.apply', { id: x.id });
        if (r && r.error) toast(r.error); else toast(mine ? 'Cue is plain again.' : `${x.name} setup is on.`);
        setTimeout(() => { closeModal(); openSettings('setup'); }, 200);
      };
      row.append(el('span', 'note', esc(mine
        ? (on.undo ? 'Takes away its apps, tiles, trusted sites and group, and puts back what switching it on changed. Anything you changed since stays.' : 'Takes away its apps, tiles, trusted sites and group. Your Spaces, number keys and pins stay as they are.')
        : `${x.about} Adds its Spaces next to yours, fills number keys you have not set, turns every kit on.`)), b);
      list.append(row);
    }
  });
}

// The first-run sheet: what to call you, which sites to pin, which starting setup. Skippable; it
// only ever appears once, on a brand-new install.
function welcomeSheet(d) {
  closeModal();
  openModal((sh) => {
    sh.classList.add('welcome');
    sh.append(el('h2', '', 'Welcome to Cue'));
    let colour = d.color;
    const nameRow = el('div', 'row');
    const face = el('span', 'fface');
    const paint = () => { face.innerHTML = ''; face.append(el('i', 'fltr', esc(((nm.value || d.name || '?').trim()[0] || '?').toUpperCase()))); face.style.setProperty('--c', colour); };
    const nm = el('input'); nm.type = 'text'; nm.maxLength = 40; nm.placeholder = 'Your name'; nm.setAttribute('aria-label', 'What should we call you?');
    nm.oninput = paint;
    nameRow.append(face, nm);
    sh.append(el('h3', '', 'What should we call you?'), nameRow);
    const sw = el('div', 'wswatches');
    for (const c of d.colors) {
      const b = el('button', 'wswatch' + (c === colour ? ' on' : '')); b.style.background = c; b.setAttribute('aria-label', `Colour ${c}`);
      b.onclick = () => { colour = c; for (const x of sw.children) x.classList.toggle('on', x === b); paint(); };
      sw.append(b);
    }
    sh.append(sw);
    sh.append(el('h3', '', 'Pin your everyday sites'));
    const picks = el('div', 'welcomesites');
    const boxes = new Map();
    for (const site of d.sites) {
      const l = el('label', 'note'); const c = el('input'); c.type = 'checkbox'; c.value = site.url;
      l.append(c, document.createTextNode(` ${site.name}`)); picks.append(l); boxes.set(site.url, c);
    }
    sh.append(picks, el('div', 'note', 'They sit at the top of the sidebar. Unpin any of them later with a right-click.'));
    sh.append(el('h3', '', 'Starting setup'));
    const setups = el('div', 'choices');
    let preset = '';
    let school = null;
    const pick = (id) => {
      preset = id;
      for (const b of setups.querySelectorAll('button')) b.classList.toggle('on', b.dataset.id === id);
      const x = d.setups.find((y) => y.id === id);
      if (x) for (const u of x.pinned || []) if (boxes.has(u)) boxes.get(u).checked = true;
      if (school) school.parentElement.hidden = !(x && x.school);
    };
    const plain = el('button', 'choice on', 'Everyday browsing<small>One Space, nothing pinned you did not pick. You can add more later.</small>'); plain.dataset.id = '';
    plain.onclick = () => pick('');
    setups.append(plain);
    for (const x of d.setups || []) {
      const b = el('button', 'choice', `${esc(x.name)}<small>${esc(x.about)}</small>`); b.dataset.id = x.id;
      b.onclick = () => pick(x.id);
      setups.append(b);
      if (x.school && !school) {
        const l = el('label', 'note'); school = el('input'); school.type = 'checkbox'; school.checked = true;
        l.append(school, document.createTextNode(' Also add a School folder for the school’s own accounts')); l.hidden = true;
      }
    }
    sh.append(setups);
    if (school) sh.append(school.parentElement);
    sh.append(el('div', 'note', 'Add more people later with the + under your name. Each person’s sign-ins stay separate.'));
    const foot = el('div', 'foot');
    const skip = el('button', 'btn', 'Skip');
    skip.onclick = async () => { await window.cue.invoke('welcome.skip'); closeModal(); };
    const go = el('button', 'btn', 'Start');
    go.onclick = async () => {
      go.disabled = true;
      const r = await window.cue.invoke('welcome.finish', { name: nm.value.trim(), color: colour, sites: [...boxes].filter(([, c]) => c.checked).map(([u]) => u), preset, school: !!(school && school.checked) });
      if (r && r.error) { toast(r.error); go.disabled = false; return; }
      closeModal();
    };
    foot.append(skip, go);
    sh.append(foot);
    paint();
    setTimeout(() => nm.focus(), 30);
  });
}

// The passcode sheet. Masked, optional Touch ID on Mac, plain line when wrong, and after five
// wrong tries it says how long to wait and will not take another until then.
function unlockSheet(d) {
  closeModal();
  openModal((sh) => {
    sh.classList.add('unlock');
    const top = el('div', 'row');
    top.append(folderFace({ name: d.name, picture: d.picture }));
    top.append(el('h2', '', `${esc(d.name)} is locked`));
    top.style.setProperty('--c', d.color);
    sh.append(top);
    sh.append(el('div', 'note', d.touchId ? 'Unlock with Touch ID or type this account’s passcode.' : 'Type this account’s passcode to open it.'));
    const say = el('div', 'note unlockerr'); say.setAttribute('role', 'alert');
    if (d.touchId) {
      const tb = el('button', 'btn touchbtn', 'Unlock with Touch ID'); tb.type = 'button';
      tb.onclick = async () => {
        tb.disabled = true;
        const r = await window.cue.invoke('folder-unlock-touchid', { id: d.id });
        tb.disabled = false;
        if (r && r.ok) { clearInterval(timer); closeModal(); return; }
        say.textContent = (r && r.error) || 'Touch ID did not unlock it.';
        inp.focus();
      };
      sh.append(tb);
    }
    const inp = el('input'); inp.type = 'password'; inp.autocomplete = 'off'; inp.placeholder = 'Passcode'; inp.setAttribute('aria-label', `Passcode for ${d.name}`);
    const go = el('button', 'btn', 'Unlock');
    let timer = null;
    const waitFor = (s) => {
      clearInterval(timer);
      let left = s;
      inp.disabled = true; go.disabled = true;
      const tick = () => {
        if (left <= 0) { clearInterval(timer); inp.disabled = false; go.disabled = false; say.textContent = ''; inp.focus(); return; }
        say.textContent = `Too many wrong tries. Try again in ${left} second${left === 1 ? '' : 's'}.`;
        left -= 1;
      };
      tick(); timer = setInterval(tick, 1000);
    };
    const tryIt = async () => {
      if (!inp.value) return;
      const r = await window.cue.invoke('folder-unlock', { id: d.id, code: inp.value });
      inp.value = '';
      if (r && r.ok) { clearInterval(timer); closeModal(); return; }
      if (r && r.wait) waitFor(r.wait); else { say.textContent = (r && r.error) || 'That passcode is not right.'; inp.focus(); }
    };
    go.onclick = tryIt;
    inp.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); tryIt(); } };
    const row = el('div', 'row'); row.append(inp, go);
    sh.append(row, say);
    const foot = el('div', 'foot'); const cancel = el('button', 'btn', 'Cancel'); cancel.onclick = () => { clearInterval(timer); closeModal(); }; foot.append(cancel); sh.append(foot);
    if (d.wait) waitFor(d.wait); else setTimeout(() => inp.focus(), 30);
  });
}

let authPending = null;
function authSheet(d) {
  closeModal();
  authPending = d.requestId;
  openModal((sh) => {
    sh.append(el('h2', '', d.isProxy ? `Proxy sign-in · ${esc(d.host)}` : `Sign in to ${esc(d.host)}`));
    if (d.realm) sh.append(el('div', 'note', esc(d.realm)));
    const u = el('input'); u.type = 'text'; u.placeholder = 'Username'; u.autocomplete = 'username'; u.setAttribute('aria-label', 'Username');
    const p = el('input'); p.type = 'password'; p.placeholder = 'Password'; p.autocomplete = 'current-password'; p.setAttribute('aria-label', 'Password');
    const submit = () => {
      const rid = authPending;
      authPending = null;
      send('auth-reply', { requestId: rid, username: u.value, password: p.value });
      closeModal();
    };
    u.onkeydown = (e) => { if (e.key === 'Enter') p.focus(); };
    p.onkeydown = (e) => { if (e.key === 'Enter') submit(); };
    const foot = el('div', 'foot');
    const cancel = el('button', 'btn', 'Cancel'); cancel.type = 'button'; cancel.onclick = () => closeModal();
    const ok = el('button', 'btn', 'Sign in'); ok.type = 'button'; ok.onclick = submit;
    foot.append(cancel, ok);
    sh.append(u, p, foot);
    setTimeout(() => u.focus(), 30);
  });
}

let sharePending = null;
function sharePicker(d) {
  closeModal();
  sharePending = d.requestId;
  openModal((sh) => {
    sh.append(el('h2', '', 'Share from Cue'));
    sh.append(el('div', 'note', d.live ? (d.sources.length ? 'Share the current Cue Stage. Pedal cuts follow the live queue.' : 'Cue Stage is unavailable for sharing.') : 'A page wants to share your screen. Pick a Cue tab to share just that tab with its sound, or a whole window or screen.'));
    const c = el('div', 'choices');
    for (const t of d.tabs) { const b = el('button', 'choice', `${esc(t.title)}<small>${esc(t.url)}</small>`); b.onclick = () => { sharePending = null; send('share-choose', { requestId: d.requestId, tabId: t.id }); closeModal(); }; c.append(b); }
    for (const s of d.sources) { const b = el('button', 'choice', `${esc(s.name)}<small>${s.id.startsWith('screen') ? 'Whole screen' : 'Window'}</small>`); b.onclick = () => { sharePending = null; send('share-choose', { requestId: d.requestId, sourceId: s.id }); closeModal(); }; c.append(b); }
    sh.append(c);
    const foot = el('div', 'foot'); const cancel = el('button', 'btn', 'Cancel'); cancel.onclick = () => { closeModal(); }; foot.append(cancel); sh.append(foot);
  });
}

// ---------------------------------------------------------------- wiring
window.cue.onState((s) => {
  if (S?.live && !s.live && activityOpen && !downloadsRequested) { activityOpen = false; send('activity-open', { on: false }); }
  const refreshMusic = s.strip && (!S?.strip || S.activeId !== s.activeId);
  if (S && S.activeId !== s.activeId) metronome.setTrack(false);
  for (const [k, v] of Object.entries(s.icons || {})) siteIcons.set(k, v);
  S = s; render();
  if (refreshMusic) { showMusic({}); music('status'); }
  if (!s.strip || !s.settings.kits.music) { metronome.stop(); setPracticeHover(''); }
  else if (refreshMusic && practiceHover) send('practice-hover', { zone: practiceHover });
  metronome.setMode(s.live, !!s.settings.masterMuted);
});
let activeAgentLog = null;
function askLocalSheet(tab) {
  openModal((sheet) => {
    const heading = el('h2', '', 'Drive this tab with AI');
    const source = el('p', 'note');
    source.textContent = `${tab.title} · Locked strictly to this single tab. Private, locked, and On Air tabs stay off-limits.`;

    const row = el('div', 'aimoderow');
    const provider = el('select'); provider.setAttribute('aria-label', 'AI account');
    const defaults = [
      ['gemini-api', 'Gemini (AI Studio Key)'],
      ['gemini-cli', 'Gemini CLI (Google Account)'],
      ['claudecode', 'Claude (Claude Code)'],
      ['codex', 'Codex (ChatGPT)'],
    ];
    for (const [value, text] of defaults) provider.add(new Option(text, value));
    if (defaults.some(([v]) => v === tab.which)) provider.value = tab.which;

    const modelSel = el('select'); modelSel.setAttribute('aria-label', 'Gemini model');
    for (const [val, lbl] of [['gemini-2.5-flash', 'Gemini 2.5 Flash'], ['gemini-2.5-pro', 'Gemini 2.5 Pro']]) modelSel.add(new Option(lbl, val));

    let driveMode = 'drive'; // 'drive' = autonomous multi-step on this tab, 'ask' = read + 1-click confirm
    const pill = el('div', 'modepill');
    const btnDrive = el('button', 'on', 'Act freely'); btnDrive.type = 'button';
    const btnAsk = el('button', '', 'Ask first'); btnAsk.type = 'button';
    const setMode = (m) => {
      driveMode = m;
      btnDrive.classList.toggle('on', m === 'drive');
      btnAsk.classList.toggle('on', m === 'ask');
      go.textContent = m === 'drive' ? 'Drive tab' : 'Ask';
      input.placeholder = m === 'drive' ? 'Tell AI what to do in this tab (e.g. fill this form, find prices, click submit)…' : 'Ask a question or find a button to confirm…';
    };
    btnDrive.onclick = () => setMode('drive');
    btnAsk.onclick = () => setMode('ask');
    pill.append(btnDrive, btnAsk);
    row.append(provider, modelSel, pill);

    const statusLine = el('p', 'hint', 'Checking connected accounts…');
    const syncModelVis = () => { modelSel.hidden = !provider.value.startsWith('gemini'); };
    provider.onchange = syncModelVis;
    syncModelVis();

    let providerList = [];
    window.cue.invoke('ai-providers').then((info) => {
      if (!info || !provider.isConnected) return;
      providerList = info.providers || [];
      const cur = provider.value;
      provider.innerHTML = '';
      for (const p of providerList) {
        const opt = new Option(`${p.name}${p.ready ? ' ✓' : ''}`, p.id);
        provider.add(opt);
      }
      if (info.geminiModel) modelSel.value = info.geminiModel;
      const curObj = providerList.find((p) => p.id === cur);
      if (curObj && curObj.ready) provider.value = cur;
      else {
        const firstReady = providerList.find((p) => p.ready);
        if (firstReady) provider.value = firstReady.id;
        else if (cur) provider.value = cur;
      }
      const updateDetail = () => {
        const p = providerList.find((x) => x.id === provider.value);
        statusLine.textContent = p ? p.detail : '';
        syncModelVis();
      };
      provider.onchange = updateDetail;
      updateDetail();
    }).catch(() => { statusLine.textContent = ''; });

    const form = el('form');
    const input = el('input');
    input.placeholder = 'Tell AI what to do in this tab (e.g. fill this form, find prices, click submit)…';
    input.required = true; input.value = tab.question || ''; input.maxLength = 4000;
    input.setAttribute('aria-label', 'Instruction for this tab');
    const go = el('button', 'btn', 'Drive tab'); go.type = 'submit';
    const stopBtn = el('button', 'btn', 'Stop'); stopBtn.type = 'button'; stopBtn.hidden = true;
    stopBtn.onclick = async () => {
      stopBtn.disabled = true;
      await window.cue.invoke('tab-drive-stop').catch(() => {});
    };
    form.append(input, go, stopBtn);

    const logBox = el('div', 'ailog'); logBox.hidden = true;
    const output = el('p', 'note'); output.setAttribute('role', 'status');
    const apply = el('button', 'btn'); apply.hidden = true;

    const addStep = (kind, text) => {
      if (!logBox.isConnected) return;
      logBox.hidden = false;
      const line = el('div', 'aistep' + (kind === 'done' ? ' done' : kind === 'error' ? ' err' : ''), text);
      logBox.append(line);
      logBox.scrollTop = logBox.scrollHeight;
    };
    activeAgentLog = { tabId: tab.id, addStep };

    sheet.append(heading, source, row, statusLine, form, logBox, output, apply);

    form.onsubmit = async (e) => {
      e.preventDefault();
      if (go.disabled) return;
      go.disabled = true; apply.hidden = true;
      logBox.innerHTML = ''; logBox.hidden = true;
      const pickedLabel = provider.selectedOptions[0]?.text.replace(/ ✓$/, '') || 'AI';
      if (driveMode === 'ask') {
        output.textContent = `Asking ${pickedLabel}…`;
        try {
          const r = await window.cue.invoke('ask-local-run', { id: tab.id, which: provider.value, question: input.value, model: modelSel.value });
          output.textContent = r.answer;
          if (r.label) {
            apply.textContent = 'Click “' + r.label + '”'; apply.hidden = false;
            apply.onclick = async () => {
              apply.hidden = true;
              try {
                if (await window.cue.invoke('ask-local-click', { id: tab.id, doc: r.doc })) { closeModal(); toast('Clicked ' + r.label); }
                else output.textContent = 'The control changed. Ask again.';
              } catch { output.textContent = 'The tab changed. Ask again.'; }
            };
          }
        } catch (err) { output.textContent = String(err.message).replace(/^.*?Error: /, ''); }
        finally { go.disabled = false; }
      } else {
        output.textContent = `${pickedLabel} is driving this tab…`;
        stopBtn.hidden = false; stopBtn.disabled = false;
        try {
          const r = await window.cue.invoke('tab-drive-start', { id: tab.id, which: provider.value, goal: input.value, model: modelSel.value });
          output.textContent = r.answer || 'Done.';
        } catch (err) {
          output.textContent = String(err.message).replace(/^.*?Error: /, '');
        } finally {
          go.disabled = false; stopBtn.hidden = true; stopBtn.disabled = false;
        }
      }
    };
    setTimeout(() => input.focus(), 40);
  });
}
window.cue.onEvent((name, data) => {
  if (name === 'ask-local') askLocalSheet(data);
  else if (name === 'tab-agent-event' && activeAgentLog && data && data.tabId === activeAgentLog.tabId) activeAgentLog.addStep(data.kind, data.text);
  if (name === 'track-beat') metronome.updateTrack(data);
  else if (name === 'practice-key') practiceKey(data);
  else if (name === 'toast') toast(data);
  // The count climbs while the page loads, so it is nudged straight onto the
  // button rather than waiting for the next full state push.
  else if (name === 'blocked') {
    const t = S.tabs.find((x) => x.id === data.id);
    if (t) { t.blocked = data.n; if (data.id === S.activeId) renderShield(t); }
  }
  // The bar was still showing the address of the tab he just left, because
  // focusing it stops render() touching the text. Put the new tab's address in
  // first - empty, for a new tab - then focus, so he types into a clear box.
  else if (name === 'focus-omnibox') {
    const a = S.tabs.find((t) => t.id === S.activeId);
    omni.value = a ? a.url : '';
    omni.focus(); omni.select();
  }
  // Takes the keyboard back off the page that just loaded, without touching
  // what he has already typed.
  else if (name === 'refocus-omnibox') { if (document.activeElement !== omni) omni.focus(); }
  else if (name === 'focus-find') openFind();
  // Right-click > Volume…: the pinned app's control, or the slider on the tab's own row.
  else if (name === 'volume-pop' && data) {
    openVolPop(data.id, 'held');
  }
  else if (name === 'find-result') $('#findcount').textContent = data.total ? `${data.active}/${data.total}` : 'No matches';
  else if (name === 'program-thumb' && activityOpen && S.live) $('#lb-thumb').src = data;
  else if (name === 'stage-frame' && data && data.id === SR.id) { srImg.src = data.data; $('#sr-wait').hidden = true; }
  else if (name === 'share-picker') sharePicker(data);
  else if (name === 'palette-open') openPalette();
  else if (name === 'palette') showPalette(data.colors);
  else if (name === 'import') openImport();
  else if (name === 'save-password') credBar(data);
  else if (name === 'rec-start') startRecording();
  else if (name === 'rec-stop') stopRecording();
  else if (name === 'open-settings') openSettings(typeof data === 'string' ? data : undefined);
  else if (name === 'open-downloads') {
    downloadsRequested = true; activityOpen = true; send('activity-open', { on: true });
    if (S.settings.sideHidden) send('setting', { key: 'sideHidden', value: false });
    if (document.body.classList.contains('rail')) send('side-width', { w: 260 });
    render();
  }
  else if (name === 'setup-folder-lock') openSettings('folders', data);
  else if (name === 'unlock') unlockSheet(data);
  else if (name === 'auth-prompt') authSheet(data);
  else if (name === 'welcome') welcomeSheet(data);
  else if (name === 'music-state' && data) {
    showMusic(data);
    if (data.error) { practiceFeedback(data.error); toast(data.error); }
    else if (data.none && !data.status) toast('This tab has no controllable audio or video player.');
  }
});
window.addEventListener('resize', () => { if (!$('#suggest').hidden) showSuggest(); });
