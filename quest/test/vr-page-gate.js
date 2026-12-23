// Into VR and out again, on the page's side: node quest/test/vr-page-gate.js [chromium|firefox] [folder for pictures]
//
// The shipped page script (quest/shield/src/vrscreen.js) in a real browser, with the headset played by a stand-in:
// a WebXR session that draws into a picture we can look at, and the app's own player answering as VRBrowserActivity
// does. After every way out the page must be as it was: no leftover stage, the video where it was left, the same
// playing or paused, the same thing in focus, the same place on the page, and never two sounds at once.
//
// Needs playwright-core (PLAYWRIGHT_CORE=<folder>, and BROWSER_BINARY if its own browsers are elsewhere) and ffmpeg.
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const https = require('node:https');
const os = require('node:os');
const path = require('node:path');
const playwright = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');

const engine = process.argv[2] || 'chromium';
const pictures = process.argv[3];
const script = fs.readFileSync(path.join(__dirname, '../shield/src/vrscreen.js'), 'utf8');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cue-vr-gate-'));
// Playwright's Firefox decodes no sound without a sound device: silent clips there. What is counted is players at work.
const clip = (name, size, seconds) => {
  const file = path.join(dir, name);
  execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', `testsrc2=size=${size}:rate=10:duration=${seconds}`, ...(engine === 'firefox' ? [] : ['-f', 'lavfi', '-i', `sine=frequency=330:duration=${seconds}`]),
    '-c:v', 'libvpx', '-b:v', '300k', '-deadline', 'realtime', '-cpu-used', '8', '-g', '10', ...(engine === 'firefox' ? [] : ['-c:a', 'libopus']), file]);
  return fs.readFileSync(file);
};
const files = { '/Reef_180_LR.webm': clip('a.webm', '960x480', 40), '/other.webm': clip('b.webm', '160x90', 40), '/short_360.webm': clip('c.webm', '640x320', 3) };
execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-subj', '/CN=localhost', '-keyout', path.join(dir, 'k.pem'), '-out', path.join(dir, 'c.pem')], { stdio: 'ignore' });
const server = https.createServer({ key: fs.readFileSync(path.join(dir, 'k.pem')), cert: fs.readFileSync(path.join(dir, 'c.pem')) }, (request, response) => {
  const url = new URL(request.url, 'https://localhost');
  const body = files[url.pathname];
  if (!body) return response.writeHead(200, { 'content-type': 'text/html' }).end(html(url.pathname === '/stream', '/Reef_180_LR.webm'));
  const range = /bytes=(\d+)-(\d*)/.exec(request.headers.range || '');
  const from = range ? Number(range[1]) : 0, to = range?.[2] ? Math.min(Number(range[2]), body.length - 1) : body.length - 1;
  response.writeHead(range ? 206 : 200, { 'content-type': 'video/webm', 'accept-ranges': 'bytes', 'content-length': to - from + 1,
    ...(range ? { 'content-range': `bytes ${from}-${to}/${body.length}` } : {}) }).end(body.subarray(from, to + 1));
});
fs.rmSync(dir, { recursive: true });

const html = (blob, name) => `<!doctype html><title>Reef 180 VR</title><style>body{margin:0;height:3000px;background:#234}video{position:absolute;left:40px;top:300px;width:800px;height:450px}</style>
<input id=box value="typing here"><video id=music loop hidden src=/other.webm></video>
<video id=main muted=false ${blob ? '' : `src="${name}"`} controls></video>
<script>${blob ? `fetch('${name}').then(r=>r.blob()).then(b=>{main.src=URL.createObjectURL(b)})` : ''}
main.muted=false;</script>`;

