// Into VR and out again, in the app itself, over the cable: node quest/test/vr-gate.js [what] [options]
//
//   gate                    all of it: opened anew, then ten times in and out by the app's own player, and by the page's (WebXR)
//   fresh | leave           parts of it that close and open the audit copy: opened anew ten times; every way out of a film
//   shield [starts | late | vanish | anyway [lost]]  Cue and its shield hear each other after every start, and Vanish leaves nothing with it
//   quiet                   what a visit leaves behind: a normal tab for comparison, then Vanish
//   native | page           the two halves of ten times in and out
//   state                   what Cue says is going on now
//   open <address>          open a page in the tab in front        tab <address>   in a new tab
//   tap <x,y>               press at a share of the page, 0.5,0.5 being its middle
//   back | trigger          the B/Y button; a trigger beside the bar
//   press <name>            a button of the player's bar: Pause, "Forward 30 seconds", "Close the film", Room, Save ...
//                           or of a message in front of the windows
//   seek <milliseconds> | close-tab | sleep | wake
//
//   --package <name>  (com.nathanielschool.cue.quest.audit)   --serial <adb serial>
//   --film <https address of a video>   --emulator   only for the flat copy in an Android emulator
//
// It talks to the audit copy (CUE_AUDIT=1 quest/build.sh), which is an app of its own with data of its own. The real
// Cue has no such door. Any device that is not a Meta headset is refused. Nothing is worn, and nothing is installed.
// An unworn headset sleeps. Keep it awake for the run with the headset's own switch, and give it back afterwards:
//   adb shell am broadcast -a com.oculus.vrpowermanager.prox_close
//   adb shell am broadcast -a com.oculus.vrpowermanager.automation_disable
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');

const args = process.argv.slice(2);
const option = (name, or) => { const i = args.indexOf(`--${name}`); if (i < 0) return or; const [, value] = args.splice(i, 2); return value; };
const flag = (name) => { const i = args.indexOf(`--${name}`); if (i >= 0) args.splice(i, 1); return i >= 0; };
const PACKAGE = option('package', 'com.nathanielschool.cue.quest.audit');
const FILM = option('film', 'https://cdn.jsdelivr.net/gh/jasonzacmusic/cue@c6175e596fcddb903e8acbecb65fdd8b5fd4fc46/quest/test/media/Cue_gate_180_LR.mp4');
const EMULATOR = flag('emulator');
const NATIVE = option('native', '0.199,0.949'); // where Cue 0.8's Native VR button is
const PORT = 8098;
const ADB = process.env.ADB || path.join(process.env.ANDROID_HOME || path.join(os.homedir(), 'Library/Android/sdk'), 'platform-tools/adb');
let serial = option('serial');
const [what = 'gate', ...words] = args;

const adb = (...rest) => execFileSync(ADB, [...(serial ? ['-s', serial] : []), ...rest], { encoding: 'utf8', timeout: 120000, maxBuffer: 64 * 1024 * 1024 }).replace(/\r/g, '');
const wait = (ms) => new Promise((go) => { setTimeout(go, ms); });

function find() {
  const devices = execFileSync(ADB, ['devices'], { encoding: 'utf8' }).split('\n').slice(1).filter((line) => /\tdevice$/.test(line)).map((line) => line.split('\t')[0]);
  const fits = devices.filter((one) => !serial || one === serial).filter((one) => {
    const maker = execFileSync(ADB, ['-s', one, 'shell', 'getprop', 'ro.product.manufacturer'], { encoding: 'utf8', timeout: 10000 }).trim();
    return EMULATOR ? one.startsWith('emulator-') : /^(oculus|meta)$/i.test(maker);
  });
  if (fits.length !== 1) throw new Error(`Need exactly one ${EMULATOR ? 'emulator' : 'Meta headset'} (found ${fits.length} among ${devices.length} devices). Name it with --serial.`);
  serial = fits[0];
}

