// The shield: ads, trackers, cookie notices, and sites known to be carrying a
// virus or pretending to be your bank.
//
// Two separate jobs live here, because they fail differently.
//
// 1. Ads and trackers. Cue uses the same filter lists Brave and uBlock use -
//    EasyList, EasyPrivacy and the annoyance lists - through Ghostery's engine.
//    The engine is built once and kept in the app's folder, so after one online
//    launch it works with no network at all. It is rebuilt when it is a week
//    old, never more often: this Mac pays for its internet by the gigabyte.
//
// 2. Dangerous sites. A plain list of hostnames known today to be handing out
//    malware or phishing for passwords. These change hourly, so the list is
//    refreshed every three days and asked for with an ETag, which means a
//    refresh that finds nothing new costs a few hundred bytes instead of a
//    megabyte. Blocked requests are only half the answer - a page that simply
//    fails to load teaches nobody anything - so main.js also stops the
//    navigation and shows a page that says what happened in words.
//
// If any of this cannot be fetched, Cue carries on with whatever it has. A
// browser that refuses to browse because a blocklist is unreachable is worse
// than one that browses with last week's list.
const fs = require('fs');
const path = require('path');

const WEEK = 7 * 24 * 60 * 60 * 1000;
// Scam sites live for hours, so the lists are asked for twice a day, also while Cue stays open. A
// list that has not changed costs a few hundred bytes.
const HALF_DAY = 12 * 60 * 60 * 1000;

// abuse.ch's URLhaus (live malware & Trojan distribution), abuse.ch Feodo Tracker
// (active banking-Trojan & botnet C2 servers), PUP/scareware hosts, and the
// phishing feed built from OpenPhish, PhishTank and IPThreat. Plain host/IP files,
// free, no API key needed.
const DANGER_LISTS = [
  { id: 'urlhaus', kind: 'malware', url: 'https://malware-filter.gitlab.io/malware-filter/urlhaus-filter-hosts.txt' },
  { id: 'feodo', kind: 'malware', url: 'https://feodotracker.abuse.ch/downloads/ipblocklist.txt' },
  { id: 'pup', kind: 'malware', url: 'https://malware-filter.gitlab.io/pup-filter/pup-filter-hosts.txt' },
  { id: 'phishing', kind: 'phishing', url: 'https://malware-filter.gitlab.io/malware-filter/phishing-filter-hosts.txt' },
];

