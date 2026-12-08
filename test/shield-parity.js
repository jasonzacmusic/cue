// Every Cue blocks the same things: node test/shield-parity.js
//
// Runs one list of cases (test/fixtures/shield-cases.json) through desktop Cue's shield
// (src/main/shield.js: the Mac, Windows and Linux builds) and through the Quest build's extension
// (quest/shield/dist, built by `npm run build` there), and fails if either gets a case wrong or the
// two disagree. Offline: the lists are the bundled ones and the dangerous hosts are synthetic.
// Also proves the per-site switch and that a choice made in Vanish stays in Vanish.
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const { createShield } = require('../src/main/shield.js');

const F = require('./fixtures/shield-cases.json');
const results = [];
const check = (name, ok, detail) => { results.push(!!ok); console.log(`[shield-parity] ${ok ? 'PASS' : 'FAIL'} ${name}${detail !== undefined ? ` :: ${JSON.stringify(detail)}` : ''}`); };

async function desktop() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cue-shield-'));
  fs.writeFileSync(path.join(dir, 'danger-hosts.txt'), F.danger.map((d) => `${d.host}\t${d.kind}`).join('\n'));
  fs.writeFileSync(path.join(dir, 'shield.json'), JSON.stringify({ dangerAt: Date.now(), engineAt: Date.now() }));
  const shield = createShield({ dir, fetchImpl: () => Promise.reject(new Error('offline test')), log: () => {} });
  await shield.start({});
  const decide = (c) => (c.danger ? shield.verdict(c.url) : (shield.verdict(c.url) || shield.matches(c.url, c.page, c.type)) ? 'block' : 'allow');
  const allowed = () => { shield.setAllowed([F.allowSite.host]); const r = shield.matches(F.allowSite.url, F.allowSite.page, F.allowSite.type); shield.setAllowed([]); return r ? 'block' : 'allow'; };
  return { decide, allowed, shield };
}

async function quest() {
  const dist = path.join(__dirname, '../quest/shield/dist');
  if (!fs.existsSync(path.join(dist, 'background.js'))) throw new Error('Build the Quest shield first: cd quest/shield && npm ci && npm run build');
  let onBefore = null;
  let onMessage = null;
  const portListeners = [];
  const store = { dangerHosts: F.danger.map((d) => [d.host, d.kind]), dangerAt: Date.now() };
  const browser = {
    runtime: {
      getURL: (p) => `moz-extension://cue/${p}`,
      connectNative: () => ({ onMessage: { addListener: (fn) => portListeners.push(fn) } }),
      onMessage: { addListener(fn) { onMessage = fn; }, removeListener() {} },
    },
    webRequest: {
      onBeforeRequest: { addListener: (fn) => { onBefore = fn; }, removeListener() {} },
      onHeadersReceived: { addListener() {}, removeListener() {} },
    },
    webNavigation: { onCommitted: { addListener() {}, removeListener() {} } },
    storage: { local: { get: async () => store, set: async (o) => Object.assign(store, o) } },
    tabs: { insertCSS: async () => {}, executeScript: async () => {} },
  };
  const sandbox = {
    browser, console, URL, Uint8Array, TextDecoder, TextEncoder, Promise, Map, Set, setTimeout, clearTimeout,
    setInterval: () => 0,
    fetch: async (url) => {
      if (String(url).startsWith('moz-extension://cue/')) {
        const buf = fs.readFileSync(path.join(dist, String(url).slice('moz-extension://cue/'.length)));
        return {
          ok: true, status: 200,
          text: async () => buf.toString('utf8'),
          arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength),
        };
      }
      throw new Error('offline test');
    },
  };
  sandbox.globalThis = sandbox; sandbox.self = sandbox; sandbox.window = sandbox;
  vm.runInNewContext(fs.readFileSync(path.join(dist, 'background.js'), 'utf8'), sandbox);
  for (let i = 0; i < 200 && !onBefore; i++) await new Promise((r) => setTimeout(r, 25));
  if (!onBefore) throw new Error('the Quest shield never started blocking');
  await new Promise((r) => setTimeout(r, 50)); // let the dangerous-site list load
  const send = (m) => portListeners.forEach((fn) => fn(m));
  let n = 0;
  const run = (c, incognito = false) => onBefore({
    url: c.url, type: c.type, requestId: String(++n), tabId: 1, incognito,
    documentUrl: c.type === 'main_frame' ? undefined : c.page, originUrl: c.type === 'main_frame' ? undefined : c.page,
    frameAncestors: [],
  });
  const decide = (c, incognito) => {
    const r = run(c, incognito) || {};
    if (c.danger) { const m = /blocked\.html#(.*)$/.exec(r.redirectUrl || ''); return m ? JSON.parse(decodeURIComponent(m[1])).kind : null; }
    return r.cancel || r.redirectUrl ? 'block' : 'allow';
  };
  return { decide, send, pass: (url, senderUrl, incognito) => onMessage({ action: 'cueShieldPass', url }, { url: senderUrl, tab: { incognito } }) };
}

