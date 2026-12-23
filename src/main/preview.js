// The file preview: a downloaded file shown in a pane beside the page, so a PDF someone sends on
// WhatsApp opens next to the chat instead of in place of it.
//
// The pane is a view of its own in a session of its own that keeps nothing. It may load exactly one
// address, the file it was opened for: no web, no other file on this computer, no preload and none
// of anybody's sign-ins. PDFs are drawn by Chromium's own viewer. Everything else runs with scripts
// off. Files Chromium cannot draw (Word, Excel, Keynote) go to the Mac's Quick Look.
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');

const DRAWN = {
  pdf: ['.pdf'],
  image: ['.png', '.jpg', '.jpeg', '.gif', '.webp', '.avif', '.bmp'],
  audio: ['.mp3', '.wav', '.m4a', '.aac', '.flac', '.ogg', '.opus'],
  video: ['.mp4', '.m4v', '.webm', '.mov'],
  text: ['.txt', '.md', '.csv', '.tsv', '.json', '.log', '.srt', '.vtt'],
};
const QUICK_LOOK = ['.doc', '.docx', '.xls', '.xlsx', '.ppt', '.pptx', '.pages', '.numbers', '.key', '.rtf', '.odt', '.heic', '.tif', '.tiff', '.aif', '.aiff', '.svg', '.psd', '.ai', '.mid', '.musicxml', '.ics', '.vcf'];
const TEXT_LIMIT = 20 * 1048576;

function previewKind(file, size = 0) {
  const ext = path.extname(String(file || '')).toLowerCase();
  const kind = Object.keys(DRAWN).find((k) => DRAWN[k].includes(ext));
  if (kind === 'text' && size > TEXT_LIMIT) return '';
  if (kind) return kind;
  return process.platform === 'darwin' && QUICK_LOOK.includes(ext) ? 'quicklook' : '';
}

const same = (a, b) => { try { return decodeURIComponent(new URL(a).pathname) === decodeURIComponent(new URL(b).pathname); } catch { return false; } };

class Preview {
  // `on.link(url)`: a web link was clicked inside the file. `on.close()`: Escape in the pane.
  constructor({ WebContentsView, session }, on) { this.WebContentsView = WebContentsView; this.sessions = session; this.on = on; this.open = null; this.allowed = ''; }

  session() {
    if (this.ses) return this.ses;
    const ses = this.ses = this.sessions.fromPartition('cue-file-preview', { cache: false });
    // The viewer's own parts are chrome-extension: and chrome: addresses inside Chromium.
    ses.webRequest.onBeforeRequest((d, cb) => {
      const ok = /^(chrome-extension|chrome|chrome-untrusted|data|blob|devtools):/i.test(d.url) || (/^file:/i.test(d.url) && !!this.allowed && same(d.url, this.allowed));
      cb({ cancel: !ok });
    });
    ses.setPermissionRequestHandler((_wc, _p, cb) => cb(false));
    ses.setPermissionCheckHandler(() => false);
    ses.on('will-download', (e) => { e.preventDefault(); this.on.save(); }); // it is already saved
    return ses;
  }

  show(win, { file, name, kind, folder }) {
    this.close(win);
    const url = pathToFileURL(file).href;
    this.allowed = url;
    const view = new this.WebContentsView({ webPreferences: { session: this.session(), plugins: kind === 'pdf', javascript: kind === 'pdf', contextIsolation: true, sandbox: true, nodeIntegration: false } });
    view.setBackgroundColor(kind === 'text' ? '#FFFFFF' : '#2B2F33');
    const wc = view.webContents;
    const leave = (e, to) => { if (same(to, url)) return; e.preventDefault(); if (/^https?:/i.test(to)) this.on.link(to); };
    wc.on('will-navigate', (e) => leave(e, e.url));
    wc.on('will-frame-navigate', (e) => { if (/^https?:/i.test(e.url)) leave(e, e.url); });
    wc.setWindowOpenHandler(({ url: to }) => { if (/^https?:/i.test(to)) this.on.link(to); return { action: 'deny' }; });
    wc.on('before-input-event', (e, input) => { if (input.type === 'keyDown' && input.key === 'Escape') { e.preventDefault(); this.on.close(); } });
    this.open = { view, file, name, kind, folder, failed: false };
    wc.on('did-fail-load', (_e, code, _d, _u, main) => { if (main && code !== -3 && this.open?.view === view) { this.open.failed = true; this.on.failed(); } });
    win.contentView.addChildView(view);
    wc.loadURL(kind === 'pdf' ? `${url}#navpanes=0&view=FitH` : url).catch(() => {});
    return this.open;
  }

  close(win) {
    const was = this.open; if (!was) return false;
    this.open = null; this.allowed = '';
    try { if (win && !win.isDestroyed()) win.contentView.removeChildView(was.view); } catch {}
    try { was.view.webContents.close(); } catch {}
    return true;
  }
}

const exists = (file) => { try { fs.statSync(file); return true; } catch (e) { return !['ENOENT', 'ENOTDIR'].includes(e.code); } };

module.exports = { Preview, previewKind, exists };
