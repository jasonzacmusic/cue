// node test/move-in.js — disposable files, no browser or OS credentials.
const {strict: assert} = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const {execFileSync} = require('node:child_process');
const {Library} = require('../src/main/db');
const move = require('../src/main/move-in');

async function run(dir) {
  const file = name => path.join(dir,name);
  const csv = '\uFEFFTitle,URL,Username,Password,Notes,OTPAuth\r\n' +
    'Lesson,https://lesson.test/login,piano,"two, ""words""\nend",ignore,ignore\r\n';
  fs.writeFileSync(file('Passwords.csv'),csv);
  const html = '<A HREF="https://lesson.test/a?q=b&amp;t=1">A &amp; B</A>';
  fs.writeFileSync(file('Bookmarks.html'),html);
  const vault = {items:[],isNever:()=>false};
  const logins = await move.readExport(file('Passwords.csv'),'csv');
  assert.equal(logins.passwords[0].password,'two, "words"\nend');
  let lib = new Library(dir);
  const passwordPlan = move.preview(lib,vault,'one',logins);
  assert.equal(passwordPlan.passwords.length,1);
  assert(!JSON.stringify(move.summary(passwordPlan)).includes('two, '));
  logins.passwords.push({...logins.passwords[0],password:'another'});
  const ambiguous = move.preview(lib,vault,'one',logins);
  assert.equal(ambiguous.conflicts.length,1);
  assert.equal(ambiguous.passwords.length,0);
  const history = [{url:'https://lesson.test/one',lastVisit:1700000000000}];
  if (process.platform === 'darwin') {
    for (const user of ['one','two']) fs.writeFileSync(file('History - '+user+'.json'),
      JSON.stringify({history:[{url:'https://lesson.test/'+user,time_usec:1700000000000000}]}));
    fs.writeFileSync(file('PaymentCards.json'),'not read');
    execFileSync('/usr/bin/zip',['-q','test.zip','Bookmarks.html','History - one.json','History - two.json','Passwords.csv','PaymentCards.json'],{cwd:dir});
    const zip = options=>move.readExport(file('test.zip'),'zip',options);
    const plain=await zip({});
    assert.deepEqual(plain.history,[]);assert(!plain.passwords);
    assert.equal(plain.bookmarks[0].title,'A & B');
    const selected=await zip({passwords:true,history:true,bookmarks:false,chooseHistory:names=>names.indexOf('History - one.json')});
    assert.equal(selected.passwords.length,1);assert.equal(selected.bookmarks.length,0);
    assert.equal(selected.history.length,1);
    assert.equal(selected.history[0].lastVisit,history[0].lastVisit);
    assert.equal(selected.history[0].url,history[0].url);
    assert((await zip({history:true,chooseHistory:()=>-1})).canceled);
    console.log('PASS Safari ZIP, bookmarks, profile isolation, explicit passwords and cancel');
  }
  const data = {bookmarks:move.htmlBookmarks(html),history};
  const one=move.preview(lib,vault,'one',data);
  const two=move.preview(lib,vault,'two',data);
  move.apply(lib,vault,one); move.apply(lib,vault,two);
  lib.close(); lib=new Library(dir);
  assert.equal(lib.sitesIn('one','lesson').length,1);
  assert.equal(move.preview(lib,vault,'one',data).duplicates,2);
  lib.in('one').visit(history[0].url,'Kept');
  assert.equal(move.undo(lib,vault,'one',one.id),1);
  assert.equal(lib.in('one').history('lesson').length,1);
  assert.equal(move.undo(lib,vault,'two',two.id),2);
  assert.equal(lib.sitesIn('two','lesson').length,0);
  const plan=move.preview(lib,vault,'two',data);
  plan.passwords=passwordPlan.passwords;
  assert.throws(()=>move.apply(lib,{items:[],available:()=>false},plan),/Secure storage/);
  assert.equal(lib.in('two').bookmarks('lesson').length,0);
  assert.equal(lib.in('two').history('lesson').length,0);
  lib.close();
  console.log('PASS password CSV, conflicts, restart, undo, account boundaries and rollback');
}
const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'cue-import-'));
run(dir).finally(()=>fs.rmSync(dir,{recursive:true,force:true}));
