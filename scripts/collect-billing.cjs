// Optional Mac connector. Run with Node 24+ and an existing Money OS checkout.
// The browser only sees compact local evidence. No OAuth material enters Cue.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { createRequire } = require('node:module');
const root = process.env.CUE_BILLING_HOME || path.join(require('node:os').homedir(), 'Library/Application Support/Cue/billing');
const hash = value => crypto.createHash('sha256').update(value).digest('hex');
const read = (name, fallback) => { try { return JSON.parse(fs.readFileSync(path.join(root, name))); } catch { return fallback; } };
function write(name, object) {
  const file = path.join(root, name);
  const tmp = file + '.' + crypto.randomUUID();
  fs.writeFileSync(tmp, JSON.stringify(object), { mode: 0o600, flag: 'wx' });
  fs.renameSync(tmp, file);
}
function classify(text) {
  const rules = [
    ['Electricity', /bescom|electricity|power bill/i],
    ['Phone & internet', /airtel|jio(?:fiber)?\b|broadband|postpaid|mobile bill|vodafone/i],
    ['Credit cards', /credit card|card (?:ending|statement|payment)|minimum amount due/i],
    ['Outreach', /\binstantly\b|nano credits/i],
    ['AI & tools', /openai|anthropic|claude|chatgpt|copilot|gemini|google ai|api credits/i],
    ['Cloud', /vercel|bunny\.net|neon\.tech|render\.com|cloudflare|aws|dropbox|icloud/i],
    ['Insurance', /insurance|premium notice/i],
    ['Media', /netflix|spotify|youtube|apple music/i],
    ['Subscriptions', /recurring|subscription|renewal|auto.?pay|mandate/i],
  ];
  return rules.find(([, re]) => re.test(text))?.[0] || 'Other expenses';
}
function extract(m) {
  const headers = m.payload?.headers || [];
  const get = name => headers.find(x => x.name.toLowerCase() === name)?.value || '';
  const sender = get('from').match(/@([\w.-]+\.[a-z]{2,})/i)?.[1]?.toLowerCase();
  const subject = get('subject');
  const text = subject + ' ' + (m.snippet || '');
  if (!sender || !/^[a-f0-9]+$/.test(m.id) || !/\b(?:bill|receipt|invoice|debited|charged|renew(?:s|ed|al)?|statement|subscription|autopay|auto.pay|mandate|payment|recharge)\b/i.test(text)) return;
  if (/\b(?:offer|discount|coupon|sale ends|earn cashback|verification code|otp|one.time password)\b/i.test(subject)) return;
  if (/^(?:notifications\.|noreply\.)/.test(sender) && /payment (?:received|confirmation)|fee received/i.test(subject)) return;
  if (/you(?:'ve| have) received|money received|payment from|paid you|credited to your/i.test(text)) return;
  const merchant = /\b(?:receipt|invoice) from Instantly\b/i.test(subject) && sender === 'stripe.com' ? 'Instantly' : '';
  const category = merchant ? 'Outreach' : classify(sender + ' ' + text);
  const periodic = /\b(?:monthly|every month|annual(?:ly)?|yearly|auto.?renew(?:al)?|recurring|autopay|postpaid|subscription)\b/i.test(text);
  const ambiguous = /\b(?:failed|declined|unsuccessful|reversed|refunded|cancelled|canceled|previously|if|unless)\b/i.test(text);
  const money = [...new Set(Array.from(text.matchAll(/(?:₹|INR|Rs\.?|USD|\$|€|£)\s*\d[\d,]*(?:\.\d{1,2})?/gi), a => a[0]))];
  const amount = money.length === 1 && !ambiguous ? money[0] : '';
  const at = Number(m.internalDate);
  if (!Number.isSafeInteger(at) || at <= 0 || at > Date.now()+60000) return;
  const type = ambiguous ? 'Check status' : /receipt|payment received|payment successful/i.test(subject) ? 'Receipt' :
    /renew|subscription|recurring|auto.?pay|mandate/i.test(text) ? 'Subscription notice' :
    /statement/i.test(subject) ? 'Statement' : /due|reminder/i.test(subject) ? 'Reminder' : 'Expense to review';
  return { id: m.id, sender, merchant, periodic, category, at, amount, type };
}
async function collect(gmail, account, previous) {
  const profile = await gmail.users.getProfile({ userId: 'me' });
  if (profile.data.emailAddress.toLowerCase() !== account.email) throw Error('identity');
  if (previous.schema !== 2) previous = {items:(previous.items || []).filter(m=>m.merchant==='Instantly')};
  const start = previous.checked ? 'after:' + Math.floor(previous.checked / 1000 - 86400) : 'newer_than:100d';
  const q = start + ' -in:sent -in:drafts -category:promotions {subject:(receipt OR bill OR invoice OR payment OR renewal OR subscription OR statement OR autopay OR mandate OR recharge OR debited OR charged) from:instantly.ai from:bescom.co.in subject:Instantly}';
  // Keep the connected plan visible even when a processor changes receipt labels.
  const direct = await gmail.users.messages.list({ userId:'me', q:'newer_than:365d subject:"receipt from Instantly" from:stripe.com',maxResults:100 });
  const items = new Map((previous.items || []).map(m => [m.id, m]));
  let pageToken, count = 0;
  do {
    const res = await gmail.users.messages.list({ userId: 'me', q, maxResults: 100, pageToken });
    const batch = [...(res.data.messages || []), ...(pageToken ? [] : direct.data.messages || [])];
    const pending = [...new Set(batch.map(m => m.id))].filter(id=>!items.has(id)).map(id=>({id}));
    for (let i = 0; i < pending.length; i += 5) {
      await Promise.all(pending.slice(i, i + 5).map(async ({ id }) => {
        const { data } = await gmail.users.messages.get({ userId: 'me', id, format: 'full', fields: 'id,internalDate,snippet,payload(headers)' });
        const item = extract(data);
        if (item && !account.ignore?.includes(item.sender)) items.set(id, item);
      }));
    }
    count += (res.data.messages || []).length;
    pageToken = res.data.nextPageToken;
  } while (pageToken && count < 1000);
  return { schema:2, checked: Date.now(), limited: !!pageToken || previous.limited || false,
    items: [...items.values()].sort((a,b) => b.at - a.at).slice(0, 1800) };
}
async function main() {
  const clock = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date());
  if (clock < '06:30' || clock >= '22:30') return;
  const config = read('accounts.json', null);
  if (!config?.accounts?.length) throw Error('no configuration');
  const lock = path.join(root, 'last-check');
  if (fs.existsSync(lock)) {
    if (Date.now() - fs.statSync(lock).mtimeMs < 31 * 60000) return;
    fs.unlinkSync(lock);
  }
  fs.writeFileSync(lock, '', { mode: 0o600, flag: 'wx' });
  const local = createRequire(path.join(config.money, 'package.json'));
  const env = require('node:util').parseEnv(fs.readFileSync(path.join(config.money, '.env.local'), 'utf8'));
  const { google } = local('googleapis');
  const sql = local('@neondatabase/serverless').neon(env.DATABASE_URL);
  const keys = config.accounts.map(x => x.key);
  const rows = await sql`SELECT account_key, email, refresh_token FROM gmail_tokens WHERE account_key = ANY(${keys}::text[])`;
  for (const a of config.accounts) {
    const name = hash(a.folder + '|' + a.email) + '.json';
    const old = read(name, {});
    let stage = 'account';
    try {
      const row = rows.find(t => t.account_key === a.key && t.email.toLowerCase() === a.email);
      if (!row) throw Error('missing');
      const suffix = a.key.toUpperCase();
      const auth = new google.auth.OAuth2(env['GOOGLE_CLIENT_ID_' + suffix], env['GOOGLE_CLIENT_SECRET_' + suffix]);
      auth.setCredentials({ refresh_token: row.refresh_token });
      stage = 'gmail';
      const data = await collect(google.gmail({version:'v1',auth}), a, old);
      write(name, { ...data, owner: a.email, folder: a.folder, meters: a.meters === true });
      console.log(a.folder, 'verified', data.items.length, 'observations', data.limited ? 'partial' : 'complete query');
    } catch (e) {
      console.error(a.folder, stage, 'unavailable', Number(e.response?.status || 0));
      write(name, { ...old, owner:a.email, folder:a.folder, meters:a.meters === true, failed:true });
      process.exitCode = 1;
    }
  }
}
if (require.main === module) main().catch(() => { console.error('Billing connector unavailable. Previous evidence retained.'); process.exitCode = 1; });
module.exports = { classify, extract, collect };