// Sites that must behave exactly as they do in Chrome, whatever a filter list
// thinks. YouTube's player and Studio break under cosmetic filtering. A starting
// setup (presets.js) adds its own organisation's sites through setPresetHosts.
const NEVER_TOUCH = [
  '@@||youtube.com^$document', '@@||youtube-nocookie.com^$document', '@@||ytimg.com^', '@@||googlevideo.com^',
  // CNN's player asks for this settings file about 3,000 times a second if it is refused, which
  // costs far more than the file. The ads it would lead to are still blocked.
  '@@||cdn-media.brightline.tv/config/$xmlhttprequest,domain=cnn.com',
  // Meta's sites, on Meta's sites only. The privacy lists stop
  // instagram.com/ajax/bz, which is one of Instagram's OWN addresses and the one
  // that plants the mid and datr device cookies. Without those, signing in gets
  // as far as the code sent by text and then answers "there was a problem with
  // your request" forever. The $domain= on each rule is what keeps this honest:
  // Meta watching you from someone else's page is still blocked, which is the
  // tracking that matters.
  '@@||instagram.com^$domain=instagram.com|threads.net|threads.com',
  '@@||facebook.com^$domain=facebook.com|instagram.com|threads.net|threads.com',
  '@@||threads.net^$domain=threads.net|threads.com|instagram.com',
  '@@||threads.com^$domain=threads.com|threads.net|instagram.com',
  '@@||whatsapp.com^$domain=whatsapp.com',
  '@@||cdninstagram.com^', '@@||fbcdn.net^',
  // Google's sign-in, on Google's own pages only - the same honesty as Meta above. Measured on
  // 12-Nov-2026 with the lists Cue ships: on accounts.google.com and mail.google.com the privacy
  // lists stopped play.google.com/log and www.google.com/log (Google's own sign-in and Gmail
  // reporting), and the "$ping,3p" rule stopped csp.withgoogle.com, where Google's sign-in page
  // reports its own security policy. Those three are the ones that were actually blocked. The rest
  // are a safety net for the hosts the sign-in form, its security check (reCAPTCHA) and the
  // account picker cannot work without, so a list update cannot quietly break signing in. With
  // $domain=, the same addresses on somebody else's page stay blocked.
  '@@||play.google.com/log^$domain=google.com', '@@||www.google.com/log^$domain=google.com',
  '@@||csp.withgoogle.com^$domain=google.com',
  '@@||accounts.google.com^$domain=google.com|youtube.com|gmail.com',
  '@@||accounts.youtube.com^$domain=google.com|youtube.com',
  '@@||gstatic.com^$domain=google.com|youtube.com', '@@||googleusercontent.com^$domain=google.com|youtube.com',
  '@@||www.google.com/recaptcha/$domain=google.com', '@@||ogs.google.com^$domain=google.com',
  // WhatsApp's own files and media live on whatsapp.net. Nothing there was blocked when measured;
  // this keeps it that way, on WhatsApp only.
  '@@||whatsapp.net^$domain=whatsapp.com',
  // The streaming services, each on its own pages only. A film site talks to
  // its own addresses constantly while you watch - which player, which picture
  // quality, where you got to. The privacy lists treat some of those as
  // tracking and refuse them, and the players do not cope: Netflix answers
  // "Something's not quite right" and keeps asking until it runs out of room,
  // because its own logs.netflix.com was refused. Same honesty as Meta above:
  // the $domain= means Netflix or Amazon watching you from somebody else's
  // page is still blocked, which is the watching that matters.
  '@@||netflix.com^$domain=netflix.com',
  '@@||nflxso.net^$domain=netflix.com', '@@||nflxext.com^$domain=netflix.com', '@@||nflxvideo.net^$domain=netflix.com',
  '@@||primevideo.com^$domain=primevideo.com', '@@||aiv-cdn.net^$domain=primevideo.com',
  '@@||aiv-delivery.net^$domain=primevideo.com', '@@||media-amazon.com^$domain=primevideo.com',
  // Prime Video checks the browser through these before it will play anything,
  // and refuses with "an old or unsupported version of this browser" when they
  // are missing. Amazon's shopping pages are a different site and keep every
  // one of their trackers blocked.
  '@@||a2z.com^$domain=primevideo.com', '@@||amazon.com^$domain=primevideo.com',
  '@@||ssl-images-amazon.com^$domain=primevideo.com',
  '@@||hotstar.com^$domain=hotstar.com|jiohotstar.com', '@@||jiohotstar.com^$domain=jiohotstar.com|hotstar.com',
  '@@||hotstarext.com^$domain=hotstar.com|jiohotstar.com',
  '@@||sonyliv.com^$domain=sonyliv.com', '@@||slivcdn.com^$domain=sonyliv.com',
  '@@||zee5.com^$domain=zee5.com', '@@||z5cdn.com^$domain=zee5.com',
  '@@||jiocinema.com^$domain=jiocinema.com',
  '@@||apple.com^$domain=tv.apple.com', '@@||mzstatic.com^$domain=tv.apple.com',
  '@@||spotify.com^$domain=spotify.com', '@@||scdn.co^$domain=spotify.com', '@@||spotifycdn.com^$domain=spotify.com',
];
// Cosmetic filtering hides page furniture by guessing from class names, and a
// video player's own controls get caught in that guess. Google's sign-in page is off too: the lists
// hide a handful of generic Google class names there (measured 12-Nov-2026), and a sign-in form is
// the last place a guess should land.
const COSMETIC_OFF = /^https:\/\/(accounts\.google\.[a-z.]+\/|([\w-]+\.)*(youtube\.com|youtube-nocookie\.com|netflix\.com|primevideo\.com|hotstar\.com|jiohotstar\.com|sonyliv\.com|zee5\.com|jiocinema\.com|apple\.com|spotify\.com)\/)/;

