// Private Google navigation, bundled filters and video controls, without contacting test sites.
const assert = require('node:assert/strict');
const { setTimeout: delay } = require('node:timers/promises');

async function until(check) {
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    if (await check()) return;
    await delay(50);
  }
  throw new Error('Timed out waiting for ' + check);
}

module.exports = async c => {
  let exitCode = 0;
  try {
    const shield = c.shield();
    assert(shield.ready(), 'Shield is active before the first tab');
    const page = '<style>#player{cursor:none!important} #overlay{position:absolute;inset:0}</style>' +
      '<div id="player"><video muted></video><div id="overlay"></div></div><div id="ad_banner">Advert</div>' +
      '<script>const canvas=document.createElement("canvas"); const video=document.querySelector("video");' +
      'video.srcObject=canvas.captureStream(1); video.play(); canvas.getContext("2d").fillRect(0,0,12,12);</script>';
    for (const who of [c.openFolder(), 'vanish']) {
      const ses = c.sessionFor(who);
      const urls = [];
      ses.protocol.handle('https', request => {
        urls.push(request.url);
        const body = request.url.includes('/sorry/') ? 'Verify you are a human' : page;
        return new Response(body, { headers: { 'Content-Type': 'text/html' } });
      });
      const t = who === 'vanish' ? c.vanish.add() : c.openTab({ identity: who, url: 'https://player.example/watch' });
      const wc = t.view.webContents;
      if (who === 'vanish') {
        c.vanish.command('navigate', { text: 'music & scales' });
        await until(() => urls.includes('https://www.google.com/search?q=music%20%26%20scales') && !wc.isLoading());
        const challenge = 'https://www.google.com/sorry/index?continue=https%3A%2F%2Fwww.google.com%2Fsearch%3Fq%3Dmusic';
        await wc.loadURL(challenge);
        await delay(350);
        assert.equal(wc.getURL(), challenge);
        assert(!urls.some(url => new URL(url).hostname.endsWith('startpage.com')));
        assert.equal(ses.getStoragePath(), null);
        await wc.loadURL('https://player.example/watch');
      }
      await until(() => wc.getURL().endsWith('/watch') && !wc.isLoading());
      await until(() => wc.executeJavaScript('document.querySelector("video")?.readyState >= 1'));
      // A real Chromium request must be stopped before our protocol handler sees it.
      const result = await wc.executeJavaScript('fetch("https://securepubads.g.doubleclick.net/tag/js/gpt.js").then(()=>true,()=>false)');
      assert.equal(result, false);
      assert(!urls.some(url => url.includes('doubleclick.net')));
      await until(() => wc.executeJavaScript('getComputedStyle(document.getElementById("ad_banner")).display === "none"'));
      wc.sendInputEvent({ type: 'mouseMove', x: 20, y: 25 });
      wc.sendInputEvent({ type: 'mouseMove', x: 25, y: 30 });
      await until(() => wc.executeJavaScript('getComputedStyle(document.getElementById("overlay")).cursor !== "none"'));
      await wc.executeJavaScript(`new Promise(resolve => {
        const frame = document.createElement('iframe');
        frame.src = 'https://embedded.example/watch';
        frame.style.cssText = 'position:fixed;top:0;left:0;width:300px;height:180px;z-index:3;border:0';
        frame.onload = () => resolve(true);
        document.body.append(frame);
      })`);
      const embedded = wc.mainFrame.frames.find(frame => frame.url === 'https://embedded.example/watch');
      assert(embedded);
      await until(() => embedded.executeJavaScript('document.querySelector("video")?.readyState >= 1'));
      // sendInputEvent is addressed to the parent WebContents. Exercise the child
      // listener in its own cross-origin renderer, where the real player receives input.
      await embedded.executeJavaScript('document.getElementById("overlay").dispatchEvent(new PointerEvent("pointermove",{bubbles:true,pointerType:"mouse"}))');
      await until(() => embedded.executeJavaScript('getComputedStyle(document.getElementById("overlay")).cursor !== "none"'));
      console.log('PASS bundled request blocking, cosmetic removal and windowed and embedded video cursors in ' + who);
    }
    console.log('PASS private Google queries and provider verification stay on Google');
  } catch (error) {
    console.error(error); exitCode = 1;
  } finally {
    c.vanish.close(); c.app.exit(exitCode);
  }
};