(async () => {
  const d = await desktop();
  const q = await quest();
  for (const c of F.cases) {
    const want = c.danger || (c.block ? 'block' : 'allow');
    const dv = d.decide(c);
    const qv = q.decide(c, false);
    const qp = q.decide(c, true);
    check(`desktop: ${c.name}`, dv === want, dv);
    check(`quest: ${c.name}`, qv === want, qv);
    check(`quest in Vanish: ${c.name}`, qp === want, qp);
  }
  const a = F.allowSite;
  check('desktop: switching the shield off for a site lets its ads through', d.allowed() === 'allow');
  q.send({ type: 'init', allow: [a.host] });
  check('quest: switching the shield off for a site lets its ads through', q.decide(a, false) === 'allow');
  check('quest: that normal-tab choice does not reach Vanish', q.decide(a, true) === 'block');
  q.send({ type: 'init', allow: [] });
  q.send({ type: 'allow', host: a.host, allowed: true, private: true });
  check('quest: a choice made in Vanish works in Vanish', q.decide(a, true) === 'allow');
  check('quest: a choice made in Vanish does not reach normal tabs', q.decide(a, false) === 'block');
  q.send({ type: 'vanishEnded' });
  check('quest: ending Vanish forgets its choices', q.decide(a, true) === 'block');

  // Trojan download disguises and cold-start baseline protection.
  check('desktop: double-extension Trojan download is caught', !!d.shield.downloadThreat('Statement_Dec.pdf.exe', ['https://cdn.example.com/a']));
  check('desktop: right-to-left override Trojan filename is caught', !!d.shield.downloadThreat('photo_\u202Egnp.apk', ['https://cdn.example.com/b']));
  check('desktop: redirect chain through a malware host is caught', !!d.shield.downloadThreat('setup.zip', ['https://short.example.com/1', 'https://cue-shield-test-malware.invalid/drop.zip']));
  check('desktop: ordinary PDF download is untouched', !d.shield.downloadThreat('Lesson-Notes.pdf', ['https://learning-portal.nathanielschool.com/Lesson-Notes.pdf']));

  // Vanish warning bypass isolation on Quest: forged sender refused, Vanish bypass never reaches normal tabs, wiped on vanishEnded.
  const malCase = { url: 'https://cue-shield-test-malware.invalid/download', page: 'https://cue-shield-test-malware.invalid/download', type: 'main_frame', danger: 'malware' };
  await q.pass(malCase.url, 'https://evil.example.com/', true);
  check('quest: forged cueShieldPass from a web page is refused', q.decide(malCase, true) === 'malware');
  await q.pass(malCase.url, 'moz-extension://cue/blocked.html#x', true);
  check('quest: clicking Open anyway in Vanish allows it in Vanish only', q.decide(malCase, true) === null && q.decide(malCase, false) === 'malware');
  q.send({ type: 'vanishEnded' });
  check('quest: ending Vanish forgets bypassed warnings too', q.decide(malCase, true) === 'malware');

  // Cold-start baseline check (no danger-hosts.txt on disk yet).
  const coldDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cue-shield-cold-'));
  const cold = createShield({ dir: coldDir, fetchImpl: () => Promise.reject(new Error('offline')), log: () => {} });
  await cold.start({});
  check('desktop: cold offline launch carries bundled baseline threats (>10,000 hosts)', cold.status().dangerous > 10000, cold.status().dangerous);

  // A malformed %-escape in the user part of a link must not throw out of a navigation handler.
  let threw = null;
  try { d.shield.verdict('https://a%E0%A4@example.com/'); } catch (e) { threw = e.name; }
  check('desktop: a malformed escaped link does not crash the shield', threw === null, threw);

  // A host a feed drops stops being blocked at the next refresh; the baseline steps aside once every feed has arrived.
  const DL = require('../src/main/shield.js').DANGER_LISTS;
  let round = 0;
  const feedFetch = async (u) => {
    const list = DL.find((l) => l.url === u);
    const body = list.id === 'phishing' ? (round === 0 ? '0.0.0.0 old-bad.invalid\n0.0.0.0 still-bad.invalid\n' : '0.0.0.0 still-bad.invalid\n') : `0.0.0.0 ${list.id}-r${round}.invalid\n`;
    return { ok: true, status: 200, headers: { get: () => `"${list.id}${round}"` }, text: async () => body };
  };
  const feedDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cue-shield-feed-'));
  const fed = createShield({ dir: feedDir, fetchImpl: feedFetch, log: () => {} });
  await fed.start({});
  await fed.refreshDanger();
  check('desktop: a listed host is blocked after a refresh', fed.verdict('https://old-bad.invalid/') === 'phishing');
  check('desktop: once every feed has arrived the bundled snapshot steps aside', fed.status().dangerous < 100, fed.status().dangerous);
  round = 1;
  await fed.refreshDanger();
  check('desktop: a host the list drops is no longer blocked', fed.verdict('https://old-bad.invalid/') === null);
  check('desktop: a host the list keeps is still blocked', fed.verdict('https://still-bad.invalid/') === 'phishing');
  const again = createShield({ dir: feedDir, fetchImpl: () => Promise.reject(new Error('offline')), log: () => {} });
  await again.start({});
  check('desktop: after a restart offline, the dropped host stays unblocked', again.verdict('https://old-bad.invalid/') === null && again.verdict('https://still-bad.invalid/') === 'phishing');

  // The same on the Quest, through the extension's own combineFeeds (generated into rules.js).
  const rules = fs.readFileSync(path.join(__dirname, '../quest/shield/src/rules.js'), 'utf8');
  check('quest: the extension carries the same feed logic as desktop', rules.includes(require('../src/main/shield.js').combineFeeds.toString()));

  const failed = results.filter((x) => !x).length;
  console.log(`[shield-parity] ${results.length - failed}/${results.length} passed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('[shield-parity] FAIL', e.stack || e.message); process.exit(1); });
