// Cue for Quest: the line between Cue's own interface (desktop Cue's src/ui) and the Android app
// around it (CueWindow.java). It takes the place of Electron's ipcRenderer: one native port,
// opened from this page, that the app answers on. Loaded before quest.js and ui.js.
(() => {
  'use strict';
  const name = /vanish\.html$/.test(location.pathname) ? 'cueVanish' : 'cueMain';
  const handlers = [];
  const waits = new Map();
  const early = [];
  let rq = 0;
  let port = null;
  try {
    port = browser.runtime.connectNative(name);
    port.onMessage.addListener((m) => {
      if (!m || typeof m !== 'object') return;
      if (m.t === 'reply') {
        const done = waits.get(m.rq);
        if (done) { waits.delete(m.rq); done(m.value === undefined ? null : m.value); }
        return;
      }
      if (!handlers.length) { early.push(m); return; }
      for (const h of handlers) { try { h(m); } catch (e) { console.error('Cue: ', e); } }
    });
  } catch (e) { console.error('Cue: the app did not answer', e); }
  const post = (m) => { if (port) port.postMessage(m); };
  window.questHost = {
    post,
    // Asks the app and waits for its answer; after `ms` it gives up and answers null.
    ask: (m, ms) => new Promise((resolve) => {
      const id = ++rq;
      waits.set(id, resolve);
      post({ ...m, rq: id });
      if (ms) setTimeout(() => { if (waits.delete(id)) resolve(null); }, ms);
    }),
    on: (h) => {
      handlers.push(h);
      while (early.length) { const m = early.shift(); try { h(m); } catch (e) { console.error('Cue: ', e); } }
    },
  };
})();
