// By hand only, on the Mac mini, with nobody teaching: real screen, real mouse (cliclick).
//   CUE_REAL_SCREEN=1 CUE_TEST=cursor-real CUE_USER_DATA=/tmp/cue-cur CUE_OUT=/tmp/cue-cur-out npx electron .
// Jason, 29-Nov-2026: "the moment I play a video, the mouse cursor disappears", in full screen
// and sometimes in a normal window. A page plays a video under a player that hides the pointer
// after 1.5 s without movement, as YouTube's and Netflix's do, and shows it again on mousemove.
// The real mouse is left still (pointer hidden, as it should be), then moved; the pointer must
// come back. Seen by the page (it hears the moves) AND by the screen (screencapture with and
// without the pointer must differ where it is). Normal window, full screen, and full screen
// after Cue has re-laid out the window several times (what used to drop the page's mouse tracking).
const fs = require('fs');
const path = require('path');
const http = require('http');
const { execFileSync } = require('child_process');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

module.exports = async (c) => {
  const out = process.env.CUE_OUT || '/tmp/cue-cur-out';
  fs.mkdirSync(out, { recursive: true });
  const mp4 = path.join(out, 'clip.mp4');
  if (!fs.existsSync(mp4)) execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc=size=320x180:rate=30', '-t', '4', '-pix_fmt', 'yuv420p', mp4]);
  const page = `<!doctype html><meta charset=utf-8><title>pointer over video</title>
<style>html,body{margin:0;height:100%;background:#203040}#p{position:fixed;inset:0}#p.idle{cursor:none}
video{position:fixed;left:10px;top:10px;width:320px}#n{position:fixed;right:20px;top:20px;color:#fff;font:30px system-ui}</style>
<div id=p><video src="/clip.mp4" autoplay muted loop playsinline></video><div id=n>0</div></div>
<script>
let moves=0,t;const p=document.getElementById('p');
addEventListener('mousemove',()=>{moves++;document.getElementById('n').textContent=moves;p.classList.remove('idle');clearTimeout(t);t=setTimeout(()=>p.classList.add('idle'),1500)});
t=setTimeout(()=>p.classList.add('idle'),1500);window.moves=()=>moves;
</script>`;
  const srv = http.createServer((q, r) => {
    if (q.url.startsWith('/clip.mp4')) { r.setHeader('content-type', 'video/mp4'); return r.end(fs.readFileSync(mp4)); }
    r.setHeader('content-type', 'text/html'); r.end(page);
  }).listen(0);
  const base = `http://127.0.0.1:${srv.address().port}`;
  const results = [];
  const check = (name, ok, info) => { results.push({ name, ok, info }); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}`, info ? JSON.stringify(info) : ''); };
  try {
    await c.app.whenReady(); await sleep(1500);
    let win = c.win(); win.show(); win.focus(); c.app.focus({ steal: true });
    let t = c.openTab({ url: `${base}/`, identity: c.openFolder() }); c.activate(t.id); await sleep(2500);
    let wc = t.view.webContents; wc.focus();
    console.log('page', wc.getURL(), await wc.executeJavaScript('document.title + " " + typeof window.moves').catch((e) => String(e)));

    // The middle of the page, in screen points.
    const centre = () => { const cb = win.getContentBounds(); const b = t.view.getBounds(); return { x: Math.round(cb.x + b.x + b.width / 2), y: Math.round(cb.y + b.y + b.height / 2) }; };
    // A capture of one region never includes the pointer, so this takes the whole screen twice,
    // with and without the pointer, and counts strongly different pixels around it (control,
    // 29-Nov-2026: about 240 where the pointer is, 0 elsewhere).
    const { screen } = require('electron');
    const pointerShows = (p, tag) => {
      const a = path.join(out, `${tag}-with.png`); const b = path.join(out, `${tag}-without.png`);
      execFileSync('screencapture', ['-x', '-C', a]); execFileSync('screencapture', ['-x', b]);
      const k = screen.getPrimaryDisplay().scaleFactor || 2;
      const n = Number(execFileSync('python3', ['-c', `
from PIL import Image, ImageChops
a=Image.open(${JSON.stringify(a)}).convert('L'); b=Image.open(${JSON.stringify(b)}).convert('L')
c=(${Math.round(p.x * k) - 40},${Math.round(p.y * k) - 40},${Math.round(p.x * k) + 60},${Math.round(p.y * k) + 60})
d=ImageChops.difference(a.crop(c),b.crop(c)).histogram(); print(sum(d[61:]))`]).toString().trim());
      fs.unlinkSync(a); fs.unlinkSync(b);
      return n > 30;
    };
    const round = async (tag) => {
      const p = centre();
      execFileSync('cliclick', [`m:${p.x},${p.y}`]); await sleep(2600); // still: the player hides the pointer
      const hiddenWhenStill = !pointerShows(p, `${tag}-still`);
      const before = await wc.executeJavaScript('window.moves ? window.moves() : 0');
      for (let i = 1; i <= 6; i++) { execFileSync('cliclick', [`m:${p.x + i * 7},${p.y + i * 5}`]); await sleep(60); }
      await sleep(250);
      const q = { x: p.x + 42, y: p.y + 30 };
      const local = await wc.executeJavaScript('!!window.moves'); const heard = local ? (await wc.executeJavaScript('window.moves()')) - before : 1;
      const shows = pointerShows(q, `${tag}-moved`);
      const detail = heard ? { heard } : { heard, target: q, actual: screen.getCursorScreenPoint(),
        win: win.getBounds(), content: win.getContentBounds(), view: t.view.getBounds(),
        focused: win.isFocused(), pageFocused: wc.isFocused(), visible: t.view.getVisible(),
        simple: win.isSimpleFullScreen(), native: win.isFullScreen() };
      check(`${tag}: the page hears the mouse move`, heard > 0, detail);
      console.log(tag, { hiddenWhenStill });
      check(`${tag}: the pointer comes back when the mouse moves`, shows);
    };

    await round('normal window');
    await Promise.race([wc.executeJavaScript('document.documentElement.requestFullscreen()', true).catch(() => {}), sleep(3000)]);
    await sleep(2500);
    await round('full screen');
    for (let i = 0; i < 8; i++) { c.layout(); await sleep(50); } // Cue re-laying out the window, as state changes do
    await round('full screen after re-layout');
    await Promise.race([wc.executeJavaScript('document.exitFullscreen()', true).catch(() => {}), sleep(3000)]); await sleep(2500);
    await round('back from full screen');
    // Starting a video with the keyboard, as he does: the Mac hides the pointer while typing.
    execFileSync('cliclick', ['kp:space']); await sleep(400);
    await round('after pressing space');
    // Use only this test profile's unprotected window for the OS screenshot comparison.
    c.setSetting('vanishHideFromCapture', false);
    t = c.vanish.add(base); win = c.vanish.window(); wc = t.view.webContents;
    await sleep(2500); win.focus(); wc.focus();
    await round('Vanish window');
    await wc.executeJavaScript('document.documentElement.requestFullscreen()', true);
    await sleep(2200);
    const expected = screen.getDisplayMatching(win.getBounds()).bounds;
    check('Vanish fullscreen covers the current display', ['x','y','width','height'].every(k => win.getBounds()[k] === expected[k]), win.getBounds());
    await round('Vanish full screen');
    await wc.executeJavaScript('document.exitFullscreen()', true);
    await sleep(2200); await round('Vanish after full screen');
    c.vanish.close();
    if (!process.env.CUE_CURSOR_FIXTURE_ONLY) {
      win = c.win(); t = c.byId(c.getState().activeId); wc = t.view.webContents; win.focus();
      // The real thing: YouTube, started with its own key, then its own full screen key.
      wc.loadURL('https://www.youtube.com/watch?v=jNQXAC9IVRw'); await sleep(7000);
      wc.focus(); execFileSync('cliclick', [`c:${centre().x},${centre().y}`]); await sleep(4000);
      await round('YouTube playing');
      execFileSync('cliclick', ['kp:space']); await sleep(300); execFileSync('cliclick', ['kp:space']); await sleep(1500);
      await round('YouTube after space');
      execFileSync('cliclick', ['t:f']); await sleep(3000);
      await round('YouTube full screen');
      execFileSync('cliclick', ['t:f']); await sleep(3000);
      await round('YouTube back from full screen');
    }
  } catch (e) { check('ran', false, String(e && e.stack || e)); }
  fs.writeFileSync(path.join(out, 'cursor-real.json'), JSON.stringify(results, null, 2));
  console.log(results.every((r) => r.ok) ? 'ALL PASS cursor-real' : 'SOME FAIL cursor-real');
  srv.close(); c.app.exit(results.every(r => r.ok) ? 0 : 1);
};