const quote = (text) => `'${String(text).replace(/'/g, `'\\''`)}'`;
function ask(order, text = '') {
  const out = adb('shell', `am broadcast -a com.nathanielschool.cue.AUDIT -p ${PACKAGE} --es do ${quote(order)} --es text ${quote(text)}`);
  const said = /data="(.*)"/s.exec(out);
  // While Android closes a crashed app it is still there for a moment and says nothing.
  if (!said) for (let i = 0; i < 24 && !gone(); i++) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 500);
  if (!said) throw new Error(gone() || `No answer from ${PACKAGE}, which is running (process ${process_()}). It may be stuck.\n${out.trim()}`);
  const state = JSON.parse(said[1]);
  if (state.wrong) throw new Error(state.wrong);
  if (started && process_() !== started) throw new Error(gone());
  return state;
}

// ---- Whether Cue itself is still there
let started = '';
const process_ = () => { try { return adb('shell', `pidof ${PACKAGE}`).trim(); } catch { return ''; } };
/** Says so when Cue closed or was started again, and keeps what Android wrote down about it. */
function gone() {
  const now = process_();
  if (now && (!started || now === started)) return '';
  if (!started) return `${PACKAGE} is not open. Open it first.`;
  let log = '';
  try { log = adb('logcat', '-b', 'crash', '-d', '-t', '400'); } catch { /* said below */ }
  // Only this run's: the headset keeps older ones.
  const mine = log.split('\n').filter((line) => new RegExp(`^\\S+ \\S+ +${started} |pid: ${started},`).test(line)).length > 0;
  const file = path.join(os.tmpdir(), `cue-crash-${started}-${Date.now()}.txt`);
  if (mine) fs.writeFileSync(file, log);
  const frames = log.split('\n').filter((line) => /Fatal signal|FATAL EXCEPTION|signal \d+ \(|Abort message|#0\d |Caused by|^.*AndroidRuntime: +at /.test(line)).slice(-14);
  return `Cue crashed: process ${started} is gone${now ? ` and Android opened it again as ${now}` : ''}.${mine ? ` The whole report: ${file}\n${frames.join('\n')}` : ' Android kept no crash report, so the system may have closed it.'}`;
}

/** The headset itself in the way: asleep, its own message in front, or no idea where it is. That is not a fault in Cue. */
function blocked(state = ask('state')) {
  if (state.paused) return 'headset blocked: Cue is paused (tracking lost, the headset asleep, or one of its own messages in front?)';
  const why = page && page.hidden ? 'the page is hidden'
      : ['none', 'focused'].includes(state.headset) ? '' : `Cue is not in front (the headset says "${state.headset}")`;
  if (!why && (state.headset === 'none' || state.placeKnown)) return '';
  return `headset blocked: ${why || 'Cue is in front'} (${state.headset === 'none' ? 'is the screen on?' : state.placeSeen ? 'tracking is fine, so is one of the headset\'s own messages in front, or is it asleep?' : 'tracking lost?'})`;
}
function clear() {
  const state = ask('state'), why = blocked(state);
  if (why) throw new Error(why);
  if (state.dialogs.length) throw new Error(`Cue has a message in front (${state.dialogs.join(', ')}). Answer it first: press <the button's name>.`);
}
async function until(say, test, ms = 15000) {
  const end = Date.now() + ms;
  let last;
  for (;;) {
    last = await test();
    if (last) return last;
    if (Date.now() > end) throw new Error(blocked() || `${say}: not within ${ms / 1000} s. Cue: ${JSON.stringify(ask('state'))} Page: ${JSON.stringify(page)}`);
    await wait(250);
  }
}

// ---- The page, which says itself how it is
let page = null, tone = null, visit = null;
const opened = []; // the addresses that got through to the site
const site = path.join(__dirname, 'gate-site');
const clip = path.join(__dirname, 'media/Cue_gate_180_LR.mp4');
const server = http.createServer((request, response) => {
  const url = new URL(request.url, 'http://x');
  if (url.pathname === '/state') {
    let body = '';
    request.on('data', (more) => { body += more; });
    request.on('end', () => { try { const state = JSON.parse(body); state.heard = Date.now(); if (state.who === 'tone') tone = state; else if (state.who === 'shield') visit = state; else page = state; } catch { /* half a message */ } response.writeHead(204).end(); });
    return;
  }
  if (url.pathname === '/clip.mp4') {
    const all = fs.readFileSync(clip), range = /bytes=(\d+)-(\d*)/.exec(request.headers.range || '');
    const from = range ? Number(range[1]) : 0, to = range?.[2] ? Math.min(Number(range[2]), all.length - 1) : all.length - 1;
    response.writeHead(range ? 206 : 200, { 'content-type': 'video/mp4', 'accept-ranges': 'bytes', 'content-length': to - from + 1, ...(range ? { 'content-range': `bytes ${from}-${to}/${all.length}` } : {}) });
    response.end(all.subarray(from, to + 1));
    return;
  }
  opened.push(url.pathname);
  if (url.pathname === '/shield') { // Asks for a picture with an advert's name, and says whether it came.
    return void response.writeHead(200, { 'content-type': 'text/html', 'cache-control': 'no-store' }).end(`<!doctype html><meta name=viewport content="width=device-width"><title>Shield</title><h1 id=h>...</h1><script>
      fetch('/ad_300x250.jpg?' + Math.random()).then(() => 'came', () => 'stopped').then((ad) => { h.textContent = 'advert ' + ad; navigator.sendBeacon('/state', JSON.stringify({ who: 'shield', visit: location.search.slice(1), ad })); });</script>`);
  }
  if (url.pathname === '/ad_300x250.jpg') return void response.writeHead(200, { 'content-type': 'image/jpeg', 'cache-control': 'no-store' }).end('ad');
  if (url.pathname === '/invoice.pdf.exe') return void response.writeHead(200, { 'content-type': 'text/html', 'cache-control': 'no-store' }).end('<h1>The dangerous page itself</h1>');
  const [, does, word] = /^\/(say|go|there|heard|icon)-(\w+)$/.exec(url.pathname) || [];
  if (does === 'go') return void response.writeHead(302, { location: `/there-${word}` }).end();
  if (does === 'heard') return void response.writeHead(204).end();
  if (does === 'icon') return void response.writeHead(200, { 'content-type': 'image/png' }).end(fs.readFileSync(path.join(__dirname, '../meta-store-assets/app-icon-512x512.png')));
  if (does) { // Says the word in every way a page can.
    return void response.writeHead(200, { 'content-type': 'text/html' }).end(`<!doctype html><title>${word} title</title><link rel="icon" href="/icon-${word}"><h1>${word}</h1><video src="/clip.mp4?${word}" autoplay muted></video><script>
      console.log('${word}'); console.error(new Error('${word}')); document.cookie = 'said=${word}'; localStorage.said = '${word}'; indexedDB.open('${word}');
      caches.open('${word}').then((all) => all.add('/heard-${word}?cached')).catch(() => {});
      navigator.mediaSession.metadata = new MediaMetadata({ title: '${word} film', artist: '${word}' });
      fetch('/heard-${word}'); setTimeout(() => { throw new Error('${word} thrown'); }, 300);</script>`);
  }
  if (url.pathname !== '/') return void response.writeHead(404).end();
  response.writeHead(200, { 'content-type': 'text/html', 'cache-control': 'no-store' }).end(fs.readFileSync(path.join(site, 'index.html')));
});

