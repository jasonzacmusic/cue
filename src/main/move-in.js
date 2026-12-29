// Preview a copy into one account. No session tokens or passwords go to the UI.
// The receipt is a random batch id. Undo deletes only untouched additions.
const { randomUUID } = require('node:crypto');
const { passwordRows } = require('./password-csv');
const fs = require('node:fs/promises');
const { promisify } = require('node:util');
const exec = promisify(require('node:child_process').execFile);
const limit = 16 * 1024 * 1024;

function htmlBookmarks(html) {
  const decode = s => s.replace(/&(?:amp|quot|lt|gt|#39|#x27);/gi, x =>
    ({'&amp;':'&','&quot;':'"','&lt;':'<','&gt;':'>','&#39;':"'",'&#x27;':"'"})[x.toLowerCase()]);
  return [...html.matchAll(/<a\s+[^>]*?\bhref\s*=\s*["']([^"']+)["'][^>]*>([^<]*)<\/a>/gi)]
    .map(m => ({url:decode(m[1]),title:decode(m[2]),folder:'Imported bookmarks'}));
}

// Read only the exports explicitly selected in the native picker. Plan all
// sources together so the order of the files cannot decide a password conflict.
async function readPasswordExports(files) {
  if (!files.length || files.length > 20) throw Error('Choose between 1 and 20 exports');
  const passwords = [];
  let total = 0;
  for (const file of files) {
    total += (await fs.stat(file)).size;
    if (total > limit) throw Error('Choose smaller exports');
    const rows = (await readExport(file, 'csv')).passwords;
    for (const row of rows) passwords.push(row);
  }
  return { passwords };
}

async function readExport(file, kind, options = {}) {
  if ((await fs.stat(file)).size > (kind === 'zip' ? 128 : 16) * 1024 * 1024) throw Error('Choose a smaller file.');
  if (kind === 'csv') return {passwords:passwordRows(await fs.readFile(file,'utf8'))};
  if (kind === 'html') return {bookmarks:htmlBookmarks(await fs.readFile(file,'utf8'))};
  if (kind !== 'zip' || process.platform !== 'darwin') throw Error('Unsupported export.');
  // Read selected Safari members into memory. Never unpack files to disk or read payment cards.
  const unzip = async args => (await exec('/usr/bin/unzip',args,{maxBuffer:limit,timeout:10000})).stdout;
  const names = (await unzip(['-Z1',file])).split(/\r?\n/);
  const result = {bookmarks:[],history:[]};
  const safe = names.filter(n => !/[?*\[\]\\\x00-\x1f]/.test(n) && !n.startsWith('-') && !n.startsWith('__MACOSX/'));
  const bookmarks = safe.filter(n => /(^|\/)Bookmarks\.html?$/i.test(n));
  const logins = safe.filter(n => /(^|\/)Passwords\.csv$/i.test(n));
  const history = safe.filter(n => /(^|\/)History(?:[ _(-][^/]*)?\.json$/i.test(n));
  if (bookmarks.length > 1 || logins.length > 1 || history.length > 24 || new Set(history).size !== history.length)
    throw Error('Ambiguous Safari export.');
  const selected = options.bookmarks === false ? [] : bookmarks;
  if (options.passwords) {
    if (logins.length) selected.push(logins[0]);
    else result.note = 'No Passwords.csv found. You can choose a password CSV separately.';
  }
  if (options.history && history.length) {
    const i = history.length === 1 ? 0 : await options.chooseHistory(history.map(n => n.split('/').pop()));
    if (!history[i]) return {canceled:true};
    selected.push(history[i]);
  }
  if (!selected.length) return {note:result.note || 'No selected data found. Try a separate HTML or CSV export.'};
  for (const name of selected) {
    const text = await unzip(['-p',file,name]);
    if (/\.csv$/i.test(name)) result.passwords = passwordRows(text);
    else if (/html?$/i.test(name)) result.bookmarks.push(...htmlBookmarks(text));
    else {
      const data = JSON.parse(text);
      const list = Array.isArray(data) ? data : data.history || data.visits || [];
      for (const row of list) {
        const date = row.time_usec ? Number(row.time_usec)/1000 : Date.parse(row.lastVisited || row.date);
        if (Number.isFinite(date)) result.history.push({url:row.url,title:row.title,lastVisit:Math.floor(date),visits:1});
      }
      if (!result.history.length && text.length > 30) result.note = 'This history format could not be read. Bookmarks can still be imported.';
    }
  }
  return result;
}

function web(url) {
  try {
    const u = new URL(url);
    if (!u.username && !u.password && /^https?:$/.test(u.protocol)) return u;
  } catch {}
}

function preview(lib,vault,folder,data) {
  const plan = {id:randomUUID(),folder,bookmarks:[],history:[],passwords:[],tabs:[],conflicts:[],duplicates:0,skipped:0,note:data.note || ''};
  const seen = new Set();
  for (const [kind,table,col] of [['tabs','bookmarks','owner'],['bookmarks','bookmarks','owner'],['history','history','folder']]) {
    const exists = lib.db.prepare('SELECT 1 FROM '+table+' WHERE '+col+'=? AND url=?');
    for (const row of data[kind] || []) {
      const u = web(row.url);
      if (!u) { plan.skipped++; continue; }
      const key = table+' '+u.href;
      if (seen.has(key) || exists.get(folder,u.href)) { plan.duplicates++; continue; }
      seen.add(key);
      plan[kind].push({url:u.href,title:String(row.title || u.hostname),host:u.hostname.replace(/^www\./,''),
        folder:kind === 'tabs' ? 'Imported tabs' : String(row.folder || ''),visits:Number(row.visits)||1,last:Number(row.lastVisit)||0});
    }
  }
  const logins = new Map();
  const existing = new Set(vault.items.filter(x=>x.identity===folder).map(x=>JSON.stringify([x.origin,x.username])));
  for (const row of data.passwords || []) {
    const u = web(row.origin);
    if (!u || (u.protocol !== 'https:' && !['localhost','127.0.0.1'].includes(u.hostname)) || !row.password || vault.isNever(u.origin,folder)) { plan.skipped++; continue; }
    const username = String(row.username || '');
    const key = JSON.stringify([u.origin,username]);
    const prev = logins.get(key);
    if (existing.has(key) || prev) {
      if (prev ? prev.password === row.password : vault.has(folder,u.origin,username,row.password)) plan.duplicates++;
      else {
        plan.conflicts.push({site:u.host,username});
        if (prev) prev.ambiguous = true;
      }
      continue;
    }
    logins.set(key,{origin:u.origin,username,password:row.password});
  }
  plan.passwords = [...logins.values()].filter(x=>!x.ambiguous);
  return plan;
}
function summary(p) {
  const {id,folder,skipped,duplicates,conflicts,note} = p;
  return {id,folder,skipped,duplicates,conflicts,note,bookmarks:p.bookmarks.length,history:p.history.length,
    tabs:p.tabs.length,passwords:p.passwords.length};
}

function apply(lib,vault,p) {
  const f=p.folder, db=lib.db;
  const before = vault.items.slice();
  const out={bookmarks:0,tabs:0,history:0,passwords:0};
  try {
    lib.tx(()=>{
      const bookmark=db.prepare('INSERT OR IGNORE INTO bookmarks(owner,url,title,folder,move_batch) VALUES(?,?,?,?,?)');
      const history=db.prepare('INSERT OR IGNORE INTO history(folder,url,title,visits,last,host,move_batch) VALUES(?,?,?,?,?,?,?)');
      for(const k of ['tabs','bookmarks']) for(const x of p[k]) out[k]+=bookmark.run(f,x.url,x.title,x.folder,p.id).changes;
      for(const x of p.history) out.history+=history.run(f,x.url,x.title,x.visits,x.last,x.host,p.id).changes;
      if(p.passwords.length) {
        if(!vault.available() || vault.isWeakStorage()) throw Error('Secure storage unavailable');
        out.passwords=vault.importMany(f,p.passwords,p.id);
        if(out.passwords!==p.passwords.length) throw Error('Password list changed');
      }
    });
  } catch(e) {
    if (vault.items.length!==before.length) { vault.items=before; vault.write(); }
    throw e;
  }
  return out;
}
function undo(lib,vault,folder,id) {
  const before = vault.items;
  let n = 0;
  try {
    lib.tx(()=>{
      n+=lib.db.prepare('DELETE FROM bookmarks WHERE owner=? AND move_batch=?').run(folder,id).changes;
      n+=lib.db.prepare('DELETE FROM history WHERE folder=? AND move_batch=?').run(folder,id).changes;
      vault.items=before.filter(x=>x.identity!==folder || x.moveBatch!==id);
      if (vault.items.length!==before.length) { n+=before.length-vault.items.length; vault.write(); }
    });
  } catch(e) { if (before.length!==vault.items.length) { vault.items=before; vault.write(); } throw e; }
  return n;
}
module.exports={preview,summary,apply,undo,readExport,readPasswordExports,htmlBookmarks};