const hostOf = (url) => { try { return new URL(url).hostname.replace(/^www\./, '').replace(/\.$/, '').toLowerCase(); } catch { return ''; } };
const IPV4_RE = /^\d{1,3}(\.\d{1,3}){3}$/;
// Whole addresses only: "10.evil.example" is somebody's website, not this network.
const LOCAL_HOST_RE = /^(localhost|\[::1\]|(0|10|127)(\.\d{1,3}){3}|(192\.168|172\.(1[6-9]|2\d|3[01])|169\.254)(\.\d{1,3}){2})$/i;

// RFC 3492 Punycode decoder for single DNS labels ("xn--pple-43d" -> "аpple"), zero dependencies.
function decodePunycode(label) {
  if (!label.startsWith('xn--')) return label;
  const input = label.slice(4).toLowerCase();
  const out = [];
  const delim = input.lastIndexOf('-');
  if (delim > 0) for (let i = 0; i < delim; i++) out.push(input.charCodeAt(i));
  let n = 128; let i = 0; let bias = 72;
  const adapt = (delta, numPoints, first) => {
    let d = first ? Math.floor(delta / 700) : (delta >> 1);
    d += Math.floor(d / numPoints);
    let k = 0;
    while (d > 455) { d = Math.floor(d / 35); k += 36; }
    return k + Math.floor((36 * d) / (d + 38));
  };
  let pos = delim > -1 ? delim + 1 : 0;
  while (pos < input.length) {
    const oldi = i; let w = 1;
    for (let k = 36; ; k += 36) {
      if (pos >= input.length) return label;
      const c = input.charCodeAt(pos++);
      const digit = c - 48 < 10 ? c - 22 : (c - 97 < 26 ? c - 97 : 36);
      if (digit >= 36) return label;
      i += digit * w;
      const t = k <= bias ? 1 : (k >= bias + 26 ? 26 : k - bias);
      if (digit < t) break;
      w *= (36 - t);
    }
    const len = out.length + 1;
    bias = adapt(i - oldi, len, oldi === 0);
    n += Math.floor(i / len);
    i %= len;
    if (n > 0x10FFFF) return label;
    out.splice(i++, 0, n);
  }
  try { return String.fromCodePoint(...out); } catch { return label; }
}

const CONFUSABLE_MAP = {
  '\u0430': 'a', '\u0432': 'b', '\u0441': 'c', '\u0501': 'd', '\u0435': 'e', '\u0261': 'g', '\u04bb': 'h',
  '\u0456': 'i', '\u0458': 'j', '\u043a': 'k', '\u04cf': 'l', '\u043c': 'm', '\u043e': 'o', '\u0440': 'p',
  '\u051b': 'q', '\u0455': 's', '\u0442': 't', '\u0443': 'y', '\u0445': 'x', '\u0433': 'r', '\u043f': 'n',
  '\u03b1': 'a', '\u03b2': 'b', '\u03b5': 'e', '\u03b9': 'i', '\u03ba': 'k', '\u03bd': 'v', '\u03bf': 'o',
  '\u03c1': 'p', '\u03c4': 't', '\u03c5': 'u', '\u03c7': 'x', '\u03c9': 'w',
};
const PROTECTED_BRANDS = /^(google|gmail|youtube|apple|icloud|netflix|primevideo|amazon|hotstar|jiohotstar|jiocinema|whatsapp|instagram|facebook|microsoft|outlook|github|paypal|paytm|razorpay|phonepe|hdfcbank|icicibank|onlinesbi|axisbank|kotak|nathanielschool)$/;
const CRED_LURE_RE = /(google|gmail|youtube|apple|icloud|netflix|primevideo|amazon|hotstar|jiohotstar|whatsapp|instagram|facebook|microsoft|paypal|paytm|razorpay|hdfc|icici|sbi|axis|bank|login|signin|account|verify|secure)/i;

