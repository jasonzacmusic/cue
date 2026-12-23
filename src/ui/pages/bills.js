'use strict';
// Bills radar and alert tray. Every string from the app is written with textContent.
(() => {
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  let toastTimer = 0;
  function toast(msg) {
    document.querySelectorAll('.toast').forEach((t) => t.remove());
    const t = el('div', 'toast', msg); t.setAttribute('role', 'status'); document.body.appendChild(t);
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.remove(), 3200);
  }

  // ---- dates ----
  function parseDay(s) { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ''); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; }
  function nice(s) { const d = parseDay(s); return d ? d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' }) : 'No date'; }
  function ago(ms) {
    const s = Math.max(0, (Date.now() - ms) / 1000);
    if (s < 60) return 'just now'; if (s < 3600) return Math.floor(s / 60) + ' min ago';
    if (s < 86400) { const h = Math.floor(s / 3600); return h + (h === 1 ? ' hour ago' : ' hours ago'); }
    const d = Math.floor(s / 86400); if (d === 1) return 'yesterday'; if (d < 7) return d + ' days ago';
    return new Date(ms).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  }
  // Amounts are kept in the person's own currency (the field is still called amountINR, which is
  // what it held when Cue only knew rupees). The currency comes from main with the bills.
  let currency = 'USD';
  const money = (n, unit = currency) => { try { return new Intl.NumberFormat(undefined, { style: 'currency', currency: unit, }).format(Number(n) || 0); } catch { return unit + ' ' + Math.round(Number(n) || 0).toLocaleString(); } };
  const symbol = () => { try { return (new Intl.NumberFormat(undefined, { style: 'currency', currency }).formatToParts(0).find((x) => x.type === 'currency') || {}).value || currency; } catch { return currency; } };


  const call = (cmd, args = {}) => window.cueInternal.invoke(cmd, args);

  // ---- state ----
  let inbox = null; let bills = []; let rate = 1; let alerts = [];
  let editing = null;      // bill id being edited, or 'new'
  let confirmDel = null;

  async function load() {
    try {
      const r = (await call('bills.list')) || {};
      inbox = r.inbox; bills = r.bills || []; if (r.usdToInr > 0) rate = r.usdToInr; if (r.currency) currency = r.currency;
    } catch (e) { inbox = null; bills = []; toast('Could not load your bills.'); }
    try { alerts = (await call('alerts.list')) || []; } catch (e) { alerts = []; }
    const draft = await call('bills.draft').catch(() => null);
    if (draft) { editing = 'new'; blank = { ...draft, repeat: 'monthly' }; }
    render();
  }
  let blank = {};

  function status(b) {
    const d = b.daysUntil;
    if (b.status === 'review') return { cls: 'soon', text: 'Needs review' };
    if (b.status === 'paid') return { cls: 'ok', text: 'Paid' };
    if (b.status === 'failed') return { cls: 'bad', text: 'Card failed' };
    if (d == null) return b.status === 'due' ? { cls: 'soon', text: 'Marked due' } : { cls: '', text: 'No date' };
    if (d < 0) return { cls: 'bad', text: 'Overdue by ' + (-d) + (d === -1 ? ' day' : ' days') };
    if (d === 0) return { cls: 'soon', text: 'Due today' };
    return { cls: (b.status === 'due' || d <= 7) ? 'soon' : '', text: 'Due in ' + d + (d === 1 ? ' day' : ' days') };
  }

  function renderStrip() {
    const s = $('strip'); s.textContent = '';
    const tracked = bills.filter((b) => b.status !== 'review');
    const upcoming = tracked.filter((b) => b.status !== 'paid' && b.daysUntil !== null && b.daysUntil >= 0 && b.daysUntil <= 7);
    const overdue = tracked.filter((b) => b.status !== 'paid' && b.daysUntil !== null && b.daysUntil < 0);
    const failed = tracked.filter((b) => b.status === 'failed').length;
    const summary = (label, list) => {
      const known = list.filter((b) => b.amountINR !== null);
      const total = known.reduce((sum, b) => sum + Math.round(b.amountINR * 100), 0) / 100;
      const unknown = list.length - known.length;
      const tile = el('div', 'tile' + (list.length ? ' warn' : ''));
      const detail = list.length ? `${list.length} ${list.length === 1 ? 'bill' : 'bills'}${unknown ? ` · ${unknown} without an amount` : ''}` : 'None among tracked bills';
      tile.append(el('div', 'k', label), el('div', 'v', known.length || !list.length ? money(total) : 'Amount unknown'), el('div', 's', detail));
      return tile;
    };
    const t2 = el('div', 'tile' + (failed ? ' bad' : ''));
    t2.append(el('div', 'k', 'Failed payments'), el('div', 'v', String(failed)), el('div', 's', failed ? 'Check the provider’s payment status' : 'None marked failed'));
    const t3 = el('div', 'tile rate-tile'); t3.append(el('div', 'k', 'Your US dollar conversion rate'));
    const row = el('label', 'rate'); const inp = el('input'); inp.type = 'number'; inp.min = '1'; inp.step = '0.01'; inp.value = String(rate);
    inp.setAttribute('aria-label', currency + ' per US dollar');
    row.append(el('span', null, '1 US dollar = ' + symbol()), inp);
    inp.addEventListener('change', async () => {
      const v = parseFloat(inp.value); if (!(v > 0)) { inp.value = String(rate); return; }
      rate = v; try { await call('bills.setRate', { usdToInr: v }); toast('Saved. 1 US dollar is ' + symbol() + v + '.'); } catch (e) { toast('Could not save the rate.'); }
    });
    t3.append(row, el('div', 's', 'Used when you type a price in dollars'));
    s.append(summary('Overdue', overdue), summary('Due today or in the next 7 days', upcoming), t2);
    if (currency !== 'USD') s.append(t3);
  }

  function field(label, input, cls) { const l = el('label', 'field' + (cls ? ' ' + cls : '')); l.append(el('span', null, label), input); return l; }
  function mkInput(type, value, ph) { const i = el('input'); i.type = type; i.value = value == null ? '' : value; if (ph) i.placeholder = ph; return i; }

  function renderForm(b) {
    const isNew = !b.id;
    const f = el('form', 'form');
    const name = mkInput('text', b.name, 'e.g. Zoom Pro'); name.required = true; name.maxLength = 80;
    const url = mkInput('url', b.url, 'https://… (where you pay)');
    const reviewing = b.status === 'review';
    const sameCurrency = b.observedAmount?.currency === currency;
    const savedAmount = reviewing ? (sameCurrency ? b.observedAmount.value : null) : b.amountINR;
    const amt = mkInput('number', savedAmount, 'Optional'); amt.min = '0'; amt.step = '0.01';
    const usd = mkInput('number', '', 'or dollars'); usd.min = '0'; usd.step = '0.01';
    usd.addEventListener('input', () => { const v = parseFloat(usd.value); if (v > 0) amt.value = String(Math.round(v * rate * 100) / 100); });
    const date = mkInput('date', b.renews ?? '');
    const st = el('select'); [['ok', 'Follow due date'], ['due', 'Due, needs paying'], ['paid', 'Paid'], ['failed', 'Card failed']].forEach(([v, t]) => { const o = el('option', null, t); o.value = v; st.appendChild(o); });
    st.value = b.savedStatus || b.status || 'ok';
    const repeat = el('select');
    for (const [v, label] of [['once','One time'], ['monthly','Monthly']]) {
      const option = el('option', null, label); option.value = v; repeat.append(option);
    }
    repeat.value = b.repeat || 'once';
    const note = mkInput('text', b.note === 'Found on this page' ? '' : b.note, 'Anything to remember'); note.maxLength = 200;
    f.append(field('Name', name, 'span3'), field('Due date', date, 'span3'), field('Repeats', repeat, 'span2'), field('Amount (' + symbol() + ')', amt, 'span2'), ...(currency === 'USD' ? [] : [field('Or amount in US dollars', usd, 'span2')]), field('Status', st, 'span2'), field('Payment page', url, 'span3'), field('Note', note, 'span3'));
    if (reviewing) {
      const hint = b.observedAmount ? `The page showed ${money(b.observedAmount.value, b.observedAmount.currency)}. ` : '';
      f.append(el('div', 'hint span6', hint + 'Check the amount, due date and status against the provider before tracking this bill.'));
    }
    const act = el('div', 'actions');
    const save = el('button', 'btn primary', isNew ? 'Add bill' : reviewing ? 'Confirm and track' : 'Save changes'); save.type = 'submit';
    const cancel = el('button', 'btn', 'Cancel'); cancel.type = 'button';
    cancel.addEventListener('click', () => { editing = null; render(); });
    act.append(save, cancel, el('span', 'sp'));
    if (!isNew) {
      const del = el('button', 'btn danger' + (confirmDel === b.id ? ' sure' : ''), confirmDel === b.id ? 'Yes, delete it' : 'Delete'); del.type = 'button';
      del.addEventListener('click', async () => {
        if (confirmDel !== b.id) { confirmDel = b.id; render(); return; }
        confirmDel = null; editing = null;
        try { await call('bills.delete', { id: b.id }); toast('Deleted ' + b.name); } catch (e) { toast('Could not delete it.'); }
        load();
      });
      act.appendChild(del);
    }
    f.appendChild(act);
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const bill = { name: name.value.trim(), url: url.value.trim(), amountINR: amt.value === '' ? null : Number(amt.value), renews: date.value, status: st.value, repeat: repeat.value, note: note.value.trim() };
      if (save.disabled) return;
      if (!bill.name) { name.focus(); return; }
      if (b.id) bill.id = b.id;
      if (reviewing) bill.suggestionKey = b.suggestionKey;
      save.disabled = true;
      try {
        if (!await call('bills.save', { bill })) throw new Error('Bill unavailable');
        toast(isNew ? 'Added ' + bill.name : 'Saved ' + bill.name);
      } catch (err) {
        save.disabled = false;
        if (reviewing && String(err.message).includes('The suggestion changed.')) {
          toast('The site details changed. Review the latest details.');
          load();
        } else toast('Could not save the bill. Check the date, amount and payment link.');
        return;
      }
      editing = null; load();
    });
    setTimeout(() => name.focus(), 0);
    return f;
  }

  async function payNow(b) {
    const r = await call('bills.pay', { id: b.id }).catch(() => ({ error: 'Could not open that page.' }));
    if (r && r.error) toast(r.error);
  }
  async function open(url) { try { await call('open', { url }); } catch (e) { toast('Could not open that page.'); } }

  function renderBill(b) {
    const s = status(b);
    const li = el('li', 'bill' + (b.status === 'failed' ? ' failed' : ''));
    li.appendChild(el('div', 'nm', b.name || 'Unnamed bill'));
    const reviewing = b.status === 'review';
    const amount = reviewing
      ? (b.observedAmount ? money(b.observedAmount.value, b.observedAmount.currency) : 'Check amount')
      : (b.amountINR === null ? 'Amount unknown' : money(b.amountINR));
    li.appendChild(el('div', 'amt', amount));
    li.appendChild(el('span', 'badge ' + s.cls, s.text));
    li.appendChild(el('div', 'sub', (b.renews ? (reviewing ? 'Date found ' : 'Due ') + nice(b.renews) : 'No due date') + (b.repeat === 'monthly' ? ' · Monthly' : '')));
    const acts = el('div', 'acts');
    if (b.url && !reviewing && b.status !== 'paid') { const o = el('button', 'btn small primary', 'Pay now'); o.type = 'button'; o.addEventListener('click', () => payNow(b)); acts.appendChild(o); }
    else if (b.url) { const o = el('button', 'btn small', 'Open the page'); o.type = 'button'; o.addEventListener('click', () => open(b.url)); acts.appendChild(o); }
    if (b.status !== 'paid' && !reviewing) {
      const p = el('button', 'btn small', 'Mark paid'); p.type = 'button';
      p.addEventListener('click', async () => { try { if (!await call('bills.save', { bill: { ...b, status: 'paid' } })) throw new Error('Bill unavailable'); toast('Marked ' + b.name + ' as paid'); } catch (e) { toast('Could not save.'); } load(); });
      acts.appendChild(p);
    }
    const ed = el('button', 'btn small', reviewing ? 'Review' : 'Edit'); ed.type = 'button'; ed.addEventListener('click', () => { editing = b.id; confirmDel = null; render(); });
    acts.appendChild(ed); li.appendChild(acts);
    if (reviewing) li.appendChild(el('div', 'note', b.observedAt
      ? 'Found on the site ' + new Date(b.observedAt).toLocaleDateString() + '. Confirm the details to enable reminders.'
      : 'From an earlier page scan. Confirm the details to enable reminders.'));
    else if (b.note) li.appendChild(el('div', 'note', b.note));
    return li;
  }

  function renderBills() {
    const ul = $('bills'); ul.textContent = '';
    if (editing === 'new') { const li = el('li'); li.appendChild(renderForm(blank)); ul.appendChild(li); }
    if (!bills.length && editing !== 'new') {
      const li = el('li'); const e = el('div', 'empty'); e.append(el('b', null, 'No bills yet'), el('p', null, 'Add each subscription or card payment with the button above and Cue will count down to the day it renews.')); li.appendChild(e); ul.appendChild(li); return;
    }
    const sorted = bills.slice().sort((a, b) => String(a.renews || '9999').localeCompare(String(b.renews || '9999')));
    const groups = ['Payment failed', 'Overdue', 'Due today', 'Due in 1–7 days', 'Marked due', 'Later', 'No due date', 'Paid', 'Needs review'];
    const group = b => {
      if (b.status === 'review') return 8;
      if (b.status === 'failed') return 0;
      if (b.status === 'paid') return 7;
      const d = b.daysUntil;
      if (d !== null && d <= 7) return d < 0 ? 1 : d === 0 ? 2 : 3;
      return b.status === 'due' ? 4 : d === null ? 6 : 5;
    };
    for (const [i, label] of groups.entries()) {
      const items = sorted.filter(b => group(b) === i);
      if (!items.length) continue;
      const head = el('li'); head.append(el('h3', '', label)); ul.append(head);
      for (const b of items) {
        if (editing === b.id) { const li = el('li'); li.append(renderForm(b)); ul.append(li); }
        else ul.append(renderBill(b));
      }
    }
  }

  const kind = (a) => a.unverifiedSite || a.unverifiedBill ? 'history' : a.kind || (a.origin ? 'website' : 'other');
  const isUnread = (a) => !a.seen && !a.unverifiedSite && !a.unverifiedBill;
  const visibleAlerts = () => alerts.filter((a) => $('alertFilter').value === 'all' || kind(a) === $('alertFilter').value);
  function renderAlerts() {
    const ul = $('alerts'); ul.textContent = '';
    $('clearAlerts').hidden = !alerts.length;
    const visible = visibleAlerts();
    const unread = visible.filter(isUnread).length;
    $('readAlerts').hidden = !unread;
    $('readAlerts').textContent = 'Mark ' + unread + ' as read';
    if (!alerts.length) { const li = el('li'); const e = el('div', 'empty'); e.append(el('b', null, 'No alerts'), el('p', null, 'Bill reminders appear here while Cue is running or the next time it opens. Websites must have permission to send alerts.')); li.appendChild(e); ul.appendChild(li); return; }
    if (!visible.length) ul.append(el('li', 'empty', 'No alerts in this category.'));
    for (const a of visible.slice().sort((x, y) => (y.at || 0) - (x.at || 0))) {
      const li = el('li', 'alert' + (a.held ? ' held' : ''));
      const top = el('div', 'top'); top.appendChild(el('span', 'src', a.source || 'Cue'));
      top.append(el('span', 'badge', ({review:'Billing review',bill:'Bill reminder',website:'Website',agent:'Agent',other:'Cue',history:'History'})[kind(a)] || 'Cue'));
      if (isUnread(a)) {
        const read = el('button', 'btn small', 'Mark read');
        read.onclick = async () => { await call('alerts.read', { ids: [a.id] }); await refreshAlerts(); };
        top.append(read);
      }
      if (a.unverifiedSite) top.appendChild(el('span', 'badge', 'Earlier alert · permission unverified'));
      if (a.unverifiedBill) top.appendChild(el('span', 'badge', 'Earlier reminder · bill unverified'));
      if (a.held) top.appendChild(el('span', 'badge soon', 'Held during class'));
      li.appendChild(top);
      const when = el('div', 'when', a.at ? ago(a.at) : ''); if (a.at) when.title = new Date(a.at).toLocaleString(); li.appendChild(when);
      li.appendChild(el('div', 'ttl', a.title || 'Notification'));
      if (a.kind === 'review') {
        const button = el('button','btn small go','Review');
        button.onclick=()=>{ $('searchMail').value=''; $('category').value=''; renderInbox(); $('inbox').scrollIntoView(); };
        li.appendChild(button);
      }
      if (a.body) li.appendChild(el('div', 'body', a.body));
      const owed = a.billId && bills.find((b) => b.id === a.billId && b.url && b.status !== 'paid' && b.status !== 'review');
      if (owed) { const g = el('button', 'btn small primary go', 'Pay now'); g.type = 'button'; g.addEventListener('click', () => payNow(owed)); li.appendChild(g); }
      else if (a.url) { const g = el('button', 'btn small go', 'Open'); g.type = 'button'; g.addEventListener('click', () => open(a.url)); li.appendChild(g); }
      ul.appendChild(li);
    }
  }

  function renderInbox() {
    const area = $('inbox');
    area.hidden = !inbox;
    if (!inbox) return;
    const stamp = at => at ? new Date(at).toLocaleString() : 'Unavailable';
    $('coverage').textContent = 'Gmail · ' + stamp(inbox.checked) + (inbox.failed || inbox.stale ? ' · Refresh needed' : '') +
      (inbox.limited ? ' · Partial results' : '') + ' · Matching mail only. Open the original to verify. No automatic payments or cancellations.';
    const grid = $('meters');
    grid.replaceChildren();
    $('usageTitle').hidden = !inbox.meters.length;
    const usd = n => money(n,'USD');
    for (const m of inbox.meters) {
      const tile = el('article','metercard');
      tile.append(el('b','',m.name));
      if (m.input != null) {
        tile.append(el('strong','',(m.input+m.output).toLocaleString()+' tokens'),
          el('div','',m.input.toLocaleString()+' in · '+m.output.toLocaleString()+' out'),
          el('small','','Since '+stamp(m.since)));
      } else if (m.spent != null) {
        tile.append(el('strong','',usd(m.spent)+(m.budget>0 ? ' of '+usd(m.budget) : ' recorded')));
        if (m.budget>0) {
          const bar = el('progress'); bar.max=m.budget; bar.value=m.spent;
          bar.setAttribute('aria-label',m.name+' budget used');
          tile.append(bar);
        }
        if (m.forecast != null) tile.append(el('div',m.forecast>m.budget && m.budget>0 ? 'risk' : '',usd(m.forecast)+' projected'));
        if (m.requests != null) tile.append(el('div','',m.requests.toLocaleString()+' daily requests'));
        if (m.balance != null) tile.append(el('div','','Balance '+usd(m.balance)));
      }
      tile.append(el('small','',(Date.now()-m.at>86400000 ? 'Stale · ' : '')+stamp(m.at)));
      grid.append(tile);
    }
    const filter = $('category');
    const chosen = filter.value;
    const list = [...inbox.history,...inbox.groups];
    filter.replaceChildren(new Option('All categories',''));
    for (const label of [...new Set(list.map(r=>r.category))].sort()) filter.add(new Option(label,label));
    filter.value = chosen;
    const visible = r => (!$('recurring').checked || r.pattern || r.note) && (!filter.value || r.category===filter.value) &&
      (r.name+' '+r.category+' '+(r.note||'')).toLowerCase().includes($('searchMail').value.trim().toLowerCase());
    const action = (label,url) => {
      const b = el('button','btn small',label);
      b.type='button'; b.onclick=()=>open(url); return b;
    };
    const history = $('reviewItems'), feed = $('mailItems');
    history.replaceChildren(); feed.replaceChildren();
    for (const r of inbox.history.filter(visible)) {
      const row = el('article','sourcecard');
      row.append(el('small','',r.category+' · '+new Date(r.at).toLocaleDateString()),
        el('h3','',r.name), el('b','',r.amount), el('p','',r.note));
      if (r.link) row.append(action('Review with provider',r.link));
      r.events.forEach((e,i)=>row.append(action('Email'+(r.events.length>1?' '+(i+1):''),e.url)));
      history.append(row);
    }
    for (const g of inbox.groups.filter(visible)) {
      const box=el('details','mailgroup');
      const top=el('summary','',g.name+' · '+g.category+' · '+g.events.length+(g.events.length===1?' email':' emails')+(g.pattern?' · '+g.pattern:''));
      const last = g.events[0];
      top.append(el('small','','Latest · '+last.type+' · '+stamp(last.at)));
      box.append(top);
      if (g.link) box.append(action('Review with provider',g.link));
      for (const e of g.events) {
        const row=el('div','mailrow');
        row.append(el('span','',stamp(e.at)+' · '+e.type+(e.amount?' · mentions '+e.amount:'')),action('Open email',e.url));
        box.append(row);
      }
      feed.append(box);
    }
    $('registerTitle').textContent='Review list · '+history.childElementCount;
    $('mailTitle').textContent='Mail by sender · '+feed.childElementCount;
  }
  $('recurring').onchange=renderInbox;
  $('category').onchange=renderInbox;
  $('searchMail').oninput=renderInbox;

  function render() { renderInbox(); renderStrip(); renderBills(); renderAlerts(); }

  $('addBtn').addEventListener('click', () => { editing = 'new'; blank = {}; confirmDel = null; render(); });
  $('clearAlerts').addEventListener('click', async () => {
    try { await call('alerts.clear'); toast('Alerts cleared'); } catch (e) { toast('Could not clear the alerts.'); }
    load();
  });
  async function refreshAlerts() {
    alerts = await call('alerts.list'); renderAlerts();
  }
  $('alertFilter').onchange = renderAlerts;
  $('readAlerts').onclick = async () => {
    await call('alerts.read', { ids: visibleAlerts().filter(isUnread).map(a => a.id) }); await refreshAlerts();
  };
  const onDataChange = async () => {
    if (editing === null) { load(); return; }
    const draft = await call('bills.draft').catch(() => null);
    if (draft) { editing = 'new'; blank = { ...draft, repeat: 'monthly' }; render(); } else refreshAlerts();
  };
  window.addEventListener('cue-alerts-updated', onDataChange);
  window.addEventListener('focus', onDataChange);
  load();
})();
