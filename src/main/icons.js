// Site logos, fetched the way the page itself would fetch them.
//
// The sidebar used to ask for each logo itself, with an ordinary <img>. The sidebar has no sign-ins,
// so any logo behind a login, a referrer check or a sleeping server came back empty and the tab
// showed a letter instead. Here the logo is fetched through the tab's OWN folder session, once, and
// kept as a small picture on disk, so it is there the moment Cue opens and while the tab sleeps.
//
// Everything is per folder: the key starts with the folder's id, a removed folder's logos go with
// it, and Vanish is never written here at all.
const fs = require('fs');
const path = require('path');

const MAX = 600;            // pictures kept, newest first
const BIG = 400 * 1024;     // nothing sensible is larger
const KEEP_RAW = 24 * 1024; // smaller than this is stored as it came
const WEEK = 7 * 86400000;
const TYPES = { png: 'image/png', ico: 'image/x-icon', svg: 'image/svg+xml', webp: 'image/webp', jpg: 'image/jpeg', gif: 'image/gif' };

// What the bytes are, not what the server said they were: plenty of sites answer a missing
// favicon with a 200 and a web page.
function kindOf(buf) {
  if (!buf || buf.length < 8) return null;
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e) return TYPES.png;
  if (buf[0] === 0xff && buf[1] === 0xd8) return TYPES.jpg;
  if (buf[0] === 0 && buf[1] === 0 && (buf[2] === 1 || buf[2] === 2) && buf[3] === 0) return TYPES.ico;
  const head = buf.subarray(0, 600).toString('latin1');
  if (head.startsWith('GIF8')) return TYPES.gif;
  if (head.startsWith('RIFF') && head.slice(8, 12) === 'WEBP') return TYPES.webp;
  if (/<svg[\s>]/i.test(head) && !/<html[\s>]/i.test(head)) return TYPES.svg;
  return null;
}

const originOf = (u) => { try { const x = new URL(u); return /^https?:$/.test(x.protocol) ? x.origin : ''; } catch { return ''; } };

class Icons {
  constructor(dir, { nativeImage } = {}) {
    this.file = path.join(dir, 'site-icons.json');
    this.nativeImage = nativeImage;
    this.map = new Map();  // key -> { d: data url, at }
    this.dead = new Map(); // key -> when it last failed, this run only
    this.busy = new Map();
    this.timer = null;
    try { for (const [k, v] of Object.entries(JSON.parse(fs.readFileSync(this.file, 'utf8')))) if (v && typeof v.d === 'string') this.map.set(k, v); } catch {}
  }

  key(folder, url) { return `${folder}|${url}`; }

  get(key) { const v = key && this.map.get(key); return v ? v.d : null; }

  save() {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flush(), 1500);
    if (this.timer.unref) this.timer.unref();
  }

  flush() {
    clearTimeout(this.timer);
    const rows = [...this.map].sort((a, b) => b[1].at - a[1].at).slice(0, MAX);
    this.map = new Map(rows);
    try {
      const tmp = `${this.file}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(Object.fromEntries(rows)));
      fs.renameSync(tmp, this.file);
    } catch {}
  }

  put(key, data) { this.map.set(key, { d: data, at: Date.now() }); this.dead.delete(key); this.save(); }

  forgetFolder(folder) {
    for (const k of [...this.map.keys()]) if (k.startsWith(`${folder}|`)) this.map.delete(k);
    this.flush();
  }

  shape(buf, type) {
    if (buf.length > KEEP_RAW && this.nativeImage && (type === TYPES.png || type === TYPES.jpg)) {
      const img = this.nativeImage.createFromBuffer(buf);
      if (!img.isEmpty()) return `data:image/png;base64,${img.resize({ width: 64, height: 64, quality: 'best' }).toPNG().toString('base64')}`;
    }
    return `data:${type};base64,${buf.toString('base64')}`;
  }

  async read(ses, url) {
    if (/^data:image\//i.test(url)) return url.length <= BIG ? url : null;
    if (!/^https?:/i.test(url)) return null;
    const r = await ses.fetch(url, { signal: AbortSignal.timeout(12000), credentials: 'include' });
    if (!r.ok) return null;
    if (Number(r.headers.get('content-length') || 0) > BIG) { r.body?.cancel().catch(() => {}); return null; }
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.length > BIG) return null;
    const type = kindOf(buf);
    return type ? this.shape(buf, type) : null;
  }

  // The logo for a page: the ones it named, in its own order, then the usual places on its own
  // site. Never a third party. Answers with the key it is kept under, or null.
  async find(folder, ses, pageUrl, named = []) {
    const origin = originOf(pageUrl);
    const usual = origin ? [`${origin}/favicon.ico`, `${origin}/apple-touch-icon.png`, `${origin}/favicon.png`] : [];
    for (const url of [...new Set([...named, ...usual].filter(Boolean))]) {
      const inline = /^data:/i.test(url);
      const key = this.key(folder, inline ? `data:${origin || pageUrl}` : url);
      const have = this.map.get(key);
      // Asked for again after a week, so a site that changes its logo is followed.
      if (have && (inline ? have.d === url : Date.now() - have.at < WEEK)) return key;
      if (!have && Date.now() - (this.dead.get(key) || 0) < 10 * 60000) continue;
      let job = this.busy.get(key);
      if (!job) { job = this.read(ses, url).catch(() => null).finally(() => this.busy.delete(key)); this.busy.set(key, job); }
      const data = await job;
      if (data) { this.put(key, data); return key; }
      if (have) return key; // offline, or the site is having a bad day: the one we have stays
      this.dead.set(key, Date.now());
    }
    return null;
  }
}

module.exports = { Icons, kindOf };
