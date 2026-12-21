// WhatsApp, done properly for the people who work here — Jason, Claude, Codex, any agent.
//
// WHY THIS EXISTS. Driving WhatsApp through a general browser tool costs a screenshot or a
// snapshot of three hundred elements for every step, and WhatsApp's own markup is a wall of
// generated class names. So every job below is ONE piece of JavaScript in the tab that is
// already open and already linked, and it answers in short lines of plain text rather than a
// page of JSON. Listing the chats costs about as much as this comment.
//
// WHICH TAB. Every folder in Cue keeps its own WhatsApp tab, linked to that person's phone. These
// tools use those very tabs, in the background, without taking anyone's window. Accounts never mix:
// every call names a folder, by its name or id, and nothing is guessed.
// The real address, always, outside the test rig: the two variables exist so test/whatsapp.js
// can point the same code at a stand-in page that copies WhatsApp's markup.
const WA = () => process.env.CUE_WA_URL || 'https://web.whatsapp.com/';
const WA_HOST = () => process.env.CUE_WA_HOST || 'web.whatsapp.com';
const { isMedia, human } = require('./attach');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// The two words the owner's agents have always used. They only mean anything while the owner's two
// folders are still there under their own names: rename School and "nathaniel" stops meaning it,
// rather than quietly meaning whatever folder is called School now.
const LEGACY_ALIASES = { jason: { id: 'personal', name: 'personal' }, nathaniel: { id: 'school', name: 'school' } };

// Which folder an agent means. `folders` is [{ id, name }]. By id or by name, any case; never by a
// part of a name, and never a guess: two folders that could be meant, or none, is an error that
// lists the names that would work.
function resolveWho(said, folders, what = 'WhatsApp') {
  const key = String(said || '').trim().toLowerCase();
  const names = folders.map((f) => f.name).join(', ') || 'none yet';
  if (!key) throw new Error(`Say whose ${what}: a folder name or id from cue_identities (${names}).`);
  const hits = new Set();
  for (const f of folders) {
    if (String(f.id).toLowerCase() === key || String(f.name || '').trim().toLowerCase() === key) hits.add(f.id);
  }
  // Only while BOTH of the owner's folders are there under their own names.
  const owners = Object.values(LEGACY_ALIASES).every((x) => folders.some((f) => f.id === x.id && String(f.name || '').trim().toLowerCase() === x.name));
  const alias = LEGACY_ALIASES[key];
  if (alias && owners) hits.add(alias.id);
  if (hits.size === 1) return [...hits][0];
  if (hits.size > 1) {
    const which = folders.filter((f) => hits.has(f.id)).map((f) => `${f.name} (${f.id})`).join(', ');
    throw new Error(`“${said}” could be more than one folder: ${which}. Say the folder's id. Nothing was done.`);
  }
  throw new Error(`There is no folder called “${said}”. Say one of: ${names}. Nothing was done.`);
}
// "Asha's", "James'".
const possessive = (name) => (/s$/i.test(String(name)) ? `${name}'` : `${name}'s`);

// The same comparison the page scripts make (NAME_FN below), for the checks that happen out here.
// Two spellings of one chat meet once everything but letters and digits is gone: the list keeps
// emoji as text, the header shows them as pictures, and unsaved numbers carry WhatsApp's invisible
// direction marks (U+202A ... U+202C) around "+1 555 010 0199".
//
// EXACT, NEVER A PREFIX. On 11-Nov-2026 the header of Parth's chat read "P" (the avatar's letter)
// as its first line, and "Priyanshu Yadav" starts with "P", so a read for Priyanshu returned
// Parth's messages without a word of warning. A name is the same name only when all of it matches,
// or, for a phone number, when the digits match (with or without the country code).
const flatName = (s) => String(s || '').toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{N}]+/gu, '');
const digitsOf = (s) => String(s || '').replace(/\D+/g, '');
// A phone number is what is left when the name is only digits, spaces, dashes, brackets and a plus.
const isPhone = (s) => /^[\s\u200e\u200f\u202a-\u202e+()\-.\d]+$/.test(String(s || '')) && digitsOf(s).length >= 8;
const samePhone = (a, b) => {
  const x = digitsOf(a), y = digitsOf(b);
  if (x.length < 8 || y.length < 8) return false;
  return x === y || (x.length > y.length ? x.endsWith(y) : y.endsWith(x)) && Math.min(x.length, y.length) >= 10;
};
const sameChat = (a, b) => {
  if (isPhone(a) && isPhone(b)) return samePhone(a, b);
  const x = flatName(a), y = flatName(b);
  return !!x && x === y;
};
// Kept for search, where "jat" finding "Jatin" is the point.
const plainName = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();

// ---------------------------------------------------------------- page scripts
// All of these run inside the WhatsApp tab. They return plain data, never HTML.

// WhatsApp draws nothing until it is linked to a phone; the chat list is the proof.
const LINKED = `(() => {
  if (document.querySelector('#pane-side')) return 'ready';
  const t = (document.body ? document.body.innerText : '') || '';
  if (/scan the qr code|link with phone number|steps to log in/i.test(t)) return 'unlinked';
  if (/loading|starting|syncing/i.test(t)) return 'loading';
  return 'unknown';
})()`;

const FIRE = `const fire = (el) => {
  // detail:1 says "one real click", and the hover pair comes first because a chat row only arms
  // its handler once the pointer is over it: on 2-Nov-2026 a plain .click(), and a focus followed
  // by Enter, both left the chat closed, while this sequence opened it.
  const o = { bubbles: true, cancelable: true, composed: true, view: window, button: 0, detail: 1 };
  for (const type of ['pointerover', 'pointerenter', 'pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) {
    const E = type.startsWith('pointer') && window.PointerEvent ? PointerEvent : MouseEvent;
    el.dispatchEvent(new E(type, o));
  }
};`;

// One row of the chat list. The name carries a title attribute, which survives WhatsApp's
// redesigns; everything else is read off the row's own text, bottom to top.
// WhatsApp renamed the chat rows from role=listitem to role=row (seen 2-Nov-2026). Both are
// listed so the code keeps working whichever markup the page ships that week.
const ROW_READER = `const readRow = (row) => {
  const titled = [...row.querySelectorAll('span[title]')];
  const name = (titled[0] && (titled[0].getAttribute('title') || titled[0].innerText) || '').trim();
  const lines = (row.innerText || '').split('\\n').map((s) => s.trim()).filter(Boolean);
  const unreadEl = row.querySelector('[aria-label*="unread" i]');
  const badge = unreadEl ? (unreadEl.innerText || unreadEl.getAttribute('aria-label') || '').match(/\\d+/) : null;
  // The time is the line that looks like one. Taking the second line used to print the name twice
  // on a chat whose name holds emoji, because the emoji split the name across two lines.
  const WHEN = /^(\\d{1,2}[:.]\\d{2}\\s*([ap]\\.?m\\.?)?|yesterday|today|monday|tuesday|wednesday|thursday|friday|saturday|sunday|\\d{1,2}\\/\\d{1,2}\\/\\d{2,4})$/i;
  const when = lines.slice(1, 5).find((l) => WHEN.test(l)) || '';
  const last = (titled[1] && (titled[1].getAttribute('title') || titled[1].innerText) || lines.slice(2).join(' ') || '').replace(/\\s+/g, ' ').trim();
  return { name, when, last: last.slice(0, 120), unread: badge ? Number(badge[0]) : (unreadEl ? 1 : 0) };
};
const visibleRows = () => [...document.querySelectorAll('#pane-side [role="listitem"], #pane-side [role="row"]')]
  .filter((r) => r.offsetParent !== null);`;

// THE CHAT LIST IS NEVER SCROLLED. This is the tab the person reads their own WhatsApp in. Until
// 21-Dec-2026 Cue found chats by scrolling their list from top to bottom, and a job that looked for
// somebody who was not there left it at the bottom: his list was found at 31,456 of 33,713 pixels,
// every 20 minutes. Nothing in this file may set scrollTop on the list to look for something.
//
// WhatsApp holds every chat in memory, so the list is read from there: the same chats, in the same
// order as on screen (checked live 21-Dec-2026: pinned first, then newest; a group that has never
// had a message has no time and is not in the list). When WhatsApp moves that store, `ok` is false
// and Cue uses WhatsApp's search, or the rows already drawn, and says so.
const STORE_FN = `const chatStore = () => {
  try {
    const all = window.require('WAWebCollections').Chat.getModelsArray();
    return Array.isArray(all) && all.length ? all : null;
  } catch { return null; }
};
const listed = (all) => all.filter((c) => c.t > 0 && !c.archive && !c.isLocked && c.formattedTitle)
  .sort((a, b) => ((b.pin || 0) - (a.pin || 0)) || (b.t - a.t));
// The person's number: on the chat itself, or on the contact when WhatsApp files them under a
// private id ("lid"), which is most people now.
const phoneOf = (c) => {
  try {
    if (c.id.server === 'c.us') return String(c.id.user || '');
    const p = c.contact && c.contact.phoneNumber;
    return p ? String(p.user || '') : '';
  } catch { return ''; }
};`;