// Money sites and the addresses they really use. A page that wears one of these names at another
// address is stopped before it loads: the lists only learn about it after somebody has lost money.
const MONEY_SITES = {
  paypal: ['paypal.com', 'paypal.me', 'paypalobjects.com', 'paypal-corp.com', 'paypal-community.com'],
  paytm: ['paytm.com', 'paytm.in', 'paytmbank.com', 'paytmmoney.com', 'paytmpayments.com', 'paytmmall.com', 'paytminsurance.co.in'],
  razorpay: ['razorpay.com', 'razorpay.in', 'rzp.io'], phonepe: ['phonepe.com'], stripe: ['stripe.com', 'stripe.network', 'stripe.dev'],
  hdfcbank: ['hdfcbank.com', 'hdfcbank.net', 'hdfcbank.bank.in'], icicibank: ['icicibank.com', 'icicibank.co.in', 'icicibank.bank.in'],
  onlinesbi: ['onlinesbi.sbi', 'onlinesbi.com', 'sbi.co.in', 'onlinesbi.sbi.bank.in'], axisbank: ['axisbank.com', 'axisbank.co.in', 'axis.bank.in'],
  kotak: ['kotak.com', 'kotak.bank.in'], chase: ['chase.com'], wellsfargo: ['wellsfargo.com'], bankofamerica: ['bankofamerica.com', 'bofa.com'],
  barclays: ['barclays.co.uk', 'barclays.com', 'barclays.in'], hsbc: ['hsbc.com', 'hsbc.co.in', 'hsbc.co.uk', 'hsbcnet.com'],
};
const LURES = new Set(['login', 'signin', 'logon', 'secure', 'security', 'verify', 'verification', 'kyc', 'update', 'account', 'accounts', 'support', 'netbanking', 'refund', 'customer', 'care', 'helpdesk', 'help', 'reward', 'rewards', 'alert', 'unlock', 'pay', 'payment', 'payments', 'billing', 'invoice', 'online', 'service']);
const LOOKS_LIKE = { 0: 'o', 1: 'l', 3: 'e', 5: 's', 7: 't', 8: 'b' };
const plainLetters = (w) => w.replace(/rn/g, 'm').replace(/vv/g, 'w').replace(/[013578]/g, (d) => LOOKS_LIKE[d]);
// "paypa1.com", "hdfcbank-login.xyz" and "www.paypal.com.check-id.ru", and nothing that merely has
// one of the names inside a longer word.
function lookalike(host) {
  for (const [brand, real] of Object.entries(MONEY_SITES)) {
    if (real.some((r) => host === r || host.endsWith('.' + r))) return null;
  }
  const labels = host.split('.');
  for (const brand of Object.keys(MONEY_SITES)) {
    const asOne = `${brand}.com.`;
    const at = `.${host}.`.indexOf(`.${asOne}`);
    if (at >= 0 && `.${host}`.slice(at + asOne.length + 1).split('.').filter(Boolean).length >= 2) return brand;
    for (const label of labels.slice(0, -1)) {
      if (label !== brand && /[013578]|rn|vv/.test(label) && (plainLetters(label) === brand || plainLetters(label) === plainLetters(brand))) return brand;
      const words = label.split('-');
      if (words.length > 1 && words.some((w) => w === brand || (w !== plainLetters(w) && plainLetters(w) === brand)) && words.every((w) => w === brand || plainLetters(w) === brand || LURES.has(w))) return brand;
    }
  }
  return null;
}

// Catches zero-hour phishing tricks before a list ever hears about the domain:
//   1. "https://accounts.google.com@evil.site/login" (@ authority credential spoofing)
//   2. "https://xn--pple-43d.com" (Cyrillic/Greek IDN homograph impersonation)
function deceptiveUrl(url) {
  let u;
  try { u = new URL(url); } catch { return null; }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
  const host = u.hostname.replace(/^www\./, '').replace(/\.$/, '').toLowerCase();
  if (!host || LOCAL_HOST_RE.test(host) || host.endsWith('.local')) return null;
  if (u.username || u.password) {
    // A malformed %-escape must not throw: verdict() runs inside navigation handlers.
    let auth = `${u.username}:${u.password}`;
    try { auth = decodeURIComponent(auth); } catch { /* keep it raw */ }
    if (u.username.includes('.') || CRED_LURE_RE.test(auth)) return 'phishing';
  }
  if (host.includes('xn--')) {
    for (const part of host.split('.')) {
      if (!part.startsWith('xn--')) continue;
      const decoded = decodePunycode(part);
      if (decoded === part) continue;
      // Mixed ASCII Latin + Cyrillic/Greek/Armenian inside one label is almost always a homograph spoof.
      if (/[a-z]/.test(decoded) && /[\u0370-\u058F]/.test(decoded)) return 'phishing';
      const skeleton = [...decoded].map((ch) => CONFUSABLE_MAP[ch] || ch).join('').replace(/[^a-z0-9]/g, '');
      if (PROTECTED_BRANDS.test(skeleton)) return 'phishing';
    }
  }
  return lookalike(host) ? 'lookalike' : null;
}

