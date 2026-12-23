// The pictures of Cue on the Labs page, made from the real app with sample pages. Nobody's accounts.
// CUE_QUIET=1 CUE_TEST=labs-pictures CUE_USER_DATA=<new dir> CUE_OUT=<new dir> CUE_AGENT_PORT=<free port> npx electron .
const path = require('path');
const { asStranger } = require('./world');
const shoot = require('./shoot');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 8000) => { const end = Date.now() + ms; while (Date.now() < end) { try { const v = await fn(); if (v) return v; } catch {} await sleep(60); } throw new Error(`waited too long for ${fn}`); };
const OUT = process.env.CUE_OUT || '/tmp/cue-labs';

function pdf(lines) {
  const text = `0.11 0.19 0.18 rg 0 700 595 142 re f BT 1 0.93 0.76 rg /F1 30 Tf 48 756 Td (${lines[0]}) Tj ET BT 0.1 0.1 0.1 rg /F2 13 Tf 48 660 Td 22 TL ${lines.slice(1).map((l) => `(${l}) Tj T*`).join(' ')} ET 0.94 0.33 0.2 rg 48 420 499 3 re f`;
  const objs = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> >>',
    `<< /Length ${text.length} >>\nstream\n${text}\nendstream`, '<< /Type /Font /Subtype /Type1 /BaseFont /Times-Bold >>', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
  let out = '%PDF-1.4\n'; const at = []; objs.forEach((o, i) => { at.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; }); const x = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${at.map((n) => `${String(n).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF`;
  return Buffer.from(out, 'latin1');
}
const icon = (bg, shape) => `<link rel="icon" href="data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="8" fill="${bg}"/>${shape}</svg>`)}">`;
const dot = '<circle cx="16" cy="16" r="7" fill="#fff"/>'; const bars = '<path d="M9 22V14M16 22V9M23 22v-6" stroke="#fff" stroke-width="3.4" stroke-linecap="round"/>'; const leaf = '<path d="M9 23C9 13 14 9 23 9c0 9-4 14-14 14z" fill="#fff"/>'; const sq = '<rect x="9" y="9" width="14" height="14" rx="2" fill="#fff"/>';
const base = 'margin:0;font:18px/1.5 -apple-system,system-ui,sans-serif;';
const SITES = {
  'printfair.example': (p) => `<title>Print Fair poster</title>${icon('#EF5433', dot)}<body style="${base}background:#1C312D;color:#FFEBC2;padding:64px 56px"><p style="letter-spacing:.14em;font-weight:600;font-size:14px">PRINT FAIR / 2027</p><h1 style="font:500 84px/0.98 Georgia,serif;letter-spacing:-.04em;margin:44px 0 28px">Small<br>editions</h1><p style="font-size:21px">Two days of books, prints and paper.</p><div style="display:flex;margin:52px 0">${Array.from({ length: 9 }, (_, i) => `<i style="width:92px;height:128px;margin-right:-44px;border-radius:50%;background:${i % 2 ? '#FF9B38' : '#EF5433'};transform:rotate(${i * 7}deg)"></i>`).join('')}</div><p style="font:28px Georgia,serif;margin:0">12 + 13 June</p></body>`,
  'mail.example': () => `<title>Inbox</title>${icon('#3B6FE0', sq)}<body style="${base}">Inbox</body>`,
  'calendar.example': () => `<title>Studio calendar</title>${icon('#2E9E6B', bars)}<body style="${base}">Calendar</body>`,
  'notes.example': () => `<title>Project notes</title>${icon('#D99A2B', leaf)}<body style="${base}">Notes</body>`,
  'paper.example': () => `<title>Paper samples</title>${icon('#7A5BD0', sq)}<body style="${base}">Paper</body>`,
  'venue.example': () => `<title>Venue map</title>${icon('#1B8FA6', dot)}<body style="${base}">Map</body>`,
  'chat.example': (p) => `<title>Studio chat</title>${icon('#25A366', '<path d="M8 10h16v11H15l-5 4v-4H8z" fill="#fff"/>')}<body style="${base}background:#EFE8DF"><header style="background:#fff;padding:18px 26px;font-weight:600;border-bottom:1px solid #ddd">Meera, Print Fair</header><main style="padding:28px 26px;display:grid;gap:14px;justify-items:start">${['Morning! The printer has sent the quote.', 'Can you check the paper and the total before noon?'].map((t) => `<p style="background:#fff;margin:0;padding:11px 15px;border-radius:12px;max-width:340px">${t}</p>`).join('')}<a id="file" href="/quote.pdf" target="_blank" style="background:#fff;padding:14px 16px;border-radius:12px;color:#222;text-decoration:none;font-weight:600">Printer quote.pdf</a><p style="background:#D6F5D0;margin:0;padding:11px 15px;border-radius:12px;justify-self:end;max-width:320px">Reading it now. The total looks right.</p></main></body>`,
  'host.example': () => `<title>Website hosting</title>${icon('#D3403C', bars)}<body style="${base}background:#F6F5F2;color:#1d1d1f"><main style="max-width:560px;margin:70px auto;background:#fff;border-radius:16px;padding:40px 44px;box-shadow:0 8px 40px #0001"><p style="color:#777;margin:0">Invoice 2041</p><h1 style="font-size:40px;margin:6px 0 24px">Website hosting</h1><p style="display:flex;justify-content:space-between;border-top:1px solid #ddd;padding-top:18px"><span>One month</span><b>1,250.00</b></p><button style="width:100%;font:600 18px system-ui;padding:16px;border:0;border-radius:10px;background:#1d1d1f;color:#fff;margin-top:22px">Continue to payment</button></main></body>`,
};