const MEMORY_ROWS = `(() => {
  ${STORE_FN}
  const all = chatStore();
  if (!all) return { ok: false, rows: [] };
  const two = (n) => String(n).padStart(2, '0');
  const midnight = new Date(); midnight.setHours(0, 0, 0, 0);
  const when = (t) => {
    const d = new Date(t * 1000);
    const days = Math.ceil((midnight - d) / 86400000);
    if (days <= 0) return two(d.getHours()) + ':' + two(d.getMinutes());
    if (days === 1) return 'Yesterday';
    if (days < 7) return ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][d.getDay()];
    return two(d.getDate()) + '/' + two(d.getMonth() + 1) + '/' + d.getFullYear();
  };
  // A picture's body is its thumbnail in base64, so only a text message's body is words.
  const lastOf = (c) => {
    try {
      const m = c.msgs.getModelsArray().filter((x) => !/notification|^gp2$|^protocol$/.test(x.type || '')).pop();
      if (!m) return '';
      const words = m.type === 'chat' ? m.body : (m.caption || '(' + String(m.type || 'message').replace(/_/g, ' ') + ')');
      return String(words || '').replace(/\\s+/g, ' ').trim().slice(0, 120);
    } catch { return ''; }
  };
  // -1 is WhatsApp's "marked as unread" by hand.
  return { ok: true, rows: listed(all).map((c) => ({ name: String(c.formattedTitle).trim(), phone: phoneOf(c), when: when(c.t), last: lastOf(c),
    unread: c.unreadCount > 0 ? c.unreadCount : (c.unreadCount < 0 || c.markedUnread ? 1 : 0) })) };
})()`;

const ROWS = `(() => {
  ${ROW_READER}
  const rows = visibleRows();
  return rows.slice(0, 60).map(readRow).filter((r) => r.name);
})()`;

// The open conversation. data-pre-plain-text is WhatsApp's own "[time, date] Name:" stamp, which
// is the cheapest honest source for who said what and when - and, since WhatsApp dropped the
// .message-in / .message-out classes (checked live 2-Nov-2026: zero matches, while
// [data-pre-plain-text] matched every message), it is now the anchor for finding messages at all.
//
// Direction takes three tries, because no single mark is on every message he sent (all measured
// live 2-Nov-2026 against a 27-message conversation):
//   - aria-label "You:" is on most of his rows, but not all of them;
//   - a delivery state - "Read", "Delivered", "Sent", "Pending" - appears on his and only his,
//     and covers the ones with no "You:" at all;
//   - tail-out, and the msg-check ticks, catch what is left.
// One message of the 27 had only the delivery state, so reading "You:" alone called it hers.
//
// A reply that QUOTES him carries his words inside her row, which is how the same sentence can
// appear twice and the second copy be attributed to the wrong person. The quoted block announces
// itself with aria-label "Quoted message", so it is lifted out before the text is read.
const READ = (limit) => `(() => {
  ${CHAT_NAME_FN}
  const chat = CHAT_NAME();
  // Every row of the conversation, in order: messages carry the stamp, and the rest - a voice call,
  // a missed call, a deleted message - are rows without one. A chat whose only history is an
  // 11-minute call used to read back as "no messages yet" (11-Nov-2026).
  const stamps = [...document.querySelectorAll('#main [data-pre-plain-text]')];
  const events = [...document.querySelectorAll('#main [role="row"]')].filter((r) => !r.querySelector('[data-pre-plain-text]')
    && (r.innerText || '').trim() && !/end-to-end encrypted/i.test(r.innerText || ''));
  const units = [...stamps, ...events].sort((a, b) => (a.compareDocumentPosition(b) & 4 ? -1 : 1)).slice(-${Number(limit) || 20});
  const out = units.map((unit) => {
    const stamp = unit.matches('[data-pre-plain-text]') ? unit : null;
    if (!stamp) {
      const said = (unit.innerText || '').split('\\n').map((l) => l.trim()).filter(Boolean).join(' · ');
      return { out: false, event: true, when: '', who: '', text: '(' + said.slice(0, 200) + ')', full: '' };
    }
    const n = stamp.closest('[role="row"]') || stamp.parentElement || stamp;
    const meta = stamp.getAttribute('data-pre-plain-text') || '';
    const m = meta.match(/^\\[([^,\\]]+)[^\\]]*\\]\\s*(.*?):\\s*$/);
    const icons = [...n.querySelectorAll('[data-icon]')].map((e) => e.getAttribute('data-icon') || '');
    const labels = [...n.querySelectorAll('[aria-label]')].map((e) => (e.getAttribute('aria-label') || '').trim());
    const mine = labels.some((l) => /^you:/i.test(l))
      || labels.some((l) => /^(read|delivered|sent|pending)$/i.test(l))
      || icons.some((i) => i === 'tail-out' || /^msg-(check|dblcheck|time)/.test(i));
    // Drop any quoted message first, so his words quoted back at him are not read as hers.
    const quoted = [...n.querySelectorAll('[aria-label="Quoted message"]')];
    const skip = (el) => quoted.some((q) => q.contains(el));
    const bodies = [...n.querySelectorAll('.selectable-text')].filter((el) => !skip(el));
    const body = bodies[bodies.length - 1] || null;
    let text = (body ? body.innerText : n.innerText || '').trim();
    if (!text) {
      const kind = icons.find((i) => i && !/^tail-/.test(i) && !/^msg-/.test(i));
      text = kind ? '(' + kind.replace(/-/g, ' ') + ')' : '(no text)';
    }
    // full: every letter and digit in the row, nothing else. Used only to prove a send landed,
    // because the shown text can start with a link preview's title or be cut short.
    const full = (n.innerText || '').toLowerCase().replace(/[^\\p{L}\\p{N}]+/gu, '');
    return { out: mine, when: m ? m[1] : '', who: m ? m[2] : '', text: text.replace(/\\s+/g, ' ').slice(0, 400), full };
  });
  return { chat, messages: out };
})()`;

// Put words into WhatsApp's box with every line break kept. execCommand('insertText') with the
// whole message drops the newlines (measured 3-Nov-2026: "...2e4276b0" and "Please" arrived glued
// together), so the words go in as a paste, which WhatsApp's editor turns into real lines exactly
// as it does when a person pastes. If the paste does not take, it types line by line with a line
// break between. The box is waited for, because right after a chat opens it is not there yet,
// and that race was the "could not put the words" failure.
const PUT = (text) => `(async () => {
  const want = ${JSON.stringify(text)};
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  let box = null;
  for (let i = 0; i < 30 && !box; i++) {
    box = document.querySelector('#main footer div[contenteditable="true"]');
    if (!box) await sleep(100);
  }
  if (!box) return 'no-box';
  // Words already waiting in the box are somebody's draft - often his own dictation. Never wipe them.
  if ((box.innerText || '').trim()) return 'draft';
  const lines = want.split('\\n');
  const plain = (s) => s.toLowerCase().replace(/[^\\p{L}\\p{N}]+/gu, '');
  // Emptying the box: WhatsApp's editor ignores execCommand('delete') once text was pasted, but
  // honours a delete announced as beforeinput over a selection of the whole box (live 4-Nov-2026).
  const clear = async () => {
    box.focus();
    const sel = getSelection();
    for (let i = 0; i < 2 && (box.innerText || '').trim(); i++) {
      sel.removeAllRanges(); const r = document.createRange(); r.selectNodeContents(box); sel.addRange(r);
      if (i) document.execCommand('delete', false, null);
      else box.dispatchEvent(new InputEvent('beforeinput', { inputType: 'deleteContentBackward', bubbles: true, cancelable: true }));
      await sleep(80);
    }
  };
  const good = () => {
    const got = box.innerText || '';
    if (plain(got) !== plain(want)) return false;
    return got.split('\\n').filter((l) => l.trim()).length >= lines.filter((l) => l.trim()).length;
  };
  await clear();
  const dt = new DataTransfer();
  dt.setData('text/plain', want);
  box.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  await sleep(150);
  if (good()) return 'ok';
  await clear();
  lines.forEach((line, k) => {
    // Never a synthetic Enter here: in WhatsApp's box an Enter that loses its Shift sends.
    if (k) document.execCommand('insertLineBreak', false, null);
    if (line) document.execCommand('insertText', false, line);
  });
  await sleep(150);
  if (good()) return 'ok';
  await clear();
  return 'mangled';
})()`;