const BIDI_SPOOF_RE = /[\u202A-\u202E\u2066-\u2069]/;
const DOUBLE_EXT_TROJAN_RE = /\.(pdf|docx?|xlsx?|pptx?|rtf|txt|csv|jpe?g|png|gif|webp|svg|mp3|mp4|mkv|avi|mov|wav|flac|zip)\.(exe|scr|bat|cmd|com|msi|msp|vbs|vbe|jse|wsf|wsh|hta|ps1|pif|cpl|reg|apk|dex|sh|command|js|lnk|app|pkg|dmg|desktop|appimage|deb|rpm)(\.|$)/i;

// Catches Trojan download disguises (right-to-left override filenames and double-extension
// executables pretending to be PDFs, music or photos) as well as dangerous redirect hops.
function downloadThreat(filename, urls = [], verdictFn = null) {
  const name = String(filename || '').trim();
  if (BIDI_SPOOF_RE.test(name)) return { kind: 'malware', reason: 'The filename contains text direction controls' };
  if (DOUBLE_EXT_TROJAN_RE.test(name)) return { kind: 'malware', reason: 'A program has a document or media extension in its name' };
  if (typeof verdictFn === 'function') {
    for (const u of urls) {
      const hit = u && verdictFn(u);
      if (hit) return { kind: hit, reason: `${hostOf(u)} is reported for ${hit}` };
    }
  }
  return null;
}

// Every feed keeps only its own hosts, so a host that a list drops (cleaned up, or a false
// alarm) stops being blocked at the next refresh. The bundled baseline snapshot stands in only
// until every feed has arrived at least once. feeds: { feedId: [host, ...] }.
function combineFeeds(feeds, lists, baseline) {
  const out = new Map();
  const complete = lists.every((l) => feeds[l.id] && feeds[l.id].length);
  if (!complete && baseline) for (const [h, k] of baseline) out.set(h, k);
  for (const l of lists) for (const h of (feeds[l.id] || [])) out.set(h, l.kind);
  return out;
}

// "0.0.0.0 bad.example" or "185.x.x.x" -> "bad.example" / "185.x.x.x", comments and private IPs dropped.
function parseHosts(text) {
  const out = [];
  for (const line of String(text).split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed[0] === '#' || trimmed[0] === '!') continue;
    const host = trimmed.split('#')[0].trim().split(/\s+/).pop().toLowerCase();
    if (!/^(?:[a-z0-9_-]+\.)+[a-z0-9-]+$/.test(host) || host.length > 253) continue;
    if (!host || !host.includes('.') || host[0] === '#' || host[0] === '!') continue;
    if (IPV4_RE.test(host) && LOCAL_HOST_RE.test(host)) continue;
    out.push(host);
  }
  return out;
}

