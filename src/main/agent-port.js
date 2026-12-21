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
  const SCOPED_TOOLS = new Set(['read', 'snapshot', 'screenshot', 'click', 'type', 'press', 'scroll', 'wait', 'navigate', 'back', 'problems']);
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
  const needAwake = async (t, act, scope = null) => { const wc = need(t, act, scope); if (api.wake) await api.wake(t); return wc; };
  const waitLoad = async (wc, ms = 15000) => {
    const end = Date.now() + ms;
    while (wc.isLoading() && Date.now() < end) await sleep(100);
  };

  const tools = {
    identities: async () => api.identities(),
    tabs: async () => api.list(),
    open: async (a) => {
      const t = api.open(a);
      await waitLoad(t.view.webContents);
      return { id: t.id, title: t.view.webContents.getTitle(), url: t.view.webContents.getURL(), identity: t.identity };
    },
    navigate: async (a, sc) => { const t = api.get(a.id); const wc = await needAwake(t, true, sc); await wc.loadURL(api.safeUrl(a.url)).catch(() => {}); await waitLoad(wc); return { url: wc.getURL(), title: wc.getTitle() }; },
    back: async (a, sc) => { const t = api.get(a.id); const wc = await needAwake(t, true, sc); if (wc.navigationHistory.canGoBack()) wc.navigationHistory.goBack(); await waitLoad(wc); return { url: wc.getURL() }; },
    close: async (a) => { const t = api.get(a.id); need(t, true); api.close(t); return { closed: a.id }; },
    read: async (a, sc) => {
      const t = api.get(a.id); const wc = await needAwake(t, false, sc); await waitLoad(wc);
      const text = await wc.executeJavaScript('document.body ? document.body.innerText : ""', true);
      const max = Math.min(Number(a.maxChars) || 20000, 200000);
      return { id: t.id, title: wc.getTitle(), url: wc.getURL(), text: text.slice(0, max), truncated: text.length > max };
    },
    snapshot: async (a, sc) => {
      const t = api.get(a.id); const wc = await needAwake(t, false, sc); await waitLoad(wc);
      const out = { url: wc.getURL(), title: wc.getTitle(), elements: await wc.executeJavaScript(SNAPSHOT_JS, true) };
      // Where files can go (hidden boxes, iframes and shadow roots included), for cue_attach.
      if (!sc) try {
        const f = api.fileTargets ? await api.fileTargets(t) : null;
        if (f && (f.inputs.length || f.openers.length || f.dropZones.length)) out.files = { ...f, how: 'Put files here with cue_attach: files:[full paths], and selector if there is more than one place.' };
      } catch {}
      return out;
    },
    screenshot: async (a, sc) => { const t = api.get(a.id); need(t, false, sc); const img = await api.capture(t); if (!img) throw new Error('Could not take a picture of that tab yet. Try again in a moment.'); const out = a.width ? img.resize({ width: Number(a.width) }) : img; return { mime: 'image/png', base64: out.toPNG().toString('base64') }; },
    click: async (a, sc) => {
      const t = api.get(a.id); const wc = await needAwake(t, true, sc);
      const p = await wc.executeJavaScript(findJS({ ref: a.ref, selector: a.selector, text: a.text }), true);
      if (!p) throw new Error('Could not find that element. Call snapshot first and click by ref.');
      // The target has already been scrolled into view. Wait for observable
      // page work after input instead of sleeping unconditionally before it.
      // Keep the existing grace period for asynchronous or unchanged pages.
      const observe = code => wc.executeJavaScriptInIsolatedWorld(1003, [{code}]);
      await observe(`(() => {
        globalThis.settled = new Promise(resolve => {
          const done = () => { watcher.disconnect(); clearTimeout(timer); resolve(true); };
          const watcher = new MutationObserver(done);
          watcher.observe(document.body || document.documentElement, {subtree:true,childList:true,characterData:true});
          const timer = setTimeout(done, 300);
        });
      })()`);
      if (need(t,true,sc)!==wc) throw Error('Page changed. Take a new snapshot.');
      wc.sendInputEvent({ type: 'mouseMove', x: p.x, y: p.y });
      wc.sendInputEvent({ type: 'mouseDown', x: p.x, y: p.y, button: 'left', clickCount: 1 });
      wc.sendInputEvent({ type: 'mouseUp', x: p.x, y: p.y, button: 'left', clickCount: 1 });
      await Promise.race([observe('globalThis.settled').catch(()=>{}),sleep(300)]);
      await waitLoad(wc, 8000);
      return { clicked: p.tag, url: wc.getURL() };
    },
    type: async (a, sc) => {
      const t = api.get(a.id); const wc = await needAwake(t, true, sc);
      const label = a.label ?? a.text; // the field's label, under either name
      if (a.ref || a.selector || label) {
        const p = await wc.executeJavaScript(findJS({ ref: a.ref, selector: a.selector, text: label, focus: true }), true);
        if (!p) throw new Error('Could not find that field.');
        wc.sendInputEvent({ type: 'mouseDown', x: p.x, y: p.y, button: 'left', clickCount: 1 });
        wc.sendInputEvent({ type: 'mouseUp', x: p.x, y: p.y, button: 'left', clickCount: 1 });
        // Round trip through the renderer to finish dispatching the focus events.
        if (!await wc.executeJavaScript('document.hasFocus() || document.activeElement !== document.body')) await sleep(80);
        if (need(t,true,sc)!==wc) throw Error('Page changed. Take a new snapshot.');
      }
      if (a.clear) { await wc.executeJavaScript('document.execCommand("selectAll")', true); }
      await wc.insertText(String(a.value ?? a.textToType ?? ''));
      if (a.submit) { wc.sendInputEvent({ type: 'keyDown', keyCode: 'Return' }); wc.sendInputEvent({ type: 'char', keyCode: '\r' }); wc.sendInputEvent({ type: 'keyUp', keyCode: 'Return' }); await sleep(300); await waitLoad(wc); }
      return { typed: true, url: wc.getURL() };
    },
    press: async (a, sc) => { const t = api.get(a.id); const wc = await needAwake(t, true, sc); wc.sendInputEvent({ type: 'keyDown', keyCode: a.key }); wc.sendInputEvent({ type: 'keyUp', keyCode: a.key }); await sleep(150); return { pressed: a.key }; },
    scroll: async (a, sc) => { const t = api.get(a.id);
      // The person's own WhatsApp list stays where they left it (21-Dec-2026).
      if (t && /^https:\/\/web\.whatsapp\.com\//i.test(String(t.url || ''))) throw Error('Cue never scrolls WhatsApp: it is the tab the person is reading. Use cue_whatsapp, which reads chats without moving the list.');
      const wc = await needAwake(t, false, sc); await wc.executeJavaScript(`window.scrollBy(0, ${Number(a.dy) || 600})`, true); return { ok: true }; },
    // Say so when the script is missing. String(undefined) is the word "undefined", which evaluates
    // to nothing and comes back as a perfectly innocent null - three calls in a row looked like the
    // page was empty when the real answer was that the caller had named the argument something else.
    eval: async (a) => {
      const t = api.get(a.id); const wc = await needAwake(t, true);
      if (typeof a.script !== 'string' || !a.script.trim()) return { error: 'eval needs "script": the JavaScript to run, as a string.' };
      const r = await wc.executeJavaScript(a.script, true);
      return { result: r === undefined ? null : r };
    },
    wait: async (a, sc) => {
      const t = api.get(a.id); const wc = await needAwake(t, false, sc); const end = Date.now() + Math.min(Number(a.ms) || 5000, 30000);
      while (Date.now() < end) {
        if (a.selector) { if (await wc.executeJavaScript(`!!document.querySelector(${JSON.stringify(a.selector)})`, true)) return { found: true }; }
        else if (a.text) { if (await wc.executeJavaScript(`document.body && document.body.innerText.includes(${JSON.stringify(a.text)})`, true)) return { found: true }; }
        else if (!wc.isLoading()) return { loaded: true };
        await sleep(200);
      }
      return { found: false };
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
        const out = await tools[m[1]](args, scope);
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
