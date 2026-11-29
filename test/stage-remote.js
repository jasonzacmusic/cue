// The tab on air, live and clickable in Cue's own window (src/main/stage-remote.js).
// Before 29-Nov-2026 Cue's window showed only the words "On air" for it, so Jason
// could not see or work the app his class was looking at.
// Run: CUE_QUIET=1 CUE_TEST=stage-remote CUE_USER_DATA=/tmp/cue-sr CUE_OUT=/tmp/cue-sr-out npx electron .
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const until = async (fn, ms = 8000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await fn()) return true; await sleep(150); } return false; };

const PAGE = `<title>Stage remote check</title><style>html,body{margin:0;height:100%}
#b{position:fixed;left:0;top:0;width:100%;height:50%;font-size:40px;background:#284}
#i{position:fixed;left:0;top:50%;width:100%;height:50%;font-size:40px;box-sizing:border-box}</style>
<button id="b" onclick="this.textContent=String(Number(this.textContent)+1)">0</button><input id="i">`;

module.exports = async (c) => {
  const out = process.env.CUE_OUT; if (out) fs.mkdirSync(out, { recursive: true });
  try {
    require('./world').asOwner(c);
    const live = c.openTab({ url: 'data:text/html,' + encodeURIComponent(PAGE) });
    const desk = c.openTab({ url: 'data:text/html,<title>desk</title>desk' });
    await sleep(800);
    const queue = c.agentApi.livequeue;
    c.command('cue-add', { id: live.id });
    queue('enter');
    assert.equal(c.getState().programId, live.id);
    assert.equal(live.host, 'stage');
    const page = live.view.webContents;
    const ui = c.ui().webContents;

    // Choosing the on-air tab shows it live, not the words "On air".
    c.activate(live.id); c.sendState();
    assert(await until(() => ui.executeJavaScript(`!document.querySelector('#stageremote').hidden && document.querySelector('#placeholder').hidden`)), 'the live picture box shows');
    assert(await until(() => ui.executeJavaScript(`(document.querySelector('#sr-img').getAttribute('src')||'').startsWith('data:image/jpeg')`)), 'a live picture arrives');
    console.log('PASS the on-air tab shows live in Cue\'s window');

    // A click on the picture presses the real button in the Stage.
    const at = (fx, fy, type, extra = '') => ui.executeJavaScript(`(() => {
      const img = document.querySelector('#sr-img'); const r = img.getBoundingClientRect();
      const nw = img.naturalWidth, nh = img.naturalHeight; const s = Math.min(r.width / nw, r.height / nh);
      const x = r.left + (r.width - nw * s) / 2 + nw * s * ${fx}; const y = r.top + (r.height - nh * s) / 2 + nh * s * ${fy};
      img.dispatchEvent(new PointerEvent('${type}', { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0, buttons: ${type === 'pointerup' ? 0 : 1}, pointerId: 1, detail: 1 ${extra} }));
    })()`);
    const click = async (fx, fy) => { await at(fx, fy, 'pointerdown'); await sleep(60); await at(fx, fy, 'pointerup'); await sleep(250); };
    await click(0.5, 0.25);
    assert(await until(async () => (await page.executeJavaScript(`document.querySelector('#b').textContent`)) === '1', 3000), 'button pressed once');
    await click(0.5, 0.25);
    assert(await until(async () => (await page.executeJavaScript(`document.querySelector('#b').textContent`)) === '2', 3000), 'button pressed twice');
    console.log('PASS clicks reach the page on the Stage');

    // Click into the box, type, then paste: the words land in the page.
    await click(0.5, 0.75);
    assert(await until(() => page.executeJavaScript(`document.activeElement && document.activeElement.id === 'i'`), 3000), 'the box took the caret');
    for (const k of ['h', 'i']) {
      await ui.executeJavaScript(`(() => { const t = document.querySelector('#sr-keys'); t.dispatchEvent(new KeyboardEvent('keydown', { key: '${k}', code: 'Key${k.toUpperCase()}', bubbles: true, cancelable: true })); t.dispatchEvent(new KeyboardEvent('keyup', { key: '${k}', code: 'Key${k.toUpperCase()}', bubbles: true, cancelable: true })); })()`);
      await sleep(80);
    }
    await ui.executeJavaScript(`(() => { const t = document.querySelector('#sr-keys'); t.value = ' there'; t.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    assert(await until(async () => (await page.executeJavaScript(`document.querySelector('#i').value`)) === 'hi there', 3000), 'typed and dictated words reach the page');
    console.log('PASS typing and dictation reach the page on the Stage');

    // The page never left the Stage: the class kept seeing it the whole time.
    assert.equal(live.host, 'stage'); assert.equal(c.getState().programId, live.id);
    await sleep(400);
    if (out) {
      const img = await ui.capturePage();
      fs.writeFileSync(path.join(out, 'stage-remote.png'), img.toPNG());
    }
    console.log('PASS the page stayed in the Stage throughout');

    // Another tab: the live picture goes away and the pictures stop.
    c.activate(desk.id); c.sendState();
    assert(await until(() => ui.executeJavaScript(`document.querySelector('#stageremote').hidden`)), 'live picture box hides for an ordinary tab');
    const before = await ui.executeJavaScript(`document.querySelector('#sr-img').getAttribute('src')`);
    assert.equal(before, null);
    console.log('PASS choosing another tab hides the live picture');

    c.setLive(false);
    console.log('ALL PASS stage-remote');
    c.app.exit(0);
  } catch (e) { console.error('FAIL', e.stack); c.app.exit(1); }
};
