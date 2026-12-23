// The AI port: a local, token-protected door that lets Claude Code, Codex and other AI tools
// drive Cue. The door is his own switch and stays as he left it, across restarts:
// the token file can be read by anything running as you, so the token is not the permission. Agents read any normal tab, but may only click, type or run scripts in tabs they
// opened themselves or tabs you marked "Let AI agents use this tab". Private tabs, Vanish tabs
// and the tab that is on air are always off limits. Every call is logged.
const http = require('http');
const fs = require('fs');
const crypto = require('crypto');
const path = require('path');

function loadToken(file) {
  try { const j = JSON.parse(fs.readFileSync(file, 'utf8')); if (j.token) return j.token; } catch {}
  return crypto.randomBytes(24).toString('hex');
}

const SNAPSHOT_JS = `(() => {
  const els = [...document.querySelectorAll('a[href],button,input,textarea,select,[role=button],[role=link],[role=tab],[role=menuitem],[contenteditable=true],summary,label[for]')];
  const out = []; let n = 0;
  for (const el of els) {
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) continue;
    const st = getComputedStyle(el); if (st.visibility === 'hidden' || st.display === 'none') continue;
    const ref = 'c' + (++n); el.setAttribute('data-cue-ref', ref);
    const label = (el.getAttribute('aria-label') || el.innerText || (el.labels && el.labels[0]?.innerText) || el.placeholder || el.title || el.name || '').trim().replace(/\\s+/g, ' ').slice(0, 80);
    out.push({ ref, tag: el.tagName.toLowerCase(), type: el.type || el.getAttribute('role') || '', label, href: el.href || undefined, inView: r.top < innerHeight && r.bottom > 0 });
    if (out.length >= 300) break;
  }
  return out;
})()`;

