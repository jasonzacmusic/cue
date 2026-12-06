// Writes the marker (from ?m=) into cookies, localStorage, sessionStorage, IndexedDB, the Cache
// API, a service worker, the HTTP cache (picture and video) and history (#fragment, title).
const m = new URLSearchParams(location.search).get('m') || 'cue-trace-missing';
const out = document.getElementById('out');
const said = (what, ok) => { const li = document.createElement('li'); li.textContent = `${ok ? '✓' : '✗'} ${what}`; out.append(li); };
document.getElementById('m').textContent = m;
document.title = `Cue trace test ${m}`;
document.cookie = `cue_marker=${m}; max-age=31536000; path=/`; said('cookie', document.cookie.includes(m));
try { localStorage.setItem('cue_marker', m); said('localStorage', true); } catch { said('localStorage', false); }
try { sessionStorage.setItem('cue_marker', m); said('sessionStorage', true); } catch { said('sessionStorage', false); }
const idb = indexedDB.open('cue_marker_db', 1);
idb.onupgradeneeded = () => idb.result.createObjectStore('s');
idb.onsuccess = () => { const tx = idb.result.transaction('s', 'readwrite'); tx.objectStore('s').put(m, 'cue_marker'); tx.oncomplete = () => said('IndexedDB', true); };
idb.onerror = () => said('IndexedDB', false);
if (window.caches) caches.open(`cue-marker-${m}`).then((c) => c.put(`/cached-${m}`, new Response(m))).then(() => said('Cache API', true), () => said('Cache API', false));
else said('Cache API (not offered)', true);
if (navigator.serviceWorker) navigator.serviceWorker.register(`sw.js?m=${m}`).then(() => said('service worker', true), (e) => said('service worker: ' + e.message, false));
document.getElementById('pic').src = `picture.svg?m=${m}`;
const v = document.getElementById('v'); v.src = `clip.webm?m=${m}`; v.play().catch(() => {});
history.replaceState(null, '', `#${m}`);