module.exports = async (c) => {
  try {
    await c.app.whenReady(); await sleep(900); asStranger(c); c.setSetting('topTabsHint', true);
    const { session } = require('electron');
    const ses = session.fromPartition(c.identityOf ? c.identityOf(c.openFolder()).partition : `persist:${c.openFolder()}`);
    ses.protocol.handle('https', (q) => {
      const u = new URL(q.url);
      if (u.pathname === '/quote.pdf') return new Response(pdf(['Printer quote', 'Print Fair 2027', '', '500 posters, A2, two colours', 'Uncoated paper, 170 gsm', 'Delivery on 4 June']), { headers: { 'content-type': 'application/pdf', 'content-disposition': `${u.search ? 'attachment' : 'inline'}; filename="Printer quote.pdf"` } });
      const page = SITES[u.hostname]; return new Response(page ? `<!doctype html>${page(u.pathname)}` : '', { status: page ? 200 : 404, headers: { 'content-type': 'text/html' } });
    });
    c.win().setContentSize(1280, 800); await sleep(300);
    const folder = c.openFolder();
    c.addFolder({ name: 'Studio', color: '#34B795' }); c.addFolder({ name: 'Client', color: '#D99A2B' }); c.setFolder(folder);
    const pic = (n) => shoot(c.win(), path.join(OUT, `${n}.png`));
    const open = async (host, extra = {}) => { const t = c.openTab({ url: `https://${host}/`, identity: folder, ...extra }); await until(() => t.title && t.title !== 'New tab' && !t.view.webContents.isLoading()); return t; };
    const first = c.tabs.map((t) => t.id);
    for (const h of ['mail.example', 'calendar.example', 'notes.example']) await open(h);
    for (const id of first) c.closeTab(id);
    await open('paper.example', { temp: true }); await open('venue.example', { temp: true });
    const poster = await open('printfair.example', { temp: true }); c.activate(poster.id); await sleep(900);
    await pic('tabs');
    const chat = await open('chat.example'); c.activate(chat.id); await sleep(400);
    await chat.view.webContents.executeJavaScript(`document.getElementById('file').click()`, true); await sleep(4200);
    await pic('files');
    for (const t of c.tabs.filter((x) => /quote\.pdf/.test(x.url))) c.closeTab(t.id);
    c.command('layout', { mode: 'single' }); c.activate(chat.id); await sleep(300);
    const due = new Date(Date.now() + 2 * 86400000).toLocaleDateString('en-CA');
    const pageTab = c.openTab({ url: 'cue://bills', identity: folder }); await until(() => pageTab.view && !pageTab.view.webContents.isLoading()); await sleep(300);
    const inPage = (code) => pageTab.view.webContents.executeJavaScript(code, true);
    await inPage(`window.cueInternal.invoke('bills.save', { bill: { name: 'Website hosting', url: 'https://host.example/', amountINR: 1250, renews: '${due}', status: 'ok', repeat: 'monthly', note: '' } })`);
    const bill = await until(() => c.store.data.bills.find((b) => b.name === 'Website hosting'));
    await inPage(`window.cueInternal.invoke('bills.pay', { id: ${JSON.stringify(bill.id)} })`); await sleep(1500);
    await pic('pay');
    // The guide's first steps, as somebody new would do them: an address, the + button, another address, Side by side.
    for (const t of [...c.tabs]) c.closeTab(t.id);
    c.command('pay-close'); await sleep(500);
    const go = async (host) => { const id = c.getState().activeId; c.command('navigate', { text: `https://${host}/` }); await sleep(400); await until(() => c.tabs.find((t) => t.id === id && t.url.includes(host) && !t.view.webContents.isLoading())); return id; };
    if (!c.tabs.length) c.command('new-tab', { temp: false });
    await until(() => c.tabs.length && c.tabs.some((t) => t.id === c.getState().activeId)); await go('printfair.example');
    await c.ui().webContents.executeJavaScript(`document.getElementById('newtab').click()`, true); await sleep(700);
    await go('chat.example'); await sleep(300);
    c.command('split', { mode: 'cols2' }); await sleep(1200);
    await pic('guide');
    console.log('GUIDE', JSON.stringify({ temp: c.tabs.map((t) => [t.title, !!t.temp]), split: c.getState().split, at: await c.ui().webContents.executeJavaScript(`Object.fromEntries(['omnibox', 'newtab', 'ts-add', 'sideshow'].map((id) => { const r = document.getElementById(id).getBoundingClientRect(); return [id, [r.x + r.width / 2, r.y + r.height / 2]]; }).concat([['cols2', (() => { const b = document.querySelector('[data-mode="cols2"], [title^="Side by side"]'); if (!b) return null; const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()]]))`) }));
    console.log('[cue-labs] PASS pictures made');
  } catch (e) { console.log(`[cue-labs] FAIL ${e.stack}`); c.app.exit(1); return; }
  c.app.exit(0);
};
