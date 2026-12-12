// Recognize possible bills on billing pages. Only reviewed bills can count or send reminders.
const crypto = require('crypto');

const BILLING_HOSTS = new Set(['billing.stripe.com', 'pay.google.com', 'payments.google.com']);
const BILLING_PATH = /(?:^|\/)(?:billing|invoices?|subscriptions?|payments?|payment-methods)(?:[/?#]|$)/i;
const DUE_LINE = /^(?:(?:your )?(?:next|upcoming) (?:invoice|payment)(?: is)? due|(?:next )?renewal(?: date)?|(?:(?:your )?(?:subscription|plan) )?(?:automatically )?renews(?: automatically)?|(?:amount )?due(?: date)?|payment due(?: date)?)\s*(?:on\s+|:\s*)?/i;
const DATE = /^(20\d\d-\d\d-\d\d|\d{1,2}\/\d{1,2}\/20\d\d|[a-z]+\.?\s+\d{1,2}(?:st|nd|rd|th)?,?\s+20\d\d|\d{1,2}(?:st|nd|rd|th)?\s+[a-z]+\.?,?\s+20\d\d)(?=\s|[.,;:–—]|$)/i;
const MONEY = /^(₹|INR|€|EUR|£|GBP|A\$|AUD|C\$|CAD|¥|JPY|\$|USD)\s*(\d[\d,]*(?:\.\d{1,2})?)(?![\d,]|\.\d)/i;
const CURRENCY = { '₹': 'INR', '€': 'EUR', '£': 'GBP', 'A$': 'AUD', 'C$': 'CAD', '¥': 'JPY', '$': 'USD' };
const STATUS = /^(?:payment|invoice) status\s*:\s*(paid|failed|declined|unpaid|open)\b|^(payment (?:has )?failed|card (?:was |has been )?declined|unable to (?:charge your card|process your payment))\b/i;
const QUALIFIER = /\b(?:if|unless|when|example|sample|previous(?:ly)?|last|not|never|could|might|cancelled|canceled|refunded|reversed)\b/i;

const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const reviewRequired = (b) => b.source === 'page' || (b.source !== 'manual' && b.note === 'Found on this page');

function isBillingPage(url) {
  try {
    const u = new URL(url);
    return /^https?:$/.test(u.protocol) && (BILLING_HOSTS.has(u.hostname) || BILLING_PATH.test(u.pathname + u.hash));
  } catch { return false; }
}

function parseDay(value) {
  const local = value.match(/^(\d{1,2})\/(\d{1,2})\/(20\d\d)$/);
  if (local) {
    // Ambiguous numeric dates do not establish day vs month.
    if (+local[1] <= 12 && +local[1] !== +local[2]) return '';
    return parseDay(local[3]+'-'+local[2].padStart(2,'0')+'-'+local[1].padStart(2,'0'));
  }
  if (/^20\d\d-\d\d-\d\d$/.test(value)) {
    const day = new Date(value + 'T00:00:00');
    return iso(day) === value ? value : '';
  }
  const cleaned = value.replace(/(\d)(st|nd|rd|th)\b/i, '$1');
  const day = new Date(cleaned);
  const shown = cleaned.match(/\b(\d{1,2})\b/);
  return shown && day.getDate() === Number(shown[1]) ? iso(day) : '';
}

function readMoney(text) {
  const match = text.trim().match(MONEY);
  if (!match) return null;
  const unit = match[1].toUpperCase();
  const value = Number(match[2].replace(/,/g, ''));
  return Number.isFinite(value) ? { value, currency: CURRENCY[unit] || unit } : null;
}

function readPage(text) {
  const out = {};
  const dates = new Set();
  const statuses = new Set();
  const amounts = new Map();
  const recordAmount = (price) => { if (price) amounts.set(price.currency + '|' + price.value, price); };
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (QUALIFIER.test(line)) continue;
    const found = line.match(STATUS);
    if (found && !/\b(?:successful|succeeded|now paid|resolved|retry|earlier|history)\b/i.test(line)) {
      const label = (found[1] || '').toLowerCase();
      statuses.add(label === 'paid' ? 'paid' : label === 'open' || label === 'unpaid' ? 'ok' : 'failed');
    }
    const prefix = line.match(DUE_LINE);
    const date = prefix && line.slice(prefix[0].length).match(DATE);
    if (date) {
      const day = parseDay(date[1]);
      if (day) {
        dates.add(day);
        const rest = line.slice(prefix[0].length + date[1].length).replace(/^[\s.:;–—-]+/, '');
        recordAmount(readMoney(rest.replace(/^(?:amount(?: due)?|total due)\s*:\s*/i, '')));
      }
    }
    const labeled = line.match(/^(?:amount due|total due|invoice total|amount)\s*:?\s+(.+)$/i);
    if (labeled) recordAmount(readMoney(labeled[1]));
  }
  // Multi-invoice tables and conflicting payment states do not establish one bill.
  if (dates.size > 1 || statuses.size > 1) return out;
  if (dates.size) out.renews = [...dates][0];
  if (statuses.size) out.status = [...statuses][0];
  if (amounts.size === 1) out.amount = [...amounts.values()][0];
  return out;
}

function daysUntil(dateStr, now = new Date()) {
  const day = new Date(dateStr + 'T00:00:00Z');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr || '') || !Number.isFinite(+day) || day.toISOString().slice(0, 10) !== dateStr) return null;
  return (+day - Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())) / 86400000;
}

