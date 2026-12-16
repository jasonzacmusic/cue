// node test/whatsapp-recovery.cjs — no WhatsApp session or network required.
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const vm = require('node:vm');
const { makeWhatsApp } = require('../src/main/whatsapp');
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const never = () => new Promise(() => {});
function fixture({ stepMs = 80, queueMs = 500 } = {}) {
  const tabs = ['personal', 'school'].map((identity, id) => {
    const wc = Object.assign(new EventEmitter(), {
      getURL: () => 'https://web.whatsapp.com/', isDestroyed: () => false,
      isLoading: () => false, mainFrame: { executeJavaScript: async () => 'ready' },
    });
    return { id, identity, url: wc.getURL(), view: {webContents:wc} };
  });
  const api = makeWhatsApp({ tabs, stepMs, queueMs, hostOf: u => new URL(u).hostname,
    who: id => id, ensureView() {}, strictAllowed: () => true });
  const run = (action, fields = {}) => api({action, who:'personal', ...fields});
  return { run, tab: tabs[0], wc: tabs[0].view.webContents };
}
(async () => {
  const {run, wc, tab} = fixture();
  const relay = {chat:'15555550101',accountPhone:'15555550102',reference:'Ref 123456789ABC',
    tabId:0,strictExisting:true,message:'Test Ref 123456789ABC'};
  let delayed, tries = 0;
  wc.mainFrame.executeJavaScript = async script => {
    if (script.includes('strictPage')) { tries++; delayed = script; return never(); }
    return 'ready';
  };
  const hung = assert.rejects(run('send', relay), /timed out/);
  await delay(5);
  assert.equal(tab.whatsappBusy, 1);
  assert.equal((await run('status')).state,'ready');
  assert.equal((await run('status',{who:'school',show:true})).state,'ready');
  await hung;
  assert.equal(tries,1);
  assert.throws(() => vm.runInNewContext(delayed,{location:{hostname:'web.whatsapp.com'}}), /Expired/);
  assert.equal((await run('status',{show:true})).state,'ready');
  assert.equal(tab.whatsappBusy,undefined);
  assert.equal(wc.eventNames().length,0);

  const q = fixture({queueMs:30,stepMs:250});
  let calls = 0;
  q.wc.mainFrame.executeJavaScript = () => { calls++; return never(); };
  const changing = assert.rejects(q.run('status',{show:true}), /page changed/);
  await assert.rejects(q.run('send',relay), /queue timed out/);
  q.wc.emit('did-navigate');
  await changing;
  await delay(5);
  assert.equal(calls,1, 'expired queued send must never run');
  q.wc.mainFrame.executeJavaScript = async () => 'ready';
  assert.equal((await q.run('status',{show:true})).state,'ready');
  assert.equal(q.wc.eventNames().length,0);
  q.tab.private = true;
  await assert.rejects(q.run('status'), /private/);
  console.log('PASS stalled renderer, independent status, isolation, no late send, navigation, queue recovery, privacy');
})().catch(e => { console.error(e); process.exitCode = 1; });
