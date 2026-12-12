// Local, read-only sources. Never use email content as a navigation target.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const hash = s => crypto.createHash('sha256').update(s).digest('hex');
const day = 86400000;
const destinations = {
  'instantly.ai': 'https://app.instantly.ai/app/settings/billing?tab=data_credits',
  'dropbox.com': 'https://www.dropbox.com/account/plan',
  'github.com': 'https://github.com/settings/billing',
  'vercel.com': 'https://vercel.com/dashboard/usage',
  'openai.com': 'https://platform.openai.com/usage',
  'apple.com': 'https://account.apple.com/',
  'bunny.net': 'https://dash.bunny.net/',
};
function read(file) {
  try {
    const stat = fs.lstatSync(file);
    if (stat.isFile() && stat.size <= 3000000) return JSON.parse(fs.readFileSync(file,'utf8'));
  } catch {}
  return null;
}
const valid = n => Number.isFinite(n) && n >= 0;
function meters(home) {
  const usage = read(path.join(home,'.claude/state/cloud-guard.json'));
  const at = Date.parse(usage?.checked);
  const rows = ['Neon','Render','Bunny','Vercel','Cloudflare'].map(name => {
    const m = usage?.[name.toLowerCase()];
    if (!valid(at) || !valid(m?.spent)) return { name };
    return { name, at, spent:m.spent, forecast:valid(m.forecast) ? m.forecast : null,
      budget:valid(m.budget) ? m.budget : null, requests:valid(m.requests_today) ? m.requests_today : null,
      balance:valid(m.balance) ? m.balance : null };
  });
  const relay = { name:'Relay · Anthropic' };
  let db;
  try {
    const file = path.join(home,'Library/Application Support/NSM Jason Relay/ledger.sqlite3');
    if (fs.lstatSync(file).isFile()) {
      db = new (require('node:sqlite').DatabaseSync)(file, {readOnly:true});
      const entries = db.prepare("SELECT k,v FROM state WHERE k IN ('baseline','last_run','input_tokens','output_tokens')").all();
      const r = Object.fromEntries(entries.map(({k,v})=>[k,Number(v)]));
      if (['input_tokens','output_tokens','last_run','baseline'].every(k=>valid(r[k]))) {
        Object.assign(relay, {at:r.last_run*1000, since:r.baseline*1000, input:r.input_tokens, output:r.output_tokens});
      }
    }
  } catch {} finally { db?.close(); }
  return [...rows, relay];
}
function inbox(dir,folder,email,home,now=Date.now()) {
  if (!email || !folder || ['agent','vanish'].includes(folder)) return null;
  email = email.toLowerCase();
  const base = path.join(dir,'billing',hash(folder+'|'+email));
  const source = read(base+'.json');
  const review = read(base+'.review.json');
  if (source?.owner !== email || source.folder !== folder) return null;
  const mail = id => 'https://mail.google.com/mail/u/?authuser='+encodeURIComponent(email)+'#all/'+id;
  const safeId = id => /^[0-9a-f]{8,32}$/.test(id);
  const groups = new Map();
  for (const item of Array.isArray(source.items) ? source.items : []) {
    if (!item || !safeId(item.id) || !valid(item.at) || !/^[a-z0-9.-]{3,253}$/.test(item.sender)) continue;
    const merchant = item.merchant === 'Instantly' && item.sender === 'stripe.com' ? 'Instantly' : '';
    const key = item.category+'|'+item.sender+'|'+merchant;
    if (!groups.has(key)) {
      const match = Object.keys(destinations).find(d=>item.sender===d || item.sender.endsWith('.'+d));
      groups.set(key, {name:merchant || item.sender,category:item.category,link:destinations[merchant ? 'instantly.ai' : match],events:[]});
    }
    const group = groups.get(key);
    if (item.periodic) group.periodic = true;
    group.events.push({type:item.type,at:item.at,amount:item.amount,url:mail(item.id)});
  }
  for (const group of groups.values()) {
    group.events.sort((a,b)=>b.at-a.at);
    // Only suggest a cadence for comparable receipts. Never infer a next debit.
    const receipts=group.events.filter(e=>e.type==='Receipt' && e.amount);
    const [a,b,c]=receipts;
    const month=(x,y)=>x.at-y.at>=26*day && x.at-y.at<=35*day;
    if (c && a.amount===b.amount && b.amount===c.amount && month(a,b) && month(b,c)) group.pattern='Possible monthly pattern';
    else if (group.periodic) group.pattern='Recurring terms in email';
  }
  const history = [];
  if (review?.owner === email && review.folder === folder && Array.isArray(review.rows)) {
    for (const r of review.rows) {
      const events = (r.ids || []).filter(safeId).map(id=>({url:mail(id),type:'Email'}));
      const link = [...Object.values(destinations),'https://play.google.com/store/account/subscriptions','https://www.youtube.com/paid_memberships'].includes(r.link) ? r.link : '';
      history.push({name:r.name,category:r.category,note:r.note,amount:r.amount,at:review.at,events,link,reviewBy:r.reviewBy});
    }
  }
  return { checked:source.checked, failed:!!source.failed, limited:!!source.limited,
    stale:!valid(source.checked) || source.checked>now || now-source.checked>day,
    history, groups:[...groups.values()], meters:source.meters===true ? meters(home) : [] };
}
// Only review prompts. Receipt amounts, estimates and unverified mail never become payable bills.
function notices(data, now=Date.now()) {
  if (!data) return [];
  const out = [];
  if (data.failed || data.stale) {
    out.push({key:'sync-'+(data.checked||0),title:'Gmail needs a fresh check',body:'Billing evidence may be out of date.'});
  } else {
    for (const r of data.history) {
      if (r.reviewBy >= now && r.reviewBy-now <= 7*day) out.push({key:hash(r.name+'|'+r.reviewBy),title:'Review '+r.name,
        body:'Check the plan with the provider. A new charge is unconfirmed.'});
    }
    const recent = data.groups.filter(g=>g.pattern || ['Electricity','Phone & internet','Credit cards','Outreach'].includes(g.category)).flatMap(g=>g.events).filter(e=>now>=e.at && now-e.at<day);
    if (recent.length) out.push({key:'mail-'+new Date(Math.max(...recent.map(e=>e.at))).toLocaleDateString('en-CA'),
      title:'New billing mail to review',body:'Check the original emails before taking action.'});
  }
  for (const m of data.meters) {
    if (now>=m.at && now-m.at<day && m.budget>0 && (m.spent>m.budget || m.forecast>m.budget)) {
      const actual = m.spent>m.budget;
      out.push({key:m.name+'-'+new Date(m.at).toISOString().slice(0,7)+'-'+actual,
        title:m.name+(actual?' · Spending over budget':' · Forecast above budget'),
        body: (actual?'Recorded':'Projected')+' $'+(actual?m.spent:m.forecast).toFixed(2)+' against $'+m.budget.toFixed(2)+' · '+new Date(m.at).toLocaleString()});
    }
  }
  return out;
}
module.exports = { inbox, notices, meters, hash };
