// What Cue Shield keeps of the sites switched off, and of dangerous sites opened anyway: node --test quest/test/shield-sites.test.js
// The built shield (quest/shield/dist) runs here with a stand-in for the browser.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const dist = process.env.CUE_SHIELD_DIST || path.join(__dirname, '../shield/dist');
const later = () => new Promise((go) => { setTimeout(go, 20); });

async function shield() {
  const heard = [], cues = [], removed = [], asks = [], messages = [];
  const event = (list) => ({ addListener: (one) => list.push(one), removeListener() {}, hasListener: () => false });
  const port = { onMessage: event(cues), onDisconnect: event([]), postMessage: (message) => heard.push(message) };
  const browser = {
    runtime: { id: 'shield', connectNative: () => port, getURL: (file) => `moz-extension://shield/${file}`, onMessage: event(messages) },
    storage: { local: { get: async () => ({ dangerAt: Date.now(), dangerFeeds: { a: ['x.example'] } }), set: async () => {}, remove: async () => {} } },
    tabs: { onRemoved: event(removed), sendMessage: async () => {}, insertCSS: async () => {} },
    webNavigation: { onCommitted: event([]) },
    webRequest: { onBeforeRequest: event(asks), onHeadersReceived: event([]), filterResponseData: () => ({}) },
  };
  const fetch = async (address) => {
    const file = fs.readFileSync(path.join(dist, String(address).split('/').pop()));
    return { ok: true, status: 200, text: async () => file.toString(), arrayBuffer: async () => file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) };
  };
  const world = { browser, fetch, URL, TextEncoder, TextDecoder, setTimeout, clearTimeout, setInterval: () => 0, console, queueMicrotask, performance, crypto };
  world.globalThis = world; world.self = world;
  vm.runInNewContext(fs.readFileSync(path.join(dist, 'background.js'), 'utf8').replace(/^export .*$/m, ''), world);
  for (let i = 0; i < 100 && !asks.length; i++) await later();
  const about = (tab, incognito, url, type, top) => ({ requestId: '1', tabId: tab, frameId: 0, parentFrameId: -1, incognito, url, type, method: 'GET', documentUrl: top, originUrl: top, frameAncestors: [] });
  return {
    heard,
    cue: (message) => cues.forEach((one) => one(message)),
    close: (tab) => removed.forEach((one) => one(tab, {})),
    ad(tab, incognito, site) {
      asks[0](about(tab, incognito, `https://${site}/`, 'main_frame'));
      return !!asks[0](about(tab, incognito, 'https://securepubads.g.doubleclick.net/tag/js/gpt.js', 'script', `https://${site}/`))?.cancel;
    },
    warns: (tab, incognito) => !!asks[0](about(tab, incognito, 'https://files.example/invoice.pdf.exe', 'main_frame'))?.redirectUrl,
    pass: (tab, incognito) => messages[0]({ action: 'cueShieldPass', url: 'https://files.example/invoice.pdf.exe' },
      { id: 'shield', url: 'moz-extension://shield/blocked.html#x', tab: { id: tab, incognito }, frameId: 0 }, () => {}),
  };
}

test('one list for normal tabs, one for Vanish', async () => {
  const s = await shield();
  s.cue({ type: 'init', allow: ['news.example'], vanish: ['quiet.example'], round: 0 });
  assert.strictEqual(s.ad(1, false, 'news.example'), false);
  assert.strictEqual(s.ad(1, false, 'quiet.example'), true);
  assert.strictEqual(s.ad(2, true, 'news.example'), true);
  assert.strictEqual(s.ad(2, true, 'quiet.example'), false);
  s.cue({ type: 'init', allow: [], vanish: [], round: 0 });
  assert.strictEqual(s.ad(1, false, 'news.example'), true);
  assert.strictEqual(s.ad(2, true, 'quiet.example'), true);
});

test('a dangerous site opened anyway: remembered in this Vanish, forgotten when Cue says it ended', async () => {
  const s = await shield();
  s.cue({ type: 'init', allow: [], vanish: [], round: 0 });
  assert.strictEqual(s.warns(5, true), true);
  await s.pass(5, true);
  assert.strictEqual(s.warns(5, true), false);
  assert.strictEqual(s.warns(1, false), true, 'a normal tab still warns');
  s.cue({ type: 'init', allow: [], vanish: ['quiet.example'], round: 0 });
  assert.strictEqual(s.warns(5, true), false, 'a change to the list is not the end of Vanish');
  s.cue({ type: 'init', allow: [], vanish: [], round: 1 });
  assert.strictEqual(s.warns(5, true), true);
});

test('Cue cannot be heard: Vanish is still forgotten when its last tab closes', async () => {
  const s = await shield();
  s.cue({ type: 'init', allow: ['news.example'], vanish: ['quiet.example'], round: 0 });
  assert.strictEqual(s.ad(5, true, 'quiet.example'), false);
  assert.strictEqual(s.warns(6, true), true);
  await s.pass(6, true);
  s.close(5);
  assert.strictEqual(s.warns(6, true), false, 'one tab is still open in it');
  s.close(1);
  assert.strictEqual(s.warns(6, true), false, 'a normal tab closing means nothing');
  s.close(6);
  assert.strictEqual(s.heard.some((one) => one.type === 'sites'), true, 'and Cue is asked, in case Vanish goes on');
  assert.strictEqual(s.warns(7, true), true);
  assert.strictEqual(s.ad(7, true, 'quiet.example'), true);
  assert.strictEqual(s.ad(1, false, 'news.example'), false, 'the choices in normal tabs stay');
});
