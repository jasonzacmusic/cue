// 0.8.0: the strip of passing tabs across the top, real logos, and tabs opened by AI.
// CUE_QUIET=1 CUE_TEST=top-strip CUE_USER_DATA=<new dir> CUE_OUT=<new dir> CUE_AGENT_PORT=<free port> npx electron .
const fs = require('fs');
const http = require('http');
const path = require('path');
const shoot = require('./shoot');
const OUT = process.env.CUE_OUT || '/tmp/cue-strip';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, ok, detail) => { results.push(!!ok); console.log(`[cue-strip] ${ok ? 'PASS' : 'FAIL'} ${name}${detail !== undefined && !ok ? ` :: ${JSON.stringify(detail).slice(0, 400)}` : ''}`); };
const until = async (fn, ms = 8000) => { const end = Date.now() + ms; while (Date.now() < end) { try { const v = await fn(); if (v) return v; } catch {} await sleep(80); } return null; };
const svg = (c) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><rect width="16" height="16" rx="4" fill="${c}"/><circle cx="8" cy="8" r="4" fill="#fff"/></svg>`;

module.exports = async (c) => {
  // Two sites. The first gives its logo only to a browser that carries its cookie, the way a site
  // behind a sign-in does; the second has no logo at all.
  const make = (kind, host) => new Promise((ok) => {
    const s = http.createServer((q, r) => {
      if (/icon|\.ico|\.png/.test(q.url)) {
        if (kind === 'signed' && /seat=1/.test(q.headers.cookie || '')) { r.setHeader('content-type', 'image/svg+xml'); r.end(svg('#D3232B')); return; }
        r.statusCode = kind === 'signed' ? 403 : 200; r.setHeader('content-type', 'text/html'); r.end('<html>nothing here</html>'); return;
      }
      r.setHeader('content-type', 'text/html');
      if (kind === 'signed') r.setHeader('set-cookie', 'seat=1; Path=/');
      r.end(`<!doctype html><title>${kind === 'signed' ? 'Chord charts' : 'Plain page'} ${q.url.slice(1)}</title>${kind === 'signed' ? '<link rel="icon" href="/icon.svg">' : ''}<body style="font:16px system-ui;padding:40px"><h1>${kind}</h1><a id="a" href="/linked" target="_blank">open</a></body>`);
    }).listen(0, '127.0.0.1', () => ok({ s, url: `http://${host}:${s.address().port}/` }));
  });
  const A = await make('signed', 'localhost'); const B = await make('plain', '127.0.0.1');
  try {
    await c.app.whenReady(); await sleep(1200);
    const ui = (code) => c.ui().webContents.executeJavaScript(code, true);
    const pic = (n) => shoot(c.win(), path.join(OUT, `${n}.png`)).catch((e) => console.log('no picture', e.message));
    const strip = () => ui(`[...document.querySelectorAll('#ts-row .ts')].map((n) => Number(n.dataset.id))`);
    const left = () => ui(`[...document.querySelectorAll('#groups .tab')].map((n) => Number(n.dataset.id))`);
    const folder = c.openFolder();

    check('smart layout is on by default', c.settings().simpleTabs && c.chromeTop() === 90);
    c.setSetting('tabLayout', 'strip'); await sleep(400);
    check('classic layout has the strip, and passing tabs last a day', c.settings().topTabs === true && c.settings().tempClear === 24 && c.settings().linksJustForNow === true);
    check('the page starts below the strip and the toolbar', c.chromeTop() === 90);
    check('the strip explains itself once', await ui(`!document.querySelector('#ts-hint').hidden && /keep it on the left/.test(document.querySelector('#ts-hint').textContent)`));
    await pic('1-first-look');
    await ui(`document.querySelector('#ts-hint button').click()`); await sleep(300);
    check('and stops once told', await ui(`document.querySelector('#ts-hint').hidden`) && c.settings().topTabsHint === true);

    // Command-T, the + up top and the + on the left
    c.command('new-tab', {}); await sleep(300);
    const nt = c.byId(c.getState().activeId);
    check('Command-T opens a passing tab in the strip', nt.temp && (await strip()).includes(nt.id) && !(await left()).includes(nt.id));
    await ui(`document.querySelector('#newtab').click()`); await sleep(300);
    const kept = c.byId(c.getState().activeId);
    check('the + on the left opens a tab to keep', kept.id !== nt.id && !kept.temp && (await left()).includes(kept.id));

    // a link followed from a kept page
    const site = c.openTab({ url: `${A.url}home`, identity: folder });
    await until(() => /Chord charts/.test(site.title)); await sleep(300);
    await site.view.webContents.executeJavaScript(`document.getElementById('a').click()`, true);
    const linked = await until(() => c.tabs.find((t) => /linked$/.test(t.url)));
    check('a link opened from a kept page goes up top', linked && linked.temp && !site.temp);
    check('an agent\'s own tabs never go in the strip', !c.openTab({ url: `${B.url}agent0`, identity: folder, agent: true, background: true }).temp);

    // logos
    await until(() => site.iconKey);
    const src = () => ui(`document.querySelector('#groups .tab[data-id="${site.id}"] .fav img')?.src || ''`);
    check('a logo only the signed-in page can have is drawn', await until(async () => /^data:image\/svg/.test(await src())), await src());
    const plain = c.openTab({ url: `${B.url}one`, identity: folder, temp: true });
    await until(() => /Plain page/.test(plain.title)); await sleep(900);
    check('a site with no logo gets the first two initials', await until(() => ui(`document.querySelector('.ts[data-id="${plain.id}"] .ltr')?.textContent === 'PP'`)));
    c.command('navigate', { text: `${A.url}moved` }); await until(() => /moved/.test(plain.url) && plain.iconKey);
    check('going to another site changes the logo', await until(() => ui(`!!document.querySelector('.ts[data-id="${plain.id}"] .fav img')`)));
    c.command('navigate', { text: `${B.url}back` }); await until(() => /Plain page back/.test(plain.title)); await sleep(600);
    check('and the old logo does not stay behind', await until(() => ui(`!document.querySelector('.ts[data-id="${plain.id}"] .fav img:not([hidden])') && !!document.querySelector('.ts[data-id="${plain.id}"] .ltr')`)));
    const dir = path.join(c.app.getPath('userData'), 'files'); fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'Report on fees.html'), '<!doctype html><title>Report on fees</title><h1>Fees</h1>');
    const doc = c.openTab({ url: require('url').pathToFileURL(path.join(dir, 'Report on fees.html')).href, identity: folder });
    check('a page on this computer is drawn as a sheet of paper', await until(() => ui(`!!document.querySelector('.tab[data-id="${doc.id}"] .doc')`)));

    // keep, drag, close
    await ui(`document.querySelector('.ts[data-id="${linked.id}"] .ts-keep').click()`); await sleep(300);
    check('one press keeps a tab: it moves to the left', !linked.temp && (await left()).includes(linked.id) && !(await strip()).includes(linked.id));
    const drag = (from, to, right) => ui(`(() => { const d = new DataTransfer(); const f = document.querySelector(${JSON.stringify(from)}); const t = document.querySelector(${JSON.stringify(to)}); const r = t.getBoundingClientRect(); const at = { bubbles: true, cancelable: true, dataTransfer: d, clientX: ${right ? 'r.right - 3' : 'r.left + 3'}, clientY: r.top + 4 }; f.dispatchEvent(new DragEvent('dragstart', at)); t.dispatchEvent(new DragEvent('dragover', at)); t.dispatchEvent(new DragEvent('drop', at)); f.dispatchEvent(new DragEvent('dragend', at)); })()`);
    await drag(`#groups .tab[data-id="${linked.id}"]`, `.ts[data-id="${plain.id}"]`); await sleep(400);
    let row = await strip();
    check('dragging it onto the strip makes it passing again, where it was dropped', linked.temp && row.indexOf(linked.id) === row.indexOf(plain.id) - 1, row);
    await drag(`.ts[data-id="${linked.id}"]`, `.ts[data-id="${plain.id}"]`, true); await sleep(400);
    row = await strip();
    check('and along the strip', row.indexOf(linked.id) === row.indexOf(plain.id) + 1, row);
    await drag(`.ts[data-id="${linked.id}"]`, '#groups'); await sleep(400);
    check('dropping it on the list keeps it', !linked.temp && (await left()).includes(linked.id));
    for (const n of ['two', 'three', 'four']) { const x = c.openTab({ url: `${B.url}${n}`, identity: folder, temp: true }); await until(() => /Plain page/.test(x.title)); }
    row = await strip();
    const mid = row[row.length - 2]; const after = row[row.length - 1];
    c.activate(mid); await sleep(200); c.closeTab(mid); await sleep(200);
    check('closing a tab lands on the one beside it', c.getState().activeId === after);
    check('the tab order is the left list, then the strip', (() => { const o = c.sidebarOrder().filter((t) => t.identity === folder && !t.pinned).map((t) => !!t.temp); return o.indexOf(true) > o.lastIndexOf(false); })());
    c.activate(site.id); await sleep(300);
    await pic('2-strip-and-list');

    // sites there is only one of
    c.setSetting('alwaysPinned', ['localhost']);
    const only = c.openTab({ url: `${A.url}only`, identity: folder, temp: true });
    check('a site there is one of never becomes a passing tab', !only.temp && only.pinned);
    c.setSetting('alwaysPinned', []); c.closeTab(only.id);

    // the clock
    const hour = 3600000; const now = Date.now();
    c.activate(site.id);
    for (const t of c.tabs) if (t.temp) { t.tempAt = now - 40 * hour; t.lastActive = now - 30 * hour; }
    const used = c.tabs.find((t) => t.temp); used.lastActive = now - 3 * hour;
    const typed = c.tabs.filter((t) => t.temp)[1]; typed.dirty = true;
    const keptBefore = c.tabs.filter((t) => !t.temp).length;
    c.sweepTemp(now); await sleep(300);
    check('a day unused clears it; used today or half-typed stays', c.tabs.filter((t) => t.temp).length === 2 && c.tabs.includes(used) && c.tabs.includes(typed), c.tabs.filter((t) => t.temp).map((t) => t.url));
    check('and kept tabs are never touched', c.tabs.filter((t) => !t.temp).length === keptBefore);
    c.persist();
    check('passing tabs are written down, so a restart brings them back', c.store.data.tabs.filter((t) => t.temp).length === 2);

    // tabs opened by AI
    for (let i = 1; i < 6; i++) c.openTab({ url: `${B.url}agent${i}`, identity: folder, agent: true, background: true, own: true });
    await sleep(500);
    const sec = () => ui(`(() => { const s = document.querySelector('.aisec'); return s ? { n: s.querySelector('.n').textContent, rows: s.querySelectorAll('.tab').length } : null; })()`);
    check('tabs opened by AI fold into one line', JSON.stringify(await sec()) === JSON.stringify({ n: '6', rows: 0 }), await sec());
    check('and are not mixed in with yours', (await ui(`[...document.querySelectorAll('#groups .group:not(.aisec) .tab')].map((n) => Number(n.dataset.id))`)).every((id) => !c.byId(id).agent));
    await pic('3-ai-folded');
    await ui(`document.querySelector('.aisec .ghead').click()`); await sleep(400);
    check('one click shows them', (await sec()).rows === 6);
    const mine = c.tabs.find((t) => t.agent); c.command('ai-tab-keep', { id: mine.id }); await sleep(300);
    check('keeping one makes it yours, and agents may still use it', !mine.agent && mine.aiAllowed && (await sec()).n === '5');
    const old = c.tabs.filter((t) => t.agent).slice(0, 2); for (const t of old) { t.lastActive = now - 4 * 24 * hour; t.aiAt = 0; }
    c.putAwayAiTabs({ now });
    check('one nobody used for three days goes to Library, Archived', old.every((t) => !c.tabs.includes(t)) && c.store.data.archived.filter((a) => /agent/.test(a.url)).length === 2);
    await ui(`document.querySelector('.aisec .aiclear').click()`); await sleep(400);
    check('Put away clears the rest', !(await sec()) && c.store.data.archived.filter((a) => /agent/.test(a.url)).length === 5);

    // off again
    c.setSetting('topTabs', false); await sleep(400);
    check('switched off, everything is back on the left', c.chromeTop() === 52 && await ui(`document.querySelector('#tabstrip').hidden && !!document.querySelector('.tempsec')`));
    await pic('4-strip-off');
    c.setSetting('topTabs', true); c.command('side-hide'); await sleep(500);
    await pic('5-sidebar-hidden'); c.command('side-hide'); await sleep(200);
    for (let i = 0; i < 18; i++) c.openTab({ url: `${i % 2 ? A.url : B.url}many${i}`, identity: folder, temp: true, background: true });
    await sleep(2500);
    const fit = await ui(`(() => { const a = document.querySelector('#ts-add').getBoundingClientRect(); return { add: a.right, w: innerWidth }; })()`);
    check('twenty tabs still leave the + on screen', fit.add <= fit.w, fit);
    await pic('6-many');
    c.icons().flush();
    const saved = JSON.parse(fs.readFileSync(path.join(c.app.getPath('userData'), 'site-icons.json'), 'utf8'));
    check('logos are kept per folder', Object.keys(saved).length > 0 && Object.keys(saved).every((k) => k.startsWith(`${folder}|`)));
  } catch (e) { check('the run finished', false, e.stack); }
  A.s.close(); B.s.close();
  console.log(`[cue-strip] ${results.filter(Boolean).length} of ${results.length} passed`);
  c.app.exit(results.every(Boolean) ? 0 : 1);
};