let passed = 0;
const failures = [];
function check(name, ok, about) {
  if (ok) { passed++; console.log(`ok    ${name}`); } else { failures.push(name); console.log(`FAIL  ${name}  ${JSON.stringify(about)}`); }
}
const spot = (at) => at.map((one) => one.toFixed(4)).join(',');
const fresh = async () => { const now = Date.now(); await until('the page speaks', () => page && page.heard > now); return page; };

/** What has to be the same afterwards. */
async function look() {
  await fresh();
  const cue = ask('state');
  return { cue, page: { ...page }, same: {
    windows: cue.windows.map((one) => ({ visible: one.visible, focused: one.focused, wide: one.wide, high: one.high, address: one.address })),
    tabs: cue.tabs.length, room: cue.room, keyboard: cue.keyboard, backs: cue.backs, immersive: cue.immersive, film: cue.film, drawn: cue.filmDrawn, dialogs: cue.dialogs,
    typed: page.typed, scroll: page.scroll, muted: page.muted, volume: page.volume, full: page.full, count: page.pressed,
  } };
}

async function openPage(query, front = true) {
  page = null;
  // A message of Cue's own, such as the Terms, is in the way of a press but not of a page being drawn.
  if (front) clear(); else if (blocked()) throw new Error(blocked());
  ask('open', `http://localhost:${PORT}/?${query}`);
  let shown = Date.now();
  await until('the page opens', () => {
    if (!page?.hidden) shown = Date.now();
    else if (Date.now() - shown > 4000) throw new Error(blocked());
    return page && page.ready >= 2;
  }, 40000);
  await wait(800);
}
// Cue 0.8 has no bar of its own and says less about its player.
const inFilm = (s) => s.film && (s.filmShown === undefined ? s.filmPlayer : s.filmShown && s.filmDrawn === true);
const filmPlays = (s) => (s.filmPlaying === undefined ? s.filmPlayer && s.players > s.pagesPlaying : s.filmPlaying);
const outOfFilm = (s) => !s.film && !s.filmDrawn && !s.paused;
/** In Cue 0.8: its Cinema screen first, by the first button over the film, and there its Native VR button. */
async function watch08() {
  await until('the Cinema screen opens', async () => {
    if (page.covered) return true;
    ask('tap', spot([page.film[0], page.film[1] + 0.1]));
    await wait(700);
    await fresh();
    if (!page.covered) { ask('tap', spot([page.watch[0] - 0.02, page.watch[1] + 0.03])); await wait(1200); await fresh(); }
    return page.covered;
  }, 30000);
  ask('tap', NATIVE);
  await until('Cue is in VR', () => inFilm(ask('state')), 25000);
}
async function play(on) {
  if (page.playing !== on) ask('tap', spot(page.film));
  await until(on ? 'the film plays on the page' : 'the film waits on the page', () => page.playing === on);
}
async function watch(inside) {
  // The button comes to a pointer over the film, as in the headset.
  await until('Watch in VR is offered', async () => {
    if (page.button) return true;
    ask('tap', spot([page.film[0], page.film[1]]));
    await wait(700);
    return page.button;
  }, 20000);
  // Bringing it may have paused the film: whatever it does now is what has to be there again.
  await fresh();
  const before = await look();
  ask('tap', spot(page.watch));
  await until('Cue is in VR', () => inside(ask('state')), 25000);
  return before;
}

async function outcome(round, way, before, { goesOn, at, error = false }) {
  await until(`${round} (${way}): out of VR`, () => { const s = ask('state'); return !s.film && !s.immersive && s.filmDrawn === false && !s.paused; }, 15000);
  await wait(900);
  if (error) { // It says what is wrong, and the B/Y button puts that away.
    check(`${round} (${way}): says what is wrong`, ask('state').dialogs.length === 1, ask('state').dialogs);
    ask('back');
    await until('the message goes', () => ask('state').dialogs.length === 0);
  }
  const after = await look();
  check(`${round} (${way}): page, windows, keyboard, room and Back are as they were`, JSON.stringify(after.same) === JSON.stringify(before.same), { before: before.same, after: after.same });
  if (goesOn !== null) check(`${round} (${way}): the page ${goesOn ? 'plays on' : 'waits'}`, after.page.playing === goesOn, after.page);
  if (at !== null) check(`${round} (${way}): from where it was left`, after.page.at > at - 1.5 && after.page.at < at + 8, { left: at, now: after.page.at });
  const count = after.page.pressed;
  ask('tap', spot(after.page.count));
  await until(`${round} (${way}): the pointer presses again`, () => page.pressed === count + 1);
  check(`${round} (${way}): the pointer works`, true);
}

async function sleep(ms = 3000) {
  adb('shell', 'input keyevent KEYCODE_SLEEP');
  await wait(ms);
  adb('shell', 'input keyevent KEYCODE_WAKEUP');
  if (EMULATOR) adb('shell', 'wm dismiss-keyguard');
  await wait(2500);
}