// A missed payment stays overdue. A paid monthly bill advances by exactly one cycle.
function roll(bill, now = new Date()) {
  const days = daysUntil(bill.renews, now);
  if (reviewRequired(bill) || bill.status !== 'paid' || bill.repeat !== 'monthly' || days === null || days >= 0) return;
  const due = new Date(bill.renews + 'T00:00:00');
  const day = bill.monthDay || due.getDate();
  const last = new Date(due.getFullYear(), due.getMonth() + 2, 0);
  last.setDate(Math.min(day, last.getDate()));
  bill.renews = iso(last); bill.monthDay = day; bill.status = 'ok';
}

function status(bill, now = new Date()) {
  if (reviewRequired(bill)) return 'review';
  if (bill.status === 'failed' || bill.status === 'paid') return bill.status;
  const days = daysUntil(bill.renews, now);
  return bill.status === 'due' || (days !== null && days <= 7) ? 'due' : 'ok';
}

function reminder(b, now = new Date()) {
  const st = status(b, now);
  if (st !== 'due' && st !== 'failed') return null;
  const days = daysUntil(b.renews, now);
  let detail = 'marked due';
  let phase = st;
  if (st === 'failed') detail = 'payment failed';
  else if (days === 0) { phase = 'today'; detail = 'due today'; }
  else if (days !== null && days < 0) { phase = 'overdue'; detail = 'overdue by ' + -days + (days === -1 ? ' day' : ' days'); }
  else if (days > 0 && days <= 7) detail = 'due in ' + days + (days === 1 ? ' day' : ' days');
  return { key: phase + '|' + (b.renews || ''), title: b.name + ': ' + detail };
}

function fromPage(bills, url, text, dismissed = []) {
  if (!isBillingPage(url)) return null;
  const read = readPage(text);
  if ((!read.status || read.status === 'ok') && !read.renews) return null;
  const key = crypto.createHash('sha256').update(JSON.stringify([url, read])).digest('hex');
  if (dismissed.includes(key) || bills.some((b) => b.suggestionKey === key)) return null;
  // Keep separate invoices on distinct pages. Update an unreviewed observation when that page changes.
  const b = bills.find((b) => reviewRequired(b) && b.url === url) || {
    id: crypto.randomUUID(), name: new URL(url).hostname.replace(/^www\./, ''), url, source: 'page', repeat: 'once', note: '',
  };
  Object.assign(b, {
    suggestionKey: key, amountINR: null, observedAmount: read.amount || null, observedAt: Date.now(),
    renews: read.renews || '', status: read.status || 'ok',
  });
  return b;
}

module.exports = { isBillingPage, readPage, daysUntil, roll, status, reminder, fromPage, reviewRequired, iso };