// Press Send. WhatsApp shows the button as soon as there are words in the box; where there is
// no button, Enter in the box is what sends, so that is the fallback.
const SEND_IT = `(() => {
  ${FIRE}
  const btn = document.querySelector('#main footer [data-icon="send"], #main footer [aria-label="Send"], #main footer button[aria-label*="Send" i]');
  if (btn) { fire(btn.closest('button') || btn); return 'button'; }
  const box = document.querySelector('#main footer div[contenteditable="true"]');
  if (!box) return 'no-box';
  box.focus();
  for (const type of ['keydown', 'keypress', 'keyup']) {
    box.dispatchEvent(new KeyboardEvent(type, { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true, composed: true }));
  }
  return 'enter';
})()`;

// WHATSAPP'S OWN SEARCH. On 2-Nov-2026 the box took text and never filtered, whatever way it was
// typed into, so Cue stopped using it. On 11-Nov-2026 it filters again: the native value setter
// followed by an 'input' event narrows the list to "Chats", "Contacts", "Messages" and "Groups in
// common" sections, which reaches every chat, not just the ones drawn on screen, and finds unsaved
// numbers too. A search that quietly returns everything would still be the worst failure here, so
// it is only trusted when WhatsApp answers with its section headings (or says nothing was found);
// otherwise Cue answers from its memory of the list, or says it could not look.
//
// Whatever is typed is ALWAYS taken out again afterwards (CLEAR_SEARCH, in a finally). On
// 11-Nov-2026 the box was found still holding "crio" from an earlier job, so every later list saw
// 24 chats instead of 400.
const SEARCH_BOX = `document.querySelector('#side input[type="text"]') || document.querySelector('input[aria-label*="Search" i][type="text"]')
  || document.querySelector('#side div[contenteditable="true"]')`;

const TYPE_SEARCH_FN = `const typeSearch = (box, text) => {
  // Focus first. On a tab in the background WhatsApp ignores the typing otherwise and puts the old
  // words back (11-Nov-2026: the school's box kept "8971821459" through every clear). Focus inside a
  // page is the page's own business - it does not take Cue's window or his keyboard.
  box.focus();
  if (box.tagName === 'INPUT') {
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    set.call(box, text);
  } else {
    box.focus();
    document.execCommand('selectAll', false, null);
    if (text) document.execCommand('insertText', false, text); else document.execCommand('delete', false, null);
  }
  box.dispatchEvent(new Event('input', { bubbles: true }));
};
const boxValue = (box) => (box.tagName === 'INPUT' ? box.value : box.innerText || '').trim();`;

const CLEAR_SEARCH = `(async () => {
  const box = ${SEARCH_BOX};
  if (!box) return 'no-box';
  ${TYPE_SEARCH_FN}
  if (!boxValue(box)) return 'empty';
  typeSearch(box, '');
  for (let i = 0; i < 20 && boxValue(box); i++) await new Promise((r) => setTimeout(r, 50));
  await new Promise((r) => setTimeout(r, 150));
  if (document.activeElement === box) box.blur();
  return boxValue(box) ? 'stuck' : 'cleared';
})()`;

// Search WhatsApp and read back what it found, section by section. Section headings are rows with
// no span[title] ("Chats", "Contacts", "Messages", "Groups in common").
const SEARCH_ROWS = (query) => `(async () => {
  ${ROW_READER}
  ${TYPE_SEARCH_FN}
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const box = ${SEARCH_BOX};
  if (!box) return { searched: false };
  typeSearch(box, ${JSON.stringify(String(query))});
  const SECTIONS = /^(chats|contacts|messages|groups in common|chat|contact|message|unread)$/i;
  const NONE = /no (chats|results|contacts)|no chats, contacts or messages found|not found/i;
  const read = () => {
    const out = []; let section = '';
    const rows = [...document.querySelectorAll('#pane-side [role="listitem"], #pane-side [role="row"]')];
    for (const row of rows) {
      if (!row.querySelector('span[title]')) { const t = (row.innerText || '').trim(); if (t && t.length < 40) section = t; continue; }
      const r = readRow(row); if (r.name) out.push({ ...r, section });
    }
    const sectioned = rows.some((row) => !row.querySelector('span[title]') && SECTIONS.test((row.innerText || '').trim()));
    const nothing = NONE.test((document.querySelector('#pane-side') || document.querySelector('#side') || {}).innerText || '');
    return { out, sectioned, nothing };
  };
  let got = { out: [], sectioned: false, nothing: false }, last = '';
  for (let i = 0; i < 40; i++) {
    await sleep(150);
    got = read();
    const sig = got.out.map((r) => r.name + r.section).join('|');
    // Settled: WhatsApp has answered in its own words, and nothing changed for one more look.
    if ((got.sectioned || got.nothing) && sig === last && i > 2) break;
    last = sig;
  }
  if (document.activeElement === box) box.blur();
  return { searched: true, trusted: got.sectioned || got.nothing, rows: got.out };
})()`;

// Click a row by its exact title among the rows drawn right now, and confirm in the header.
// The click is dispatched in the page, not sent as a mouse event at x,y: these tabs sit in the
// background with no geometry on screen, and a pointer aimed at a tab nobody can see hits nothing.
const CLICK_AND_CONFIRM = `const clickAndConfirm = async (row, title) => {
  // The row's gridcell ignores a click; the div that carries the name takes it (measured on the
  // live page 2-Nov-2026). The gridcell, then the row itself, stay behind it as fallbacks.
  const titled = row.querySelector('span[title]');
  const el = (titled && titled.closest('div')) || row.querySelector('[role="gridcell"]') || row;
  // No scrolling to it: these clicks are dispatched to the element itself, wherever it is.
  fire(el);
  // Then CONFIRM, because a click on the chat list is not a promise. On 2-Nov-2026 a click aimed
  // at a Satish row opened a large broadcast list instead: the list had re-rendered under it. The
  // header is the only honest answer to "which chat am I in", so it is read back and compared in
  // FULL, and a mismatch is reported rather than passed off as success.
  for (let i = 0; i < 24; i++) {
    const n = CHAT_NAME();
    if (n && sameName(n, title)) return { found: true, name: title, opened: n };
    await new Promise((r) => setTimeout(r, 250));
  }
  return { found: true, name: title, opened: CHAT_NAME(), mismatch: true };
};`;

// Open a chat through WhatsApp's search. Chats first, then Contacts (a saved contact with no
// conversation yet). Message hits are never clicked: they open a chat at an old message.
const OPEN_VIA_SEARCH = (name) => `(async () => {
  ${FIRE}
  ${SAME_NAME_FN}
  ${CHAT_NAME_FN}
  ${CLICK_AND_CONFIRM}
  const want = ${JSON.stringify(String(name).trim())};
  const found = await ${SEARCH_ROWS(name)};
  if (!found.searched) return { searched: false };
  if (!found.trusted) return { searched: true, trusted: false };
  const usable = found.rows.filter((r) => !/^(messages|message|groups in common)$/i.test(r.section));
  const chats = usable.filter((r) => /^chats?$/i.test(r.section) || !r.section);
  const inChats = pick(want, chats.map((r) => r.name));
  const choice = inChats.name ? inChats : pick(want, usable.map((r) => r.name));
  if (!choice.name) return { searched: true, trusted: true, found: false, choices: choice.choices || [], offered: usable.slice(0, 6).map((r) => r.name) };
  const rows = [...document.querySelectorAll('#pane-side [role="listitem"], #pane-side [role="row"]')];
  const row = rows.find((r) => { const t = r.querySelector('span[title]'); return t && (t.getAttribute('title') || t.innerText || '').trim() === choice.name; });
  if (!row) return { searched: true, trusted: true, found: false, choices: [], offered: [choice.name] };
  return { searched: true, trusted: true, ...(await clickAndConfirm(row, choice.name)) };
})()`;