async function native() {
  console.log("\n== The app's own player, ten times on one page");
  await openPage(`film=${encodeURIComponent(FILM)}`);
  const inside = (s) => s.film && s.filmShown && s.filmDrawn === true;
  const ways = ['bar', 'back', 'the end', 'sleep', 'back', 'bar', 'sleep', 'back', 'the end', 'bar'];
  for (const [index, way] of ways.entries()) {
    const round = `in and out ${index + 1}`;
    await play(index !== 4);
    const before = await watch(inside);
    const cue = await until('the film plays in VR', () => { const s = ask('state'); return s.filmPlaying && s; });
    check(`${round}: one sound, the film's`, cue.pagesPlaying === 0, cue.tabs);
    check(`${round}: the bar is there`, cue.bar || index > 0, cue);
    if (way !== 'the end') { ask('seek', 12000 + index * 1000); await wait(1500); }
    const left = ask('state').position / 1000;
    if (way === 'bar') {
      if (!ask('state').bar) ask('trigger');
      await until('the bar comes', () => ask('state').bar);
      ask('press', 'Close the film');
    } else if (way === 'back') ask('back');
    else if (way === 'sleep') await sleep();
    else ask('seek', ask('state').length - 1200);
    if (way === 'the end') await until('the film ends', () => !ask('state').film, 20000);
    await outcome(round, way, before, { goesOn: ['sleep', 'the end'].includes(way) ? false : before.page.playing || null, at: way === 'the end' ? null : left });
  }

  console.log('\n== A video that breaks off in the middle');
  await openPage(`film=${encodeURIComponent(FILM.replace('Cue_gate_', 'Cue_gate_damaged_'))}`);
  await play(true);
  const before = await watch(inside);
  await wait(1000);
  ask('seek', 30000);
  await outcome('an error', 'the file is cut off', before, { goesOn: null, at: null, error: true });

  console.log('\n== Another tab with sound, and closing the tab in the middle');
  await second(inside, () => openPageInTab(`film=${encodeURIComponent(FILM)}`));
}
async function openPageInTab(query) {
  page = null;
  ask('tab', `http://localhost:${PORT}/?${query}`);
  await until('the page opens in a new tab', () => page && page.ready >= 2, 40000);
  await wait(800);
}
async function second(inside, open) {
  tone = null;
  ask('tab', `http://localhost:${PORT}/?tone&name=Tone`);
  await until('a second page opens', () => tone && tone.ready >= 2, 30000);
  ask('tap', spot(tone.film));
  await until('it plays', () => tone.playing);
  const tabs = ask('state').tabs.length;
  await open();
  await play(true);
  const both = tone.playing && Date.now() - tone.heard < 3000;
  await watch(inside);
  await wait(1200);
  const cue = ask('state');
  check('no second sound in VR', cue.film ? cue.pagesPlaying === 0 : cue.pagesPlaying <= 1, cue.tabs);
  ask('close-tab');
  await until('out of VR when its tab closes', () => { const s = ask('state'); return !s.film && !s.immersive && s.filmDrawn === false; });
  await wait(1500);
  const after = ask('state');
  check('the tab is gone and a window is there', after.tabs.length === tabs && after.windows.some((one) => one.visible), after);
  if (both) check('the other tab plays on as before', after.pagesPlaying === 1, after.tabs);
  const heard = Date.now(), pressed = tone.pressed;
  await until('the other page speaks', () => tone.heard > heard).catch(() => {});
  ask('tap', spot(tone.count));
  await until('the pointer works there', () => tone.pressed === pressed + 1);
  check('the pointer works there', true);
  ask('close-tab');
}

async function streamed() {
  console.log("\n== Shown by the page itself (WebXR), as YouTube is, ten times on one page");
  await openPage('stream');
  if (!page.xr) { console.log('This copy has no WebXR (the flat one never has): only a headset can prove this half.'); return; }
  const inside = (s) => s.immersive;
  for (let index = 0; index < 10; index++) {
    const way = ['back', 'sleep', 'back', 'the end', 'back'][index % 5], round = `page's own ${index + 1}`;
    await play(true);
    const before = await watch(inside);
    await wait(2500);
    check(`${round}: one sound`, ask('state').pagesPlaying === 1, ask('state').tabs);
    if (way === 'back') ask('back');
    else if (way === 'sleep') await sleep();
    else await until('the film ends', () => !ask('state').immersive, 60000);
    await outcome(round, way, before, { goesOn: way === 'back', at: null });
    if (way === 'the end') await openPage('stream');
  }
  console.log("\n== A site's own VR, which ends by itself");
  const before = await look();
  ask('tap', spot(page.ownAt));
  await until('the site goes in', () => ask('state').immersive);
  await outcome("a site's own VR", 'the site ends it', before, { goesOn: null, at: null });
  await second(inside, () => openPageInTab('stream'));
}

/** Closes Cue and opens it again. False when the headset never started it. */
async function restart() {
  started = '';
  page = null;
  adb('shell', `am force-stop ${PACKAGE}`);
  adb('shell', `am start -n ${PACKAGE}/com.igalia.wolvic.VRBrowserActivity`);
  for (const end = Date.now() + 15000; !started && Date.now() < end;) { await wait(400); started = process_(); }
  if (!started) return false;
  for (const end = Date.now() + 40000; ;) {
    try { if (ask('state').windows.length) return true; } catch (error) { if (gone() || Date.now() > end) throw error; }
    if (Date.now() > end) throw new Error(blocked() || 'no window within 40 s');
    await wait(700);
  }
}