// ---- The stand-ins, put in before the page's own scripts
function standIn() {
  const open = Element.prototype.attachShadow;
  Element.prototype.attachShadow = function attachShadow(options) { return open.call(this, { ...options, mode: 'open' }); };
  const listeners = [];
  const t = globalThis.t = { sent: [], sessions: 0, answer: () => ({ ok: true }), known: { ok: true, saved: false, sites: {} } };
  globalThis.browser = { runtime: {
    onMessage: { addListener: (f) => listeners.push(f), removeListener: (f) => { const i = listeners.indexOf(f); if (i >= 0) listeners.splice(i, 1); } },
    async sendMessage(message) {
      t.sent.push(message);
      if (message.action === 'cueVr') {
        if (message.ask === 'save') t.known = { ...t.known, saved: true, position: message.position };
        if (message.ask === 'forget') t.known = { ...t.known, saved: false, position: 0 };
        return t.known;
      }
      if (message.action === 'cueCinemaPlay') { t.film = message; return t.answer(); }
      return { ok: true };
    },
  } };
  t.tell = (message) => [...listeners].forEach((f) => f(message));
  t.native = (state, about = {}) => t.tell({ action: 'cueCinemaState', id: t.film.id, state, ...about });
  t.listeners = () => listeners.length;

  const target = () => { const list = {}; return { addEventListener: (n, f) => { (list[n] ||= []).push(f); }, removeEventListener: (n, f) => { list[n] = (list[n] || []).filter((x) => x !== f); }, fire: (n, e = {}) => (list[n] || []).forEach((f) => f(e)) }; };
  const flat = (x, y, z) => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]);
  const WIDE = 960, HIGH = 720;
  t.refuse = [];
  t.wanted = [];
  const xr = { isSessionSupported: async () => true, async requestSession(mode) {
    t.wanted.push(mode);
    if (t.refuse.includes(mode)) throw new DOMException('no', 'NotSupportedError');
    const session = t.session = Object.assign(target(), { ended: false, layer: null, queue: [], hand: null });
    t.sessions++;
    session.inputSources = [];
    session.requestReferenceSpace = async () => ({});
    session.updateRenderState = ({ baseLayer }) => { session.layer = baseLayer; };
    session.requestAnimationFrame = (f) => { session.queue.push(f); return session.queue.length; };
    const proj = new Float32Array([1, 0, 0, 0, 0, WIDE / HIGH, 0, 0, 0, 0, -1, -1, 0, 0, -0.2, 0]);
    const eye = (which) => ({ eye: which, projectionMatrix: proj, transform: { matrix: flat(0, 1.6, 0), position: { x: 0, y: 1.6, z: 0 }, inverse: { matrix: flat(0, -1.6, 0) } } });
    session.frame = {
      getViewerPose: () => ({ transform: { matrix: flat(0, 1.6, 0), position: { x: 0, y: 1.6, z: 0 } }, views: [eye('left'), eye('right')] }),
      getPose: () => (session.hand ? { transform: { matrix: session.hand } } : null),
    };
    const run = () => {
      if (session.ended) return;
      const now = session.queue; session.queue = [];
      now.forEach((f) => f(performance.now(), session.frame));
      session.timer = requestAnimationFrame(run);
    };
    session.timer = requestAnimationFrame(run);
    session.end = async () => {
      if (session.ended) throw new DOMException('over', 'InvalidStateError');
      session.ended = true;
      cancelAnimationFrame(session.timer);
      await Promise.resolve();
      session.fire('end');
    };
    // A hand 40 cm below the eyes that points at a place on the bar, given in the bar's own units.
    session.point = (x, y) => {
      const at = [((x / 980) * 2 - 1) * 0.725, 1.1 + (1 - (y / 300) * 2) * 0.725 * 300 / 980, -1.6 * Math.cos(0)];
      const from = [0.2, 1.2, -0.3];
      // The bar leans towards the eyes: go along the line until its plane is met.
      const middle = [0, 1.1, -1.6], n = [0, 0.5, 1.6].map((v) => v / Math.hypot(0.5, 1.6)), up = [0, n[2], -n[1]];
      const px = ((x / 980) * 2 - 1) * 0.725, py = (1 - (y / 300) * 2) * 0.725 * 300 / 980;
      const aim = [middle[0] + px, middle[1] + up[1] * py, middle[2] + up[2] * py];
      void at;
      const z = [from[0] - aim[0], from[1] - aim[1], from[2] - aim[2]].map((v, i, a) => v / Math.hypot(...a));
      session.hand = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, z[0], z[1], z[2], 0, from[0], from[1], from[2], 1]);
      session.inputSources = [{ targetRaySpace: {}, handedness: 'right' }];
    };
    session.press = () => { const event = { inputSource: session.inputSources[0], frame: session.frame }; session.fire('selectstart', event); session.fire('selectend', event); };
    return session;
  } };
  Object.defineProperty(navigator, 'xr', { value: xr, configurable: true });
  globalThis.XRWebGLLayer = class {
    constructor(session, gl) {
      this.framebuffer = gl.createFramebuffer();
      const was = gl.getParameter(gl.TEXTURE_BINDING_2D), texture = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, WIDE * 2, HIGH, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.framebuffer);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
      gl.bindTexture(gl.TEXTURE_2D, was);
      this.gl = gl;
    }
    getViewport(eye) { return { x: eye.eye === 'left' ? 0 : WIDE, y: 0, width: WIDE, height: HIGH }; }
    /** Both eyes, as the headset would get them. */
    picture() {
      const { gl } = this, dots = new Uint8Array(WIDE * 2 * HIGH * 4);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.framebuffer);
      gl.readPixels(0, 0, WIDE * 2, HIGH, gl.RGBA, gl.UNSIGNED_BYTE, dots);
      const paper = document.createElement('canvas');
      paper.width = WIDE * 2; paper.height = HIGH;
      const ink = paper.getContext('2d'), image = ink.createImageData(WIDE * 2, HIGH), row = WIDE * 8;
      for (let y = 0; y < HIGH; y++) image.data.set(dots.subarray((HIGH - 1 - y) * row, (HIGH - y) * row), y * row);
      for (let i = 3; i < image.data.length; i += 4) image.data[i] = 255;
      ink.putImageData(image, 0, 0);
      return paper.toDataURL('image/png');
    }
  };
  for (const kind of [globalThis.WebGLRenderingContext, globalThis.WebGL2RenderingContext]) if (kind) kind.prototype.makeXRCompatible = async () => {};
}

