// Vanish search test: CUE_TEST=vanish-wall CUE_USER_DATA=<tmp> CUE_OUT=<dir> electron .
//
// A Vanish window starts with no cookies at all, every time. Google treats a brand-new visitor
// with suspicion, more so behind a VPN, and answers a search with "Sign in to continue - verify
// you're a human". This proves a search typed in Vanish reaches real results.
//
// Needs the internet. Run it with and without the VPN.
const fs = require('fs');
const path = require('path');
const { session, WebContentsView, BrowserWindow } = require('electron');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, ok, detail) => { results.push({ name, ok: !!ok, detail }); console.log(`[cue-vanish-wall] ${ok ? 'PASS' : 'FAIL'} ${name}${detail !== undefined ? ` :: ${JSON.stringify(detail)}` : ''}`); };
const until = async (fn, ms = 30000) => { const end = Date.now() + ms; while (Date.now() < end) { try { const v = await fn(); if (v) return v; } catch {} await sleep(250); } return null; };
const WALL = /sign in to continue|verify you.?re a human|unusual traffic|not a robot|enablejs|turn on javascript/i;

async function verdict(wc) {
  await until(() => wc.executeJavaScript('document.readyState === "complete" && document.body && document.body.innerText.length > 50'), 20000);
  await sleep(2500);
  // If Google walled it, Vanish moves the search on; wait for that page too.
  await until(() => !wc.isLoading(), 15000); await sleep(1500);
  const text = await wc.executeJavaScript('document.body ? document.body.innerText : ""').catch(() => '');
  const url = wc.getURL();
  const results = await wc.executeJavaScript('document.querySelectorAll("#search a h3, #rso a h3, .result h2, .w-gl__result, .result a h2").length').catch(() => 0);
  return { url: url.slice(0, 120), where: /startpage\.com/.test(url) ? 'startpage' : /google\./.test(url) ? 'google' : 'other', wall: WALL.test(text) || /\/sorry\//.test(url), results, text: text.replace(/\s+/g, ' ').slice(0, 160) };
}

module.exports = async ({ app, vanish, sessionFor }) => {
  const out = process.env.CUE_OUT || path.join(app.getPath('userData'), 'out');
  fs.mkdirSync(out, { recursive: true });
  const query = process.env.CUE_QUERY || 'piano chord progressions in g major';
  const q = encodeURIComponent(query).replace(/%20/g, '+');
  try {
    // 1. The way he does it: a Vanish tab, a search typed in the bar.
    vanish.add();
    const t = vanish.tabs[vanish.tabs.length - 1];
    await sleep(800);
    vanish.command('navigate', { text: query });
    const v1 = await verdict(t.view.webContents);
    await t.view.webContents.capturePage().then((img) => fs.writeFileSync(path.join(out, 'vanish-search.png'), img.toPNG())).catch(() => {});
    check('a search typed in Vanish reaches results, not Google’s wall', !v1.wall && v1.results > 0 && /chord/i.test(decodeURIComponent(v1.url)), v1);

    // 2. A second search in the same window, as he would carry on.
    vanish.command('navigate', { text: 'circle of fifths explained' });
    const v2 = await verdict(t.view.webContents);
    check('a second Vanish search also reaches results for his words', !v2.wall && v2.results > 0 && /fifths/i.test(decodeURIComponent(v2.url)), v2);

    // 3. When Google does put its wall up (it decides by the network, so this forces it): the same
    // search carries on to Startpage and shows results. Control: the wall page really is the wall.
    vanish.command('navigate', { text: 'https://www.google.com/sorry/index?continue=https://www.google.com/search%3Fq%3Dmajor%2Bscales%2Bon%2Bpiano&q=EhAqAm6gTICKETNOTHISWORDS' });
    const v3 = await verdict(t.view.webContents);
    await t.view.webContents.capturePage().then((img) => fs.writeFileSync(path.join(out, 'vanish-wall-moved.png'), img.toPNG())).catch(() => {});
    check('Google’s wall sends the search on to Startpage, with results', v3.where === 'startpage' && !v3.wall && v3.results > 0 && /major/i.test(decodeURIComponent(v3.url)), v3);

    // 4. Control: a plain Electron session with none of Cue's dressing, to tell Cue from the network.
    if (process.env.CUE_CONTROL) {
      const w = new BrowserWindow({ show: false, webPreferences: { session: session.fromPartition('plain-control') } });
      await w.loadURL(`https://www.google.com/search?q=${q}`).catch(() => {});
      const v3 = await verdict(w.webContents);
      console.log('[cue-vanish-wall] control (plain Electron):', JSON.stringify(v3));
      w.destroy();
    }
  } catch (e) {
    check('test ran without crashing', false, String(e && e.stack || e));
  }
  fs.writeFileSync(path.join(out, 'vanish-search.json'), JSON.stringify(results, null, 2));
  const failed = results.filter((r) => !r.ok).length;
  console.log(`[cue-vanish-wall] ${results.length - failed}/${results.length} passed`);
  app.exit(failed ? 1 : 0);
};