// Open a chat straight from WhatsApp's memory, with its own "open this chat" call: no typing in the
// search box, no click, and the list stays exactly where the person left it (measured live
// 21-Dec-2026). A phone number also finds somebody saved under a name, through WhatsApp's own record.
const OPEN_VIA_MEMORY = (name) => `(async () => {
  ${STORE_FN}
  ${SAME_NAME_FN}
  ${CHAT_NAME_FN}
  const want = ${JSON.stringify(String(name).trim())};
  const all = chatStore();
  if (!all) return { ok: false };
  let open;
  try { const { Cmd } = window.require('WAWebCmd'); if (typeof Cmd.openChatBottom === 'function') open = (chat) => Cmd.openChatBottom({ chat }); } catch {}
  if (!open) return { ok: false };
  const chats = listed(all);
  const titleOf = (c) => String(c.formattedTitle).trim();
  const titles = chats.map(titleOf);
  let chat = null;
  if (isPhone(want)) chat = chats.find((c) => samePhone(phoneOf(c), want)) || chats.find((c) => sameName(titleOf(c), want));
  if (!chat) {
    const choice = pick(want, titles);
    if (!choice.name) return { ok: true, found: false, total: chats.length, choices: choice.choices || [], offered: titles.slice(0, 5) };
    chat = chats[titles.indexOf(choice.name)];
  }
  const title = titleOf(chat);
  Promise.resolve(open(chat)).catch(() => {});
  // Confirmed the same way as a click: the header must show this chat's name, in full.
  for (let i = 0; i < 40; i++) {
    const n = CHAT_NAME();
    if (n && sameName(n, title) && chat.active !== false) return { ok: true, found: true, name: title, opened: n };
    await new Promise((r) => setTimeout(r, 200));
  }
  return { ok: true, found: true, name: title, opened: CHAT_NAME(), mismatch: true };
})()`;

// Typing in WhatsApp's search swaps the list for its results and drops the person's place in it.
// The place is noted before and put back after, once the full list is drawn again.
const LIST_PLACE = `(() => { const p = document.querySelector('#pane-side'); return p ? p.scrollTop : 0; })()`;
const RESTORE_PLACE = (top) => `(async () => {
  const p = document.querySelector('#pane-side');
  for (let i = 0; p && i < 10 && Math.abs(p.scrollTop - ${Number(top) || 0}) > 1; i++) {
    p.scrollTop = ${Number(top) || 0};
    p.dispatchEvent(new Event('scroll'));
    await new Promise((r) => setTimeout(r, 100));
  }
  return p ? p.scrollTop : 0;
})()`;

// Which conversation is open. WhatsApp took the title attribute off the conversation header
// (checked live 2-Nov-2026: zero span[title] in #main header, while the name was plainly the
// header's first line of text). On a group the old selector was worse than useless - it answered
// with the entire member list, hundreds of numbers long. The first line of the header is what a
// person reads as the name, so that is what this reads, with the old selector kept behind it.
// Comparing two spellings of the same chat. innerText drops emoji, so the row's
// "Manoj (briefcase) Crio Recruitment" reaches the header as "Manoj  Crio Recruitment" with a gap
// where the emoji was - which is why comparing a prefix of one against the other failed on every
// chat with an emoji in its name (checked live 2-Nov-2026). Keep letters, digits and single
// spaces, drop everything else, and the two spellings meet.
const SAME_NAME_FN = `const flat = (s) => String(s || '').toLowerCase().normalize('NFKC').replace(/[^\\p{L}\\p{N}]+/gu, '');
const digits = (s) => String(s || '').replace(/\\D+/g, '');
const isPhone = (s) => /^[\\s\\u200e\\u200f\\u202a-\\u202e+()\\-.\\d]+$/.test(String(s || '')) && digits(s).length >= 8;
const samePhone = (a, b) => {
  const x = digits(a), y = digits(b);
  if (x.length < 8 || y.length < 8) return false;
  return x === y || (x.length > y.length ? x.endsWith(y) : y.endsWith(x)) && Math.min(x.length, y.length) >= 10;
};
const sameName = (a, b) => {
  if (isPhone(a) && isPhone(b)) return samePhone(a, b);
  const x = flat(a), y = flat(b);
  return !!x && x === y;
};
// Best match for what was asked, among names in the order WhatsApp lists them. Exact (or the same
// phone number) wins outright. Failing that, a name that starts with what was asked, then one that
// contains it - but only when there is exactly ONE such name. Two candidates is a question for the
// caller, never a guess: "Jatin" must not quietly open "Jatin Sharma" when "Jatin K" exists too.
const pick = (want, names) => {
  const exact = names.filter((n) => sameName(n, want));
  if (exact.length) return { name: exact[0] };
  const w = flat(want);
  if (!w || isPhone(want)) return { name: null, choices: [] };
  for (const test of [(n) => flat(n).startsWith(w), (n) => flat(n).includes(w)]) {
    const got = [...new Set(names.filter(test))];
    if (got.length === 1) return { name: got[0] };
    if (got.length > 1) return { name: null, choices: got.slice(0, 6) };
  }
  return { name: null, choices: [] };
};`;

// Which conversation is open, read the way a person reads it. WhatsApp marks the name itself with
// data-testid="conversation-info-header-chat-title" (seen live 11-Nov-2026), a span[dir=auto] whose
// emoji are <img alt="🔍"> pictures - so the alt text is read back in, or "Parth Ahire 🔍 Recruit
// NSM" would come out as "Parth Ahire  Recruit NSM". The header's FIRST LINE is no longer the name:
// on a chat with no photo it is the avatar's single letter, "P", which is what let a read for
// Priyanshu land in Parth's chat. Lines of one character are skipped for that reason.
const CHAT_NAME_FN = `const textOf = (el) => {
  let out = '';
  const walk = (n) => {
    if (n.nodeType === 3) out += n.nodeValue;
    else if (n.nodeType === 1) { if (n.tagName === 'IMG') out += n.getAttribute('alt') || ''; else n.childNodes.forEach(walk); }
  };
  walk(el);
  return out.replace(/\\s+/g, ' ').trim();
};
const CHAT_NAME = () => {
  const h = document.querySelector('#main header');
  if (!h) return '';
  const marked = h.querySelector('[data-testid="conversation-info-header-chat-title"]') || h.querySelector('span[dir="auto"]');
  const named = marked ? textOf(marked) : '';
  if (named) return named;
  const lines = (h.innerText || '').split('\\n').map((l) => l.trim()).filter((l) => l.length > 1);
  if (lines[0]) return lines[0];
  // On a small group span[title] holds the member list ("Jason, Tom, You"), so it is the last resort.
  const titled = h.querySelector('span[title]');
  const t = titled ? (titled.getAttribute('title') || '').trim() : '';
  return t.split(',').length > 3 ? '' : t;
};`;

const OPEN_CHAT_NAME = `(() => {
  ${CHAT_NAME_FN}
  return CHAT_NAME();
})()`;

// ---------------------------------------------------------------- sending files
// WhatsApp's own way, never a dialog: the attach (+ / paperclip) button opens a menu whose
// "Document" and "Photos & videos" items each sit on a hidden file box; Cue feeds the files to the
// right one (attach.js, through Chromium's DevTools protocol), or, where WhatsApp only makes the
// box when the item is clicked, answers the chooser that click asks for. WhatsApp then shows its
// preview with a caption box and its own Send button. Every selector below lists alternatives,
// because WhatsApp renames things: icons by data-icon, buttons by aria-label or title.
const ATTACH_SEL = ['[data-icon="plus-rounded"]', '[data-icon="plus"]', '[data-icon="attach-menu-plus"]', '[data-icon="clip"]', '[data-icon="attach"]',
  'button[aria-label="Attach"]', '[role="button"][aria-label="Attach"]', '[title="Attach"]', 'button[aria-label*="attach" i]', '[role="button"][aria-label*="attach" i]'];
