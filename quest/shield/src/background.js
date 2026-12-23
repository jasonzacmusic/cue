// Cue Shield for Quest: the desktop's ad, tracker, Trojan and dangerous-site protection as a
// built-in Gecko extension. Same EasyList + EasyPrivacy lists, same Ghostery engine, same baseline
// threat snapshot, same heuristic phishing/Trojan rules and exceptions (generated into rules.js
// from src/main/shield.js at build time).
//
// What leaves the headset: nothing about your browsing. The dangerous-site lists are public host
// and C2 files downloaded every three days without cookies; every check against them happens locally.
// Per-site choices come from Cue itself over the "cueShield" port: normal-tab choices are kept by
// Cue, Vanish choices live only in memory and are wiped when Vanish ends.
import { WebExtensionBlocker } from '@ghostery/adblocker-webextension';
import {
  COSMETIC_OFF, DANGER_LISTS, IPV4_RE, LOCAL_HOST_RE,
  combineFeeds, deceptiveUrl, downloadThreat, parseHosts,
} from './rules.js';

const THREE_DAYS = 3 * 24 * 60 * 60 * 1000;
let allowNormal = new Set();
const allowVanish = new Set();
let vanish = null; // which Vanish this is: Cue gives each one a number
const vanishTabs = new Set(); // the tabs open in it
const passedNormal = new Set(); // dangerous hosts you chose to open anyway in normal tabs
const passedVanish = new Set(); // dangerous hosts you chose to open anyway in Vanish (wiped on exit)
let adsOn = true;
let dangerOn = true;
let danger = new Map(); // host -> 'malware' | 'phishing'

const hostOf = (url) => { try { return new URL(url).hostname.replace(/^www\./, '').toLowerCase(); } catch { return ''; } };
const fileOf = (url) => { try { return decodeURIComponent(new URL(url).pathname.split('/').pop() || ''); } catch { return ''; } };
const within = (host, set) => {
  for (let h = host; h; h = h.includes('.') ? h.slice(h.indexOf('.') + 1) : '') if (set.has(h)) return true;
  return false;
};
const allowedHere = (url, incognito) => {
  const host = hostOf(url);
  return !!host && ((within(host, allowNormal) && !incognito) || (within(host, allowVanish) && incognito));
};
const passedHere = (url, incognito) => {
  const host = hostOf(url);
  return !!host && (incognito ? passedVanish.has(host) : passedNormal.has(host));
};
// The page a request belongs to: itself for a page, else the top of its frame chain.
const pageOf = (d) => (d.type === 'main_frame' ? d.url
  : (d.frameAncestors && d.frameAncestors.length ? d.frameAncestors[d.frameAncestors.length - 1].url : (d.documentUrl || d.originUrl || '')));

function verdict(url) {
  const spoof = deceptiveUrl(url);
  if (spoof) return spoof;
  const fname = fileOf(url);
  if (fname) {
    const trojan = downloadThreat(fname);
    if (trojan) return trojan.kind;
  }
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

// ---- Cue's per-site choices & Vanish lifecycle
let port = null;
let checkCinemaUrl = () => false;
let cinema = null;

function endCinema(state = 'stopped') {
  if (!cinema) return;
  const ended = cinema;
  cinema = null;
  browser.tabs.sendMessage(ended.tab, { action: 'cueCinemaState', id: ended.id, state }, { frameId: 0 }).catch(() => {});
}

function secureMediaUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password && url.href.length <= 8192 ? url.href : null;
  } catch { return null; }
}

function cinemaMessage(message) {
  if (message.type === 'cinemaAllow') {
    const url = secureMediaUrl(message.url);
    const ok = !!(url && cinema && cinema.id === message.id && checkCinemaUrl(url, cinema.page, cinema.private));
    port?.postMessage({ type: 'cinemaAllowResult', check: message.check, ok });
  } else if (message.type === 'cinemaState' && cinema?.id === message.id) {
    if (message.state === 'playing') {
      browser.tabs.sendMessage(cinema.tab, { action: 'cueCinemaState', id: cinema.id, state: 'playing' }, { frameId: 0 }).catch(() => {});
    } else {
      endCinema(message.state);
    }
  }
}
// Every message from Cue holds the whole list.
function takeSites(m) {
  if (m.round !== vanish) wipeVanishMemory();
  vanish = m.round;
  allowNormal = new Set((m.allow || []).map(String));
  allowVanish.clear();
  for (const host of m.vanish || []) allowVanish.add(String(host));
}
// Vanish is also over for the shield when its last tab closes, whether Cue can be heard or not. If there is
// a Vanish still, Cue answers with its list.
function vanishTabGone(id) {
  if (!vanishTabs.delete(id) || vanishTabs.size) return;
  wipeVanishMemory();
  port?.postMessage({ type: 'sites' });
}
function wipeVanishMemory() {
  allowVanish.clear();
  passedVanish.clear();
  for (const [id, c] of counts) if (c.private) counts.delete(id);
  if (cinema?.private) endCinema();
}
function connect(tries = 0) {
  try {
    port = browser.runtime.connectNative('cueShield');
    port.onMessage.addListener((m) => {
      if (!m || typeof m !== 'object') return;
      if (m.type === 'init') takeSites(m);
      // One change at a time, as Cue said it until 0.8.1. test/shield-parity.js, shared with desktop Cue, still does.
      else if (m.type === 'allow') {
        const set = m.private ? allowVanish : allowNormal;
        if (m.allowed) set.add(String(m.host)); else set.delete(String(m.host));
      } else if (m.type === 'vanishEnded') wipeVanishMemory();
      else if (m.type === 'switches') { adsOn = m.ads !== false; dangerOn = m.danger !== false; }
      else cinemaMessage(m);
    });
    if (port.onDisconnect) {
      port.onDisconnect.addListener(() => {
        port = null;
        endCinema();
        wipeVanishMemory();
        if (tries < 30) setTimeout(() => connect(tries + 1), 2000);
      });
    }
  } catch (e) { if (tries < 30) setTimeout(() => connect(tries + 1), 2000); }
}
connect();

