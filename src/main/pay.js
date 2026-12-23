// Paying a bill: what the bar over the payment page says about where you are.
// It only reads the address and the page's own words. It never fills in, submits or stores anything.
const PAYMENT_COMPANIES = {
  'razorpay.com': 'Razorpay', 'rzp.io': 'Razorpay', 'stripe.com': 'Stripe', 'paypal.com': 'PayPal', 'paytm.com': 'Paytm', 'paytm.in': 'Paytm', 'phonepe.com': 'PhonePe',
  'payu.in': 'PayU', 'payu.com': 'PayU', 'cashfree.com': 'Cashfree', 'billdesk.com': 'BillDesk', 'billdesk.io': 'BillDesk', 'ccavenue.com': 'CCAvenue', 'juspay.in': 'Juspay',
  'pay.google.com': 'Google Pay', 'payments.google.com': 'Google', 'pay.amazon.com': 'Amazon Pay', 'adyen.com': 'Adyen', 'checkout.com': 'Checkout.com',
  'paddle.com': 'Paddle', 'fastspring.com': 'FastSpring', 'lemonsqueezy.com': 'Lemon Squeezy', 'gocardless.com': 'GoCardless', 'worldpay.com': 'Worldpay',
  'braintreegateway.com': 'Braintree', 'squareup.com': 'Square', 'wise.com': 'Wise', 'instamojo.com': 'Instamojo', 'chargebee.com': 'Chargebee', 'recurly.com': 'Recurly',
};
const DONE = /\b(?:payment (?:was |has been |is )?(?:successful|succeeded|received|completed?|confirmed)|successfully paid|paid successfully|transaction (?:was |is )?successful|thank(?:s| you) for your (?:payment|purchase|order)|(?:invoice|bill) (?:was |has been |is )?paid)\b/i;
const NOT_DONE = /\b(?:not successful|unsuccessful|payment failed|declined|once your payment|when your payment|after your payment|until your payment|if your payment)\b/i;

const bare = (h) => String(h || '').toLowerCase().replace(/^www\./, '').replace(/\.$/, '');
const hostOf = (url) => { try { return bare(new URL(url).hostname); } catch { return ''; } };
const under = (host, base) => !!base && (host === base || host.endsWith('.' + base));
const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])$/;

// `level`: ok (the site you saved, or a payment company), check (somewhere else), stop (no encryption).
function where(url, savedUrl) {
  let u; try { u = new URL(url); } catch { return { level: 'wait', host: '', text: 'Opening the payment page' }; }
  if (!/^https?:$/.test(u.protocol)) return { level: 'wait', host: '', text: 'Opening the payment page' };
  const host = bare(u.hostname); const saved = hostOf(savedUrl);
  if (u.protocol === 'http:' && !LOCAL.test(host)) return { level: 'stop', host, text: `${host} is not encrypted. Do not type a card number here.` };
  if (under(host, saved) || under(saved, host)) return { level: 'ok', host, text: `${host}, the site you saved.${u.protocol === 'https:' ? ' Encrypted.' : ''}` };
  const company = Object.keys(PAYMENT_COMPANIES).find((h) => under(host, h));
  if (company) return { level: 'ok', host, text: `${host}, run by ${PAYMENT_COMPANIES[company]}. Encrypted.` };
  return { level: 'check', host, text: `You are on ${host} now, not ${saved}. Check that you expected this before you pay.` };
}
const looksPaid = (text) => { const t = String(text || '').slice(0, 6000); return DONE.test(t) && !NOT_DONE.test(t); };

module.exports = { where, looksPaid, PAYMENT_COMPANIES };