/**
 * Every way out of a website's film that is all there, so that its connection is open and idle: closing that is what
 * once ended Cue. After a crash Cue is opened again and the next way is tried.
 */
async function leaving() {
  console.log("\n== Every way out of a film that has been fetched whole");
  const inside = inFilm;
  if (!await restart()) throw new Error('headset blocked: Cue never started');
  const old = ask('state').filmShown === undefined;
  if (old) console.log('      (Cue 0.8: no bar, so seven ways and the page left)');
  for (const way of words.length ? [words.join(' ')] : [...(old ? [] : ['bar']), 'back', 'the end', 'an error', 'sleep', 'its tab closed', 'its page left', 'another film at once', 'Cue closed']) {
    try {
      if (!process_() && !await restart()) throw new Error('headset blocked: Cue never started');
      started = process_();
      const query = `film=${encodeURIComponent(way === 'an error' ? FILM.replace('Cue_gate_', 'Cue_gate_damaged_') : FILM)}${old && way === 'the end' ? '&at=32' : ''}`;
      if (way === 'its tab closed') await openPageInTab(query); else await openPage(query);
      if (old) await watch08(); else { await play(true); await watch(inside); }
      await until('the film plays in VR', () => filmPlays(ask('state')));
      const since = Date.now();
      await wait(4000); // A quarter of a megabyte: long since there.
      let quiet = true;
      if (!old && (way === 'bar' || way === 'another film at once')) {
        if (!ask('state').bar) ask('trigger');
        await until('the bar comes', () => ask('state').bar);
        ask('press', 'Close the film');
      } else if (way === 'back' || way === 'another film at once') ask('back');
      else if (way === 'its page left') ask('open', `http://localhost:${PORT}/?tone`);
      else if (way === 'the end') { if (!old) ask('seek', ask('state').length - 1200); await until('the film ends', () => !ask('state').film, 20000); }
      else if (way === 'an error') {
        if (!old) ask('seek', 30000); else await until('the damaged film breaks off', () => !ask('state').film, 60000);
        if (old) console.log(`      it broke off after ${Math.round((Date.now() - since) / 1000)} of its 40 s`);
      }
      else if (way === 'sleep') await sleep();
      else if (way === 'its tab closed') ask('close-tab');
      else {
        ask('quit');
        await wait(6000);
        const crash = adb('logcat', '-b', 'crash', '-d', '-t', '200').split('\n').filter((line) => new RegExp(`^\\S+ \\S+ +${started} `).test(line));
        check(`left by ${way}: no crash`, crash.length === 0, crash.slice(0, 12));
        const left = adb('shell', 'dumpsys audio').split('\n').filter((line) => /AudioPlaybackConfiguration.*state:started/.test(line) && started && line.includes(`/${started} `));
        check(`left by ${way}: no sound`, left.length === 0, left);
        started = '';
        continue;
      }
      await until('out of VR', () => outOfFilm(ask('state')), 20000);
      if (way === 'another film at once') {
        ask('tap', old ? NATIVE : spot(page.watch));
        await until('the next one plays', () => { const s = ask('state'); return inside(s) && filmPlays(s); }, 25000);
        const from = ask('state').position;
        await wait(5000);
        const now = ask('state');
        check(`left by ${way}: the next film plays on`, inside(now) && filmPlays(now) && (old || now.position > from + 3000), { from, now: now.position });
        ask('back');
        await until('out of VR', () => !ask('state').film);
      }
      await wait(3000);
      const after = ask('state');
      if (after.dialogs.length) ask('back');
      quiet = after.players <= after.pagesPlaying;
      check(`left by ${way}: Cue is still there`, true);
      check(`left by ${way}: no sound of the film`, quiet, { players: after.players, pages: after.pagesPlaying });
    } catch (error) {
      // A press that comes through the audit door is caught there. From a hand, the same error would have ended Cue.
      if (!/^Cue crashed|MainThread/.test(error.message)) throw error;
      check(`left by ${way}: Cue is still there`, false, error.message);
      adb('shell', `am force-stop ${PACKAGE}`);
    }
  }
  if (!await restart()) throw new Error('headset blocked: Cue never started');
}

