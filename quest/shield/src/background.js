// Cue Shield for Quest: the desktop's ad, tracker and dangerous-site protection as a built-in
// Gecko extension. Same EasyList + EasyPrivacy lists, same Ghostery engine, same exceptions
// (generated into rules.js from src/main/shield.js at build time).
//
// What leaves the headset: nothing about your browsing. The dangerous-site lists are public host
// files downloaded every three days from malware-filter.gitlab.io, without cookies; every check
// against them happens here. Per-site choices come from Cue itself over the "cueShield" port:
// normal-tab choices are kept by Cue, Vanish choices only in memory and dropped when Vanish ends.
import { WebExtensionBlocker } from '@ghostery/adblocker-webextension';
import { COSMETIC_OFF, DANGER_LISTS } from './rules.js';

const THREE_DAYS = 3 * 24 * 60 * 60 * 1000;
let allowNormal = new Set();
const allowVanish = new Set();
const passed = new Set(); // dangerous hosts you chose to open anyway, until Cue closes
// Settings > Shield in Cue's flat window: either half can be switched off. Both start on.
let adsOn = true;
let dangerOn = true;
let danger = new Map(); // host -> 'malware' | 'phishing'

const hostOf = (url) => { try { return new URL(url).hostname.replace(/^www\./, '').toLowerCase(); } catch { return ''; } };
const within = (host, set) => {
  for (let h = host; h; h = h.includes('.') ? h.slice(h.indexOf('.') + 1) : '') if (set.has(h)) return true;
  return false;
};
const allowedHere = (url, incognito) => {
  const host = hostOf(url);
  return !!host && (within(host, allowNormal) && !incognito || within(host, allowVanish) && incognito);
};
// The page a request belongs to: itself for a page, else the top of its frame chain.
const pageOf = (d) => d.type === 'main_frame' ? d.url
  : (d.frameAncestors && d.frameAncestors.length ? d.frameAncestors[d.frameAncestors.length - 1].url : (d.documentUrl || d.originUrl || ''));
function verdict(url) {
  let host = hostOf(url);
  while (host && host.includes('.')) {
    const hit = danger.get(host);
    if (hit) return hit;
    host = host.slice(host.indexOf('.') + 1);
  }
  return null;
}

// ---- Cue's per-site choices
let port = null;
// The app may not be listening yet when this script starts; until it answers, every site is
// shielded (nothing is allowed), which is the safe way round. Retries stop after about a minute.
function connect(tries = 0) {
  try {
    port = browser.runtime.connectNative('cueShield');
    port.onMessage.addListener((m) => {
      if (!m || typeof m !== 'object') return;
      if (m.type === 'init') allowNormal = new Set((m.allow || []).map(String));
      else if (m.type === 'allow') {
        const set = m.private ? allowVanish : allowNormal;
        if (m.allowed) set.add(String(m.host)); else set.delete(String(m.host));
      } else if (m.type === 'vanishEnded') allowVanish.clear();
      else if (m.type === 'switches') { adsOn = m.ads !== false; dangerOn = m.danger !== false; }
    });
    if (port.onDisconnect) port.onDisconnect.addListener(() => { port = null; allowVanish.clear(); if (tries < 30) setTimeout(() => connect(tries + 1), 2000); });
  } catch (e) { if (tries < 30) setTimeout(() => connect(tries + 1), 2000); }
}
connect();