const OPEN_ATTACH = `(() => {
  ${FIRE}
  const scope = document.querySelector('#main footer') || document.querySelector('#main');
  if (!scope) return 'no-chat';
  for (const s of ${JSON.stringify(ATTACH_SEL)}) {
    const el = scope.querySelector(s);
    if (el) { fire(el.closest('button, [role="button"]') || el); return 'clicked'; }
  }
  return 'no-button';
})()`;
const MENU_OPEN = `[...document.querySelectorAll('li, [role="button"], [role="menuitem"], div[aria-label], span')].some((e) => !e.closest('#side') && /^(document|photos (&|and) videos)$/i.test((e.innerText || e.getAttribute('aria-label') || '').trim()))`;
// The hidden file boxes, by what they take. Never one in the side panel (a profile picture).
const INPUTS = {
  document: ['input[type="file"][accept="*"]:not(#side input)', 'input[type="file"]:not([accept*="image"]):not([accept*="video"]):not(#side input)'],
  // Never a bare image/* box: in the chat footer that one is WhatsApp's "New sticker" input, and a
  // photo fed to it goes out as a 512x512 sticker (5-Dec-2026). Photos and videos go only through
  // the "Photos & videos" menu item and the chooser it opens.
  media: ['input[type="file"][accept*="video"]:not(#side input)'],
};
// The menu items themselves, by their exact label, so no other item ("New sticker") can be taken
// for them. Their words come twice (label and text), which the word pattern in ITEMS misses.
const MENU_ITEM = {
  document: ['[role="menuitem"][aria-label="Document" i]', 'button[aria-label="Document" i]', 'li[aria-label="Document" i]'],
  media: ['[role="menuitem"][aria-label="Photos & videos" i]', '[role="menuitem"][aria-label="Photos and videos" i]',
    'button[aria-label="Photos & videos" i]', 'li[aria-label="Photos & videos" i]'],
};
const ITEMS = { document: '^\\s*documents?\\s*$', media: '^\\s*(photos (&|and) videos|photos|gallery)\\s*$' };
// WhatsApp's preview: a Send button that is NOT the conversation's own.
const SEND_SEL = '[data-icon="send"], [data-icon="wds-ic-send-filled"], [aria-label="Send"], [role="button"][aria-label*="send" i], button[aria-label*="send" i]';
const PREVIEW = `(() => {
  const away = (el) => !el.closest('#main footer') && !el.closest('#side');
  return [...document.querySelectorAll(${JSON.stringify(SEND_SEL)})].some(away);
})()`;
const CAPTION = (text) => `(async () => {
  const want = ${JSON.stringify(text)};
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const plain = (s) => s.toLowerCase().replace(/[^\\p{L}\\p{N}]+/gu, '');
  const boxes = [...document.querySelectorAll('div[contenteditable="true"]')].filter((b) => !b.closest('#main footer') && !b.closest('#side'));
  const box = boxes.find((b) => /caption|message/i.test((b.getAttribute('aria-label') || '') + (b.getAttribute('aria-placeholder') || '') + (b.getAttribute('data-placeholder') || ''))) || boxes[boxes.length - 1];
  if (!box) return 'no-box';
  box.focus();
  const dt = new DataTransfer(); dt.setData('text/plain', want);
  box.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  await sleep(150);
  if (plain(box.innerText || '') === plain(want)) return 'ok';
  document.execCommand('selectAll', false, null); document.execCommand('insertText', false, want);
  await sleep(150);
  return plain(box.innerText || '') === plain(want) ? 'ok' : 'mangled';
})()`;
const SEND_PREVIEW = `(() => {
  ${FIRE}
  const el = [...document.querySelectorAll(${JSON.stringify(SEND_SEL)})].find((e) => !e.closest('#main footer') && !e.closest('#side'));
  if (!el) return 'no-button';
  fire(el.closest('button, [role="button"]') || el);
  return 'pressed';
})()`;
// The outgoing bubbles in the open chat: every letter and digit of each (titles too, where a long
// file name is cut short on screen), whether it holds a picture or video, and whether WhatsApp
// still shows the clock on it. Outgoing is told the way READ tells it.
const BUBBLES = `(() => {
  const rows = [...document.querySelectorAll('#main [role="row"]')];
  return rows.map((n) => {
    const icons = [...n.querySelectorAll('[data-icon]')].map((e) => e.getAttribute('data-icon') || '');
    const labels = [...n.querySelectorAll('[aria-label]')].map((e) => (e.getAttribute('aria-label') || '').trim());
    const mine = !!n.querySelector('.message-out') || labels.some((l) => /^you:/i.test(l)) || labels.some((l) => /^(read|delivered|sent|pending)$/i.test(l))
      || icons.some((i) => i === 'tail-out' || /^msg-(check|dblcheck|time)/.test(i));
    if (!mine) return null;
    const titles = [...n.querySelectorAll('[title]')].map((e) => e.getAttribute('title') || '').join(' ');
    const flat = ((n.innerText || '') + ' ' + titles).toLowerCase().replace(/[^\\p{L}\\p{N}]+/gu, '');
    const sticker = !!n.querySelector('[data-testid="sticker-container"], [aria-label^="Sticker" i]');
    const photo = !!n.querySelector('[data-testid="image-thumb"]');
    const video = !!n.querySelector('video, [data-testid*="video" i], [data-icon="media-play"], [data-icon="media-gif"]');
    const media = sticker || photo || video || !!n.querySelector('img[src^="blob:"], img[src^="data:image"]');
    const pending = icons.some((i) => /^msg-time/.test(i)) || labels.some((l) => /^pending$/i.test(l));
    return { flat, media, sticker, photo, video, pending };
  }).filter(Boolean);
})()`;

