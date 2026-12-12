// node test/billing-inbox.js, then CUE_TEST=billing-inbox in a fresh, quiet profile.
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs');
const {inbox,notices,hash}=require('../src/main/billing-inbox');
const {extract,collect}=require('../scripts/collect-billing.cjs');
const {readPage}=require('../src/main/bills');
const email='team@example.test';
function fixture(dir) {
  const base=path.join(dir,'billing',hash('personal|'+email));
  fs.mkdirSync(path.dirname(base),{recursive:true});
  const source={owner:email,folder:'personal',checked:Date.now(),meters:true};
  const m={id:'abcde1234567',internalDate:String(Date.now()),payload:{headers:[{name:'From',value:'a@stripe.com'},{name:'Subject',value:'Your receipt from Instantly'}]},snippet:'Amount $9.00'};
  const item=extract(m);
  assert.equal(item.category,'Outreach');
  assert.equal(item.type,'Receipt');
  assert.equal(extract({...m,snippet:'Payment failed previously. Now successful.'}).type,'Check status');
  fs.writeFileSync(base+'.json',JSON.stringify({...source,items:[item]}));
  fs.writeFileSync(base+'.review.json',JSON.stringify({...source,at:Date.now(),rows:[{name:'Example',category:'Electricity',ids:[m.id],link:'javascript:alert(1)',reviewBy:Date.now()+86400000}]}));
  const file=path.join(dir,'.claude/state/cloud-guard.json');
  fs.mkdirSync(path.dirname(file),{recursive:true});
  fs.writeFileSync(file,JSON.stringify({checked:new Date().toISOString(),render:{spent:10,forecast:30,budget:25}}));
}
if (require.main===module) (async()=>{
  const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'cue-inbox-'));
  fixture(dir);
  const data=inbox(dir,'personal',email,dir);
  assert.equal(data.history[0].link,'');
  assert.equal(data.groups[0].link,'https://app.instantly.ai/app/settings/billing?tab=data_credits');
  assert.equal(inbox(dir,'school',email,dir),null);
  assert.equal(inbox(dir,'personal','other@example.test',dir),null);
  assert.equal(notices(data).length,3);
  assert.equal(notices({...data,stale:true},Date.now()+2*86400000).length,1);
  assert.equal(notices(data).filter(n=>/overdue|failed/i.test(n.title)).length,0);
  assert.equal(data.meters.find(m=>m.name==='Vercel').spent,undefined);
  assert.equal(readPage('Renews automatically on 24/12/2026').renews,'2026-12-24');
  for (const s of ['Payment failed previously, now successful','Due date: 11/12/2026','Due date: 31/02/2026','Payment failed if account is closed','Payment failed, now paid']) assert.deepEqual(readPage(s),{});
  await assert.rejects(collect({users:{getProfile:async()=>({data:{emailAddress:'other@example.test'}})}},{email},{}),/identity/);
  fs.rmSync(dir,{recursive:true,force:true});
  console.log('PASS account mismatch, folder isolation, safe links, conflicting payment states, date ambiguity, stale data, missing readings and forecast labels');
})().catch(e=>{console.error(e);process.exitCode=1;});
module.exports=async c=>{
  try {
    const folder=c.store.data.folders.find(f=>f.id==='personal');
    folder.email=email;
    c.store.data.settings.kits.business=true;
    fixture(c.app.getPath('userData'));
    c.checkBills();c.checkBills();
    assert.equal(c.store.data.alerts.filter(a=>a.kind==='review').length,3);
    const tab=c.openTab({url:'cue://bills',identity:'personal'}); c.activate(tab.id);
    const page=code=>tab.view.webContents.executeJavaScript(code);
    for(let i=0;i<100;i++){if(await page('!!document.querySelector(".mailgroup")').catch(()=>false))break;await new Promise(r=>setTimeout(r,50));}
    assert.equal(await page('document.querySelectorAll(".metercard").length'),6);
    assert.equal(await page('document.querySelectorAll(".mailgroup").length'),1);
    assert.equal(await page('document.querySelectorAll(".sourcecard").length'),1);
    assert.equal(c.agentApi.canRead(tab),false);
    await page("document.querySelector('#searchMail').value='instantly';document.querySelector('#searchMail').dispatchEvent(new Event('input'))");
    assert.equal(await page('document.querySelectorAll(".sourcecard").length'),0);
    assert.equal(await page('document.querySelectorAll(".mailgroup").length'),1);
    await c.internal['alerts.clear']();c.checkBills();
    assert.equal(c.store.data.alerts.filter(a=>a.kind==='review').length,0);
    console.log('PASS isolated inbox, grouped mail search, usage tiles, agent privacy, deduplication, cleared notices stay cleared');
    c.app.exit(0);
  } catch(e){console.error(e);c.app.exit(1);}
};
