// Run in a new CUE_USER_DATA folder with CUE_TEST=downloads. Run again with CUE_PHASE=2 to check restart.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const { shell } = require('electron');

// On macOS, read like a separate app would after Cue applies download quarantine.
const readSaved = (file) => process.platform === 'darwin' ? execFileSync('/bin/cat', [file]) : fs.readFileSync(file);
const filename = 'Class notes.pdf';
const attachment = Buffer.from('%PDF-1.4\nFixture for attachment downloads\n');
const check = async (label, condition) => {
  for (let i = 0; i < 150; i++) {
    if (await condition()) { console.log(`[cue-downloads] PASS ${label}`); return; }
    await delay(100);
  }
  assert.fail(label);
};

module.exports = async (c) => {
  const ui = (code) => c.ui().webContents.executeJavaScript(code, true);
  const dir = c.app.getPath('downloads');
  let server;
  try {
    await check('Downloads is visible when idle', () => ui("!document.querySelector('#activity').hidden"));
    if (process.env.CUE_PHASE === '2') {
      await ui("document.querySelector('#activity').click()");
      await check('PDF is in Downloads after restarting Cue', () => ui(`document.querySelector('#downloads').innerText.includes(${JSON.stringify(filename)})`));
      assert.ok(c.lastState().downloads.some((d) => d.name === 'Offline notes.txt'));
      assert.ok(!c.lastState().downloads.some((d) => d.name === 'Session only.pdf'));
      let revealed, opened;
      shell.showItemInFolder = (file) => { revealed = file; };
      shell.openPath = async (file) => { opened = file; return ''; };
      await ui(`Array.from(document.querySelectorAll('#downloads .dl.done .dl-btn[aria-label]'))
        .find((b) => b.getAttribute('aria-label').endsWith(${JSON.stringify(': ' + filename)})).click()`);
      await check('Show in folder reveals the exact saved file', () => revealed === c.lastState().downloads.find((d) => d.name === filename).file);
      await ui("Array.from(document.querySelectorAll('#downloads button')).find((b) => b.textContent === 'Open Downloads').click()");
      await check('Open Downloads opens the system Downloads folder', () => opened === dir);
      await ui("Array.from(document.querySelectorAll('#downloads button')).find((b) => b.textContent === 'Clear').click()");
      await check('Clear removes the recent records', () => c.lastState().downloads.length === 0 && c.store.data.recentDownloads.length === 0);
      assert.deepEqual(readSaved(path.join(dir, filename)), attachment);
      console.log('[cue-downloads] PASS Clear preserved the PDF');
      c.app.quit();
      return;
    }

    server = http.createServer((req, res) => {
      if (req.url === '/mail') {
        res.writeHead(200, { 'Content-Type': 'text/html' });
        res.end(`<!doctype html><a id="attachment" href="/file">Download attachment</a>
          <a id="off" href="/session-only">Session only attachment</a>
          <a id="broken" href="/broken">Broken attachment</a>
          <button id="blob">Offline attachment</button>
          <script>document.querySelector('#blob').onclick = () => {
            const link = document.createElement('a');
            link.href = URL.createObjectURL(new Blob(['Made in the page'], { type: 'text/plain' }));
            link.download = 'Offline notes.txt';
            link.click();
          };</script>`);
        return;
      }
      const name = req.url === '/session-only' ? 'Session only.pdf' : req.url === '/broken' ? 'Broken.pdf' : filename;
      res.writeHead(200, {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="${name}"`,
        'Content-Length': req.url === '/broken' ? attachment.length + 1024 : attachment.length,
      });
      res.write(attachment.subarray(0, 8));
      if (req.url === '/broken') setTimeout(() => res.destroy(), 700);
      else setTimeout(() => res.end(attachment.subarray(8)), 700);
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const tab = c.openTab({ url: `http://127.0.0.1:${server.address().port}/mail`, identity: c.openFolder() });
    const page = tab.view.webContents;
    const click = (id) => page.executeJavaScript(`document.getElementById('${id}').click()`, true);
    await check('attachment page loaded', () => page.executeJavaScript("!!document.querySelector('#attachment')"));
    const completed = (name) => c.lastState().downloads.some((d) => d.state === 'completed' && d.name === name);
    await click('attachment');
    await check('the toolbar shows an active download', () => ui("document.querySelector('#activity').textContent.includes('(1)')"));
    await check('attachment completion is visible', () => ui("document.querySelector('#toast').textContent.includes('Saved Class notes.pdf to Downloads')"));
    assert.deepEqual(readSaved(path.join(dir, filename)), attachment);
    await click('attachment');
    await check('second download gets a distinct filename', () => completed('Class notes (1).pdf'));
    assert.deepEqual(readSaved(path.join(dir, 'Class notes (1).pdf')), attachment);
    await click('blob');
    await check('a browser-generated attachment saves too', () => completed('Offline notes.txt'));
    assert.equal(readSaved(path.join(dir, 'Offline notes.txt')).toString('utf8'), 'Made in the page');
    await click('broken');
    await check('an incomplete transfer reports a failure', () => ui("/Download (?:interrupted|did not finish): Broken.pdf/.test(document.querySelector('#toast').textContent)"));

    c.command('history-record', { on: false });
    await click('off');
    await check('history off still allows a download', () => completed('Session only.pdf'));
    assert.ok(!c.store.data.recentDownloads.some((d) => d.name === 'Session only.pdf'));
    c.command('history-record', { on: true });

    const original = c.openFolder();
    const other = c.addFolder({ name: 'Other account' }).folder.id;
    c.setFolder(other);
    await check('another account cannot see the downloads', () => c.lastState().folder === other && c.lastState().downloads.length === 0);
    c.setFolder(original);
    c.closeTab(tab.id);
  } catch (error) {
    console.error('[cue-downloads] FAIL', error);
    c.app.exit(1);
    return;
  } finally {
    server?.close();
  }
  c.app.quit();
};