// ---- Dangerous sites: bundled offline baseline + public 3-day refresh, checked locally.
// Each feed keeps only its own hosts (storage "dangerFeeds": feedId -> [host]), so a host a list
// drops stops being blocked at the next refresh. The baseline only stands in for feeds not yet fetched.
let baseline = null;
async function readBaseline() {
  if (baseline) return baseline;
  baseline = new Map();
  try {
    const res = await fetch(browser.runtime.getURL('danger-baseline.txt'));
    if (res.ok) {
      for (const line of (await res.text()).split('\n')) {
        const [host, kind] = line.split('\t');
        if (host) baseline.set(host, kind === 'malware' ? 'malware' : 'phishing');
      }
    }
  } catch (e) { /* test or minimal bundle without baseline file */ }
  return baseline;
}
const complete = (feeds) => DANGER_LISTS.every((l) => feeds[l.id] && feeds[l.id].length);
async function rebuild(feeds) {
  danger = combineFeeds(feeds, DANGER_LISTS, complete(feeds) ? null : await readBaseline());
}

async function loadDanger() {
  const { dangerFeeds, dangerHosts, dangerAt, etags } = await browser.storage.local.get(['dangerFeeds', 'dangerHosts', 'dangerAt', 'etags']);
  const feeds = { ...(dangerFeeds || {}) };
  if (!dangerFeeds && dangerHosts && dangerHosts.length) {
    // 0.2.0 kept one merged list; sort it back into feeds by kind until the next refresh replaces it.
    for (const [h, k] of dangerHosts) { const id = k === 'malware' ? 'urlhaus' : 'phishing'; (feeds[id] = feeds[id] || []).push(h); }
  }
  await rebuild(feeds);
  if (Date.now() - (dangerAt || 0) < THREE_DAYS && danger.size) return;
  const tags = { ...(etags || {}) };
  let got = 0;
  let changed = false;
  for (const { id, url } of DANGER_LISTS) {
    try {
      const have = feeds[id] && feeds[id].length;
      const res = await fetch(url, { credentials: 'omit', cache: 'no-store', headers: have && tags[url] ? { 'If-None-Match': tags[url] } : {} });
      if (res.status === 304 && have) { got++; continue; }
      if (!res.ok) continue;
      const hosts = parseHosts(await res.text());
      if (!hosts.length) continue;
      tags[url] = res.headers.get('ETag') || '';
      feeds[id] = hosts;
      got++;
      changed = true;
    } catch (e) { /* keep what we had */ }
  }
  if (changed) await rebuild(feeds);
  if (got && dangerHosts && browser.storage.local.remove) await browser.storage.local.remove('dangerHosts');
  if (got) await browser.storage.local.set({ dangerFeeds: feeds, dangerAt: got === DANGER_LISTS.length ? Date.now() : (dangerAt || 0), etags: tags });
}

// ---- Blocked count telemetry back to Cue's own window bar (never leaves the headset)
const counts = new Map(); // tabId -> { page, private, n, dirty }
let countTimer = null;
function counted(d, stopped) {
  if (d.tabId === undefined || d.tabId < 0) return;
  if (d.incognito) vanishTabs.add(d.tabId);
  if (d.type === 'main_frame') { counts.set(d.tabId, { page: d.url, private: !!d.incognito, n: 0, dirty: true }); scheduleCounts(); return; }
  if (!stopped) return;
  const c = counts.get(d.tabId) || { page: pageOf(d), private: !!d.incognito, n: 0, dirty: false };
  c.n++; c.dirty = true;
  counts.set(d.tabId, c);
  scheduleCounts();
}
function scheduleCounts() {
  if (!countTimer) countTimer = setTimeout(sendCounts, 800);
}
function sendCounts() {
  countTimer = null;
  const list = [];
  for (const c of counts.values()) if (c.dirty) { c.dirty = false; list.push({ page: c.page, private: c.private, n: c.n }); }
  if (list.length && port) { try { port.postMessage({ type: 'blocked', list }); } catch (e) { /* app is away */ } }
}
const stopCinemaForTab = (id) => {
  if (cinema?.tab === id) {
    port?.postMessage({ type: 'cinemaStop', id: cinema.id });
    endCinema();
  }
};
browser.tabs?.onRemoved?.addListener((id) => {
  counts.delete(id);
  stopCinemaForTab(id);
  vanishTabGone(id);
});
browser.webNavigation?.onCommitted?.addListener(({ tabId, frameId }) => {
  if (frameId === 0) stopCinemaForTab(tabId);
});

