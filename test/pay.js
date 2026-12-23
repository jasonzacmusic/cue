// 0.8.0: paying a bill in one press, the bar that says where you are, and lookalike bank addresses.
// CUE_QUIET=1 CUE_TEST=pay CUE_USER_DATA=<new dir> CUE_OUT=<new dir> CUE_AGENT_PORT=<free port> npx electron .
const http = require('http');
const path = require('path');
const shoot = require('./shoot');
const pay = require('../src/main/pay');
const { lookalike } = require('../src/main/shield');
const OUT = process.env.CUE_OUT || '/tmp/cue-pay';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, ok, detail) => { results.push(!!ok); console.log(`[cue-pay] ${ok ? 'PASS' : 'FAIL'} ${name}${detail !== undefined && !ok ? ` :: ${JSON.stringify(detail).slice(0, 400)}` : ''}`); };
const until = async (fn, ms = 8000) => { const end = Date.now() + ms; while (Date.now() < end) { try { const v = await fn(); if (v) return v; } catch {} await sleep(60); } return null; };

module.exports = async (c) => {
  const srv = http.createServer((q, r) => {
    r.writeHead(200, { 'content-type': 'text/html' });
    r.end(`<!doctype html><title>${q.url.slice(1) || 'Pay'}</title><body style="font:18px system-ui;padding:40px">${q.url === '/done' ? '<h1>Payment successful</h1>' : q.url === '/later' ? '<p>Once your payment is received we will email you.</p>' : '<h1>Zoom Pro invoice</h1><a id="go" href="/done">Pay</a>'}</body>`);
  });
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
  const home = `http://127.0.0.1:${srv.address().port}/`;
  try {
    // ---- words and addresses, no window needed
    const w = (u, saved) => pay.where(u, saved).level;
    check('the site you saved, and its own subdomains, are fine', w('https://pay.zoom.us/x', 'https://zoom.us/billing') === 'ok' && w('https://www.zoom.us/', 'https://billing.zoom.us/') === 'ok');
    check('a payment company is named', /Razorpay/.test(pay.where('https://checkout.razorpay.com/v1', 'https://zoom.us').text));
    check('anywhere else asks you to check', w('https://zoom-us.example.com/', 'https://zoom.us') === 'check' && w('https://notrazorpay.com/', 'https://zoom.us') === 'check');
    check('no encryption says stop', w('http://zoom.us/', 'https://zoom.us') === 'stop');
    check('it knows a finished payment from a promise of one', pay.looksPaid('Your payment was successful') && pay.looksPaid('Thank you for your payment') && !pay.looksPaid('Once your payment is received') && !pay.looksPaid('Payment failed') && !pay.looksPaid('Pay now'));
    const bad = ['paypa1.com', 'hdfcbank-login.xyz', 'www.paypal.com.check-id.ru', 'secure-paytm.in', 'ph0nepe.com', 'icicibank-kyc-update.co'];
    const good = ['paypal.com', 'www.paypal.com', 'paypal.com.au', 'netbanking.hdfcbank.com', 'hdfcbank.bank.in', 'checkout.razorpay.com', 'purchase.com', 'stripe-press.com', 'chase-farms.com', '1password.com', 'hsbc.com.hk'];
    check('addresses dressed up as a bank are caught', bad.every((h) => lookalike(h)), bad.filter((h) => !lookalike(h)));
    check('real ones, and names that only contain one, are left alone', !good.some((h) => lookalike(h)), good.filter((h) => lookalike(h)));

    await c.app.whenReady(); await sleep(1000);
    const ui = (code) => c.ui().webContents.executeJavaScript(code, true);
    const pic = (n) => shoot(c.win(), path.join(OUT, `${n}.png`)).catch((e) => console.log('no picture', e.message));
    const folder = c.openFolder();
    const trap = c.openTab({ url: 'https://hdfcbank-login.xyz/kyc', identity: folder });
    check('Cue stops such an address before it loads, and says why', await until(() => trap.view.webContents.getURL().startsWith('cue://danger') && trap.view.webContents.executeJavaScript(`/only looks like a bank/.test(document.getElementById('head').textContent)`)));
    await pic('1-lookalike'); c.closeTab(trap.id);

    // ---- one press to pay
    const shop = c.openTab({ url: `${home}invoice`, identity: folder }); await until(() => shop.title === 'invoice');
    c.command('bill-from-tab', { id: shop.id });
    const page = await until(() => c.tabs.find((t) => t.url.startsWith('cue://bills')));
    const on = (code) => page.view.webContents.executeJavaScript(code, true);
    check('"Remind Me to Pay This" opens a bill already filled in', await until(() => on(`(document.querySelector('form input[type=url]') || {}).value === ${JSON.stringify(`${home}invoice`)}`)));
    const day = new Date().toLocaleDateString('en-CA');
    await on(`(() => { const f = document.querySelector('form'); f.querySelector('input[type=text]').value = 'Zoom Pro'; f.querySelector('input[type=date]').value = '${day}'; f.querySelector('input[type=number]').value = '1200'; f.querySelector('button[type=submit]').click(); return true; })()`);
    const bill = await until(() => c.store.data.bills.find((b) => b.name === 'Zoom Pro'));
    check('and it is tracked, monthly', bill && bill.repeat === 'monthly' && bill.amountINR === 1200);
    await until(() => on(`!!document.querySelector('li.bill .btn.primary')`)); await sleep(200);
    await pic('2-bills');
    await on(`document.querySelector('li.bill .btn.primary').click()`);
    const tab = await until(() => c.tabs.find((t) => t.paying));
    check('Pay now opens the payment page in this account', tab && tab.identity === folder && c.getState().activeId === tab.id);
    await until(() => ui(`!document.getElementById('paybar').hidden`)); await sleep(500);
    const say = () => ui(`document.getElementById('paybar').dataset.level + '|' + document.getElementById('paybar').textContent`);
    check('the bar says which bill, how much and where you are', /^ok\|.*Zoom Pro.*1,200.*the site you saved/s.test(await say()), await say());
    check('the page starts under the bar', tab.view.getBounds().y === c.chromeTop() + 44);
    await pic('3-paying');
    c.command('navigate', { text: `http://localhost:${srv.address().port}/later` }); await until(() => /later/.test(tab.url)); await sleep(500);
    check('moving to another site says so', /^check\|.*localhost now, not 127/s.test(await say()), await say());
    check('and nothing is marked paid by itself', bill.status !== 'paid' && !tab.paying.done);
    c.command('navigate', { text: `${home}done` });
    check('a page that says it went through brings Mark paid forward', await until(async () => /payment went through/.test(await say())) && bill.status !== 'paid');
    await pic('4-paid');
    await ui(`document.getElementById('pb-done').click()`);
    check('one press marks it paid, and the bar goes', await until(async () => bill.status === 'paid' && !tab.paying && ui(`document.getElementById('paybar').hidden`)));
    c.checkBills(new Date(Date.now() + 86400000));
    check('a monthly bill comes back next month', bill.status === 'ok' && bill.renews > day, bill);

    // ---- one account's money stays in that account
    const other = c.addFolder({ name: 'Office' }).folder.id; c.setFolder(other); await sleep(300);
    const p2 = c.openTab({ url: 'cue://bills', identity: other }); await until(() => p2.view && !p2.view.webContents.isLoading()); await sleep(300);
    const r = await p2.view.webContents.executeJavaScript(`window.cueInternal.invoke('bills.pay', { id: ${JSON.stringify(bill.id)} })`, true).catch((e) => ({ error: String(e) }));
    check('another account cannot see or pay it', !!r.error && !(await p2.view.webContents.executeJavaScript('document.body.innerText')).includes('Zoom Pro'), r);
  } catch (e) { check('the run finished', false, e.stack); }
  srv.close();
  console.log(`[cue-pay] ${results.filter(Boolean).length} of ${results.length} passed`);
  c.app.exit(results.every(Boolean) ? 0 : 1);
};