// ---------------------------------------------------------------- the engine
// `who(said)` turns what the agent said into a folder id, or throws (see resolveWho, and main.js,
// which also refuses a locked folder or one the person has not opened to agents). `nameOf(id)` is
// the folder's own name, which is what every answer says.
function makeWhatsApp({ stepMs = 15000, queueMs = 90000, tabs, openTab, ensureView, hostOf, activate, programId, frontId, wake, strictAllowed, who, nameOf, vetFiles, attachFiles }) {
  // Never the tab a class is looking at, and never a private one.
  const onAir = () => (typeof programId === 'function' ? programId() : programId);
  // The tab the person is looking at right now, if any. Cue never reloads that one under them.
  const inFront = (t) => typeof frontId === 'function' && frontId() === t.id;
  const label = (identity) => (typeof nameOf === 'function' && nameOf(identity)) || identity;
  const whose = (identity) => `${possessive(label(identity))} folder`;
  // A folder's WhatsApp is ONE tab: the one its phone is linked to. If that tab is private or on
  // air, agents may not use it - and opening a second WhatsApp beside it is no way round that,
  // because WhatsApp then shuts one of the two ("WhatsApp is open in another window").
  const tabFor = (identity) => {
    const all = tabs.filter((t) => t.identity === identity && hostOf(t.url) === WA_HOST());
    const ok = all.find((t) => !t.private && t.id !== onAir());
    if (ok) return ok;
    if (all.length) {
      const why = all.some((t) => t.id === onAir()) ? 'on air' : 'marked private';
      throw new Error(`The WhatsApp tab in ${whose(identity)} is ${why}, so agents may not use it, and Cue will not open a second WhatsApp beside it. Nothing was done.`);
    }
    return null;
  };

  // Electron can leave a promise outstanding after the old document disappears.
  // Bound the individual operation, never race the whole job (a detached job could
  // otherwise resume later and press Send in the next person's conversation).
  async function step(wc, operation, ms = stepMs, watchNavigation = false) {
    let timer, cancel;
    const stopped = message => Object.assign(new Error(message), { code: 'WA_INTERRUPTED' });
    const interrupted = new Promise((_, reject) => {
      cancel = () => reject(stopped('WhatsApp page changed during a request. Check the chat before repeating a send.'));
      timer = setTimeout(() => reject(stopped('Cue timed out waiting for WhatsApp. Check the chat before repeating a send.')), ms);
    });
    const events = ['destroyed', 'render-process-gone'];
    if (watchNavigation) events.push('did-navigate');
    for (const event of events) wc.once(event, cancel);
    try { return await Promise.race([operation(), interrupted]); }
    finally {
      clearTimeout(timer);
      for (const event of events) wc.removeListener(event, cancel);
    }
  }

  // Keep long searches awake even if the user hasn't selected this tab recently.
  async function usingTab(tab, work) {
    tab.whatsappBusy = (tab.whatsappBusy || 0) + 1;
    try { return await work(); }
    finally { if (!--tab.whatsappBusy) delete tab.whatsappBusy; }
  }

  // Everything here works in the tab's page and nothing else: no activate(), no focus(), no window
  // raised. That is what lets an agent work in one folder's WhatsApp while the person types in
  // another's: each account is its own tab with its own page, and the only action allowed to bring
  // a tab forward is status with show:true, for the one-time scan.
  async function wcFor(identity) {
    let t = tabFor(identity);
    if (!t) throw new Error('The WhatsApp tab is no longer available.');
    ensureView(t);
    // Awake for the length of the job, so WhatsApp draws its list and search results as it would
    // on screen (see wake() in main.js). Off screen all the same.
    const wc = t.view.webContents;
    if (hostOf(wc.getURL()) !== WA_HOST()) await step(wc, () => wc.loadURL(WA()), 30000);
    const end = Date.now() + 20000;
    while (wc.isLoading() && Date.now() < end) await sleep(100);
    if (typeof wake === 'function') await step(wc, () => wake(t));
    return { tab: t, wc };
  }

  const js = (wc, script) => {
    // Expire page-side work so a late renderer cannot type, click or send after its turn.
    const ms = stepMs;
    const expires = Date.now() + ms;
    const guarded = '(() => { const current = () => location.hostname === ' + JSON.stringify(WA_HOST()) + ' && Date.now() < ' + expires + ';' +
      'if (!current()) throw Error("Expired WhatsApp operation");' +
      'const setTimeout = (fn, delay) => window.setTimeout(() => { if (current()) fn(); }, delay);' +
      'return (' + script + '); })()';
    return step(wc, () => wc.mainFrame.executeJavaScript(guarded, true), ms, true);
  };

  async function ready(identity) {
    const { tab, wc } = await wcFor(identity);
    let state = await js(wc, LINKED);
    if (state === 'loading' || state === 'unknown') {
      const end = Date.now() + 15000;
      while (Date.now() < end && state !== 'ready' && state !== 'unlinked') { await sleep(500); state = await js(wc, LINKED); }
    }
    if (state !== 'ready' && state !== 'unlinked') {
      throw new Error(`WhatsApp in ${whose(identity)} is still loading. The link state is unknown.`);
    }
    if (state === 'unlinked') {
      throw new Error(`WhatsApp in ${whose(identity)} is not linked yet. The person opens the WhatsApp tab in that folder once and scans the code with their phone; after that it stays linked and nobody has to touch it again.`);
    }
    return { tab, wc };
  }

  // Everything that types in WhatsApp's search box goes through here: whatever is typed comes out
  // again, and the list goes back to where the person had it.
  async function searching(wc, work) {
    const place = await js(wc, LIST_PLACE);
    try { return await work(); }
    finally {
      await js(wc, CLEAR_SEARCH).catch(() => {});
      await js(wc, RESTORE_PLACE(place)).catch(() => {});
    }
  }

  const refuseChoices = (want, identity, choices) => {
    throw new Error(`More than one chat on the WhatsApp in ${whose(identity)} could be “${want}”: ${choices.join(', ')}. Say the full name. Nothing was opened.`);
  };

  // A number with no chat yet: WhatsApp's own /send?phone= address opens it. That reloads the tab,
  // so it is never done to the tab he is looking at.
  async function openByNumber(tab, wc, want, identity) {
    if (inFront(tab)) throw new Error(`There is no chat with ${want} on the WhatsApp in ${whose(identity)} yet, and opening one means reloading the WhatsApp tab you have in front of you. Nothing was opened.`);
    const url = new URL(`send?phone=${digitsOf(want)}`, WA()).toString();
    await step(wc, () => wc.loadURL(url), 30000);
    const end = Date.now() + 30000;
    while (Date.now() < end) {
      await sleep(500);
      const state = await js(wc, LINKED).catch(() => 'loading');
      if (state !== 'ready') continue;
      if (typeof wake === 'function') await step(wc, () => wake(tab));
      const n = await js(wc, OPEN_CHAT_NAME).catch(() => '');
      if (n && sameChat(n, want)) return n;
      const bad = await js(wc, `/invalid|isn.t on whatsapp|not on whatsapp/i.test(document.body.innerText)`).catch(() => false);
      if (bad) throw new Error(`${want} is not on WhatsApp, says WhatsApp. Nothing was opened.`);
    }
    const n = await js(wc, OPEN_CHAT_NAME).catch(() => '');
    throw new Error(`Cue asked WhatsApp to open ${want}, but the chat that opened is “${n || 'nothing'}”. Nothing was read or sent.`);
  }

  // Open a chat and PROVE it is the one asked for. Returns the name exactly as the header shows it.
  async function openChat(tab, wc, name, identity) {
    const want = String(name || '').trim();
    if (!want) throw new Error('Name the chat to open.');
    const already = await js(wc, OPEN_CHAT_NAME);
    if (already && sameChat(already, want)) return already;

    let hit = null;
    // 1. WhatsApp's memory: every chat, and the person's list and search box are not touched.
    const memory = await js(wc, OPEN_VIA_MEMORY(want));
    if (memory.ok && memory.found) hit = memory;
    else if (memory.ok && memory.choices.length > 1) refuseChoices(want, identity, memory.choices);
    // 2. WhatsApp's own search: a saved contact with no chat yet, or a WhatsApp whose memory Cue
    // cannot read. It types in the search box, so never in the tab the person is looking at when
    // memory has already answered.
    let viaSearch = {};
    if (!hit && !(memory.ok && inFront(tab))) {
      viaSearch = await searching(wc, () => js(wc, OPEN_VIA_SEARCH(want)));
      if (viaSearch.searched && viaSearch.trusted) {
        if (viaSearch.found) hit = viaSearch;
        else if (viaSearch.choices && viaSearch.choices.length > 1) refuseChoices(want, identity, viaSearch.choices);
      }
    }
    // 3. A phone number with no chat at all.
    if (!hit && isPhone(want)) return openByNumber(tab, wc, want, identity);
    if (!hit) {
      // Say what IS there, by name, so the mistake is obvious: a typo, or the wrong account.
      const near = [...new Set([...(viaSearch.offered || []), ...(memory.offered || [])])].slice(0, 5);
      const total = memory.total || 0;
      const blind = !memory.ok && !viaSearch.trusted ? ' WhatsApp has changed and Cue could read neither its chat list nor its search, so this chat may exist: fix src/main/whatsapp.js.' : '';
      throw new Error(`No chat called “${want}” on the WhatsApp in ${whose(identity)}${total ? `, among ${total} chat${total === 1 ? '' : 's'}` : ''}.${near.length ? ` Nearest: ${near.join(', ')}.` : ''}${blind}`);
    }
    if (hit.mismatch) {
      throw new Error(`Cue clicked “${hit.name}” but WhatsApp opened “${hit.opened || 'nothing'}” instead. Nothing was read or sent.`);
    }
    // The click confirmed the header against the row it clicked. Check once more against what was
    // ASKED, in full, because a near name ("Priyanshu Yadav" for "Priyanshu Yadav 🔍 Recruit NSM")
    // was allowed only when it was the one candidate.
    const now = await js(wc, OPEN_CHAT_NAME);
    if (!sameChat(now, hit.name)) throw new Error(`WhatsApp's open chat changed to “${now || 'nothing'}” while Cue was opening “${hit.name}”. Nothing was read or sent.`);
    return now;
  }

  // Before reading or writing anything, the open chat must still be the one that was opened. A
  // wrong-chat read fails loudly; it is never returned as if it were the right one.
  async function stillIn(wc, name, identity) {
    const now = await js(wc, OPEN_CHAT_NAME);
    if (!sameChat(now, name)) throw new Error(`The chat open on the WhatsApp in ${whose(identity)} is “${now || 'nothing'}”, not “${name}”. Nothing was read or sent.`);
  }

  // The header is checked while WhatsApp's preview covers the chat too, but there the name may not
  // be drawn at all; only a DIFFERENT chat's name is a failure then.
  async function notMoved(wc, name, identity) {
    const now = await js(wc, OPEN_CHAT_NAME);
    if (now && !sameChat(now, name)) throw new Error(`The chat open on the WhatsApp in ${whose(identity)} changed to “${now}” while Cue was sending files to “${name}”. Nothing more was sent; read both chats.`);
  }
  const ESCAPE = `(() => { for (const t of ['keydown', 'keyup']) (document.activeElement || document.body).dispatchEvent(new KeyboardEvent(t, { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true, cancelable: true })); return true; })()`;

  // Files to a chat: one round per kind (documents, then photos and videos), each through
  // WhatsApp's own attach menu and preview, and "sent" only once the bubbles are seen.
  async function sendFiles({ tab, wc, identity, chat, job, vetted, as, caption }) {
    const kindOf = (f) => (as === 'document' || as === 'media' ? as : isMedia(f.path) ? 'media' : 'document');
    const groups = ['document', 'media'].map((k) => [k, vetted.filter((f) => kindOf(f) === k)]).filter(([, l]) => l.length);
    const words = String(caption || '').replace(/\r\n?/g, '\n').trim();
    const name = await openChat(tab, wc, chat, identity);
    const draft = await js(wc, `((document.querySelector('#main footer div[contenteditable="true"]') || {}).innerText || '').trim()`).catch(() => '');
    if (draft) throw new Error(`There are unsent words already in the box for ${name}. Cue left them alone and sent nothing.`);
    const flatOf = (s) => String(s).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
    // A long name is cut short in the bubble, so its first 24 letters and digits are enough there.
    const hits = (bubbles, f) => { const k = flatOf(f.name); return bubbles.filter((b) => b.flat.includes(k) || (k.length > 24 && b.flat.includes(k.slice(0, 24)))).length; };
    const before = await js(wc, BUBBLES);
    const docBefore = new Map(vetted.map((f) => [f.name, hits(before, f)]));
    const mediaBefore = before.filter((b) => b.media).length;
    let captioned = !words;
    for (const [kind, list] of groups) {
      await stillIn(wc, name, identity);
      const opened = await js(wc, OPEN_ATTACH);
      if (opened !== 'clicked') throw new Error(`WhatsApp's attach button was not found in the chat with ${name}, so nothing was sent.`);
      for (let i = 0; i < 15 && !(await js(wc, MENU_OPEN)); i++) await sleep(150);
      let fed = null; let why = '';
      for (const selector of INPUTS[kind]) {
        try { fed = await step(wc, () => attachFiles(wc, list, { selector, drop: false }), 30000, true); break; } catch (e) { if (e.code === 'WA_INTERRUPTED') throw e; why = e.message; }
      }
      if (!fed) {
        for (const selector of MENU_ITEM[kind]) {
          try { fed = await step(wc, () => attachFiles(wc, list, { selector, controlsOnly: true, drop: false, chooserMs: 4000 }), 30000, true); break; } catch (e) { if (e.code === 'WA_INTERRUPTED') throw e; why = e.message; }
        }
      }
      if (!fed) {
        try { fed = await step(wc, () => attachFiles(wc, list, { controlText: ITEMS[kind], controlsOnly: true, drop: false, chooserMs: 4000 }), 30000, true); } catch (e) { if (e.code === 'WA_INTERRUPTED') throw e; why = e.message; }
      }
      if (!fed) {
        await js(wc, ESCAPE).catch(() => {});
        throw new Error(`WhatsApp's ${kind === 'media' ? '“Photos & videos”' : '“Document”'} would not take the files (${why.replace(/\s*Nothing was attached\.$/, '')}). Nothing was sent to ${name}.`);
      }
      let preview = false;
      for (let i = 0; i < 40 && !preview; i++) { await sleep(250); preview = await js(wc, PREVIEW); }
      if (!preview) throw new Error(`WhatsApp took the files but never showed its preview with a Send button, so nothing was sent to ${name}. Look at that chat in the WhatsApp tab.`);
      if (!captioned) {
        const said = await js(wc, CAPTION(words));
        if (said !== 'ok') { await js(wc, ESCAPE).catch(() => {}); throw new Error(`WhatsApp's caption box would not take the words, so nothing was sent to ${name}.`); }
        captioned = true;
      }
      await notMoved(wc, name, identity);
      // Per job: a retry of this job must never press Send twice.
      if (job) job.sendPressed = true;
      if ((await js(wc, SEND_PREVIEW)) !== 'pressed') throw new Error(`WhatsApp's Send button in the preview went away before Cue could press it. Read the chat with ${name} before trying again.`);
      for (let i = 0; i < 40 && (await js(wc, PREVIEW).catch(() => false)); i++) await sleep(250);
    }
    const docs = vetted.filter((f) => kindOf(f) === 'document');
    const media = vetted.filter((f) => kindOf(f) === 'media');
    let seen = null;
    const end = Date.now() + 60000;
    while (Date.now() < end && !seen) {
      await sleep(500);
      const now = await js(wc, BUBBLES).catch(() => []);
      const docsIn = docs.every((f) => hits(now, f) > docBefore.get(f.name));
      const mediaNew = now.filter((b) => b.media).length - mediaBefore;
      // Four or more photos sent together come back as one album bubble.
      const mediaIn = !media.length || mediaNew >= (media.length >= 4 ? 1 : media.length);
      if (docsIn && mediaIn) {
        // What WhatsApp actually made of them: a sticker is a failure, and "a photo" is said only
        // for a real photo bubble (data-testid="image-thumb") or a video one.
        const fresh = now.filter((b) => b.media).slice(-Math.max(1, mediaNew));
        seen = { pending: now.slice(-vetted.length).filter((b) => b.pending).length,
          stickers: fresh.filter((b) => b.sticker).length, photos: fresh.filter((b) => b.photo).length, videos: fresh.filter((b) => b.video && !b.photo).length };
      }
    }
    const names = vetted.map((f) => f.name).join(', ');
    if (!seen) throw new Error(`Cue pressed Send to ${name} but could not see ${vetted.length === 1 ? 'the file' : 'the files'} arrive in the chat (${names}). Read that chat before sending again.`);
    if (media.length && seen.stickers) throw new Error(`WhatsApp turned ${seen.stickers === 1 ? 'the picture' : `${seen.stickers} pictures`} sent to ${name} into a STICKER, not a photo. Delete that sticker in the chat (Delete for everyone) and do not resend until Cue is fixed.`);
    if (media.length && !(seen.photos + seen.videos)) throw new Error(`Cue sent ${media.length === 1 ? 'the picture' : 'the pictures'} to ${name}, but the new bubble is not a photo or a video bubble, so Cue cannot say it went as a photo. Look at the chat with ${name} before sending again.`);
    const lines = vetted.map((f) => `- ${f.name} · ${human(f.size)} · as ${kindOf(f) === 'media' ? (/^video\//.test(f.type) ? 'a video' : 'a photo') : 'a document'}`);
    return { text: [`Sent on the WhatsApp in ${whose(identity)} to ${name}: ${vetted.length} file${vetted.length === 1 ? '' : 's'}${words ? `, with the caption “${words.replace(/\s+/g, ' ').slice(0, 60)}${words.length > 60 ? '…' : ''}”` : ''}.`, ...lines,
      seen.pending ? `WhatsApp still shows the clock on ${seen.pending} of them: still uploading.` : '',
      media.length ? 'Photos and videos are confirmed by their new bubbles (WhatsApp shows no file name on them); documents by name.' : ''].filter(Boolean).join('\n') };
  }

  // ---- the five things anyone actually wants
  const actions = {
    async chats({ wc, identity, unreadOnly, limit }) {
      const want = Math.min(Number(limit) || 15, 60);
      const memory = await js(wc, MEMORY_ROWS);
      let rows = memory.rows;
      let note = '';
      if (!memory.ok) {
        rows = await js(wc, ROWS);
        note = `\nOnly the ${rows.length} chats drawn on screen: Cue could not read the rest of WhatsApp's list, and never scrolls it.`;
      }
      if (unreadOnly) rows = rows.filter((r) => r.unread > 0);
      rows = rows.slice(0, want);
      if (!rows.length) return { text: (unreadOnly ? `${label(identity)}: nothing unread.` : `${label(identity)}: no chats on screen yet.`) + note };
      const lines = rows.map((r) => `${r.unread ? `(${r.unread}) ` : ''}${r.name}${r.when ? ` · ${r.when}` : ''}${r.last ? ` · ${r.last}` : ''}`);
      return { text: `${label(identity)} · ${rows.length} chat${rows.length === 1 ? '' : 's'}\n${lines.join('\n')}${note}` };
    },

    async read({ tab, wc, identity, chat, limit }) {
      const name = await openChat(tab, wc, chat, identity);
      const { chat: shown, messages } = await js(wc, READ(limit));
      // The messages came from whatever the header said while they were read. Compare it in full.
      if (!sameChat(shown, name)) throw new Error(`Cue opened “${name}” but the messages it read belong to “${shown || 'no chat'}”. Nothing is reported from either.`);
      if (!messages.length) return { text: `${label(identity)} · ${name}: no messages yet.` };
      const lines = messages.map((m) => (m.event ? m.text : `${m.when ? m.when + ' ' : ''}${m.out ? 'You' : (m.who || name)}: ${m.text}`));
      return { text: `${label(identity)} · ${name}\n${lines.join('\n')}` };
    },

    async send({ tab, wc, identity, chat, message, job, vetted, caption, as }) {
      if (vetted && vetted.length) return sendFiles({ tab, wc, identity, chat, job, vetted, as, caption: caption !== undefined && caption !== null ? caption : message });
      const body = String(message || '').replace(/\r\n?/g, '\n').trim();
      if (!body) throw new Error('There is nothing to send.');
      const name = await openChat(tab, wc, chat, identity);
      // Proof that it landed: the last outgoing messages, letters and digits only, must contain
      // the start or the end of what was sent - and more of them than before we pressed Send, so
      // the same words sent yesterday cannot pass for today's.
      const flat = body.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
      const head = flat.slice(0, 30);
      const tail = flat.slice(-30);
      const landed = async () => {
        const { messages } = await js(wc, READ(30));
        return messages.filter((m) => m.out && m.full && (m.full.includes(head) || m.full.includes(tail))).length;
      };
      const before = await landed();
      await stillIn(wc, name, identity);
      let put = await js(wc, PUT(body));
      if (put === 'no-box' || put === 'mangled') { await sleep(400); put = await js(wc, PUT(body)); }
      if (put === 'draft') throw new Error(`There are unsent words already in the box for ${name}. Cue left them alone and sent nothing.`);
      if (put === 'no-box') throw new Error('WhatsApp\'s message box never appeared, so nothing was sent.');
      if (put !== 'ok') throw new Error('WhatsApp would not take the message with its line breaks intact, so nothing was sent.');
      await sleep(120);
      // The last look before the one step that cannot be undone.
      await stillIn(wc, name, identity);
      // Per job, never one flag for every account: Send pressed in one folder must not decide a
      // retry in another, and a retry here must never press Send twice.
      if (job) job.sendPressed = true;
      const how = await js(wc, SEND_IT);
      if (how === 'no-box') throw new Error('WhatsApp\'s message box disappeared before Cue could send.');
      const short = body.replace(/\s+/g, ' ').slice(0, 60);
      const end = Date.now() + 15000;
      while (Date.now() < end) {
        await sleep(400);
        if ((await landed()) > before) {
          return { text: `Sent on the WhatsApp in ${whose(identity)} to ${name}: ${short}${body.length > 60 ? '…' : ''}` };
        }
      }
      throw new Error(`Cue pressed Send to ${name} but could not see the message arrive. Read that chat before sending it again.`);
    },

    // WhatsApp's own search when it can be trusted: chat names, contacts, and words INSIDE the
    // conversations. When it cannot, or the person is looking at the tab, Cue's own look over the list, and the answer says it looked at
    // names and last lines only, because a search that quietly looks at less than you think is the
    // whole reason this was rewritten.
    async search({ tab, wc, identity, query }) {
      const q = String(query || '').trim();
      if (!q) throw new Error('Say what to look for.');
      const memory = await js(wc, MEMORY_ROWS);
      // Never typed into the search box of the tab the person is looking at.
      const found = memory.ok && inFront(tab) ? {} : await searching(wc, () => js(wc, SEARCH_ROWS(q)));
      if (found.searched && found.trusted) {
        if (!found.rows.length) return { text: `${label(identity)}: WhatsApp found nothing for “${q}”.` };
        const groups = new Map();
        for (const r of found.rows) { const k = r.section || 'Chats'; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(r); }
        const parts = [...groups].map(([k, rs]) => `${k}:\n${rs.slice(0, 12).map((r) => `${r.unread ? `(${r.unread}) ` : ''}${r.name}${r.when ? ` · ${r.when}` : ''}${r.last ? ` · ${r.last}` : ''}`).join('\n')}`);
        return { text: `${label(identity)} · WhatsApp search for “${q}”\n${parts.join('\n')}` };
      }
      const all = memory.ok ? memory.rows : await js(wc, ROWS);
      if (!all.length) return { text: `${label(identity)}: no chats to look through yet.` };
      const needle = plainName(q);
      const digits = digitsOf(q);
      const hits = all.filter((r) => plainName(r.name).includes(needle) || plainName(r.last).includes(needle)
        || (digits.length >= 6 && (digitsOf(r.name).includes(digits) || String(r.phone || '').includes(digits))));
      const scope = `Looked at ${all.length} chat${all.length === 1 ? '' : 's'} by name and last message only, not inside the conversations.`;
      if (!hits.length) return { text: `${label(identity)}: nothing matches “${q}”. ${scope}` };
      const lines = hits.slice(0, 15).map((r) => `${r.unread ? `(${r.unread}) ` : ''}${r.name}${r.last ? ` · ${r.last}` : ''}`);
      return { text: `${label(identity)} · ${hits.length} match${hits.length === 1 ? '' : 'es'} for “${q}”\n${lines.join('\n')}\n${scope}` };
    },

    // Only for the one-time link, and when something looks wrong: this is the single action
    // that is allowed to put the tab in front of him.
    async status({ tab, wc, identity, show }) {
      const state = await js(wc, LINKED);
      if (show && activate) activate(tab.id);
      const said = state === 'ready' ? 'linked and ready'
        : state === 'unlinked' ? 'not linked — scan the code in that tab once with the phone'
        : 'still loading';
      return { text: `WhatsApp in ${whose(identity)}: ${said}.`, state, tabId: tab.id };
    },
  };

  async function run(action, a, identity, job) {
    // status has to answer for an account that is not linked, so it skips the ready() check.
    const { tab, wc } = action === 'status' ? await wcFor(identity) : await ready(identity);
    try {
      return await actions[action]({ ...a, identity, tab, wc, job });
    } finally {
      // Jason, 21-Dec-2026: "whenever you are done with the work, scroll all the way up". A job in
      // the background leaves the list at the top, ready for him. With the tab in front of him the
      // list is his, and stays wherever he has it.
      if (action !== 'status' && !inFront(tab)) await js(wc, RESTORE_PLACE(0)).catch(() => {});
    }
  }

  // ONE JOB AT A TIME PER ACCOUNT. Each account is a single tab with a single open chat, so two
  // reads at once on the same phone used to open each other's chats and return the wrong messages
  // (11-Nov-2026). Calls for the same account now wait their turn; the two accounts never wait
  // for each other, because they are two separate tabs.
  const queues = new Map();
  const inLine = (identity, job, create = false) => {
    const prev = queues.get(identity) || Promise.resolve();
    const deadline = Date.now() + queueMs;
    let timer, expired = false;
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => { expired = true; reject(new Error('WhatsApp queue timed out before this request started.')); }, queueMs);
    });
    const next = prev.then(() => {
      clearTimeout(timer);
      if (expired || Date.now() >= deadline) throw new Error('WhatsApp request expired before starting.');
      who(identity); // permissions may have changed while waiting
      const tab = tabFor(identity) || (create && openTab({ url: WA(), identity, background: true, agent: true }));
      return tab ? usingTab(tab, job) : job();
    });
    const tail = next.catch(() => {});
    queues.set(identity, tail);
    tail.then(() => { if (queues.get(identity) === tail) queues.delete(identity); });
    return Promise.race([next, timeout]);
  };

  // One door for every agent. The account is named in words, never assumed.
  return async function whatsapp(a = {}) {
    const action = String(a.action || 'chats').toLowerCase();
    if (action === 'relaycapabilities') return { version: 1 };
    if (action === 'relayreceipt' || (action === 'send' && a.strictExisting === true)) {
      const identity = who(a.who);
      if (!/^\d{8,15}$/.test(a.chat) || !/^\d{8,15}$/.test(a.accountPhone) ||
          !/^Ref [A-F0-9]{12}$/.test(a.reference) || (a.files && a.files.length)) {
        return { state: 'held', reason: 'invalid direct-chat request' };
      }
      return inLine(identity, async () => {
        const tab = tabFor(identity);
        if (!tab || tab.id !== a.tabId || inFront(tab) || !strictAllowed?.(tab)) return { state: 'held', reason: 'tab unavailable' };
        const wc = tab.view?.webContents;
        if (!wc || wc.isDestroyed() || hostOf(wc.getURL()) !== WA_HOST()) return { state: 'held', reason: 'tab unavailable' };
        const { strictPage } = require('./strict-whatsapp');
        return js(wc, '(' + strictPage.toString() + ')(' + JSON.stringify({...a, action}) + ')');
      });
    }
    if (!actions[action]) throw new Error(`WhatsApp can do: ${Object.keys(actions).join(', ')}.`);
    const identity = who(a.who || a.account || a.identity);
    // A read-only health check on an already loaded tab needs no search,
    // navigation, selection or wait for an unrelated in-flight operation.
    if (action === 'status' && !a.show) {
      const tab = tabFor(identity);
      const wc = tab?.view?.webContents;
      if (wc && !wc.isDestroyed() && hostOf(wc.getURL()) === WA_HOST() && !wc.isLoading()) {
        return usingTab(tab, () => actions.status({ tab, wc, identity }));
      }
    }
    // Files are checked before WhatsApp is touched: a bad path never opens a chat.
    let vetted = null;
    const hasFiles = a.files !== undefined && a.files !== null && !(Array.isArray(a.files) && !a.files.length);
    if (hasFiles && action !== 'send') throw new Error('Files go with action "send". Nothing was done.');
    if (hasFiles) {
      if (!vetFiles || !attachFiles) throw new Error('This Cue cannot attach files to WhatsApp. Nothing was sent.');
      vetted = vetFiles(a.files);
      if (a.as === 'media') {
        const odd = vetted.filter((f) => !isMedia(f.path)).map((f) => f.name);
        if (odd.length) throw new Error(`Only photos and videos can go as media; ${odd.join(', ')} can only go as a document. Leave out "as", or say as:"document". Nothing was sent.`);
      }
      a = { ...a, vetted };
    }
    return inLine(identity, async () => {
      // A page that died under us ("Object has been destroyed") gets one fresh try - except a send
      // that already pressed Send, which is never repeated, so nobody gets the same message twice.
      const job = { sendPressed: false };
      try {
        return await run(action, a, identity, job);
      } catch (e) {
        if (!/destroyed/i.test(String(e && e.message)) || job.sendPressed) throw e;
        await sleep(800);
        return run(action, a, identity, job);
      }
    }, true);
  };
}

module.exports = { makeWhatsApp, resolveWho, possessive, LEGACY_ALIASES, WA_HOST, sameChat };