// ---- Ads, trackers and dangerous requests
async function start() {
  await loadDanger();
  const bytes = new Uint8Array(await (await fetch(browser.runtime.getURL('engine.bin'))).arrayBuffer());
  const blocker = WebExtensionBlocker.deserialize(bytes);
  const before = blocker.onBeforeRequest;
  const decide = (b, d) => {
    if (dangerOn && (d.type === 'main_frame' || d.type === 'sub_frame')) {
      const kind = verdict(d.url);
      if (kind && !passedHere(d.url, d.incognito)) {
        if (d.type === 'sub_frame') return { cancel: true };
        return { redirectUrl: `${browser.runtime.getURL('blocked.html')}#${encodeURIComponent(JSON.stringify({ url: d.url, kind }))}` };
      }
    } else if (dangerOn && verdict(d.url) && !passedHere(d.url, d.incognito)) {
      return { cancel: true };
    }
    if (!adsOn || allowedHere(pageOf(d), d.incognito)) return {};
    return before(b, d);
  };
  checkCinemaUrl = (url, page, incognito) => {
    const result = decide(browser, {
      url, type: 'media', tabId: -1, incognito, documentUrl: page, originUrl: page, frameAncestors: [],
    }) || {};
    return !result.cancel && !result.redirectUrl;
  };
  blocker.onBeforeRequest = (b, d) => {
    const r = decide(b, d) || {};
    counted(d, !!(r.cancel || (r.redirectUrl && d.type !== 'main_frame')));
    return r;
  };
  const headers = blocker.onHeadersReceived;
  blocker.onHeadersReceived = (b, d) => (!adsOn || allowedHere(pageOf(d), d.incognito) ? {} : headers(b, d));
  const message = blocker.onRuntimeMessage;
  const blockedPagePrefix = browser.runtime.getURL('blocked.html');
  blocker.onRuntimeMessage = (b, msg, sender) => {
    if (['cueCinemaPlay', 'cueCinemaPick', 'cueCinemaStop', 'cueCinemaOptics'].includes(msg?.action)) {
      if (!port || sender?.frameId !== 0 || !sender.tab || typeof msg.id !== 'string') return Promise.resolve({ ok: false });
      if (msg.action === 'cueCinemaPlay' || msg.action === 'cueCinemaPick') {
        const picker = msg.action === 'cueCinemaPick';
        const url = picker ? null : secureMediaUrl(msg.url);
        const incognito = !!sender.tab.incognito;
        if (cinema || (!picker && (!url || !checkCinemaUrl(url, sender.url, incognito)))) return Promise.resolve({ ok: false });
        cinema = { tab: sender.tab.id, id: msg.id, page: sender.url, private: incognito };
        port.postMessage({ type: picker ? 'cinemaPick' : 'cinemaPlay', id: msg.id, url, page: sender.url, private: incognito,
          position: msg.position, paused: msg.paused, muted: msg.muted, volume: msg.volume, hls: msg.hls, limitMbps: msg.limitMbps, optics: msg.optics });
      } else if (cinema?.tab === sender.tab.id && cinema.id === msg.id) {
        if (msg.action === 'cueCinemaStop') stopCinemaForTab(sender.tab.id);
        else port.postMessage({ type: 'cinemaOptics', id: msg.id, optics: msg.optics });
      }
      return Promise.resolve({ ok: true });
    }
    if (msg && msg.action === 'cueShieldPass') {
      const senderUrl = String((sender && sender.url) || '');
      if (!senderUrl.startsWith(blockedPagePrefix)) return Promise.resolve({ ok: false });
      const incognito = !!(sender && sender.tab && sender.tab.incognito);
      const host = hostOf(msg.url);
      if (host) (incognito ? passedVanish : passedNormal).add(host);
      return Promise.resolve({ ok: true });
    }
    const url = (sender && (sender.url || (sender.tab && sender.tab.url))) || '';
    const incognito = !!(sender && sender.tab && sender.tab.incognito);
    if (!adsOn || COSMETIC_OFF.test(url) || allowedHere(url, incognito)) return Promise.resolve({ active: false });
    return message(b, msg, sender);
  };
  blocker.enableBlockingInBrowser(browser);
}

start();
setInterval(loadDanger, 6 * 60 * 60 * 1000);
