// Into VR and out again, in the app itself, over the cable: node quest/test/vr-gate.js [what] [options]
//
//   gate                    all of it: ten times in and out by the app's own player, and by the page's (WebXR)
//   native | page           one half of it
//   state                   what Cue says is going on now
//   open <address>          open a page in the tab in front        tab <address>   in a new tab
//   tap <x,y>               press at a share of the page, 0.5,0.5 being its middle
//   back | trigger          the B/Y button; a trigger beside the bar
//   press <name>            a button of the player's bar: Pause, "Forward 30 seconds", "Close the film", Room, Save ...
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

const args = process.argv.slice(2);
const option = (name, or) => { const i = args.indexOf(`--${name}`); if (i < 0) return or; const [, value] = args.splice(i, 2); return value; };
const flag = (name) => { const i = args.indexOf(`--${name}`); if (i >= 0) args.splice(i, 1); return i >= 0; };
const PACKAGE = option('package', 'com.nathanielschool.cue.quest.audit');
const FILM = option('film', 'https://raw.githubusercontent.com/jasonzacmusic/cue/claude/cue-quest-vr-library/quest/test/media/Cue_gate_180_LR.mp4');
const EMULATOR = flag('emulator');
const PORT = 8098;
const ADB = process.env.ADB || path.join(process.env.ANDROID_HOME || path.join(os.homedir(), 'Library/Android/sdk'), 'platform-tools/adb');
let serial = option('serial');
const [what = 'gate', ...words] = args;

const adb = (...rest) => execFileSync(ADB, [...(serial ? ['-s', serial] : []), ...rest], { encoding: 'utf8', timeout: 30000 }).replace(/\r/g, '');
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
  if (!said) throw new Error(`No answer from ${PACKAGE}. Is the audit copy open?\n${out.trim()}`);
  const state = JSON.parse(said[1]);
  if (state.wrong) throw new Error(state.wrong);
  return state;
}
async function until(say, test, ms = 15000) {
  const end = Date.now() + ms;
  let last;
  for (;;) {
    last = await test();
    if (last) return last;
    if (Date.now() > end) throw new Error(`${say}: not within ${ms / 1000} s. Cue: ${JSON.stringify(ask('state'))} Page: ${JSON.stringify(page)}`);
    await wait(250);
  }
}

// ---- The page, which says itself how it is
let page = null, tone = null;
const site = path.join(__dirname, 'gate-site');
const clip = path.join(__dirname, 'media/Cue_gate_180_LR.mp4');
const server = http.createServer((request, response) => {
  const url = new URL(request.url, 'http://x');
  if (url.pathname === '/state') {
    let body = '';
    request.on('data', (more) => { body += more; });
    request.on('end', () => { try { const state = JSON.parse(body); state.heard = Date.now(); if (state.who === 'tone') tone = state; else page = state; } catch { /* half a message */ } response.writeHead(204).end(); });
    return;
  }
  if (url.pathname === '/clip.mp4') {
    const all = fs.readFileSync(clip), range = /bytes=(\d+)-(\d*)/.exec(request.headers.range || '');
    const from = range ? Number(range[1]) : 0, to = range?.[2] ? Math.min(Number(range[2]), all.length - 1) : all.length - 1;
    response.writeHead(range ? 206 : 200, { 'content-type': 'video/mp4', 'accept-ranges': 'bytes', 'content-length': to - from + 1, ...(range ? { 'content-range': `bytes ${from}-${to}/${all.length}` } : {}) });
    response.end(all.subarray(from, to + 1));
    return;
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

async function openPage(query) {
  page = null;
  ask('open', `http://localhost:${PORT}/?${query}`);
  await until('the page opens', () => page && page.ready >= 2, 40000);
  await wait(800);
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

(async () => {
  find();
  if (what === 'sleep') return void adb('shell', 'input keyevent KEYCODE_SLEEP');
  if (what === 'wake') return void adb('shell', 'input keyevent KEYCODE_WAKEUP');
  if (!['gate', 'native', 'page'].includes(what)) { console.log(JSON.stringify(ask(what, words.join(' ')), null, 1)); return; }
  await new Promise((go) => { server.listen(PORT, '127.0.0.1', go); });
  adb('reverse', `tcp:${PORT}`, `tcp:${PORT}`);
  try {
    ask('state');
    if (what !== 'page') await native();
    if (what !== 'native') await streamed();
  } finally {
    adb('reverse', '--remove', `tcp:${PORT}`);
    server.close();
    server.closeAllConnections();
  }
  console.log(`\n${passed} passed, ${failures.length} failed${failures.length ? `:\n  ${failures.join('\n  ')}` : ''}`);
  process.exitCode = failures.length ? 1 : 0;
})().catch((error) => { console.error('STOPPED', error.message); process.exit(1); });
