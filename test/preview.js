// 0.8.0: the downloads bar and the file preview beside the page.
// CUE_QUIET=1 CUE_TEST=preview CUE_USER_DATA=<new dir> CUE_OUT=<new dir> CUE_AGENT_PORT=<free port> npx electron .
const fs = require('fs');
const http = require('http');
const path = require('path');
const { shell } = require('electron');
const shoot = require('./shoot');
const OUT = process.env.CUE_OUT || '/tmp/cue-preview';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, ok, detail) => { results.push(!!ok); console.log(`[cue-preview] ${ok ? 'PASS' : 'FAIL'} ${name}${detail !== undefined && !ok ? ` :: ${JSON.stringify(detail).slice(0, 400)}` : ''}`); };
const until = async (fn, ms = 8000) => { const end = Date.now() + ms; while (Date.now() < end) { try { const v = await fn(); if (v) return v; } catch {} await sleep(60); } return null; };

// A real one-page PDF, with a web link on it, small enough to write by hand.
function pdf(words) {
  const text = `BT /F1 28 Tf 60 700 Td (${words}) Tj ET 0.83 0.14 0.17 rg 60 640 200 24 re f`;
  const objs = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${text.length} >>\nstream\n${text}\nendstream`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>'];
  let out = '%PDF-1.4\n'; const at = [];
  objs.forEach((o, i) => { at.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const x = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${at.map((n) => `${String(n).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF`;
  return Buffer.from(out, 'latin1');
}
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

module.exports = async (c) => {
  let slow = null; const asked = [];
  const srv = http.createServer((q, r) => {
    asked.push(q.url);
    const file = (name, type, body, how = 'attachment') => { r.writeHead(200, { 'content-type': type, 'content-disposition': `${how}; filename="${name}"`, 'content-length': body.length }); r.end(body); };
    if (q.url === '/fees') return file('Fee receipt.pdf', 'application/pdf', pdf('Fee receipt'));
    if (q.url === '/inline') return file('Class plan.pdf', 'application/pdf', pdf('Class plan'), 'inline');
    if (q.url === '/sent') return file('Sent file.pdf', 'application/pdf', pdf('Sent file'));
    if (q.url === '/photo') return file('Class photo.png', 'image/png', PNG);
    if (q.url === '/word') return file('Letter.docx', 'application/octet-stream', Buffer.from('PK fake'));
    if (q.url === '/notes') return file('Notes.txt', 'text/plain', Buffer.from('Sa Re Ga Ma\n'));
    if (q.url === '/zip') return file('Stems.zip', 'application/zip', Buffer.from('PK fake zip'));
    if (q.url === '/slow') { const b = Buffer.alloc(200000, 65); r.writeHead(200, { 'content-type': 'application/zip', 'content-disposition': 'attachment; filename="Slow.zip"', 'content-length': b.length }); r.write(b.subarray(0, 90000)); slow = () => r.end(b.subarray(90000)); return undefined; }
    r.writeHead(200, { 'content-type': 'text/html' });
    r.end(`<!doctype html><title>Chat</title><body style="font:16px system-ui;margin:0;background:#efeae2"><div style="padding:24px;max-width:520px">
      <p style="background:#fff;padding:12px;border-radius:10px">Here is your receipt</p>
      ${['fees', 'photo', 'word', 'notes', 'zip', 'slow'].map((n) => `<p style="background:#fff;padding:12px;border-radius:10px"><a id="${n}" href="/${n}">${n}</a></p>`).join('')}
      <p><a id="inline" href="/inline" target="_blank">inline in a new tab</a></p><a id="newtab" href="/sent" target="_blank">sent in a new tab</a><button id="blobtab">blob in a tab</button><button id="blob">blob</button>
      <script>document.getElementById('blobtab').onclick = async () => { const b = await (await fetch('/inline')).blob(); window.open(URL.createObjectURL(b), '_blank'); };
      document.getElementById('blob').onclick = async () => { const b = await (await fetch('/inline')).blob(); const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'From the chat.pdf'; a.click(); };</script></div></body>`);
    return undefined;
  });
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
  const home = `http://127.0.0.1:${srv.address().port}/`;
  try {
    await c.app.whenReady(); await sleep(1000);
    const ui = (code) => c.ui().webContents.executeJavaScript(code, true);
    const pic = (n) => shoot(c.win(), path.join(OUT, `${n}.png`)).catch((e) => console.log('no picture', e.message));
    const folder = c.openFolder();
    const chat = c.openTab({ url: home, identity: folder });
    await until(() => chat.title === 'Chat');
    const click = (id) => chat.view.webContents.executeJavaScript(`document.getElementById('${id}').click()`, true);
    const wide = chat.view.getBounds();
    const done = (name) => until(() => c.lastState().downloads.find((d) => d.name === name && d.state === 'completed'));

    // the PDF in a chat
    await click('fees'); const fee = await done('Fee receipt.pdf');
    check('a PDF from the chat opens beside it by itself', await until(() => c.preview.open && c.preview.open.name === 'Fee receipt.pdf'));
    await sleep(1800);
    const pv = c.preview.open.view; const box = pv.getBounds(); const now = chat.view.getBounds();
    check('the chat is still on screen, in front, and usable', c.getState().activeId === chat.id && chat.view.getVisible() && now.width >= 360 && now.x === wide.x, now);
    check('the two sit side by side and do not overlap', now.x + now.width <= box.x && box.x + box.width === wide.x + wide.width, { now, box });
    await pic('1-pdf-beside-chat');
    const shot = await pv.webContents.capturePage(); const bmp = shot.toBitmap(); let red = 0;
    for (let i = 0; i < bmp.length; i += 4) if (bmp[i + 2] > 180 && bmp[i + 1] < 80 && bmp[i] < 90) red++;
    check('the page of the PDF is really drawn', red > 300, { red, failed: c.preview.open.failed });
    check('the title row names the file', await ui(`!document.getElementById('pvhead').hidden && /Fee receipt\\.pdf/.test(document.getElementById('pvname').textContent)`));
    check('the bar under the page shows the file', await ui(`!document.getElementById('shelf').hidden && /Fee receipt/.test(document.getElementById('shelf-row').textContent)`));
    check('and the page ends above the bar', now.y + now.height === (await ui(`document.getElementById('shelf').getBoundingClientRect().top`)));

    // what the pane may reach
    const tries = await pv.webContents.executeJavaScript(`Promise.all([fetch('${home}stolen').then(() => 'web', () => 'no'), fetch('file:///etc/hosts').then(() => 'file', () => 'no'), typeof require, typeof window.cue])`, true).catch((e) => [String(e)]);
    check('the preview can reach no site, no other file and nothing of Cue\'s', JSON.stringify(tries) === JSON.stringify(['no', 'no', 'undefined', 'undefined']) && !asked.includes('/stolen'), tries);
    const seen = asked.length;
    pv.webContents.loadURL(home).catch(() => {}); await sleep(400);
    check('and cannot be sent anywhere else', asked.length === seen, asked.slice(seen));
    c.command('download-preview', { id: fee.id }); await sleep(300);

    // buttons
    let shown = null; let opened = null; shell.showItemInFolder = (f) => { shown = f; }; shell.openPath = async (f) => { opened = f; return ''; };
    await ui(`document.getElementById('pvshow').click(); document.getElementById('pvopen').click()`); await sleep(200);
    check('Show in Finder and Open use that very file', shown === fee.file && opened === fee.file, { shown, opened });
    // As wide as asked, or as wide as leaves the page its 360 pixels in a smaller window. The grip takes 8.
    const first = c.preview.open.view.getBounds().width;
    c.command('preview-width', { w: 700 }); await sleep(200);
    check('the pane can be made wider', c.preview.open.view.getBounds().width === Math.min(700, wide.width - 360) - 8 && c.preview.open.view.getBounds().width > first, { wide, first, now: c.preview.open.view.getBounds() });
    c.command('preview-width', { w: 99999 }); await sleep(200);
    check('but never so wide that the page is lost', chat.view.getBounds().width >= 360 || chat.view.getBounds().width >= wide.width * 0.25, chat.view.getBounds());
    c.preview.open.view.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' });
    check('Escape closes it and the page gets its room back', await until(() => !c.preview.open && chat.view.getBounds().width === wide.width));

    // a link that opens an empty tab only to hand over a file
    const before = c.tabs.length;
    await click('newtab'); await done('Sent file.pdf');
    check('a download that opens a new tab leaves no empty tab, and the chat stays in front', await until(() => c.tabs.length === before && c.getState().activeId === chat.id && c.preview.open?.name === 'Sent file.pdf'), { tabs: c.tabs.map((t) => t.url), open: c.preview.open?.name });
    c.command('preview-close'); await sleep(200);
    for (const how of ['inline', 'blobtab']) {
      await click(how);
      const beside = await until(() => { const sp = c.getState().split; return sp.mode === 'cols2' && sp.ids[0] === chat.id && sp.ids.length === 2 && c.byId(sp.ids[1]); });
      check(`a PDF opened in a new tab sits beside the chat, not over it (${how})`, beside && chat.view.getVisible() && beside.view.getVisible() && beside.temp, { split: c.getState().split, tabs: c.tabs.map((t) => t.url) });
      const folded = beside && await until(async () => { const f = beside.view.webContents.mainFrame.framesInSubtree.find((x) => x.url.startsWith('chrome-extension://mhjf')); return f && f.executeJavaScript(`document.querySelector('pdf-viewer').shadowRoot.querySelector('#sidenav-container').hasAttribute('closed')`) && (await sleep(900), f.executeJavaScript(`document.querySelector('pdf-viewer').shadowRoot.querySelector('#sidenav-container').hasAttribute('closed')`)); }, 7000);
      check(`with the page itself filling its half, not a list of pages (${how})`, folded);
      if (how === 'inline') { await sleep(1200); await pic('4-pdf-tab-beside'); }
      if (beside) c.closeTab(beside.id); await sleep(300);
      check('closing it gives the chat the whole page back', c.getState().split.mode === 'single' && c.getState().activeId === chat.id && c.tabs.length === before, { s: c.getState().split, a: c.byId(c.getState().activeId)?.url });
    }
    await click('blob'); await done('From the chat.pdf');
    check('a PDF the page makes itself opens too, in the same pane', await until(() => c.preview.open?.name === 'From the chat.pdf'));

    // other kinds
    await click('photo'); const photo = await done('Class photo.png'); await sleep(300);
    check('a picture waits for you to ask', c.preview.open?.name === 'From the chat.pdf');
    await until(() => ui(`!!document.querySelector('.sf[data-id="${photo.id}"] .shelf-btn.main')`));
    await ui(`document.querySelector('.sf[data-id="${photo.id}"] .shelf-btn.main').click()`);
    check('Preview shows it', await until(() => c.preview.open?.name === 'Class photo.png' && !c.preview.open.failed));
    await click('notes'); const notes = await done('Notes.txt'); c.command('download-preview', { id: notes.id });
    check('and a text file', await until(async () => c.preview.open?.name === 'Notes.txt' && !c.preview.open.failed && c.preview.open.view.webContents.getTitle() !== undefined && !c.preview.open.view.webContents.isLoading()));
    await click('word'); const word = await done('Letter.docx'); c.command('download-preview', { id: word.id }); await sleep(200);
    check(process.platform === 'darwin' ? 'a Word file goes to Quick Look' : 'a Word file opens in its own app', process.platform === 'darwin' ? global.__cueQuickLook === word.file : c.lastState().downloads.find((d) => d.id === word.id).look === '');
    await click('zip'); const zip = await done('Stems.zip'); await sleep(300);
    check('a file nothing can draw has Open, not Preview', await ui(`(() => { const b = [...document.querySelectorAll('.sf[data-id="${zip.id}"] .shelf-btn')].map((x) => x.textContent); return b[0] === 'Open' && !b.includes('Preview'); })()`));
    await pic('2-several-files');
    c.command('download-preview', { id: 123456 }); await sleep(150);
    check('a file that is not in the list cannot be asked for', c.preview.open?.name === 'Notes.txt');

    // progress
    await click('slow');
    check('a download shows how far it has got', await until(() => ui(`/\\d+ KB of \\d+ KB/.test(document.querySelector('.sf').textContent)`)));
    await pic('3-progress');
    await ui(`[...document.querySelectorAll('.sf')][0].querySelector('.shelf-btn').click()`);
    check('and can be cancelled from the bar', await until(() => c.lastState().downloads.find((d) => d.name === 'Slow.zip')?.state === 'cancelled'));
    if (slow) try { slow(); } catch {}

    // privacy
    const other = c.addFolder({ name: 'Second person' }).folder.id;
    c.setFolder(other); await sleep(400);
    check('another account sees neither the bar nor the preview', !c.preview.open && await ui(`document.getElementById('shelf').hidden && document.getElementById('pvhead').hidden`));
    c.command('download-preview', { id: fee.id }); await sleep(200);
    check('nor can it open the file', !c.preview.open);
    c.setFolder(folder); await sleep(400);
    c.setSetting('previewPdf', false); await click('fees'); const fee2 = await done('Fee receipt (1).pdf'); await sleep(400);
    check('switched off, a PDF waits on the bar', !c.preview.open && await ui(`/Fee receipt \\(1\\)/.test(document.getElementById('shelf-row').textContent)`));
    c.setSetting('previewPdf', true);
    // macOS may still hold the just-completed download for provenance checks.
    await sleep(1200);
    fs.renameSync(fee2.file, `${fee2.file}.moved`); c.command('download-preview', { id: fee2.id }); await sleep(200);
    check('a file you have moved says so', !c.preview.open && await ui(`/moved or removed/.test(document.getElementById('toast').textContent)`));
    await ui(`document.getElementById('shelf-x').click()`); await sleep(300);
    check('× puts the bar away', await ui(`document.getElementById('shelf').hidden`) && chat.view.getBounds().height === wide.height);
  } catch (e) { check('the run finished', false, e.stack); }
  srv.close();
  console.log(`[cue-preview] ${results.filter(Boolean).length} of ${results.length} passed`);
  c.app.exit(results.every(Boolean) ? 0 : 1);
};
