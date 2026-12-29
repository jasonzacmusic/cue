// Feature test: CUE_TEST=features CUE_USER_DATA=<tmp> CUE_OUT=<dir> electron .
// Runs every feature in the real app against a small local site with made-up test logins.
const { execFileSync } = require('child_process');
const fs = require('fs');
const http = require('http');
const path = require('path');
const crypto = require('crypto');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const OUT = process.env.CUE_OUT || '/tmp';
fs.mkdirSync(OUT, { recursive: true });
const results = [];
const check = (name, ok, detail) => { results.push({ name, ok: !!ok, detail }); console.log(`[cue-feature] ${ok ? 'PASS' : 'FAIL'} ${name}${detail !== undefined ? ` :: ${JSON.stringify(detail)}` : ''}`); };
const until = async (fn, ms = 20000) => { const end = Date.now() + ms; while (Date.now() < end) { try { const v = await fn(); if (v) return v; } catch {} await sleep(100); } return null; };

const inDays = (n) => { const d = new Date(Date.now() + n * 86400000); return d.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }); };
const TEST_USER = 'test-user@example.test';
const TEST_PASS = crypto.randomBytes(9).toString('hex');
const VANISH_TOKEN = `vanishtoken${crypto.randomBytes(6).toString('hex')}`;

function wav(freq = 440, secs = 6) {
  const rate = 44100; const n = rate * secs; const buf = Buffer.alloc(44 + n * 2);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write('WAVE', 8); buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22); buf.writeUInt32LE(rate, 24);
  buf.writeUInt32LE(rate * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34); buf.write('data', 36); buf.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) buf.writeInt16LE(Math.round(Math.sin(2 * Math.PI * freq * i / rate) * 12000), 44 + i * 2);
  return buf;
}

const PAGES = {
  '/login': `<title>Login</title><form onsubmit="event.preventDefault();document.title='sent:'+pw.value.length"><input id=u type=email><input id=pw type=password><button id=go>Sign in</button></form>`,
  '/billing/soon': `<title>Billing</title><p>Next payment due on ${inDays(2)}</p><p>Amount due: $20.00</p>`,
  '/billing/bad': `<title>Billing</title><p>Payment status: Failed</p>`,
  '/long': `<title>Long</title><body style="margin:0"><div style="height:6000px;background:linear-gradient(red,blue)">long</div></body>`,
  '/colour': `<title>Colour</title><body style="margin:0;background:#00FF00"></body>`,
  '/img': `<title>Image</title><body style="margin:0"><canvas id=c width=400 height=300 style="display:block"></canvas><script>const x=c.getContext('2d');x.fillStyle='#FF0000';x.fillRect(0,0,200,300);x.fillStyle='#0000FF';x.fillRect(200,0,200,300)</script></body>`,
  '/fonts': `<title>Fonts</title><p style="font:700 40px Georgia">Hello there</p>`,
  '/oops': `<title>Oops</title><script>console.error('deliberate test error');fetch('/missing.js')</script><img src="http://127.0.0.1:1/x.png">`,
  '/audio': `<title>Audio</title><audio id=a loop src="/tone.wav"></audio><video id=v muted loop src="/tone.wav" style="display:none"></video><script>
    const O=AudioContext.prototype.createGain;AudioContext.prototype.createGain=function(...a){const n=O.apply(this,a);window.__out=n;return n}
    window.peak=()=>{const n=window.__out;const an=window.__an||(window.__an=(()=>{const x=n.context.createAnalyser();x.fftSize=8192;x.smoothingTimeConstant=0;n.connect(x);return x})());
      const d=new Float32Array(an.frequencyBinCount);an.getFloatFrequencyData(d);let b=0;for(let i=1;i<d.length;i++)if(d[i]>d[b])b=i;return b*n.context.sampleRate/an.fftSize}</script>`,
  '/note': `<title>Note</title><p>note</p>`,
  '/fav': `<title>Fav</title><link rel=icon href="/i.png"><p>named icon</p>`,
  '/nofav': `<title>No fav</title><p>no icon named; the site has /favicon.ico</p>`,
  [`/${VANISH_TOKEN}`]: `<title>${VANISH_TOKEN}</title><script>document.cookie='${VANISH_TOKEN}=1;max-age=99999';localStorage.setItem('${VANISH_TOKEN}','1')</script>`,
};

function server() {
  return new Promise((resolve) => {
    const s = http.createServer((req, res) => {
      const u = req.url.split('?')[0];
      if (u === '/rec.mp4' && RECORDING.file) { const b = fs.readFileSync(RECORDING.file); res.writeHead(200, { 'content-type': 'video/mp4', 'content-length': b.length }); return res.end(b); }
      if (u === '/i.png' || u === '/favicon.ico') { res.writeHead(200, { 'content-type': 'image/png', 'content-length': DOT.length }); return res.end(DOT); }
      if (u === '/tone.wav') { res.writeHead(200, { 'content-type': 'audio/wav', 'content-length': TONE.length, 'accept-ranges': 'none' }); return res.end(TONE); }
      if (u === '/installer.dmg') { res.writeHead(200, { 'content-type': 'application/octet-stream', 'content-disposition': 'attachment; filename="installer.dmg"' }); return res.end(Buffer.alloc(2048)); }
      if (u in API) { res.writeHead(API[u] ? 200 : 401, { 'content-type': 'application/json' }); return res.end(API[u] || '{}'); }
      if (PAGES[u]) { res.writeHead(200, { 'content-type': 'text/html' }); return res.end(`<!doctype html><meta charset=utf-8>${PAGES[u]}`); }
      res.writeHead(404); res.end('no');
    }).listen(0, '127.0.0.1', () => resolve(s));
  });
}
const TONE = wav();
const DOT = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAGUlEQVR4nGP4z8DwnxLMMGrAqAGjBgwXAwAwxP4QHCfkAAAAAABJRU5ErkJggg==', 'base64');
const RECORDING = { file: null };
const API = {};

async function loaded(t) { await until(() => t.view && !t.view.webContents.isLoading() && t.view.webContents.getURL() && t.view.webContents.getURL() !== 'about:blank', 15000); await sleep(150); return t.view.webContents; }

function walkFind(dir, token) {
  const hits = [];
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const f = path.join(d, e.name);
      if (e.isDirectory()) walk(f);
      else if (e.isFile()) { try { if (fs.readFileSync(f).includes(token)) hits.push(path.relative(dir, f)); } catch {} }
    }
  };
  walk(dir);
  return hits;
}

const fillsDisplay = win => {
  const bounds = win.getBounds();
  const display = require('electron').screen.getDisplayMatching(bounds).bounds;
  return ['x', 'y', 'width', 'height'].every(key => bounds[key] === display[key]);
};