// ---- Cue and its shield
const QUIET = `http://cuequiet${Date.now().toString(36)}.localhost:${PORT}`; // The site visited in Vanish: a new name, which must be nowhere afterwards.
let visits = 0;
async function advert(site) {
  const number = String(++visits);
  ask('open', `${site}/shield?${number}`);
  await until('the page opens', () => visit?.visit === number, 40000);
  return visit.ad;
}
/** Opens an address that is always dangerous. The site's own page, or Cue's warning? */
async function dangerous(site) {
  opened.length = 0;
  ask('open', `${site}/invoice.pdf.exe`);
  await wait(4000);
  return opened.includes('/invoice.pdf.exe') ? 'opened' : 'warned';
}
const linked = () => ask('state').shield.linked;
async function switched(when) {
  ask('shield', 'on');
  check(`${when}: an advert is stopped`, await advert(`http://localhost:${PORT}`) === 'stopped', visit);
  ask('shield', 'off');
  check(`${when}: the shield switched off for a site is off there`, await advert(`http://localhost:${PORT}`) === 'came', visit);
  ask('shield', 'on');
  check(`${when}: and switched on it is on`, await advert(`http://localhost:${PORT}`) === 'stopped', visit);
}
/** What was allowed in one Vanish must be unknown in the next. */
async function vanished(when, { lose = false } = {}) {
  ask('vanish', 'start');
  await until('Vanish opens', () => ask('state').vanish);
  await wait(1500);
  check(`${when}: in Vanish an advert is stopped`, await advert(QUIET) === 'stopped', visit);
  ask('shield', 'off');
  check(`${when}: switched off in Vanish, it is off`, await advert(QUIET) === 'came', visit);
  check(`${when}: in Vanish a dangerous page is warned of`, await dangerous(QUIET) === 'warned');
  ask('tap', option('anyway', '0.40,0.70'));
  await until('the page is opened anyway', () => opened.includes('/invoice.pdf.exe'));
  if (lose) { ask('unlink'); check(`${when}: the link is lost`, !linked()); }
  ask('vanish', 'end');
  await until('Vanish ends', () => !ask('state').vanish);
  await wait(1500);
  ask('vanish', 'start');
  await until('Vanish opens again', () => ask('state').vanish);
  await wait(1500);
  check(`${when}: the next Vanish stops the advert`, await advert(QUIET) === 'stopped', visit);
  check(`${when}: the next Vanish warns of the dangerous page`, await dangerous(QUIET) === 'warned');
  ask('vanish', 'end');
  await until('Vanish ends', () => !ask('state').vanish);
  // The audit door's own questions and answers are in the log too. Those lines are Android's, about this test.
  const log = adb('logcat', '-d', '-t', '5000').split('\n').filter((line) => line.includes(new URL(QUIET).hostname) && !/ActivityManager|BroadcastQueue|AUDIT/.test(line));
  check(`${when}: the headset's log does not name the site`, log.length === 0, log.slice(0, 3));
  if (EMULATOR) { // Only there may anybody look into an app's files.
    const files = adb('shell', `su 0 grep -rla ${new URL(QUIET).hostname} /data/data/${PACKAGE} /sdcard/Android/data/${PACKAGE} 2>/dev/null || true`).trim();
    check(`${when}: no file of Cue names it`, files === '', files);
  }
}
/** "Open it anyway": kept until Cue closes for normal tabs, and never carried between them and Vanish. */
async function anyway(when, { lose = false } = {}) {
  const name = (kind) => `http://cue${kind}${Date.now().toString(36)}.localhost:${PORT}`;
  const open = async (site) => { ask('tap', option('anyway', '0.40,0.70')); await until('the page is opened anyway', () => opened.includes('/invoice.pdf.exe')); };
  if (!await restart()) throw new Error('headset blocked: Cue never started');
  await wait(5000);
  if (lose) { ask('unlink'); check(`${when}: the link is lost`, !linked()); }
  const usual = name('usual'), hidden = name('hidden');
  check(`${when}: a normal tab is warned of a dangerous page`, await dangerous(usual) === 'warned');
  await open(usual);
  check(`${when}: opened anyway, it opens again in a normal tab`, await dangerous(usual) === 'opened');
  ask('vanish', 'start');
  await until('Vanish opens', () => ask('state').vanish);
  await wait(1500);
  check(`${when}: Vanish still warns of it`, await dangerous(usual) === 'warned');
  check(`${when}: Vanish warns of another`, await dangerous(hidden) === 'warned');
  await open(hidden);
  ask('vanish', 'end');
  await until('Vanish ends', () => !ask('state').vanish);
  await wait(1500);
  check(`${when}: opened anyway in Vanish, a normal tab still warns of it`, await dangerous(hidden) === 'warned');
  if (!await restart()) throw new Error('headset blocked: Cue never started');
  await wait(5000);
  check(`${when}: after Cue was closed a normal tab warns again`, await dangerous(usual) === 'warned');
}
/** shield [starts]: its first connection told closed late, then so many ordinary starts, and what Vanish leaves behind. */
async function shield() {
  if (words.includes('vanish')) { // In Cue as it is now.
    console.log(`\n== Vanish, with the shield ${linked() ? 'linked' : 'NOT linked'}`);
    return void await vanished('Vanish');
  }
  if (words.includes('anyway')) { await anyway('linked'); return void await anyway('link lost', { lose: words.includes('lost') }); }
  const starts = words[0] ? Number(words[0]) : 20;
  console.log('\n== The shield starts again as Cue opens, and its first connection is told closed late');
  adb('shell', 'setprop debug.cue.late 3000');
  try {
    let link, wrong;
    const itsOwn = (line) => !/^\w+ (opened|clos)/.test(line) || line.startsWith('cueShield');
    // It does not start again every time. When it does not by itself, it is told to.
    for (let start = 1; start <= 20 && !wrong; start++) {
      if (!await restart()) throw new Error('headset blocked: Cue never started');
      await wait(5000);
      try { if (!words.includes('by-itself') && !ask('state').shield.order.some((one) => one.includes('late'))) ask('shield-again'); } catch { /* a copy without that order */ }
      await wait(5000);
      link = ask('state').shield;
      const order = link.order.filter(itsOwn);
      wrong = order.some((one) => one.includes('late')) && /closed$/.test(order[order.length - 1]);
      console.log(`      start ${start}: ${order.join(', ')}`);
    }
    check('that order did happen', wrong, link);
    check('told closed late: Cue still has its shield', link.linked, link);
    await switched('told closed late');
    await vanished('told closed late');
  } finally { adb('shell', 'setprop debug.cue.late 0'); }
  if (args.includes('late') || words.includes('late')) return;
  console.log('\n== The link is lost while Vanish is open');
  if (!await restart()) throw new Error('headset blocked: Cue never started');
  await wait(5000);
  await vanished('link lost', { lose: true });
  console.log('\n== "Open it anyway" in normal tabs');
  await anyway('linked');
  await anyway('link lost', { lose: true });
  console.log(`\n== ${starts} ordinary starts`);
  const lost = [];
  for (let index = 1; index <= starts; index++) {
    if (!await restart()) throw new Error('headset blocked: Cue never started');
    await wait(5000);
    ask('shield', 'on');
    const with_ = await advert(`http://localhost:${PORT}`);
    ask('shield', 'off');
    const without = await advert(`http://localhost:${PORT}`);
    ask('shield', 'on');
    const { shield: link } = ask('state');
    const fine = link.linked && with_ === 'stopped' && without === 'came';
    if (!fine) lost.push({ index, with_, without, ...link });
    console.log(`      start ${index}: ${fine ? 'linked, and it hears Cue' : 'LOST'} (${link.order.join(', ')})`);
  }
  check(`the shield hears Cue after each of ${starts} starts`, lost.length === 0, lost);
}