// ---- Dangerous sites: public lists, checked locally
async function loadDanger() {
  const { dangerHosts, dangerAt, etags } = await browser.storage.local.get(['dangerHosts', 'dangerAt', 'etags']);
  if (dangerHosts) danger = new Map(dangerHosts);
  if (Date.now() - (dangerAt || 0) < THREE_DAYS && danger.size) return;
  const tags = etags || {};
  const fresh = new Map();
  let got = 0;
  for (const { kind, url } of DANGER_LISTS) {
    try {
      const res = await fetch(url, { credentials: 'omit', cache: 'no-store', headers: tags[url] ? { 'If-None-Match': tags[url] } : {} });
      if (res.status === 304) { for (const [h, k] of danger) if (k === kind) fresh.set(h, k); got++; continue; }
      if (!res.ok) continue;
      tags[url] = res.headers.get('ETag') || '';
      for (const line of (await res.text()).split('\n')) {
        if (!line || line[0] === '#') continue;
        const host = line.trim().split(/\s+/).pop();
        if (host && host.includes('.') && !host.startsWith('#')) fresh.set(host.toLowerCase(), kind);
      }
      got++;
    } catch (e) { /* keep what we had */ }
  }
  if (got) {
    danger = fresh.size ? fresh : danger;
    await browser.storage.local.set({ dangerHosts: [...danger], dangerAt: Date.now(), etags: tags });
  }
}

// ---- What was stopped on each page, for the count on Cue's shield button. Only the number and
// the page it happened on go to the app, a second at a time, and only while something changed.
const counts = new Map(); // tabId -> { page, private, n }
let countTimer = null;
function counted(d, stopped) {
  if (d.tabId === undefined || d.tabId < 0) return;
  if (d.type === 'main_frame') { counts.set(d.tabId, { page: d.url, private: !!d.incognito, n: 0 }); return; }
  if (!stopped) return;
  const c = counts.get(d.tabId) || { page: pageOf(d), private: !!d.incognito, n: 0 };
  c.n++; c.dirty = true;
  counts.set(d.tabId, c);
  if (!countTimer) countTimer = setTimeout(sendCounts, 1000);
}
function sendCounts() {
  countTimer = null;
  const list = [];
  for (const c of counts.values()) if (c.dirty) { c.dirty = false; list.push({ page: c.page, private: c.private, n: c.n }); }
  if (list.length && port) { try { port.postMessage({ type: 'blocked', list }); } catch (e) { /* the app is away */ } }
}
if (browser.tabs && browser.tabs.onRemoved) browser.tabs.onRemoved.addListener((id) => counts.delete(id));

// ---- Ads and trackers
async function start() {
  const bytes = new Uint8Array(await (await fetch(browser.runtime.getURL('engine.bin'))).arrayBuffer());
  const blocker = WebExtensionBlocker.deserialize(bytes);
  const before = blocker.onBeforeRequest;
  const decide = (b, d) => {
    if (dangerOn && (d.type === 'main_frame' || d.type === 'sub_frame')) {
      const kind = verdict(d.url);
      if (kind && !passed.has(hostOf(d.url))) {
        if (d.type === 'sub_frame') return { cancel: true };
        return { redirectUrl: `${browser.runtime.getURL('blocked.html')}#${encodeURIComponent(JSON.stringify({ url: d.url, kind }))}` };
      }
    } else if (dangerOn && danger.size && verdict(d.url)) return { cancel: true };
    if (!adsOn || allowedHere(pageOf(d), d.incognito)) return {};
    return before(b, d);
  };
  blocker.onBeforeRequest = (b, d) => {
    const r = decide(b, d) || {};
    counted(d, !!(r.cancel || (r.redirectUrl && d.type !== 'main_frame')));
    return r;
  };
  const headers = blocker.onHeadersReceived;
  blocker.onHeadersReceived = (b, d) => (!adsOn || allowedHere(pageOf(d), d.incognito) ? {} : headers(b, d));
  const message = blocker.onRuntimeMessage;
  blocker.onRuntimeMessage = (b, msg, sender) => {
    if (msg && msg.action === 'cueShieldPass') { passed.add(hostOf(msg.url)); return Promise.resolve({ ok: true }); }
    const url = (sender && (sender.url || (sender.tab && sender.tab.url))) || '';
    const incognito = !!(sender && sender.tab && sender.tab.incognito);
    if (!adsOn || COSMETIC_OFF.test(url) || allowedHere(url, incognito)) return Promise.resolve({ active: false });
    return message(b, msg, sender);
  };
  blocker.enableBlockingInBrowser(browser);
}

start();
loadDanger();
setInterval(loadDanger, 6 * 60 * 60 * 1000);