function createShield({ dir, fetchImpl, log }) {
  const fetcher = fetchImpl || fetch;
  const enginePath = path.join(dir, 'blocker.bin');
  const stampPath = path.join(dir, 'shield.json');
  const dangerPath = path.join(dir, 'danger-hosts.txt');

  let blocker = null;
  let sessions = new Set();
  // host -> 'malware' | 'phishing'
  let danger = new Map();
  let allowed = new Set();      // sites where you have chosen to let the ads through
  let presetHosts = [];         // the starting setup's own sites, left alone entirely
  const counts = new Map();     // webContentsId -> how many requests were stopped
  let onChange = () => {};

  const stamp = () => { try { return JSON.parse(fs.readFileSync(stampPath, 'utf8')); } catch { return {}; } };
  const putStamp = (patch) => {
    try { fs.writeFileSync(stampPath, JSON.stringify({ ...stamp(), ...patch }, null, 2)); } catch {}
  };
  const note = (e) => { if (log) log(e); };
  const presetHost = (url) => { const h = hostOf(url); return !!h && presetHosts.some((x) => h === x || h.endsWith(`.${x}`)); };

  // ------------------------------------------------------------ ads and trackers
  const { ElectronBlocker } = require('@ghostery/adblocker-electron');
  const bundledList = path.join(__dirname, '../../assets/shield/easylist-easyprivacy.txt.gz');
  let refreshJob;
  let usingBundle = false;

  async function loadEngine() {
    try {
      return ElectronBlocker.deserialize(await fs.promises.readFile(enginePath));
    } catch {
      // First launch and damaged caches both start with complete network and cosmetic rules.
      const rules = require('node:zlib').gunzipSync(await fs.promises.readFile(bundledList));
      usingBundle = true;
      return ElectronBlocker.parse(rules.toString('utf8'));
    }
  }

  function refreshAds() {
    if (refreshJob) return refreshJob;
    refreshJob = (async () => {
      // Do not replace working rules with an error page or a partial download.
      const engine = await ElectronBlocker.fromPrebuiltFull(async url => {
        const match = url.match(/\/easylist\/(easylist|easyprivacy)\.txt$/);
        const response = await fetcher(match ? `https://easylist.to/easylist/${match[1]}.txt` : url,
          { signal: AbortSignal.timeout(20000) });
        if (!response.ok) throw new Error(`Filter list returned ${response.status}`);
        return response;
      });
      await fs.promises.writeFile(enginePath + '.tmp', engine.serialize());
      await fs.promises.rename(enginePath + '.tmp', enginePath);
      putStamp({ engineAt: Date.now() });
      return true;
    })().catch(e => { note({ tool: 'shield', error: e.message }); return false; })
      .finally(() => { refreshJob = null; });
    return refreshJob;
  }

  // "@@*$domain=site" is the one form that lets everything through on one site
  // and nowhere else, subdomains included. A "$document" exception only excuses
  // the page itself, which is not what "allow ads here" means.
  // The exceptions already in the engine, so that taking a site off the allow
  // list really takes it off. updateFromDiff only ever adds unless you hand it
  // back what to remove.
  let added = [];
  function applyExceptions() {
    if (!blocker) return;
    const mine = [...allowed].map((h) => `@@*$domain=${h}`);
    const ours = presetHosts.flatMap((h) => [`@@||${h}^$document`, `@@||${h}^`]);
    const next = [...NEVER_TOUCH, ...ours, ...mine];
    const removed = added.filter((f) => !next.includes(f));
    try { blocker.updateFromDiff({ added: next, removed }); added = next; } catch (e) { note({ tool: 'shield', error: e.message }); }
  }

  // The engine holds one shared message handler, so it is cleared before each
  // login's session is added.
  function enable(ses) {
    sessions.add(ses);
    if (!blocker || blocker.isBlockingEnabled(ses)) return;
    const { ipcMain } = require('electron');
    ipcMain.removeHandler('@ghostery/adblocker/inject-cosmetic-filters');
    ipcMain.removeHandler('@ghostery/adblocker/is-mutation-observer-enabled');
    try { blocker.enableBlockingInSession(ses); } catch (e) { note({ tool: 'shield', error: e.message }); }
  }

  function disable(ses) {
    sessions.delete(ses);
    if (!blocker || !blocker.isBlockingEnabled(ses)) return;
    try { blocker.disableBlockingInSession(ses); } catch (e) { note({ tool: 'shield', error: e.message }); }
  }

  // ------------------------------------------------------------ dangerous sites
  // danger-hosts.txt holds "host<TAB>kind<TAB>feed" so each feed can be replaced on its own.
  const bundledDanger = path.join(__dirname, '../../assets/shield/danger-baseline.txt.gz');
  let feeds = {};          // feedId -> [host, ...]
  let baseline = null;     // Map host -> kind, from the bundled snapshot, read once
  const legacyFeed = (kind) => (kind === 'malware' ? 'urlhaus' : 'phishing');
  function readBaseline() {
    if (baseline) return baseline;
    baseline = new Map();
    try {
      if (fs.existsSync(bundledDanger)) {
        const text = require('node:zlib').gunzipSync(fs.readFileSync(bundledDanger)).toString('utf8');
        for (const line of text.split('\n')) {
          const [host, kind] = line.split('\t');
          if (host) baseline.set(host, kind === 'malware' ? 'malware' : 'phishing');
        }
      }
    } catch {}
    return baseline;
  }
  function rebuildDanger() {
    const complete = DANGER_LISTS.every((l) => feeds[l.id] && feeds[l.id].length);
    danger = combineFeeds(feeds, DANGER_LISTS, complete ? null : readBaseline());
  }
  function loadDangerCache() {
    feeds = {};
    try {
      if (fs.existsSync(dangerPath)) {
        for (const line of fs.readFileSync(dangerPath, 'utf8').split('\n')) {
          const [host, kind, feed] = line.split('\t');
          if (!host) continue;
          const id = feed || legacyFeed(kind);
          if (!DANGER_LISTS.some((l) => l.id === id)) continue;
          (feeds[id] = feeds[id] || []).push(host);
        }
      }
    } catch {}
    // Cold start or offline first launch: the bundled baseline covers any feed not yet on disk,
    // so there is never a zero-protection window before fetchDanger() completes.
    rebuildDanger();
  }

  async function fetchDanger() {
    const tags = stamp().dangerTags || {};
    const nextTags = { ...tags };
    let changed = false;
    let reached = 0;
    for (const list of DANGER_LISTS) {
      const key = list.id;
      try {
        // Only ask "has it changed?" when this feed's hosts are actually on disk.
        const have = feeds[key] && feeds[key].length;
        const headers = have && tags[key] ? { 'If-None-Match': tags[key] } : {};
        const res = await fetcher(list.url, { headers, signal: AbortSignal.timeout(20000) });
        if (res.status === 304 && have) { reached++; continue; }          // nothing new; a few hundred bytes spent
        if (!res.ok) continue;
        const hosts = parseHosts(await res.text());
        if (!hosts.length) continue;
        reached++;
        feeds[key] = hosts;                                                  // replaces only this feed's hosts
        nextTags[key] = res.headers.get('etag') || '';
        changed = true;
      } catch (e) { note({ tool: 'shield', error: `${key}: ${e.message}` }); }
    }
    if (!changed) {
      if (reached === DANGER_LISTS.length) putStamp({ dangerAt: Date.now() });  // asked, nothing new - do not ask again tomorrow
      return;
    }
    const before = new Set(danger.keys());
    rebuildDanger();
    const counts = {};
    for (const l of DANGER_LISTS) counts[l.id] = (feeds[l.id] || []).length;
    putStamp({ ...(reached === DANGER_LISTS.length ? { dangerAt: Date.now() } : {}), dangerTags: nextTags, dangerByFeed: counts });
    try {
      const lines = [];
      for (const l of DANGER_LISTS) for (const h of (feeds[l.id] || [])) lines.push(`${h}\t${l.kind}\t${l.id}`);
      fs.writeFileSync(dangerPath, lines.join('\n'));
    } catch (e) { note({ tool: 'shield', error: e.message }); }
    feedDangerToEngine(before);
  }

  // The warning page stops you walking in the front door. These filters stop a
  // page you trust from quietly pulling a file off one of those hosts.
  function feedDangerToEngine(before) {
    if (!blocker || !danger.size) return;
    try {
      const removed = before ? [...before].filter((h) => !danger.has(h)).map((h) => `||${h}^$all`) : [];
      blocker.updateFromDiff({ added: [...danger.keys()].map((h) => `||${h}^$all`), removed });
    } catch (e) { note({ tool: 'shield', error: `feed: ${e.message}` }); }
  }

  // bad.example matches bad.example and pay.bad.example, nothing else.
  // Also catches zero-hour deceptive URLs (@-authority spoofing and IDN homographs).
  function verdict(url) {
    const spoof = deceptiveUrl(url);
    if (spoof) return spoof;
    if (!danger.size) return null;
    let host = hostOf(url);
    if (!host || LOCAL_HOST_RE.test(host)) return null;
    if (IPV4_RE.test(host)) return danger.get(host) || null;
    while (host.includes('.')) {
      const hit = danger.get(host);
      if (hit) return hit;
      host = host.slice(host.indexOf('.') + 1);
    }
    return null;
  }

  // ------------------------------------------------------------ start
  async function start({ sessions: list = [], allowSites = [], onCount, presetSites = [] } = {}) {
    allowed = new Set(allowSites.map((h) => String(h).replace(/^www\./, '').toLowerCase()));
    presetHosts = presetSites.map((h) => String(h).toLowerCase());
    if (onCount) onChange = onCount;
    loadDangerCache();
    try {
      for (const ses of list) sessions.add(ses);
      blocker = await loadEngine();
      applyExceptions();
      // Hiding boxes on a page is the part most likely to break a site, so it
      // is skipped on YouTube and the school's sites, and on anywhere you have
      // chosen to let the ads through.
      const inject = blocker.onInjectCosmeticFilters;
      blocker.onInjectCosmeticFilters = async (e, url, msg) => (
        COSMETIC_OFF.test(url) || allowed.has(hostOf(url)) || presetHost(url) ? undefined : inject(e, url, msg)
      );
      blocker.on('request-blocked', (request) => {
        const id = request.tabId;
        if (!id) return;
        counts.set(id, (counts.get(id) || 0) + 1);
        onChange(id, counts.get(id));
      });
      for (const ses of sessions) enable(ses);
      if (usingBundle || Date.now() - (stamp().engineAt || 0) > WEEK) refreshAds();
      feedDangerToEngine();
    } catch (e) { note({ tool: 'shield', error: e.message }); }
    const dangerAge = Date.now() - (stamp().dangerAt || 0);
    if (dangerAge > HALF_DAY) fetchDanger().catch((e) => note({ tool: 'shield', error: e.message }));
  }

  return {
    start,
    enable,
    disable,
    verdict,
    ready: () => !!blocker,
    blockedOn: (id) => counts.get(id) || 0,
    forget: (id) => counts.delete(id),
    reset: (id) => { counts.set(id, 0); onChange(id, 0); },
    isAllowed: (url) => allowed.has(hostOf(url)),
    // Would this request be stopped? Used by the tests, and the honest answer
    // to "is the blocking actually on".
    matches(url, sourceUrl, type = 'script') {
      if (!blocker) return false;
      const { Request } = require('@ghostery/adblocker-electron');
      return blocker.match(Request.fromRawDetails({ url, sourceUrl, type })).match;
    },
    setAllowed(list) { allowed = new Set(list.map((h) => String(h).replace(/^www\./, '').toLowerCase())); applyExceptions(); },
    // The starting setup's own sites. Empty with no preset.
    setPresetHosts(list) { presetHosts = (list || []).map((h) => String(h).toLowerCase()); applyExceptions(); },
    status: () => ({
      on: !!blocker,
      // A prebuilt engine does not keep the names of the lists it was built
      // from, so the honest measure of what is loaded is how big it is.
      listsMB: (() => { try { return Math.round(fs.statSync(usingBundle ? bundledList : enginePath).size / 104857.6) / 10; } catch { return 0; } })(),
      dangerous: danger.size,
      listsAt: stamp().engineAt || 0,
      dangerAt: stamp().dangerAt || 0,
      allowed: [...allowed],
    }),
    refreshDanger: () => fetchDanger(),
    refreshDangerIfOld: () => (Date.now() - (stamp().dangerAt || 0) > HALF_DAY ? fetchDanger() : Promise.resolve()),
    refreshAds,
    hostOf,
    deceptiveUrl,
    downloadThreat: (filename, urls) => downloadThreat(filename, urls, verdict),
  };
}

module.exports = { lookalike, createShield, parseHosts, combineFeeds, deceptiveUrl, downloadThreat, decodePunycode, NEVER_TOUCH, COSMETIC_OFF, DANGER_LISTS }; // shared with the Quest build (quest/shield)