// ---- What a visit leaves behind on the headset
/** A page, its title and icon, a redirect, pages that fail, a search and a film, each with the same made-up word in it. */
let faulty = false;
async function wander(word) {
  const here = `http://${word}.localhost:${PORT}`;
  opened.length = 0;
  ask('open', `${here}/say-${word}`);
  await until('the page with the word opens', () => opened.includes(`/heard-${word}`), 40000);
  await wait(2500);
  ask('open', `${here}/go-${word}`);
  await until('the redirect is followed', () => opened.includes(`/there-${word}`));
  await wait(1500);
  for (const lost of [`http://${word}.localhost:1/`, `https://${word}.invalid/${word}`]) { ask('open', lost); await wait(4000); }
  try {
    ask('type', `${word} lesson`); // As it is typed: suggestions are asked for here, or not.
    await wait(2000);
    ask('go', `${word} lesson`);
  } catch (error) { // An older copy has no such order.
    if (!/IllegalArgument/.test(error.message)) throw error;
    ask('open', `https://www.google.com/search?q=${word}+lesson`);
  }
  await until('it is searched for', () => ask('state').windows.some((one) => one.address.includes(`q=${word}`) || one.address.includes(word) && /google/.test(one.address)), 20000);
  await wait(5000);
  await openPage(`film=${encodeURIComponent(`${FILM}?${word}`)}&name=${word}`, false);
  if (faulty) return; // No other film can be opened in it.
  if (ask('state').filmShown === undefined) await watch08(); else { await play(true); await watch(inFilm); }
  await until('the film plays in VR', () => filmPlays(ask('state')));
  await wait(3000);
  try { ask('back'); } catch (error) { if (!/MainThread/.test(error.message)) throw error; faulty = true; console.log('      (this copy still has the fault of closing a film)'); return; }
  await until('out of VR', () => outOfFilm(ask('state')));
}
// Everywhere Android and its apps write. The rest of /data is the programs themselves.
const WRITTEN = ['data', 'user_de', 'system', 'system_ce', 'system_de', 'misc', 'misc_ce', 'misc_de', 'media', 'anr', 'tombstones', 'vendor'].map((one) => `/data/${one}`).join(' ');
/** Where the word is: the log of every process, what Android tells about its apps, and every file, also in UTF-16 or packed. */
function traces(word) {
  const log = adb('logcat', '-b', 'all', '-d').split('\n').filter((line) => line.includes(word));
  const door = log.filter((line) => /ActivityManager|BroadcastQueue/.test(line) && /cue\.AUDIT|Broadcast completed/.test(line)); // this test's own questions
  const told = ['activity recents', 'activity activities', 'activity intents', 'activity services', 'media_session', 'notification', 'audio', 'jobscheduler', 'package ' + PACKAGE]
      .filter((service) => adb('shell', `dumpsys ${service}`).includes(word));
  const files = [];
  if (EMULATOR) { // Only there may anybody look into an app's files.
    const plain = adb('shell', `su 0 grep -rlaF ${word} ${WRITTEN} 2>/dev/null || true`).trim().split('\n').filter((one) => one && !one.startsWith('/data/misc/logd'));
    files.push(...plain);
    const names = adb('shell', `su 0 find ${WRITTEN} -name '*${word}*' 2>/dev/null || true`).trim();
    if (names) files.push(...names.split('\n'));
    const pack = execFileSync(ADB, ['-s', serial, 'exec-out', `su 0 tar -c /data/data/${PACKAGE} /data/user_de/0/${PACKAGE} /sdcard/Android/data/${PACKAGE} 2>/dev/null`], { maxBuffer: 2 ** 31 - 1, timeout: 120000 });
    if (pack.includes(Buffer.from(word, 'utf16le'))) files.push("(in UTF-16, in one of Cue's files)");
    for (let at = 0; (at = pack.indexOf(Buffer.from([0x1f, 0x8b, 8]), at)) >= 0; at++) {
      try { if (zlib.gunzipSync(pack.subarray(at), { finishFlush: zlib.constants.Z_SYNC_FLUSH }).includes(word)) files.push("(packed, in one of Cue's files)"); } catch { /* not a packed file */ }
    }
  }
  return { log: log.filter((line) => !door.includes(line)), door: door.length, told, files: [...new Set(files)] };
}
const brief = (found) => ({ log: found.log.slice(0, 6).map((line) => line.slice(0, 260)), lines: found.log.length, told: found.told, files: found.files.slice(0, 12) });
async function quiet() {
  const make = (kind) => `cue${kind}${Date.now().toString(36)}`;
  if (EMULATOR) adb('logcat', '-G', '16M');
  if (!await restart()) throw new Error('headset blocked: Cue never started');
  await wait(5000);
  console.log('\n== What a visit in a normal tab leaves (the search has to find that)');
  const known = make('open');
  adb('shell', `log -t control ${known}`);
  await wander(known);
  await wait(3000);
  const usual = traces(known);
  check('the search finds a word in the log', usual.log.some((line) => / control *: /.test(line)), brief(usual));
  if (EMULATOR) check("the search finds it in Cue's history", usual.files.some((one) => one.includes('places.sqlite')), brief(usual));
  const talk = usual.log.filter((line) => !/ control *: /.test(line));
  check('the log says nothing of a normal visit either', talk.length === 0, brief({ ...usual, log: talk }));
  console.log(`      told by Android: ${usual.told.join(', ') || 'nothing'}. Files: ${usual.files.join(', ')}`);

  console.log('\n== The same in Vanish, with another word');
  const secret = make('quiet');
  ask('vanish', 'start');
  await until('Vanish opens', () => ask('state').vanish);
  await wait(1500);
  await wander(secret);
  const nothing = (when) => {
    const found = traces(secret);
    check(`${when}: not in the log`, found.log.length === 0, brief(found));
    check(`${when}: not in what Android tells of its apps and Recents`, found.told.length === 0, found.told);
    if (EMULATOR) check(`${when}: in no file`, found.files.length === 0, found.files);
    return found.door;
  };
  nothing('Vanish still open');
  ask('vanish', 'end');
  await until('Vanish ends', () => !ask('state').vanish);
  await wait(4000);
  nothing('Vanish ended');
  adb('shell', 'input keyevent HOME');
  await wait(4000);
  nothing('Cue in the background');
  adb('shell', `am force-stop ${PACKAGE}`);
  await wait(2000);
  started = '';
  nothing('Cue closed');
  if (!await restart()) throw new Error('headset blocked: Cue never started');
  await wait(6000);
  console.log(`      (${nothing('Cue opened again')} lines in the log are this test's own orders)`);
}