// Everything somebody would notice about the page.
const seen = () => {
  const main = document.querySelector('#main'), music = document.querySelector('#music');
  return { extra: document.documentElement.children.length, stage: [...document.documentElement.children].filter((e) => e.shadowRoot?.querySelector('.cue-vr-stage')).length,
    focus: document.activeElement?.id, typed: document.querySelector('#box').value, top: Math.round(scrollY), full: !!document.fullscreenElement,
    main: !main.paused, music: !music.paused, volume: main.volume, muted: main.muted, listeners: t.listeners(), style: main.getAttribute('style') };
};
const sounds = () => [...document.querySelectorAll('video, audio')].filter((e) => !e.paused && !e.muted).length;

(async () => {
  const browser = await playwright[engine].launch({ headless: true, executablePath: process.env.BROWSER_BINARY || undefined,
    args: engine === 'chromium' ? ['--autoplay-policy=no-user-gesture-required', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--mute-audio'] : [],
    firefoxUserPrefs: { 'media.autoplay.default': 0, 'media.volume_scale': '0.0', 'webgl.force-enabled': true, 'media.cubeb.backend': 'null' } });
  await new Promise((ready) => { server.listen(0, '127.0.0.1', ready); });
  const site = `https://localhost:${server.address().port}`;
  let passed = 0;
  const check = (name, ok, detail) => { if (!ok) throw new Error(`${name}${detail === undefined ? '' : `: ${JSON.stringify(detail)}`}`); passed++; console.log(`ok  ${name}`); };

  async function open({ blob, known }) {
    const page = await browser.newPage({ ignoreHTTPSErrors: true, viewport: { width: 1280, height: 800 } });
    page.on('pageerror', (error) => { console.log('page error:', error.message); process.exitCode = 1; });
    await page.addInitScript(standIn);
    if (known) await page.addInitScript((value) => { t.known = value; }, known);
    await page.goto(`${site}/${blob ? 'stream' : 'watch'}`, { waitUntil: 'domcontentloaded' });
    await page.evaluate(script);
    await page.waitForFunction(() => document.querySelector('#main').readyState >= 2);
    return page;
  }
  const watch = '.cue-vr-pill [data-watch]';
  async function enter(page) {
    await page.mouse.move(300, 420);
    await page.mouse.move(420, 480);
    await page.waitForFunction((where) => { const b = [...document.documentElement.children].map((e) => e.shadowRoot?.querySelector(where)).find(Boolean); return b && b.closest('.cue-vr-pill').style.opacity === '1'; }, watch);
    await page.locator(watch).click();
  }
  /** Playing at 5 s, music beside it, a box in focus, scrolled a little. */
  async function start(page, { playing = true, music = false } = {}) {
    await page.evaluate(async ({ play, sound }) => {
      const main = document.querySelector('#main'), beside = document.querySelector('#music');
      scrollTo(0, 60);
      document.querySelector('#box').focus({ preventScroll: true });
      main.currentTime = 5;
      await new Promise((r) => { main.onseeked = r; });
      if (play) await main.play(); else main.pause();
      if (sound) await beside.play(); else beside.pause();
      t.sent.length = 0;
    }, { play: playing, sound: music });
    await page.waitForTimeout(150);
  }

  // ---- The app's own player: a direct https file
  {
    const page = await open({});
    if (pictures) { await page.mouse.move(300, 420); await page.mouse.move(420, 480); await page.waitForTimeout(500); await page.screenshot({ path: path.join(pictures, `gate-${engine}-page.png`) }); }
    const label = await page.locator(watch).textContent();
    check('the button says what it is', label === 'Watch in VR \u00b7 180\u00b0 3D', label);
    const ways = ['stopped', 'stopped', 'ended', 'asleep', 'error', 'stopped', 'refused', 'stopped', 'asleep', 'stopped'];
    for (const [round, way] of ways.entries()) {
      // An error is remembered, and the next try shows the page's own copy: forget it for the next round.
      const playing = round !== 5, music = round % 3 === 0;
      await start(page, { playing, music });
      const before = await page.evaluate(seen);
      await enter(page);
      await page.waitForFunction(() => t.film && t.sent.some((m) => m.action === 'cueCinemaPlay'));
      const film = await page.evaluate(() => ({ url: t.film.url, position: t.film.position, page: t.film.page, savable: t.film.savable, optics: t.film.optics.length, agent: !!t.film.agent }));
      if (round === 0) check('the app is told which film, from where, and in which shape', film.url === `${site}/Reef_180_LR.webm` && film.position >= 4900 && film.position < 9000 && film.savable && film.optics === 23 && film.agent, film);
      check(`in ${round + 1}: the page is silent`, await page.evaluate(sounds) === 0);
      await page.evaluate(() => { t.native('playing'); document.querySelector('#music').play().catch(() => {}); });
      await page.waitForTimeout(120);
      check(`in ${round + 1}: nothing else can start a second sound`, await page.evaluate(sounds) === 0);
      await page.evaluate(([state, at]) => t.native(state, state === 'refused' ? {} : { position: at, playing: true }), [way, way === 'ended' ? 40000 : 20000 + round * 500]);
      await page.waitForTimeout(400);
      const after = await page.evaluate(seen);
      const at = await page.evaluate(() => document.querySelector('#main').currentTime);
      const goesOn = playing && !['asleep', 'ended'].includes(way);
      assert.deepEqual({ ...after, main: null, extra: null }, { ...before, main: null, extra: null }, `out ${round + 1} (${way}): the page is as it was`);
      check(`out ${round + 1} (${way}): the page is as it was, ${goesOn ? 'playing' : 'paused'}`, after.main === goesOn && after.stage === 0 && after.extra <= before.extra + 1, after);
      const want = way === 'ended' ? 39.5 : way === 'refused' ? 5 : 20 + round * 0.5;
      check(`out ${round + 1} (${way}): where it was left`, at >= want - 0.35 && at < want + 2.5, { at, want });
      if (way === 'refused') check('a refusal is said on the page', /could not open/.test(await page.locator('.cue-vr-pill p').textContent()));
      if (way === 'error') await page.evaluate(() => { document.querySelector('#main').src = '/Reef_180_LR.webm?again'; }).then(() => page.waitForFunction(() => document.querySelector('#main').readyState >= 2));
      if (['error', 'refused'].includes(way)) await page.waitForTimeout(100);
      if (way === 'refused') await page.locator('.cue-vr-pill button', { hasText: 'Try again' }).waitFor().then(() => page.evaluate(() => { t.film = null; }));
      if (way === 'refused') { // "Try again" is the same as the button.
        await page.locator('.cue-vr-pill button', { hasText: 'Try again' }).click();
        await page.waitForFunction(() => t.film);
        await page.evaluate(() => { t.native('playing'); t.native('stopped', { position: 9000, playing: true }); });
        await page.waitForTimeout(200);
        check('"Try again" goes in and comes out', (await page.evaluate(seen)).stage === 0);
        await page.mouse.move(900, 780);
        await page.waitForTimeout(100);
      }
      await page.evaluate(() => { t.film = null; });
    }
    // Saved from the app's bar, and gone on with.
    await start(page);
    await enter(page);
    await page.waitForFunction(() => t.film);
    await page.evaluate(() => { t.native('playing'); t.native('save', { position: 30000, playing: true, line: [4, 1, 1, 1, 0] }); });
    await page.waitForFunction(() => t.sent.some((m) => m.ask === 'save'));
    const saved = await page.evaluate(() => t.sent.find((m) => m.ask === 'save'));
    check('Save in the bar keeps the page, its picture, its place and its shape, and no media address',
      saved.page === `${site}/watch` && saved.position === 30000 && /^data:image\/jpeg/.test(saved.picture) && saved.line.join() === '4,1,1,1,0' && !JSON.stringify(saved).includes('.webm'), { ...saved, picture: saved.picture?.length });
    await page.evaluate(() => t.native('stopped', { position: 31000, playing: false }));
    await page.close();
  }

  // ---- A video opened again from the library
  {
    const page = await open({ known: { ok: true, saved: true, position: 25000, chosen: [6, 2, 0, 1, 0], sites: {} } });
    await page.waitForFunction((where) => [...document.documentElement.children].some((e) => e.shadowRoot?.querySelector(where)?.textContent.includes('from')), watch);
    const label = await page.locator(watch).textContent();
    check('a saved video is offered by itself, from its place and in its own shape', label === 'Watch in VR \u00b7 360\u00b0 3D \u00b7 from 0:25', label);
    await page.locator(watch).click();
    await page.waitForFunction(() => t.film);
    const film = await page.evaluate(() => ({ at: t.film.position, shape: t.film.optics.slice(0, 3).join() }));
    check('and goes on from there', film.at === 25000 && film.shape === '6,2,0', film);
    await page.evaluate(() => t.native('stopped', { position: 26000, playing: true }));
    await page.close();
  }

  // ---- Shown by the page itself, as for YouTube and other streams
  {
    const page = await open({ blob: true });
    const look = async (name) => {
      if (!pictures) return;
      const png = await page.evaluate(() => t.session.layer.picture());
      fs.writeFileSync(path.join(pictures, `gate-${engine}-${name}.png`), Buffer.from(png.split(',')[1], 'base64'));
    };
    const press = async (x, y) => {
      await page.evaluate(([px, py]) => { t.session.point(px, py); }, [x, y]);
      await page.waitForTimeout(120);
      await page.evaluate(() => t.session.press());
      await page.waitForTimeout(120);
    };
    const ways = ['bar', 'back', 'site', 'asleep', 'bar', 'picture lost', 'back', 'no session', 'bar', 'ended'];
    for (const [round, way] of ways.entries()) {
      const playing = round !== 4, music = round % 3 === 0;
      if (way === 'ended') await page.evaluate(() => fetch('/short_360.webm').then((r) => r.blob()).then((b) => { document.querySelector('#main').src = URL.createObjectURL(b); }));
      if (way === 'ended') { await page.waitForFunction(() => document.querySelector('#main').readyState >= 2); await page.evaluate(() => { document.querySelector('#main').currentTime = 1; }); await page.waitForTimeout(200); await page.evaluate(() => document.querySelector('#main').play()); } else await start(page, { playing, music });
      const before = await page.evaluate(seen);
      if (way === 'no session') await page.evaluate(() => { t.refuse = ['immersive-vr']; });
      await page.evaluate(() => { t.session = null; });
      await enter(page);
      if (way === 'no session') {
        await page.waitForFunction(() => [...document.documentElement.children].some((e) => /could not start/.test(e.shadowRoot?.querySelector('.cue-vr-pill p')?.textContent)));
        await page.evaluate(() => { t.refuse = []; });
        // Read, and gone: then the button is there again.
        await page.evaluate(() => { [...document.documentElement.children].forEach((e) => { const p = e.shadowRoot?.querySelector('.cue-vr-pill'); if (p) p.style.opacity = '0'; }); });
      } else {
        await page.waitForFunction(() => t.session?.layer);
        await page.waitForTimeout(300);
        check(`own ${round + 1}: one sound`, await page.evaluate(sounds) === 1, await page.evaluate(() => [t.session.ended, t.sent.map((m) => m.ask || m.action), [...document.querySelectorAll('video,audio')].map((e) => [e.id, e.paused, e.muted, e.currentTime]), [...document.documentElement.children].map((e) => e.shadowRoot?.textContent.slice(-300))]));
        await page.evaluate(() => document.querySelector('#music').play().catch(() => {}));
        await page.waitForTimeout(60);
        check(`own ${round + 1}: still one sound`, await page.evaluate(sounds) === 1);
        if (round === 0) {
          await page.evaluate(() => t.session.point(420, 180));
          await page.waitForTimeout(200);
          await look('bar');
          await press(108, 250); // Shape
          await page.waitForTimeout(150);
          await look('shapes');
          await press(880, 250); // Done
          await press(490, 100); // The middle of the seek line
          const at = await page.evaluate(() => document.querySelector('#main').currentTime);
          check('the seek line goes there', at > 17 && at < 24, at);
          await press(300, 180); // Pause
          check('Pause pauses', await page.evaluate(() => document.querySelector('#main').paused));
          await press(300, 180);
          check('Play plays', await page.evaluate(() => !document.querySelector('#main').paused));
          await press(490, -120); // Beside the bar
          await page.waitForTimeout(100);
          await look('watching');
          await page.waitForTimeout(100);
          await page.evaluate(() => t.session.press());
          await page.waitForTimeout(150);
        }
        const at = await page.evaluate(() => document.querySelector('#main').currentTime);
        if (way === 'bar') { await press(880, 250); }
        else if (way === 'back') await page.evaluate(() => t.session.fire('squeeze'));
        else if (way === 'site') await page.evaluate(() => t.session.end());
        else if (way === 'asleep') await page.evaluate(() => { t.session.end(); setTimeout(() => t.tell({ action: 'cueVrAsleep' }), 60); });
        else if (way === 'picture lost') await page.evaluate(() => { t.session.frame.getViewerPose = () => { throw new Error('gone'); }; });
        else await page.waitForFunction(() => t.session.ended, null, { timeout: 8000 });
        await page.waitForFunction(() => t.session.ended);
        await page.waitForTimeout(250);
        const now = await page.evaluate(() => document.querySelector('#main').currentTime);
        check(`own ${round + 1} (${way}): where it was`, way === 'ended' ? now > 2.5 : now >= at - 0.3 && now < at + 2.5, { at, now });
        check(`own ${round + 1} (${way}): Cue was told in and out`, await page.evaluate(() => t.sent.filter((m) => m.ask === 'in').length === 1 && t.sent.filter((m) => m.ask === 'out').length === 1), await page.evaluate(() => t.sent.map((m) => m.ask)));
        await page.evaluate(() => { t.sent.length = 0; });
      }
      const after = await page.evaluate(seen);
      const goesOn = playing && !['asleep', 'ended'].includes(way);
      if (way === 'ended') { before.main = after.main; }
      assert.deepEqual({ ...after, main: null, extra: null }, { ...before, main: null, extra: null }, `own ${round + 1} (${way}): the page is as it was`);
      check(`own ${round + 1} (${way}): the page is as it was, ${goesOn ? 'playing' : 'paused'}`, after.main === goesOn && after.stage === 0, after);
      await page.mouse.move(900, 780);
    }
    await page.close();
  }

  // ---- The tab goes while the video is in VR
  {
    const page = await open({ blob: true });
    await start(page);
    await enter(page);
    await page.waitForFunction(() => t.session?.layer);
    await page.goto('about:blank');
    check('leaving the page in VR ends it without an error', true);
    await page.close();
  }

  // ---- More: the chooser, for all the other controls
  {
    const page = await open({});
    await page.mouse.move(300, 420);
    await page.mouse.move(420, 480);
    await page.waitForTimeout(300);
    await page.locator('.cue-vr-pill button', { hasText: 'More' }).click();
    await page.waitForTimeout(600);
    if (pictures) await page.screenshot({ path: path.join(pictures, `gate-${engine}-more.png`) });
    check('More opens the chooser', (await page.evaluate(seen)).stage === 1);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
    check('Escape closes it', (await page.evaluate(seen)).stage === 0);
    await page.close();
  }
  await browser.close();
  server.close();
  console.log(`Into VR and out again (${engine}): ${passed} checks passed`);
})().catch((error) => { console.error('FAIL', error.message); process.exit(1); });