function findJS(target) {
  return `(() => {
    const t = ${JSON.stringify(target)};
    let el = null;
    if (t.ref) el = document.querySelector('[data-cue-ref="' + t.ref + '"]');
    if (!el && t.selector) el = document.querySelector(t.selector);
    if (!el && t.text) {
      const want = t.text.toLowerCase();
      const c = [...document.querySelectorAll('a,button,[role=button],[role=link],[role=tab],[role=menuitem],input[type=submit],input[type=button],summary,label')];
      el = c.find(e => (e.innerText || e.value || e.getAttribute('aria-label') || '').trim().toLowerCase() === want)
        || c.find(e => (e.innerText || e.value || e.getAttribute('aria-label') || '').toLowerCase().includes(want));
    }
    if (!el) return null;
    el.scrollIntoView({ block: 'center', inline: 'center' });
    if (t.focus && typeof el.focus === 'function') el.focus();
    const r = el.getBoundingClientRect();
    return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2), tag: el.tagName.toLowerCase() };
  })()`;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function startAgentPort({ port, tokenFile, api }) {
  const token = loadToken(tokenFile);
  fs.writeFileSync(tokenFile, JSON.stringify({ url: `http://127.0.0.1:${port}`, token }, null, 2), { mode: 0o600 });
  fs.chmodSync(tokenFile, 0o600); // the mode above only applies when the file is new

  const scopedTokens = new Map();
  const SCOPED_TOOLS = new Set(['read', 'snapshot', 'screenshot', 'click', 'type', 'press', 'scroll', 'wait', 'navigate', 'back', 'problems', 'batch']);
  const BATCHABLE = new Set(['open', 'navigate', 'back', 'read', 'snapshot', 'click', 'type', 'press', 'scroll', 'wait', 'eval']);
  const issueScopedToken = (tabId, { agentName = 'Tab Agent', ttlMs = 300000, onTool = null } = {}) => {
    const tok = crypto.randomBytes(24).toString('hex');
    const exp = Date.now() + ttlMs;
    scopedTokens.set(tok, { tabId: Number(tabId), agentName, exp, onTool });
    return tok;
  };
  const revokeScopedToken = (tok) => { if (tok) scopedTokens.delete(tok); };

  const need = (t, act, scope = null) => {
    if (!t) throw new Error('No tab with that id.');
    if (scope) {
      if (t.id !== scope.tabId) throw new Error('This tab agent is locked to its assigned tab only.');
      if (!api.canDriveScoped(t)) throw new Error('This tab is no longer available to AI (it may be private, on air, locked, or closed).');
      api.ensure(t);
      return t.view.webContents;
    }
    if (!api.canRead(t)) throw new Error('That tab is private, in a Vanish window, or in a folder that is locked or not open to AI agents. Agents cannot use it.');
    if (act && api.paused && api.paused()) throw new Error('AI agents are paused in Cue. The person is working in these tabs themselves. Stop here and say so — do not try another way in. They resume agents with the AI row in the sidebar.');
    if (act && !api.canAct(t)) throw new Error('Agents can only act in tabs they opened, or tabs marked "Let AI agents use this tab". Open your own tab with the open tool (it can use the sign-ins of any folder cue_identities lists).');
    api.ensure(t);
    return t.view.webContents;
  };
  // The same checks, then the tab is woken for the agent (wake() in main.js): drawn at its real
  // size outside the window's visible area, so a background page reads as it would on screen.
  const needAwake = async (t, act, scope = null) => { const wc = need(t, act, scope); track(wc); if (api.wake) await api.wake(t); return wc; };

  // ---- knowing when a page is ready
  // An agent used to wait for the whole page, adverts and trackers included. The words and the
  // buttons are there long before that. So Cue follows each page's own events, and a page counts
  // as ready when it has loaded, or when its document is built, has something on it, and has
  // stopped changing. A page with little on it yet still waits for the load.
  const pages = new WeakMap();
  const track = (wc) => {
    let st = pages.get(wc);
    if (st) return st;
    st = { pending: false, dom: false, still: false };
    pages.set(wc, st);
    wc.on('did-start-navigation', (e) => { if (e.isMainFrame && !e.isSameDocument) { st.pending = false; st.dom = false; st.still = false; st.touched = false; } });
    wc.on('dom-ready', () => { st.dom = true; });
    return st;
  };
  // webContents.executeJavaScript waits for the full load by itself. A frame's own does not.
  const run = (wc, code) => (wc.isLoadingMainFrame() && pages.get(wc)?.dom
    ? Promise.race([wc.mainFrame.executeJavaScript(code, true), sleep(5000).then(() => { throw new Error('The page is still loading. Try again in a moment.'); })])
    : wc.executeJavaScript(code, true));
  const STILL = `new Promise((ok) => {
    const b = document.body; if (!b) return ok(false);
    let t; const enough = () => b.innerText.length > 200 || document.querySelectorAll('a[href],button,input').length > 4;
    const end = (v) => { w.disconnect(); clearTimeout(t); clearTimeout(cap); ok(v); };
    const again = () => { clearTimeout(t); t = setTimeout(() => end(enough()), 120); };
    const w = new MutationObserver(again); w.observe(b, { subtree: true, childList: true, characterData: true });
    const cap = setTimeout(() => end(enough()), 900); again();
  })`;
  const ready = async (wc, ms = 15000) => {
    const st = track(wc); const end = Date.now() + ms;
    while (Date.now() < end && !wc.isDestroyed()) {
      if (!st.pending && !wc.isLoading()) return;
      if (st.dom && !st.pending) {
        if (st.still) return;
        st.still = await Promise.race([wc.mainFrame.executeJavaScript(STILL).catch(() => false), sleep(1500).then(() => false)]);
        if (st.still) return;
      }
      await sleep(25);
    }
  };
  const waitLoad = async (wc, ms = 15000) => {
    const end = Date.now() + ms;
    while (wc.isLoading() && Date.now() < end) await sleep(25);
  };
  // Before the first touch of a page that is still arriving, give its scripts a moment to be listening.
  const listening = async (wc) => {
    if (!wc.isLoading()) return;
    await ready(wc); const st = track(wc);
    if (!st.touched) { st.touched = true; await waitLoad(wc, 400); }
  };
  const go = async (wc, url) => {
    const st = track(wc); st.pending = true; st.dom = false; st.still = false;
    wc.loadURL(url).catch(() => {}).finally(() => { st.pending = false; });
    await ready(wc);
  };
  // Do something, then wait for the page to answer: a change, a new page, or a third of a second.
  const andSettle = async (wc, act) => {
    const loading = wc.isLoadingMainFrame();
    const observe = (code) => wc.executeJavaScriptInIsolatedWorld(1003, [{ code }]);
    if (!loading) await observe(`(() => {
      globalThis.settled = new Promise(resolve => {
        const done = () => { watcher.disconnect(); clearTimeout(timer); resolve(true); };
        const watcher = new MutationObserver(done);
        watcher.observe(document.body || document.documentElement, {subtree:true,childList:true,characterData:true});
        const timer = setTimeout(done, 300);
      });
    })()`);
    await act();
    let moved; const nav = new Promise((ok) => { moved = (e) => { if (e.isMainFrame) ok(); }; wc.on('did-start-navigation', moved); });
    await Promise.race([nav, loading ? sleep(300) : observe('globalThis.settled').catch(() => {}), sleep(300)]);
    if (!wc.isDestroyed()) { wc.removeListener('did-start-navigation', moved); await ready(wc, 8000); }
  };
  const page = (wc) => ({ url: wc.getURL(), title: wc.getTitle(), ...(wc.isLoading() ? { stillLoading: true } : {}) });
  // Only the lines around a word, so a long page does not have to be read whole.
  const around = (text, word) => {
    const lines = text.split('\n').map((l) => l.trim()).filter(Boolean); const want = String(word).toLowerCase(); const keep = new Set(); let hits = 0;
    lines.forEach((l, i) => { if (l.toLowerCase().includes(want) && ++hits <= 20) for (let j = i - 2; j <= i + 2; j++) if (lines[j]) keep.add(j); });
    let last = -1; const out = [];
    for (const i of [...keep].sort((x, y) => x - y)) { if (last >= 0 && i > last + 1) out.push('…'); out.push(lines[i]); last = i; }
    return out.join('\n');
  };

  const tools = {
    identities: async () => api.identities(),
    tabs: async () => api.list(),
    open: async (a) => {
      const t = api.open(a); const wc = t.view.webContents;
      const st = track(wc); if (wc.isLoading()) { st.dom = false; st.still = false; }
      await ready(wc);
      return { id: t.id, ...page(wc), identity: t.identity };
    },
    navigate: async (a, sc) => { const t = api.get(a.id); const wc = await needAwake(t, true, sc); await go(wc, api.safeUrl(a.url)); return page(wc); },
    back: async (a, sc) => { const t = api.get(a.id); const wc = await needAwake(t, true, sc); if (wc.navigationHistory.canGoBack()) await andSettle(wc, () => wc.navigationHistory.goBack()); return { url: wc.getURL() }; },
    close: async (a) => { const t = api.get(a.id); need(t, true); api.close(t); return { closed: a.id }; },
    read: async (a, sc) => {
      const t = api.get(a.id); const wc = await needAwake(t, false, sc); await ready(wc);
      let text = await run(wc, 'document.body ? document.body.innerText : ""');
      if (a.find) text = around(text, a.find);
      const max = Math.min(Number(a.maxChars) || 20000, 200000);
      return { id: t.id, ...page(wc), text: text.slice(0, max), truncated: text.length > max };
    },
    snapshot: async (a, sc) => {
      const t = api.get(a.id); const wc = await needAwake(t, false, sc); await ready(wc);
      const out = { ...page(wc), elements: await run(wc, SNAPSHOT_JS) };
      if (a.find) { const want = String(a.find).toLowerCase(); out.elements = out.elements.filter((e) => `${e.label} ${e.type}`.toLowerCase().includes(want)); }
      // Where files can go (hidden boxes, iframes and shadow roots included), for cue_attach.
      if (!sc) try {
        const f = api.fileTargets ? await api.fileTargets(t) : null;
        if (f && (f.inputs.length || f.openers.length || f.dropZones.length)) out.files = { ...f, how: 'Put files here with cue_attach: files:[full paths], and selector if there is more than one place.' };
      } catch {}
      return out;
    },
    screenshot: async (a, sc) => {
      const t = api.get(a.id); const wc = await needAwake(t, false, sc); await ready(wc);
      const shot = await api.shoot(t, { width: Number(a.width) || 1024, png: a.png === true });
      if (!shot) throw new Error('Could not take a picture of that tab yet. Try again in a moment.');
      return shot;
    },
    click: async (a, sc) => {
      const t = api.get(a.id); const wc = await needAwake(t, true, sc);
      await listening(wc);
      const p = await run(wc, findJS({ ref: a.ref, selector: a.selector, text: a.text }));
      if (!p) throw new Error('Could not find that element. Call snapshot first and click by ref.');
      if (need(t,true,sc)!==wc) throw Error('Page changed. Take a new snapshot.');
      await andSettle(wc, () => {
        wc.sendInputEvent({ type: 'mouseMove', x: p.x, y: p.y });
        wc.sendInputEvent({ type: 'mouseDown', x: p.x, y: p.y, button: 'left', clickCount: 1 });
        wc.sendInputEvent({ type: 'mouseUp', x: p.x, y: p.y, button: 'left', clickCount: 1 });
      });
      return { clicked: p.tag, url: wc.getURL() };
    },
    type: async (a, sc) => {
      const t = api.get(a.id); const wc = await needAwake(t, true, sc);
      await listening(wc);
      const label = a.label ?? a.text; // the field's label, under either name
      if (a.ref || a.selector || label) {
        const p = await run(wc, findJS({ ref: a.ref, selector: a.selector, text: label, focus: true }));
        if (!p) throw new Error('Could not find that field.');
        wc.sendInputEvent({ type: 'mouseDown', x: p.x, y: p.y, button: 'left', clickCount: 1 });
        wc.sendInputEvent({ type: 'mouseUp', x: p.x, y: p.y, button: 'left', clickCount: 1 });
        // Round trip through the renderer to finish dispatching the focus events.
        if (!await run(wc, 'document.hasFocus() || document.activeElement !== document.body')) await sleep(80);
        if (need(t,true,sc)!==wc) throw Error('Page changed. Take a new snapshot.');
      }
      if (a.clear) { await run(wc, 'document.execCommand("selectAll")'); }
      await wc.insertText(String(a.value ?? a.textToType ?? ''));
      if (a.submit) {
        await andSettle(wc, () => { wc.sendInputEvent({ type: 'keyDown', keyCode: 'Return' }); wc.sendInputEvent({ type: 'char', keyCode: '\r' }); wc.sendInputEvent({ type: 'keyUp', keyCode: 'Return' }); });
        await sleep(60); await ready(wc, 8000); // a page may tidy itself up just before it leaves
      }
      return { typed: true, url: wc.getURL() };
    },
    press: async (a, sc) => { const t = api.get(a.id); const wc = await needAwake(t, true, sc); await andSettle(wc, () => { wc.sendInputEvent({ type: 'keyDown', keyCode: a.key }); wc.sendInputEvent({ type: 'keyUp', keyCode: a.key }); }); return { pressed: a.key }; },
    scroll: async (a, sc) => { const t = api.get(a.id);
      // The person's own WhatsApp list stays where they left it (21-Dec-2026).
      if (t && /^https:\/\/web\.whatsapp\.com\//i.test(String(t.url || ''))) throw Error('Cue never scrolls WhatsApp: it is the tab the person is reading. Use cue_whatsapp, which reads chats without moving the list.');
      const wc = await needAwake(t, false, sc); await run(wc, `window.scrollBy(0, ${Number(a.dy) || 600})`); return { ok: true }; },
    // Say so when the script is missing. String(undefined) is the word "undefined", which evaluates
    // to nothing and comes back as a perfectly innocent null - three calls in a row looked like the
    // page was empty when the real answer was that the caller had named the argument something else.
    eval: async (a) => {
      const t = api.get(a.id); const wc = await needAwake(t, true);
      if (typeof a.script !== 'string' || !a.script.trim()) return { error: 'eval needs "script": the JavaScript to run, as a string.' };
      await ready(wc); const r = await run(wc, a.script);
      return { result: r === undefined ? null : r };
    },
    wait: async (a, sc) => {
      const t = api.get(a.id); const wc = await needAwake(t, false, sc); const end = Date.now() + Math.min(Number(a.ms) || 5000, 30000);
      while (Date.now() < end) {
        if (a.selector) { if (await run(wc, `!!document.querySelector(${JSON.stringify(a.selector)})`).catch(() => false)) return { found: true }; }
        else if (a.text) { if (await run(wc, `!!document.body && document.body.innerText.includes(${JSON.stringify(a.text)})`).catch(() => false)) return { found: true }; }
        else if (!wc.isLoading()) return { loaded: true };
        await sleep(50);
      }
      return { found: false };
    },
    // Several steps in one call. An AI spends seconds deciding each call, so a form that took six
    // calls takes one. Every step passes the same checks, and is logged, as if it came alone; the
    // first one that fails stops the rest and says which it was.
    batch: async (a, sc, log) => {
      const steps = Array.isArray(a.steps) ? a.steps : [];
      if (!steps.length || steps.length > 25) throw new Error('batch needs steps: a list of 1 to 25, such as [{"do":"open","url":"…"},{"do":"type","label":"Email","value":"…"},{"do":"read"}].');
      let id = a.id; const done = [];
      for (const [i, step] of steps.entries()) {
        const { do: name, ...args } = step || {};
        if (!BATCHABLE.has(name) || (sc && !SCOPED_TOOLS.has(name))) throw new Error(`Step ${i + 1}: "${name}" cannot be used in a batch. Use ${[...BATCHABLE].join(', ')}.`);
        if (sc && args.id !== undefined && Number(args.id) !== sc.tabId) throw new Error(`Step ${i + 1}: this tab agent is locked to its assigned tab only.`);
        if (args.id === undefined) args.id = id;
        try {
          const out = await tools[name](args, sc);
          if (out && out.error) throw new Error(out.error);
          if (name === 'open') id = out.id;
          log(name, args, true); done.push({ do: name, ...out });
        } catch (e) { log(name, args, false, e.message); return { done, stoppedAt: i + 1, error: `Step ${i + 1} (${name}) failed: ${e.message}` }; }
      }
      return { done };
    },
    problems: async (a, sc) => { const t = api.get(a.id); need(t, false, sc); return { url: t.url, problems: api.problems(t) }; },
    fullpage: async (a) => { const t = api.get(a.id); await needAwake(t, false); return api.fullPage(t); },
    alert: async (a) => { api.alert(a); return { ok: true }; },
    bills: async () => api.bills(),
    // One call, one answer in plain lines. No snapshot, no picture, no tab juggling.
    whatsapp: async (a) => api.whatsapp(a),
    gmail: async (a) => api.gmail(a),
    // Real files from this computer onto a page, with no dialog: a file box (hidden, in an iframe
    // or a shadow root), the chooser a button opens, or a drop zone. The files are checked first.
    attach: async (a) => {
      const files = api.vetFiles(a.files);
      let t;
      if (a.id !== undefined || a.tab !== undefined) t = api.get(a.id ?? a.tab);
      else if (a.url) { t = api.open({ url: a.url, identity: a.identity, background: true }); await waitLoad(t.view.webContents); }
      else throw new Error('Say which tab: id (from cue_tabs or cue_open), or identity and url to open the page first. Nothing was attached.');
      const wc = await needAwake(t, true);
      await waitLoad(wc);
      const r = await api.attachFiles(t, files, { selector: a.selector || null, submit: !!a.submit });
      const said = api.sayAttached(r, files);
      return { text: `${said.text}\n(tab ${t.id})`, confirmed: said.confirmed };
    },
    // Save a file into Downloads/Cue Agents with no save dialog; the answer is its full path.
    download: async (a) => { const t = api.get(a.id ?? a.tab); await needAwake(t, true); return api.download(t, a); },
    // ---- the teaching rig (Stream Deck pedal, OBS). These change what a
    // CLASS is looking at, so they are the rig's tools, not an AI agent's:
    // never call them to get a page in front of yourself.
    slots: async () => ({ slots: api.slots() }),
    show: async (a) => {
      const list = api.slots();
      const pick = a.slot !== undefined ? list[Number(a.slot) - 1] : list.find((t) => t.id === Number(a.id));
      if (!pick) throw new Error(a.slot !== undefined ? `There is no tab ${a.slot}.` : 'No such tab.');
      api.show(pick.id);
      return { showing: pick.id, slot: list.indexOf(pick) + 1, title: pick.title };
    },
    take: async () => { api.take(); return api.rig(); },
    front: async (a) => api.front({ focus: !!(a && a.focus) }),
    livequeue: async (a) => api.livequeue(a.action || 'status'),
    rig: async () => api.rig(),
    volume: async (a) => { const t = api.get(a.id); need(t, false); if (a.muted !== undefined) api.setMuted(t, !!a.muted); if (a.value !== undefined) api.setVolume(t, a.value); return { volume: t.volume, muted: t.muted }; },
  };

  const server = http.createServer(async (req, res) => {
    const send = (code, body) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
    const host = (req.headers.host || '').split(':')[0];
    if (!['127.0.0.1', 'localhost'].includes(host) || req.headers.origin) return send(403, { error: 'Local AI tools only.' });
    if (req.url === '/health') return send(200, { app: 'cue', ready: true });
    const bearer = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    let scope = null;
    if (bearer !== token) {
      scope = scopedTokens.get(bearer) || null;
      if (!scope) return send(401, { error: 'Missing or wrong token.' });
      if (Date.now() > scope.exp) { scopedTokens.delete(bearer); return send(401, { error: 'This tab session expired. Start again.' }); }
    }
    // The key alone is not permission. Anything running as you can read this
    // file, so the door itself has to be opened by hand, and only for as long
    // as Cue is open. A scoped single-tab token bypasses the global door because
    // the person explicitly launched "Drive this tab" on that one tab.
    if (!scope && !api.doorOpen() && req.url !== '/tool/livequeue') {
      api.knock(String(req.headers['x-agent'] || 'An AI tool').slice(0, 40));
      return send(403, { error: 'The AI door is closed. In Cue, open Settings and switch on "Let AI agents drive Cue". It stays on until the person switches it off.' });
    }
    const m = req.url.match(/^\/tool\/(\w+)$/);
    if (!m || req.method !== 'POST' || !Object.hasOwn(tools, m[1])) return send(404, { error: 'Unknown tool.', tools: Object.keys(tools) });
    if (scope && !SCOPED_TOOLS.has(m[1])) return send(403, { error: 'This per-tab agent can only inspect and interact with its assigned tab.' });
    let body = '';
    req.on('data', (c) => { body += c; if (body.length > 2e6) req.destroy(); });
    req.on('end', async () => {
      let args = {}; try { args = body ? JSON.parse(body) : {}; } catch { return send(400, { error: 'Body must be JSON.' }); }
      if (scope) {
        if (args.id !== undefined && Number(args.id) !== scope.tabId) return send(403, { error: 'This per-tab agent is locked to its assigned tab only.' });
        args.id = scope.tabId;
      }
      const agent = scope ? scope.agentName : String(req.headers['x-agent'] || 'AI agent').slice(0, 40);
      // The NAMES of any files an agent hands a page go in the log, never what is in them.
      const list = Array.isArray(args.files) ? args.files : typeof args.files === 'string' ? [args.files] : [];
      const files = list.length ? { files: list.slice(0, 25).map((f) => path.basename(String(f))) } : {};
      const tab = args.id ?? (typeof args.tab === 'number' || /^\d+$/.test(String(args.tab ?? '')) ? args.tab : undefined);
      try {
        if (scope && scope.onTool) scope.onTool({ tool: m[1], args });
        const step = (tool, b, ok, error) => { if (scope && scope.onTool) scope.onTool({ tool, args: b }); api.log({ agent, tool, tab: b.id, url: b.url, ok, ...(error ? { error } : {}) }); };
        const out = await tools[m[1]](args, scope, step);
        api.log({ agent, tool: m[1], tab, url: args.url, ...files, ok: true });
        send(200, out);
      } catch (e) {
        api.log({ agent, tool: m[1], tab, ...files, ok: false, error: e.message });
        send(400, { error: e.message });
      }
    });
  });
  server.issueScopedToken = issueScopedToken;
  server.revokeScopedToken = revokeScopedToken;
  server.portUrl = `http://127.0.0.1:${port}`;
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(port, '127.0.0.1', resolve); });
  return server;
}

module.exports = { startAgentPort };