/** Cue opened anew, and at once a website where the New Tab page was: a window is told twice that it has been drawn. */
async function openedAnew() {
  console.log('\n== Opened anew, and straight to a website, ten times');
  const count = { stayed: 0, crashed: 0, neverStarted: 0 };
  const tell = () => `${count.stayed} stayed open, ${count.crashed} crashed, ${count.neverStarted} never started`;
  for (let index = 1; index <= 10; index++) {
    try {
      if (!await restart()) { // The headset took the order and did nothing with it. Cue has not run, so this says nothing about Cue.
        count.neverStarted++;
        throw new Error(`headset blocked: opening ${index} never started (tracking lost, or one of the headset's own messages in front?).`);
      }
      await openPage('film=/clip.mp4', false);
      await wait(3000);
      ask('state');
      count.stayed++;
      check(`opened ${index}: Cue is still there after the page is drawn`, true);
    } catch (error) {
      if (!/^Cue crashed/.test(error.message)) throw new Error(`${error.message}\nSo far ${tell()}.`);
      count.crashed++;
      check(`opened ${index}: Cue is still there after the page is drawn`, false, error.message);
    }
  }
  console.log(`Opened anew: ${tell()}.`);
}

(async () => {
  find();
  if (what === 'sleep') return void adb('shell', 'input keyevent KEYCODE_SLEEP');
  if (what === 'wake') return void adb('shell', 'input keyevent KEYCODE_WAKEUP');
  if (!['gate', 'fresh', 'native', 'leave', 'page', 'shield', 'quiet'].includes(what)) { console.log(JSON.stringify(ask(what, words.join(' ')), null, 1)); return; }
  await new Promise((go) => { server.listen(PORT, '127.0.0.1', go); });
  adb('reverse', `tcp:${PORT}`, `tcp:${PORT}`);
  try {
    if (['native', 'page'].includes(what) || words.includes('vanish')) { // The others open it themselves.
      started = process_();
      if (!started) throw new Error(gone());
      ask('state');
    }
    if (['gate', 'shield'].includes(what)) await shield();
    if (['gate', 'quiet'].includes(what)) await quiet();
    if (['gate', 'fresh'].includes(what)) await openedAnew();
    if (['gate', 'leave'].includes(what)) await leaving();
    if (['gate', 'native'].includes(what)) await native();
    if (['gate', 'page'].includes(what)) await streamed();
    ask('state'); // Still the same Cue at the end.
  } finally {
    adb('reverse', '--remove', `tcp:${PORT}`);
    server.close();
    server.closeAllConnections();
  }
  console.log(`\n${passed} passed, ${failures.length} failed${failures.length ? `:\n  ${failures.join('\n  ')}` : ''}`);
  process.exitCode = failures.length ? 1 : 0;
})().catch((error) => { console.error('STOPPED', error.message); process.exit(1); });