module.exports = async function run(c) {
  // The owner's world, stated: since 0.7 a fresh profile is a stranger's, with one folder and no
  // School (sessionFor('school') throws). test/first-run.js covers the stranger.
  require('./world').asOwner(c);
  const srv = await server();
  const base = `http://127.0.0.1:${srv.address().port}`;
  const ud = c.app.getPath('userData');
  const shotUI = async (name) => {
    const { BrowserWindow } = require('electron');
    const root = path.join(__dirname, '..', 'src');
    const [w, h] = c.win().getContentSize();
    const bw = new BrowserWindow({ show: false, width: w, height: h, webPreferences: { offscreen: true, preload: path.join(root, 'preload', 'ui.js'), contextIsolation: true, sandbox: false } });
    await bw.loadFile(path.join(root, 'ui', 'index.html'));
    bw.webContents.send('ui:state', lastState);
    await sleep(600);
    const img = await bw.webContents.capturePage(); bw.destroy();
    fs.writeFileSync(path.join(OUT, `${name}.png`), img.toPNG());
  };
  let lastState = null;
  const uwc = c.ui().webContents; const orig = uwc.send.bind(uwc); const events = [];
  uwc.send = (ch, ...a) => { if (ch === 'ui:state') lastState = a[0]; if (ch === 'ui:event') events.push(a); return orig(ch, ...a); };
  c.app.focus({ steal: true }); c.win().setAlwaysOnTop(true); // pictures and clicks need the window in front
  await sleep(1000);

  const ui = (code) => uwc.executeJavaScript(code, true);
  check('activity starts collapsed', await ui("document.querySelector('#livebox').hidden && document.querySelector('#downloads').hidden"));
  check('Downloads stays visible off air', await ui("!document.querySelector('#activity').hidden && document.querySelector('#activity').textContent.includes('Downloads')"));
  c.command('live', { on: true }); await sleep(350);
  await ui("document.querySelector('#activity').click()");
  check('Live lets you show both panels', await ui("!document.querySelector('#livebox').hidden && !document.querySelector('#downloads').hidden") && c.getState().live);
  c.command('live', { on: false }); await sleep(200);
  const csv = require('../src/main/password-csv').passwordRows;
  const imported = csv('Title,URL,Username,Password,Notes\r\nExample,https://fixture.test/path,reader,"a,b""c",');
  check('browser export imports into the chosen folder', c.vault.importMany(c.openFolder(), imported) === 1 && c.vault.has(c.openFolder(), 'https://fixture.test', 'reader', 'a,b"c'));
  c.vault.remove(c.vault.list(c.openFolder()).find((entry) => entry.origin === 'https://fixture.test').id);
  const who = c.openFolder();
  c.command('group-order', { folder: who, group: 'watch', target: 'google', after: false });
  const order = c.userFolders().find((f) => f.id === who).groupOrder;
  check('Watch and listen moves ahead of Google', order?.indexOf('watch') + 1 === order?.indexOf('google'));
  // ---- spaces
  const startSpace = c.store.data.space;
  const sp1 = c.openTab({ url: `${base}/note?space1` }); await loaded(sp1);
  c.switchSpace('Create'); await sleep(200);
  check('space: switching opens that Space', c.store.data.space === 'Create', c.store.data.space);
  check('space: new tab uses its usual login', c.byId(c.getState().activeId).identity === 'personal', c.byId(c.getState().activeId).identity);
  c.switchSpace('Finance'); await sleep(200);
  check('space: Finance uses School login', c.byId(c.getState().activeId).identity === 'school');
  c.activate(sp1.id); await sleep(200);
  check('space: going to a tab goes to its Space', c.store.data.space === startSpace);

  // ---- history, bar and Vanish
  const h = c.openTab({ url: `${base}/fonts?hist`, identity: 'personal' }); await loaded(h); await sleep(300);
  check('history: visit is remembered', c.lib.history('fonts').length > 0);
  check('one bar: suggestions find it', c.suggestions('Fonts').history.length > 0);
  check('one bar: finds NSM apps', c.suggestions('chord').apps.length > 0, c.suggestions('chord').apps.slice(0, 2).map((x) => x.name));

  const v = c.openTab({ url: `${base}/${VANISH_TOKEN}`, identity: 'vanish' }); await loaded(v); await sleep(800);
  check('vanish: page really loaded', (await v.view.webContents.executeJavaScript('document.title')) === VANISH_TOKEN);
  const vw = c.vanish.window();
  check('vanish: opens in its own window', !!vw && vw !== c.win() && vw.isVisible() && vw.getTitle() === 'Vanish', vw && vw.getTitle());
  check('vanish: its tabs never join the sidebar', !c.tabs.some((t) => t.identity === 'vanish') && !c.agentApi.list().some((t) => t.url.includes(VANISH_TOKEN)));
  check('vanish: kept out of screen sharing', vw.isContentProtected());
  const area = require('electron').screen.getDisplayMatching(vw.getBounds()).workArea;
  check('vanish: opens filling the screen', vw.getBounds().width === area.width && vw.getBounds().height === area.height, [vw.getBounds(), area]);
  const v2 = c.openTab({ url: `${base}/note?v2`, identity: 'vanish' }); await loaded(v2);
  c.vanish.command('new'); await sleep(500);
  const strip = () => c.vanish.ui().webContents.executeJavaScript(`[...document.querySelectorAll('.tab')].map((t) => t.querySelector('.name').textContent + (t.classList.contains('on') ? '*' : ''))`);
  let names = await strip();
  check('vanish: three tabs in the strip, with names', names.length === 3 && names[2] === 'New tab*', names);
  check('vanish: new tab is ready to type in', (await c.vanish.ui().webContents.executeJavaScript(`document.activeElement.id`)) === 'url');
  // Cmd+ and Cmd- in a Vanish tab, from the keyboard and from the View menu's command.
  const vz = c.vanish.tabs.find((x) => x.id === c.vanish.activeId()).view.webContents;
  vz.sendInputEvent({ type: 'keyDown', keyCode: '=', modifiers: ['meta'] }); await sleep(300);
  const zIn = vz.getZoomLevel();
  c.vanish.command('zoom', { dir: -1 }); c.vanish.command('zoom', { dir: -1 }); await sleep(200);
  const zOut = vz.getZoomLevel();
  vz.sendInputEvent({ type: 'keyDown', keyCode: '0', modifiers: ['meta'] }); await sleep(300);
  check('vanish: Cmd+ zooms in, Cmd- out, Cmd+0 back', zIn === 0.5 && zOut === -0.5 && vz.getZoomLevel() === 0, [zIn, zOut, vz.getZoomLevel()]);
  check('vanish: zoom stays in its own tab', v.view.webContents.getZoomLevel() === 0);
  // Logos in the strip: one the page names, and the site's usual one when the page names none.
  const vf = c.openTab({ url: `${base}/fav`, identity: 'vanish' }); await loaded(vf);
  const vn = c.openTab({ url: `${base}/nofav`, identity: 'vanish' }); await loaded(vn); await sleep(1200);
  const logos = await c.vanish.ui().webContents.executeJavaScript(`[...document.querySelectorAll('.tab')].map((t) => { const i = t.querySelector('img'); return t.querySelector('.name').textContent + ':' + (i && i.complete ? i.naturalWidth : 0); })`);
  check('vanish: tabs show the site logo', logos.includes('Fav:16') && logos.includes('No fav:16'), logos);
  c.vanish.closeTab(vf.id); c.vanish.closeTab(vn.id); await sleep(300);
  c.vanish.step(1); await sleep(200);
  check('vanish: next tab wraps to the first', c.vanish.activeId() === v.id);
  check('vanish: only the chosen tab shows', c.vanish.tabs.filter((t) => t.view.getVisible()).length === 1 && v.view.getVisible());
  await c.vanish.ui().webContents.executeJavaScript(`document.querySelectorAll('.tab .x')[2].click()`); await sleep(400);
  names = await strip();
  const wide = await c.vanish.ui().webContents.executeJavaScript(`document.querySelector('.tab').getBoundingClientRect().width`);
  check('vanish: tabs are wide enough to read', wide > 150, wide);
  check('vanish: the X closes just that tab', c.vanish.tabs.length === 2 && names.length === 2, names);
  fs.writeFileSync(path.join(OUT, 'vanish-strip.png'), (await c.vanish.ui().webContents.capturePage()).toPNG());
  const vPlay = c.openTab({ url: `${base}/note?full`, identity: 'vanish' }); await loaded(vPlay); await sleep(300);
  vPlay.view.webContents.focus();
  await vPlay.view.webContents.executeJavaScript(`document.documentElement.requestFullscreen()`, true).catch(() => {}); await sleep(1800);
  const checkCursor = async (tab) => tab.view.webContents.executeJavaScript(`
    document.body.style.setProperty('cursor', 'none', 'important');
    getComputedStyle(document.body).cursor !== 'none'`);
  check('Vanish fullscreen keeps the cursor visible over a player that hides it', await checkCursor(vPlay));
  const vb1 = vPlay.view.getBounds(); const [vfw, vfh] = vw.getContentSize();
  check('vanish: a video fills the whole screen without leaving this desktop', c.vanish.isFull() && fillsDisplay(vw) && !vw.isFullScreen() && vb1.y === 0 && vb1.height === vfh && vb1.width === vfw, [vb1, vfw, vfh]);
  vPlay.view.webContents.executeJavaScript(`document.exitFullscreen()`, true).catch(() => {}); await sleep(2500);
  check('vanish: leaving full screen brings the tabs back', !c.vanish.isFull() && !fillsDisplay(vw) && vPlay.view.getBounds().y > 0);
  check('vanish: Cue\'s main window stays out of it', !c.win().isFullScreen());
  await vPlay.view.webContents.executeJavaScript(`document.documentElement.requestFullscreen()`, true).catch(() => {}); await sleep(1200);
  const inFull = c.vanish.isFull();
  vPlay.view.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' }); await sleep(1500);
  check('vanish: Escape leaves full screen', inFull && !c.vanish.isFull() && !fillsDisplay(vw) && vPlay.view.getBounds().y > 0, { inFull, still: c.vanish.isFull() });
  c.vanish.closeTab(vPlay.id); await sleep(300);
  c.vanish.closeTab(v2.id); await sleep(300);
  const pSes = c.sessionFor('personal'); const sSes = c.sessionFor('school');
  await pSes.cookies.set({ url: 'https://portal.example.com/', name: 'shared', value: 'one', expirationDate: Date.now() / 1000 + 9999 });
  await pSes.cookies.set({ url: 'https://www.instagram.com/', name: 'own', value: 'one', expirationDate: Date.now() / 1000 + 9999 }); await sleep(500);
  check('logins: a sign-in reaches the other Spaces', (await sSes.cookies.get({ name: 'shared' })).length === 1);
  check('logins: Instagram stays separate', (await sSes.cookies.get({ name: 'own' })).length === 0);
  await pSes.cookies.remove('https://portal.example.com/', 'shared'); await sleep(500);
  check('logins: signing out reaches the other Spaces', (await sSes.cookies.get({ name: 'shared' })).length === 0);
  await sSes.cookies.set({ url: 'https://later.example.com/', name: 'later', value: 'one', expirationDate: Date.now() / 1000 + 9999 }); await sleep(300);
  await pSes.cookies.remove('https://later.example.com/', 'later'); await sleep(300);
  await sSes.cookies.set({ url: 'https://portal2.example.com/', name: 'p2', value: 'one', expirationDate: Date.now() / 1000 + 9999 }); await sleep(300);
  check('logins: the AI agent gets none of them', (await c.sessionFor('agent').cookies.get({ name: 'p2' })).length === 0);
  const nPlay = c.openTab({ url: `${base}/note?nfull`, identity: 'personal' }); await loaded(nPlay); await sleep(300);
  nPlay.view.webContents.focus();
  await nPlay.view.webContents.executeJavaScript(`document.documentElement.requestFullscreen()`, true).catch(() => {}); await sleep(1800);
  const nb = nPlay.view.getBounds(); const [nw, nh] = c.win().getContentSize();
  check('Normal fullscreen keeps the cursor visible over a player that hides it', await checkCursor(nPlay));
  check('full screen: a normal tab fills the screen', c.win().isFullScreen() && nb.x === 0 && nb.y === 0 && nb.width === nw && nb.height === nh, [nb, nw, nh]);
  nPlay.view.webContents.executeJavaScript(`document.exitFullscreen()`, true).catch(() => {}); await sleep(2500);
  check('full screen: leaving restores the window', !c.win().isFullScreen() && nPlay.view.getBounds().x > 0, nPlay.view.getBounds());
  await nPlay.view.webContents.executeJavaScript(`document.documentElement.requestFullscreen()`, true).catch(() => {}); await sleep(1500);
  const nIn = c.win().isFullScreen();
  nPlay.view.webContents.focus();
  nPlay.view.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' }); nPlay.view.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Escape' }); await sleep(2500);
  check('full screen: Escape leaves it on a normal tab too', nIn && !c.win().isFullScreen() && nPlay.view.getBounds().x > 0, { nIn, still: c.win().isFullScreen() });
  // The AI panel used to stay stacked over a full-screen video and take the mouse from it.
  c.toggleAI(); await sleep(600);
  await nPlay.view.webContents.executeJavaScript(`document.documentElement.requestFullscreen()`, true).catch(() => {}); await sleep(1500);
  const kids = c.win().contentView.children;
  const aiHidden = c.getAI() && !c.getAI().getVisible();
  check('full screen: the AI panel steps out of the way and the video is on top', c.win().isFullScreen() && aiHidden && kids[kids.length - 1] === nPlay.view, { aiHidden, top: kids.indexOf(nPlay.view), n: kids.length });
  nPlay.view.webContents.executeJavaScript(`document.exitFullscreen()`, true).catch(() => {}); await sleep(2500);
  check('full screen: the AI panel comes back after', !c.win().isFullScreen() && c.getAI() && c.getAI().getVisible());
  c.toggleAI(); await sleep(300);
  c.closeTab(nPlay.id); await sleep(200);
  const { whereToOpen } = require('../src/main/signin');
  const FRONT = 'https://workspace.google.com/intl/en-US/gmail/';
  const CHOOSER = 'https://accounts.google.com/AccountChooser/signinchooser?continue=https%3A%2F%2Fmail.google.com%2Fmail%2F&flowName=GlifWebSignIn';
  check('sign-in: Gmail link stays in its tab', whereToOpen(CHOOSER, 'foreground-tab', FRONT) === 'here');
  check('sign-in: a plain sign-in link from elsewhere gets a tab', whereToOpen(CHOOSER, 'foreground-tab', 'https://example.com/') === 'tab');
  check('sign-in: "Sign in with Google" stays a popup', whereToOpen('https://accounts.google.com/o/oauth2/v2/auth?client_id=1&redirect_uri=https%3A%2F%2Fa.com', 'foreground-tab', 'https://a.com/') === 'popup');
  check('sign-in: a sized popup stays a popup', whereToOpen('https://a.com/x', 'new-window', 'https://a.com/') === 'popup');
  check('sign-in: an ordinary link opens a tab', whereToOpen('https://a.com/x', 'foreground-tab', FRONT) === 'tab');
  await sleep(500);
  c.vanish.closeTab(v.id); await sleep(800);
  check('vanish: closing the last tab closes the window', c.vanish.window() === null);
  check('vanish: site data is wiped', (await c.sessionFor('vanish').cookies.get({})).length === 0);
  check('vanish: not in history', c.lib.history(VANISH_TOKEN).length === 0);
  // Close the window and open a Vanish tab straight away, while its memory is still being cleared.
  const vq = c.openTab({ url: `${base}/note?q1`, identity: 'vanish' }); await loaded(vq);
  c.vanish.closeTab(vq.id);
  const vq2 = c.openTab({ url: `${base}/note?q2`, identity: 'vanish' });
  await until(() => !vq2.view.webContents.isLoading() && vq2.view.webContents.getURL().includes('q2'), 8000).catch(() => {}); await sleep(300);
  check('vanish: a tab opened while closing still loads', c.vanish.window() !== null && (await vq2.view.webContents.executeJavaScript('document.title').catch(() => '')) === 'Note', vq2.view.webContents.getURL());
  c.vanish.closeTab(vq2.id); await sleep(800);
  c.store.flush();
  const hits = walkFind(ud, VANISH_TOKEN);
  check('vanish: disk scan finds nothing', hits.length === 0, hits);
  // control: the same scan must find a normal tab's token
  const ctl = `controltoken${crypto.randomBytes(5).toString('hex')}`;
  PAGES[`/${ctl}`] = `<title>${ctl}</title>`;
  const ct = c.openTab({ url: `${base}/${ctl}`, identity: 'personal' }); await loaded(ct); await sleep(500); c.store.flush(); await sleep(300);
  check('vanish: control scan does find a normal tab', walkFind(ud, ctl).length > 0, walkFind(ud, ctl).slice(0, 3));
  c.closeTab(ct.id);

  c.bookmarkTab(h); await sleep(100);
  check('bookmarks: Cmd+D saves the page', c.lib.bookmarks('hist').length > 0);
  const vb = c.openTab({ url: `${base}/note?vb`, identity: 'vanish' }); await loaded(vb);
  c.bookmarkTab(vb); await sleep(100);
  check('bookmarks: Vanish pages are not saved', c.lib.bookmarks('vb').length === 0);
  c.vanish.closeTab(vb.id); await sleep(300);

  // ---- passwords
  const origin = base;
  c.vault.save({ identity: 'personal', origin, username: TEST_USER, password: TEST_PASS, auto: false });
  const raw = fs.readFileSync(path.join(ud, 'passwords.json'), 'utf8');
  check('passwords: encrypted on disk', !raw.includes(TEST_PASS));
  // Since 0.4.0 a password goes in only once you touch the box, so the test
  // touches it the way you would. The hands-free case is covered in test/shield.js.
  const clickPw = async (t) => {
    const wc = t.view.webContents;
    const { x, y } = await wc.executeJavaScript(`(()=>{const b=document.getElementById('pw').getBoundingClientRect();return {x:Math.round(b.x+5),y:Math.round(b.y+5)}})()`);
    wc.sendInputEvent({ type: 'mouseDown', x, y, button: 'left', clickCount: 1 });
    wc.sendInputEvent({ type: 'mouseUp', x, y, button: 'left', clickCount: 1 });
  };
  const lg = c.openTab({ url: `${base}/login`, identity: 'personal' }); await loaded(lg);
  await sleep(500);
  check('passwords: nothing goes in before you touch the box', (await lg.view.webContents.executeJavaScript('document.getElementById("pw").value')) === '');
  await clickPw(lg);
  const val = await until(() => lg.view.webContents.executeJavaScript('document.getElementById("pw").value'));
  check('passwords: fills the form', val === TEST_PASS && (await lg.view.webContents.executeJavaScript('document.getElementById("u").value')) === TEST_USER);
  const sc = c.openTab({ url: `${base}/login`, identity: 'school' }); await loaded(sc); await sleep(500);
  await clickPw(sc);
  check('passwords: the other Spaces get it too', (await until(() => sc.view.webContents.executeJavaScript('document.getElementById("pw").value'))) === TEST_PASS);
  check('passwords: two-account sites stay separate', ['www.instagram.com', 'accounts.google.com', 'facebook.com'].every(require('../src/main/shared-logins').hasTwoAccounts) && !require('../src/main/shared-logins').hasTwoAccounts('team.nathanielschool.com'));
  const vs = c.openTab({ url: `${base}/login`, identity: 'vanish' }); await loaded(vs); await clickPw(vs); await sleep(800);
  check('passwords: Vanish does not get it', (await vs.view.webContents.executeJavaScript('document.getElementById("pw").value')) === '');
  c.vanish.closeTab(vs.id); await sleep(300);
  const ag = c.openTab({ url: `${base}/login`, identity: 'personal', agent: true }); await loaded(ag); await clickPw(ag); await sleep(800);
  check('passwords: AI agent tab does not get it', (await ag.view.webContents.executeJavaScript('document.getElementById("pw").value')) === '');
  c.closeTab(ag.id);
  c.vault.setAuto(c.vault.list()[0].id, true);
  // Exercise automatic sign-in on a fresh document, not the already filled login tab.
  const au = c.openTab({ url: `${base}/login`, identity: 'personal', own: true }); await loaded(au);
  const sent = await until(async () => (await au.view.webContents.executeJavaScript('document.title')).startsWith('sent:'));
  check('passwords: auto sign-in presses the button', !!sent);
  // offer to save: type a new password on a page with no saved login
  await sc.view.webContents.executeJavaScript(`document.getElementById("u").value='other@example.test';document.getElementById("pw").value='newpass-123';document.getElementById("go").click()`);
  const offered = await until(() => events.find((e) => e[0] === 'save-password'));
  check('passwords: offers to save after sign-in', !!offered, offered && offered[1]);
  c.closeTab(sc.id); c.closeTab(au.id); c.closeTab(lg.id);

  // ---- notifications and alert tray
  const nt = c.openTab({ url: `${base}/note`, identity: 'personal' }); await loaded(nt);
  await nt.view.webContents.executeJavaScript(`try { new Notification('unapproved') } catch {} ;1`);
  await sleep(150);
  check('alerts: unapproved sites never reach the tray', !c.store.data.alerts.some((a) => a.title === 'unapproved'));
  c.store.data.permissions[`personal|${base}|notifications`] = true;
  await nt.view.webContents.executeJavaScript(`new Notification('hello before class',{body:'one',tag:'demo'});new Notification('hello before class',{body:'one',tag:'demo'});1`);
  await sleep(300);
  check('alerts: one tagged notification has one inbox entry', c.store.data.alerts.filter((a) => a.title === 'hello before class').length === 1);
  const beforeBadge = c.lastState().alertCount;
  nt.badge = 51; c.sendState(); await sleep(120);
  check('alerts: a page title with 51 unread cannot inflate the bell', c.lastState().alertCount === beforeBadge);
  nt.badge = 0;
  c.setLive(true); await sleep(500);
  await nt.view.webContents.executeJavaScript(`new Notification('hello during class');1`);
  await sleep(300);
  check('alerts: held during class', c.store.data.alerts.find((a) => a.title === 'hello during class')?.held === true);
  c.setLive(false); await sleep(400);
  check('alerts: says how many were held', events.some((e) => e[0] === 'toast' && /1 notification held/.test(e[1])));

  // ---- bills
  const bl = c.openTab({ url: `${base}/billing/soon`, identity: 'personal' }); bl.groupOverride = 'ai'; await loaded(bl);
  bl.view.webContents.reload(); await until(() => c.store.data.bills.length, 7000);
  const b = c.store.data.bills[0];
  check('bills: page date and original amount are suggestions', b?.observedAmount?.value === 20 && b.observedAmount.currency === 'USD' && !!b.renews, b);
  check('bills: a suggestion cannot trigger a reminder', !c.store.data.alerts.some((a) => a.kind === 'bill'));
  await c.internal['bills.save']({ bill: { ...b, amountINR: 22 } });
  check('bills: a reviewed bill warns before the charge', c.store.data.alerts.some((a) => /due in 2 days/.test(a.title)));
  bl.view.webContents.loadURL(`${base}/billing/bad`);
  await until(() => c.store.data.bills.some((bill) => bill.source === 'page' && bill.status === 'failed'), 7000);
  check('bills: a failed-payment suggestion leaves tracked bills alone', b.status === 'ok' && c.store.data.bills.some((bill) => bill.source === 'page' && bill.status === 'failed'));
  c.closeTab(bl.id);

  // ---- archive
  const ar = c.openTab({ url: `${base}/note?old`, identity: 'personal', temp: false, background: true }); await loaded(ar);
  ar.lastActive = Date.now() - 30 * 86400000;
  c.setSetting('archiveDays', 2); // putting tabs away is a choice now (0 = never, the default)
  c.archiveOldTabs();
  check('archive: old tab is put away', !c.byId(ar.id) && c.store.data.archived.some((a) => a.url.includes('old')));
  await c.internal['library.restore']({ id: c.store.data.archived[0].id }); await sleep(300);
  check('archive: can be brought back', c.tabs.some((t) => t.url.includes('old')));
  c.setSetting('archiveDays', 0);

  // ---- peek and AI
  const pk = c.openTab({ url: `${base}/note?peekhost`, identity: 'personal' }); await loaded(pk);
  await pk.view.webContents.executeJavaScript(`document.body.innerHTML='<a id=l href="/fonts?peeked" style="display:block;padding:20px">go</a>'`);
  const r = await pk.view.webContents.executeJavaScript(`(()=>{const b=document.getElementById('l').getBoundingClientRect();return {x:b.left+10,y:b.top+10}})()`);
  pk.view.webContents.sendInputEvent({ type: 'mouseDown', x: r.x, y: r.y, button: 'left', clickCount: 1, modifiers: ['alt'] });
  pk.view.webContents.sendInputEvent({ type: 'mouseUp', x: r.x, y: r.y, button: 'left', clickCount: 1, modifiers: ['alt'] });
  const peekOpen = await until(() => c.getPeek());
  check('peek: alt-click opens side panel', !!peekOpen);
  check('peek: page you were on stays put', pk.view.webContents.getURL().includes('peekhost'));
  await sleep(600);
  await shotUI('20-peek');
  c.closePeek();
  const before = pk.view.getBounds().width;
  c.toggleAI('claudecode'); await sleep(400);
  check('AI panel: opens and page makes room', !!c.getAI() && pk.view.getBounds().width === before - 448, { before, after: pk.view.getBounds().width });
  await until(() => !c.getAI().webContents.isLoading() && c.getAI().webContents.getURL(), 12000);
  check('AI panel: loads Claude', /claude\.ai/.test(c.getAI().webContents.getURL()), c.getAI().webContents.getURL());
  await shotUI('21-ai-panel');
  c.toggleAI('claudecode'); await sleep(300);
  check('AI panel: closes', !c.getAI());

  // ---- pages and boards
  const im = c.openTab({ url: `${base}/img`, identity: 'personal' }); await loaded(im); await sleep(300);
  const bid = c.lib.boardCreate('Test board');
  await c.addToBoard(im, { x: 100, y: 100, srcURL: `${base}/img.png`, altText: 'test image' }, bid);
  const list = c.lib.boardList();
  check('boards: image saved with its source', list[0].items[0].source.includes('/img') && list[0].items[0].thumb.startsWith('data:image/jpeg'));
  for (const page of ['boards', 'library', 'bills', 'thumbcheck']) {
    const t = c.openTab({ url: `cue://${page}`, identity: 'personal' }); await loaded(t); await sleep(700);
    const wc = t.view.webContents;
    const info = await wc.executeJavaScript(`({title:document.title,text:document.body.innerText.slice(0,400),bridge:!!window.cueInternal})`);
    check(`page ${page}: loads with the app bridge`, info.bridge && info.text.length > 10 && !/sample/i.test(info.text), info.title);
    const img = await c.captureTab(t).catch(() => null);
    if (img) fs.writeFileSync(path.join(OUT, `30-${page}.png`), img.toPNG());
    if (page === 'boards') check('page boards: shows the saved board', /Test board/.test(info.text));
    c.closeTab(t.id);
  }
  const hostile = c.openTab({ url: `${base}/note`, identity: 'personal' }); await loaded(hostile);
  check('pages: web sites cannot reach the app bridge', !(await hostile.view.webContents.executeJavaScript('!!window.cueInternal')));
  c.closeTab(hostile.id);

  // ---- designer
  const col = c.openTab({ url: `${base}/colour`, identity: 'personal' }); await loaded(col); await sleep(400);
  c.activate(col.id); await sleep(300);
  c.runTool('colour', col); await sleep(900);
  col.view.webContents.sendInputEvent({ type: 'mouseMove', x: 100, y: 100 });
  col.view.webContents.sendInputEvent({ type: 'mouseDown', x: 100, y: 100, button: 'left', clickCount: 1 });
  col.view.webContents.sendInputEvent({ type: 'mouseUp', x: 100, y: 100, button: 'left', clickCount: 1 });
  const picked = await until(() => events.find((e) => e[0] === 'palette'));
  const near = (hex, want) => [1, 3, 5].every((i) => Math.abs(parseInt(hex.slice(i, i + 2), 16) - parseInt(want.slice(i, i + 2), 16)) <= 20);
  check('colour picker: reads the pixel', picked && near(picked[1].colors[0], '#00FF00'), picked && picked[1]);
  const tools = require('../src/main/page-tools');
  const pic = await c.captureTab(im).catch(() => null);
  const pal = pic ? tools.palette(pic) : [];
  check('palette: finds the image colours', pal.some((x) => near(x, '#FF0000')) && pal.some((x) => near(x, '#0000FF')), pal);
  const ff = c.openTab({ url: `${base}/fonts`, identity: 'personal' }); await loaded(ff); await sleep(300);
  c.activate(ff.id); await sleep(200);
  const fontP = ff.view.webContents.executeJavaScript(tools.FONT_FINDER, true);
  await sleep(400);
  ff.view.webContents.sendInputEvent({ type: 'mouseMove', x: 60, y: 60 }); await sleep(250);
  ff.view.webContents.sendInputEvent({ type: 'mouseDown', x: 60, y: 60, button: 'left', clickCount: 1 });
  ff.view.webContents.sendInputEvent({ type: 'mouseUp', x: 60, y: 60, button: 'left', clickCount: 1 });
  const font = await Promise.race([fontP, sleep(10000).then(() => null)]);
  check('font finder: names the font', /Georgia/.test(font || ''), font);

  // ---- capture
  const lp = c.openTab({ url: `${base}/long`, identity: 'personal' }); await loaded(lp); await sleep(300);
  c.activate(lp.id); await sleep(400);
  c.runTool('fullpage', lp);
  const dir = path.join(c.app.getPath('downloads'), 'Cue Captures');
  const pngFile = await until(() => fs.existsSync(dir) && fs.readdirSync(dir).find((f) => f.startsWith('Long') && f.endsWith('.png')), 45000);
  if (pngFile) {
    const sz = execFileSync('sips', ['-g', 'pixelHeight', path.join(dir, pngFile)]).toString();
    check('capture: whole page picture', /pixelHeight: (6000|12000)/.test(sz), sz.trim().split('\n').pop());
  } else check('capture: whole page picture', false);
  c.runTool('gif', lp);
  const gifFile = await until(() => fs.existsSync(dir) && fs.readdirSync(dir).find((f) => f.endsWith('.gif')), 60000);
  check('capture: GIF made', !!gifFile && fs.readFileSync(path.join(dir, gifFile)).slice(0, 3).toString() === 'GIF', gifFile);

  const au2 = c.openTab({ url: `${base}/audio`, identity: 'personal' }); await loaded(au2); await sleep(300);
  c.activate(au2.id); await sleep(400);
  const awc = au2.view.webContents;
  await awc.executeJavaScript('document.getElementById("a").play().then(()=>1)', true);
  await sleep(500);
  // A static blank page with no controls and a muted output can yield a header-only
  // recording on virtual Macs. Give the captured tab a real moving playhead.
  await awc.executeJavaScript(`(() => {
    const canvas=document.createElement('canvas'); canvas.width=640; canvas.height=240;
    document.body.append(canvas);
    const ctx=canvas.getContext('2d');
    const paint=()=>{
      ctx.fillStyle='#1c2229'; ctx.fillRect(0,0,640,240);
      ctx.fillStyle='#f5bd7a';
      for(let x=0;x<640;x+=5){
        const h=50+35*Math.sin(performance.now()/300+x/16);
        ctx.fillRect(x,120-h,3,2*h);
      }
      ctx.fillStyle='white'; ctx.fillRect(640*a.currentTime/a.duration,0,3,240);
      if(canvas.isConnected) requestAnimationFrame(paint);
    };
    paint();
  })()`);
  c.sendEvent('rec-start');
  // The main process reserves the tab before Chromium supplies the first frame.
  const recording = await until(() => ui("typeof rec !== 'undefined' && rec?.recorder?.state === 'recording'"),15000);
  await sleep(3000);
  check('record: recording started', !!(recording && lastState && lastState.recording), { status:await ui(`document.querySelector('#toast')?.textContent`), toasts: events.filter((e) => e[0] === 'toast').map((e) => e[1]).slice(-2) });
  c.sendEvent('rec-stop');
  const recFile = await until(() => fs.readdirSync(dir).find((f) => /\.(mp4|webm)$/.test(f)), 30000);
  // When this fails, say what the app actually reported rather than just "null".
  const recToast = events.filter((e) => e[0] === 'toast').map((e) => e[1]).slice(-4);
  check('record: file saved', !!recFile, recFile || { status:await ui("document.querySelector('#toast')?.textContent"), lastToasts: recToast });
  if (recFile) {
    try {
      const probe = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,codec_name', '-of', 'csv=p=0', path.join(dir, recFile)]).toString().trim().replace(/\n/g, ' ');
      check('record: has picture and tab sound', /video/.test(probe) && /audio/.test(probe), probe);
    } catch (e) { check('record: has picture and tab sound', false, e.message); }
  }

  // ---- music kit
  awc.send('cue:music', 'speed', 0.75); await sleep(200);
  check('music: speed', (await awc.executeJavaScript('document.getElementById("a").playbackRate')) === 0.75);
  check('music: keeps pitch at slow speed', await awc.executeJavaScript('document.getElementById("a").preservesPitch'));
  awc.send('cue:music', 'speed', 1);
  await awc.executeJavaScript('document.getElementById("a").currentTime = 1; 1'); await sleep(100);
  awc.send('cue:music', 'a'); await sleep(900); awc.send('cue:music', 'b'); await sleep(200);
  const a0 = await awc.executeJavaScript('document.getElementById("a").currentTime');
  await sleep(1500);
  const a1 = await awc.executeJavaScript('document.getElementById("a").currentTime');
  check('music: A-B loop jumps back', a1 < a0 + 1.2, { a0, a1 });
  awc.send('cue:music', 'clear');
  awc.send('cue:music', 'transpose', 12); await sleep(1500);
  const p12 = await awc.executeJavaScript('window.peak()');
  await sleep(300);
  const p12b = await awc.executeJavaScript('window.peak()');
  check('music: transpose up an octave', Math.abs(p12b - 880) < 25, { p12, p12b });
  awc.send('cue:music', 'transpose', -5); await sleep(1000);
  const pm5 = await awc.executeJavaScript('window.peak()');
  check('music: transpose down 5', Math.abs(pm5 - 330) < 20, pm5);
  awc.send('cue:music', 'speed', 0.8); await sleep(750);
  const slowPeak = await awc.executeJavaScript('window.peak()');
  check('music: slowing the transposed tone preserves its measured pitch', Math.abs(slowPeak - 330) < 20, slowPeak);
  awc.send('cue:music', 'reset'); await sleep(600);
  check('music: reset restores the original tempo', await awc.executeJavaScript('document.getElementById("a").playbackRate === 1'));
  const p0 = await awc.executeJavaScript('window.peak()');
  check('music: back to original pitch', Math.abs(p0 - 440) < 20, p0);
  c.tabs.find((t) => t.id === au2.id).view.webContents.send('cue:media', 'pause');

  c.closeTab(au2.id);

  // ---- video kit: plays the tab recording made above
  PAGES['/video'] = `<title>Video</title><video id=v muted loop autoplay src="/rec.mp4" style="width:640px"></video>`;
  if (!recFile) {
    check('video: skipped, no recording to play', false, 'the recording step produced no file');
  } else {
  RECORDING.file = path.join(dir, recFile);
  const vt = c.openTab({ url: `${base}/video`, identity: 'personal' }); await loaded(vt); await sleep(1200);
  c.activate(vt.id); await sleep(300);
  c.runTool('mark', vt);
  const marked = await until(() => events.find((e) => e[0] === 'toast' && /^Marked /.test(e[1])));
  check('video: marks a timestamp', !!marked && vt.marks.length === 1, vt.marks);
  c.runTool('frame', vt);
  const frameFile = await until(() => fs.readdirSync(dir).find((f) => /^Frame .*\.png$/.test(f)));
  check('video: grabs a frame', !!frameFile && fs.statSync(path.join(dir, frameFile)).size > 500, frameFile);
  c.closeTab(vt.id);
  }

  // ---- the same tools on a real YouTube lesson
  // Hosted runners may be stopped by the YouTube sign-in challenge. Keep the live test
  // on the Mac and exercise the recorded local video on every runner.
  if (process.env.CUE_LOCAL_FIXTURES) console.log('[cue-feature] SKIP live YouTube on hosted runners');
  else {
  const href = 'https://www.youtube.com/watch?v=rWGvrodpcBc';
  const ch = c.openTab({ url: href, identity: 'personal' }); await sleep(9000);
  if (href) {
    c.activate(ch.id); await sleep(2500);
    const yw = ch.view.webContents;
    await yw.executeJavaScript(`(()=>{const v=document.querySelector('video');v.muted=false;return v.play().then(()=>1).catch(e=>e.message)})()`, true).catch(() => {});
    await sleep(2500);
    const ytTime = () => yw.executeJavaScript(`document.querySelector('video').currentTime`, true);
    const t0 = await ytTime(); await sleep(1500); const t1 = await ytTime();
    check('YouTube: lesson plays', t1 > t0, { t0, t1 });
    c.setVolume(ch, 0.4); await sleep(300);
    // A blank frame still has the browser's own volume reading, which pages in Cue never see.
    const eff = await yw.executeJavaScript(`(()=>{const f=document.createElement('iframe');document.documentElement.append(f);const get=Object.getOwnPropertyDescriptor(f.contentWindow.HTMLMediaElement.prototype,'volume').get;const r=[...document.querySelectorAll('video')].map((v)=>get.call(v));f.remove();return r})()`, true).catch(() => null);
    const pv = await yw.executeJavaScript(`document.querySelector('video').volume`, true);
    check('YouTube: per-tab volume scales it', eff && Math.abs(eff[0] - pv * 0.4) < 0.01, { eff, pv });
    c.setVolume(ch, 1);
    yw.send('cue:music', 'speed', 0.75); await sleep(400);
    check('YouTube: speed', (await yw.executeJavaScript(`document.querySelector('video').playbackRate`, true)) === 0.75);
    yw.send('cue:music', 'speed', 1);
    yw.send('cue:music', 'transpose', 3); await sleep(2000);
    const t2 = await ytTime(); await sleep(1500); const t3 = await ytTime();
    check('YouTube: keeps playing while transposed', t3 > t2, { t2, t3 });
    check('YouTube: no script clashes on the page', !ch.log.some((l) => /Maximum call stack|has already been declared/.test(l.text)), ch.log.filter((l) => /Maximum call stack|has already been declared/.test(l.text)).length);
    yw.send('cue:music', 'transpose', 0); await sleep(300);
    c.runTool('mark', ch);
    await until(() => ch.marks.length);
    check('YouTube: timestamp link', /youtu\.be\/[\w-]{11}\?t=\d+/.test(ch.marks[0] || ''), ch.marks);
    const frameCount = fs.readdirSync(dir).filter((f) => /^Frame .*\.png$/.test(f)).length;
    c.runTool('frame', ch);
    const ytFrame = await until(() => fs.readdirSync(dir).filter((f) => /^Frame .*\.png$/.test(f)).length > frameCount);
    check('YouTube: grabs a frame', !!ytFrame);
  }
  c.closeTab(ch.id);
  }

  // ---- downloads
  const dl = c.openTab({ url: `${base}/note?dl`, identity: 'personal' }); await loaded(dl);
  dl.view.webContents.downloadURL(`${base}/installer.dmg`);
  const dd = await until(() => lastState && lastState.downloads.find((d) => d.name.startsWith('installer') && d.state === 'completed'));
  check('downloads: sorted by type', dd && dd.kind === 'Installers', dd && dd.kind);
  await ui("document.querySelector('#activity').click()");
  check('completed downloads have visible file and reveal buttons', await ui("!!document.querySelector('#downloads .dl.done .dl-btn[aria-label]')"));
  await ui("document.querySelector('#activity').click()");
  c.closeTab(dl.id);

  // ---- problems log for agents
  const oops = c.openTab({ url: `${base}/oops`, identity: 'personal' }); await loaded(oops); await sleep(800);
  check('AI testing: page errors are collected', oops.log.some((l) => /deliberate/.test(l.text)), oops.log.map((l) => l.level));
  check('AI testing: failed requests are collected', oops.log.some((l) => /failed-request|404/.test(`${l.level} ${l.text}`)), oops.log.slice(0, 4));
  c.closeTab(oops.id);

  // ---- move in from Helium (bookmarks and history only: no secrets are read in this test)
  const importer = require('../src/main/importer');
  const hel = { id: 'helium', root: path.join(ud, 'fixture-helium') };
  const profile = path.join(hel.root, 'Default');
  fs.mkdirSync(profile, { recursive: true });
  const entry = { type: 'url', name: 'Saved lesson', url: 'https://example.test/lesson' };
  fs.writeFileSync(path.join(profile, 'Bookmarks'), JSON.stringify({ roots: { bookmark_bar: { children: [entry] } } }));
  const history = new (require('node:sqlite').DatabaseSync)(path.join(profile, 'History'));
  history.exec("CREATE TABLE urls (url TEXT, title TEXT, visit_count INTEGER, last_visit_time INTEGER, hidden INTEGER); INSERT INTO urls VALUES ('https://example.test/lesson','Saved lesson',1,13300000000000000,0)");
  history.close();
  const importedBookmarks = c.lib.importBookmarks(importer.readBookmarks(hel, 'Default'));
  const importedHistory = c.lib.importHistory(importer.readHistory(hel, 'Default'));
  check('move in: Helium bookmarks and history', importedBookmarks === 1 && importedHistory === 1 && c.lib.bookmarks('Saved lesson').length === 1);

  // ---- extensions
  const ext = require('../src/main/extensions');
  const fx = path.join(ud, 'fixture-ext'); fs.mkdirSync(fx, { recursive: true });
  fs.writeFileSync(path.join(fx, 'manifest.json'), JSON.stringify({ manifest_version: 3, name: 'Cue test extension', version: '1.0', content_scripts: [{ matches: ['http://127.0.0.1/*'], js: ['c.js'] }] }));
  fs.writeFileSync(path.join(fx, 'c.js'), `document.documentElement.dataset.cueExt='yes';`);
  const to = ext.adopt(path.join(ud, 'extensions'), { id: 'fixtureext', dir: fx });
  const { session } = require('electron');
  await session.fromPartition('persist:personal').extensions.loadExtension(to);
  const et = c.openTab({ url: `${base}/note?ext`, identity: 'personal' }); await loaded(et); await sleep(500);
  check('extensions: a Chrome extension runs on pages', (await et.view.webContents.executeJavaScript('document.documentElement.dataset.cueExt')) === 'yes');
  c.closeTab(et.id);
  fs.cpSync(fx, path.join(profile, 'Extensions', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', '1.0_0'), { recursive: true });
  const real = ext.scan(profile);
  check('extensions: finds installed ones to copy', real.length === 1, { found: real.length, names: real.slice(0, 6).map((x) => x.name) });

  const { session: ses } = { session };
  const tryS = ses.fromPartition('persist:extension-trial');
  const okExt = []; const badExt = [];
  for (const e of real) {
    try { await tryS.extensions.loadExtension(ext.adopt(path.join(ud, 'ext-trial'), e)); okExt.push(e.name); } catch (err) { badExt.push(`${e.name}: ${err.message.slice(0, 70)}`); }
  }
  check('extensions: real ones load', okExt.length > 0, { ok: okExt.length, loaded: okExt.slice(0, 20), failed: badExt });

  // ---- image search from a file
  const img2 = await c.captureTab(im).catch(() => null);
  c.closeTab(im.id);
  if (process.env.CUE_LOCAL_FIXTURES) console.log('[cue-feature] SKIP external Lens upload on hosted runners');
  else {
  const { nativeImage } = require('electron');
  const pngBytes = (img2 || nativeImage.createFromBuffer(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'))).resize({ width: 200 }).toPNG();
  await c.lensFile({ name: 'test.png', type: 'image/png', bytes: pngBytes });
  const lensTab = c.byId(c.getState().activeId);
  await until(() => /google\.com\/(search|sorry)|lens\.google/.test(lensTab.view.webContents.getURL()) && !lensTab.view.webContents.isLoading(), 12000);
  check('image search: sends the picture to Google Lens', /google\.com/.test(lensTab.view.webContents.getURL()), lensTab.view.webContents.getURL().slice(0, 90));
  c.closeTab(lensTab.id);
  }

  // ---- find anything (Cmd+K), kits
  c.sendEvent('palette-open');
  const pal2 = await until(() => uwc.executeJavaScript(`!!document.querySelector('.cmdk input') && document.querySelectorAll('.cmdlist .sg').length`));
  check('find anything: opens with results', pal2 > 0, pal2);
  await uwc.executeJavaScript(`(()=>{const i=document.querySelector('.cmdk input');i.value='chord';i.dispatchEvent(new Event('input'));})()`);
  await sleep(500);
  const rows = await uwc.executeJavaScript(`[...document.querySelectorAll('.cmdlist .sg .k')].map(x=>x.textContent)`);
  check('find anything: finds apps and history', rows.includes('NSM app'), rows);
  await uwc.executeJavaScript(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}))`); await sleep(200);
  await shotUI('22-main');
  c.setSetting('kit.designer', false); await sleep(200);
  check('kits: switching one off works', lastState.settings.kits.designer === false);
  const { Menu } = require('electron');
  const toolsMenu = Menu.getApplicationMenu().items.find((i) => i.label === 'Tools');
  check('kits: its tools leave the menu', !toolsMenu.submenu.items.some((i) => i.label === 'Ruler'));
  c.setSetting('kit.designer', true);

  // ---- audit fixes, 0.2.5
  check('update check: compares versions as numbers', c.newerVersion('0.2.10', '0.2.9') && !c.newerVersion('0.2.4', '0.2.4') && !c.newerVersion('0.2.3', '0.3.0'));

  const api = c.agentApi;
  const refused = (u) => { try { api.safeUrl(u); return false; } catch { return true; } };
  check('AI door: refuses files and Cue pages, allows the web', refused('file:///etc/hosts') && refused('cue://library') && !refused('https://example.com'));
  const secret = c.openTab({ url: `${base}/fonts`, identity: 'personal' }); await sleep(600);
  secret.private = true;
  const seen = api.list().find((x) => x.id === secret.id);
  check('AI door: a private tab shows no title or address', seen.title === 'Private' && seen.url === '' && !api.canRead(secret), seen);
  secret.private = false;
  c.closeTab(secret.id);

  const zoomTab = c.openTab({ url: `${base}/fonts`, identity: 'personal' }); await sleep(600);
  await zoomTab.view.webContents.executeJavaScript(`location.href='zoommtg://zoom.us/join?confno=1'`, true);
  const asked = await until(() => zoomTab.log.find((l) => l.level === 'external'), 5000);
  check('Zoom and mail links reach their own app', !!asked, zoomTab.log.slice(-3));
  await zoomTab.view.webContents.executeJavaScript(`(()=>{const i=document.createElement('input');document.body.append(i);i.focus();})()`, true);
  await zoomTab.view.webContents.insertText('Unfinished draft');
  const typedIn = await until(() => zoomTab.dirty, 3000);
  check('sleep: a half-typed page is kept awake', !!typedIn);
  c.closeTab(zoomTab.id);

  // A split with three copies is an intentional Duplicate, not three visits.
  const p1 = c.openTab({ url: `${base}/audio`, identity: 'personal', own: true });
  const p2 = c.openTab({ url: `${base}/audio`, identity: 'personal', own: true });
  const p3 = c.openTab({ url: `${base}/audio`, identity: 'personal', own: true }); await sleep(800);
  c.activate(p1.id); c.store.data.split = { mode: 'cols3', ids: [p1.id, p2.id, p3.id] }; c.layout(); await sleep(200);
  c.closeTab(p3.id); await sleep(200);
  check('split: closing a tab closes up the gap', c.getState().split.mode === 'cols2' && c.getState().panes.length === 2, c.getState().split);
  const [pane1, pane2] = c.getState().split.ids.map((id) => c.byId(id));
  c.setSetting('syncPlay', true);
  await pane1.view.webContents.executeJavaScript(`document.getElementById('a').play().then(()=>1)`, true);
  const follows = await until(() => pane2.view.webContents.executeJavaScript(`!document.getElementById('a').paused`), 5000);
  check('split: Play Together starts the other tab', !!follows);
  await sleep(500);
  const both = await pane1.view.webContents.executeJavaScript(`!document.getElementById('a').paused`);
  check('split: one-player leaves split partners alone', !!both);
  await pane1.view.webContents.executeJavaScript(`document.getElementById('a').pause()`, true);
  const stops = await until(() => pane2.view.webContents.executeJavaScript(`document.getElementById('a').paused`), 5000);
  check('split: Play Together pauses the other tab', !!stops);
  c.setSetting('syncPlay', false); c.setSplit('single');
  for (const x of [p1, p2, p3]) if (c.byId(x.id)) c.closeTab(x.id);

  const n0 = c.tabs.length;
  await c.runTool('library', c.byId(c.getState().activeId)); await sleep(300);
  await c.runTool('library', c.byId(c.getState().activeId)); await sleep(300);
  check('Library: asking twice goes back to the same tab', c.tabs.length <= n0 + 1, c.tabs.length - n0);

  // ---- sidebar shapes, resizing, cache
  const contentX = () => c.getState().panes[0].rect.x;
  c.setSetting('sideWidth', 300); c.layout(); await sleep(200);
  check('sidebar: pages make room when it is wider', contentX() === 300, contentX());
  c.setSetting('sideWidth', 64); c.layout(); await sleep(300);
  check('sidebar: narrow turns into icons only', await uwc.executeJavaScript(`document.body.classList.contains('rail') && getComputedStyle(document.querySelector('.tab .title')).display === 'none'`));
  await shotUI('30-rail');
  c.setSetting('sideWidth', 248); c.layout();
  c.setOverlay(false); c.setSideHidden(true); await sleep(300);
  check('sidebar: hiding gives the page the whole width', contentX() === 8, contentX());
  c.setSideReveal(true); await sleep(300);
  check('sidebar: the mouse brings it back over the page', contentX() === 8 && c.ui().getBounds().width === 248, c.ui().getBounds());
  c.setSideReveal(false); c.setSideHidden(false); await sleep(200);
  check('sidebar: pinning it again restores the page', contentX() === 248 && c.ui().getBounds().width > 248, contentX());
  await shotUI('31-sidebar');

  const r1 = c.openTab({ url: `${base}/fonts`, identity: 'personal' });
  const r2 = c.openTab({ url: `${base}/long`, identity: 'personal' }); await sleep(600);
  c.setSplit('cols2'); await sleep(200);
  const w0 = c.getState().panes[0].rect.width;
  c.resizeSplit({ i: 0, axis: 'x', pos: c.getState().panes[0].rect.x + 200 }); await sleep(200);
  const w1 = c.getState().panes[0].rect.width;
  check('split: dragging the gap resizes the panes', w1 < w0 - 100, { w0, w1 });
  c.setSplit('single'); c.closeTab(r1.id); c.closeTab(r2.id);

  const rep = await c.storageReport();
  check('cache: reports what it is using', rep.totalMB >= 0 && rep.limitMB > 0, rep);
  await c.trimCaches();
  check('cache: the cap is 256 MB per login', require('electron').app.commandLine.getSwitchValue('disk-cache-size') === String(256 * 1048576));

  // ---- the team vault, against made-up logins on the test server
  const teamPw = crypto.randomBytes(8).toString('hex');
  API['/api/vault/passwords'] = JSON.stringify([
    { id: 'a', siteName: 'Test Portal', url: `${base}/login`, username: 'team-user@example.test', category: 'Apps' },
    { id: 'b', siteName: 'Bank of Test', url: 'https://bank.example.test', username: 'x', category: 'Card / Bank' },
  ]);
  API['/api/vault/passwords/a/decrypt'] = JSON.stringify({ password: teamPw });
  API['/api/vault/passwords/b/decrypt'] = JSON.stringify({ password: 'should-not-be-read' });
  const tv = await c.loadTeamVault(base);
  check('team vault: loads the portal login', tv.signedIn && tv.count === 1, tv);
  check('team vault: leaves banks out', !c.vault.list().some((x) => /bank/.test(x.origin)));
  check('team vault: stored locked, not in plain text', !fs.readFileSync(path.join(ud, 'passwords.json'), 'utf8').includes(teamPw));
  API['/api/vault/passwords'] = null;
  const tv2 = await c.loadTeamVault(base);
  check('team vault: says so when signed out', tv2.signedIn === false);
  for (const x of c.tabs.filter((y) => y.url.startsWith(`${base}/vault`))) c.closeTab(x.id);

  const cueMenu = require('electron').Menu.getApplicationMenu().items[0].submenu.items.map((i) => i.label);
  check('menu: Check for Updates sits in the Cue menu', cueMenu.some((l) => /^Check for Updates/.test(l)), cueMenu);

  // ---- where a new tab lands, and what happens to the video that was playing
  PAGES['/play'] = `<title>Play</title><audio id=a loop src="/tone.wav"></audio><button id=go onclick="a.play()">go</button><script>a.play().catch(()=>{})</script>`;
  const video = require('../src/main/video');
  check('protected video: Netflix and Prime are spotted', video.protectedSite('https://www.netflix.com/in/') === 'Netflix' && video.protectedSite('https://www.primevideo.com/') === 'Prime Video' && video.protectedSite('https://www.amazon.in/gp/video/storefront') === 'Prime Video');
  check('protected video: YouTube and shopping on Amazon are not', !video.protectedSite('https://www.youtube.com/watch?v=x') && !video.protectedSite('https://www.amazon.in/dp/B0'));
  const places = async (mode) => {
    c.setSetting('newTabPlace', mode); c.setSetting('videoSwitch', 'switch');
    const a = c.openTab({ url: `${base}/note?a`, identity: 'personal', temp: true }); await loaded(a);
    const b = c.openTab({ url: `${base}/note?b`, identity: 'personal', temp: true }); await loaded(b);
    const d = c.openTab({ url: `${base}/note?d`, identity: 'personal', temp: true }); await loaded(d);
    c.activate(a.id); await sleep(150);
    await a.view.webContents.executeJavaScript(`window.open('https://${mode}.example.test/page'); 1`, true).catch(() => {}); await sleep(500);
    const n = c.tabs.find((t) => t.url.includes(`${mode}.example.test`));
    const order = c.tabs.filter((t) => t.temp && t.identity === 'personal' && !t.pinned).sort((x, y) => x.order - y.order); // the strip along the top
    const out = { a: order.indexOf(a), n: order.indexOf(n), len: order.length, group: !!n };
    for (const t of [a, b, d, n]) if (t) c.closeTab(t.id);
    await sleep(150);
    return out;
  };
  const pNext = await places('next'); check('new tab: opens right beside the tab it came from', pNext.n === pNext.a + 1, pNext);
  const pStart = await places('start'); check('new tab: the setting can send it to the beginning', pStart.n === 0, pStart);
  const pEnd = await places('end'); check('new tab: the setting can send it to the end', pEnd.n === pEnd.len - 1, pEnd);
  c.setSetting('newTabPlace', 'next');

  const handover = async (mode) => {
    c.setSetting('videoSwitch', mode); c.setSetting('onePlayer', true);
    const a = c.openTab({ url: `${base}/play?${mode}a`, identity: 'personal' }); await loaded(a); await sleep(800);
    const playing = a.playing;
    await a.view.webContents.executeJavaScript(`window.open('${base}/play?${mode}b'); 1`, true).catch(() => {}); await sleep(2500);
    const n = c.tabs.find((t) => t.url.includes(`?${mode}b`));
    const out = { playing, oldPlaying: a.playing, newPlaying: !!n && n.playing, active: c.getState().activeId === (n && n.id), stayed: c.getState().activeId === a.id, a, n };
    return out;
  };
  const sw = await handover('switch');
  check('video: by default the old one pauses and the new tab plays', sw.playing && !sw.oldPlaying && sw.newPlaying && sw.active, { ...sw, a: 0, n: 0 });
  c.closeTab(sw.a.id); if (sw.n) c.closeTab(sw.n.id); await sleep(200);
  const st = await handover('stay');
  check('video: with the setting, you stay and the old one keeps playing', st.playing && st.oldPlaying && !st.newPlaying && st.stayed, { ...st, a: 0, n: 0 });
  if (st.n) { c.activate(st.n.id); await sleep(1500); check('video: going to the waiting tab starts it and pauses the other', st.n.playing && !st.a.playing, { n: st.n.playing, a: st.a.playing }); c.closeTab(st.n.id); }
  c.closeTab(st.a.id); c.setSetting('videoSwitch', 'switch'); await sleep(200);

  // An agent's background tab is drawn at its real size while it works (wake() in main.js), and
  // nothing in front of him moves. The control: the same tab asleep has no size and no frames.
  {
    const frontBefore = c.getState().activeId;
    const bg = c.openTab({ url: `${base}/`, identity: 'agent', background: true, agent: true }); await sleep(1200);
    const look = () => bg.view.webContents.executeJavaScript(`(async () => { let n = 0; await new Promise((r) => { const end = performance.now() + 400; const f = () => { n++; if (performance.now() < end) requestAnimationFrame(f); else r(); }; requestAnimationFrame(f); setTimeout(r, 700); }); return { w: innerWidth, vis: document.visibilityState, frames: n }; })()`, true);
    const asleep = await look();
    await c.agentApi.wake(bg);
    const awake = await look();
    check('agents: control - a background tab nobody woke has no size and draws nothing', asleep.w === 0 && asleep.frames === 0, asleep);
    check('agents: a background tab an agent works in is drawn at full size', awake.w > 600 && awake.frames > 5 && awake.vis === 'visible', awake);
    const at = bg.view.getBounds();
    check('agents: and it never comes in front of him (drawn outside the window)', c.getState().activeId === frontBefore && at.x + at.width <= 0, { at, front: c.getState().activeId });
    c.closeTab(bg.id); await sleep(200);
  }

  const vA = c.openTab({ url: `${base}/play?va`, identity: 'vanish' }); await sleep(1500);
  await vA.view.webContents.executeJavaScript(`window.open('${base}/play?vb'); 1`, true).catch(() => {}); await sleep(2500);
  const vB = c.vanish.tabs.find((t) => t.url.includes('?vb'));
  check('vanish: a new tab opens beside the old one', !!vB && c.vanish.tabs.indexOf(vB) === c.vanish.tabs.indexOf(vA) + 1);
  // Vanish is for watching, and he often has two things going at once (0.6.15): nothing there pauses anything else.
  check('vanish: the new tab comes to the front and plays, and the old one keeps playing', !!vB && vA.playing && vB.playing && c.vanish.activeId() === vB.id, { a: vA.playing, b: vB && vB.playing });
  for (const t of [...c.vanish.tabs]) c.vanish.closeTab(t.id);
  await sleep(300);

  // ---- tiny control: a failing check must be visible
  fs.writeFileSync(path.join(OUT, 'features.json'), JSON.stringify(results, null, 2));
  const fails = results.filter((x) => !x.ok);
  console.log(`[cue-feature] DONE ${results.length - fails.length}/${results.length} passed`);
  srv.close();
  if (!process.env.CUE_KEEP) c.app.quit();
};
