// Run in an isolated CUE_TEST=smart-tabs profile with a mock keychain.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const move = require('../src/main/move-in');
const wait = ms => new Promise(r => setTimeout(r,ms));
module.exports = async c => {
  const srv = http.createServer((req,res)=>{
    res.setHeader('Content-Type','text/html');
    res.end('<title>Lesson '+req.url.slice(1)+'</title><h1>Music school</h1>');
  });
  try {
    await new Promise(r=>srv.listen(0,'127.0.0.1',r));
    await wait(900);
    const root='http://127.0.0.1:'+srv.address().port+'/';
    const who=c.openFolder(), ui=code=>c.ui().webContents.executeJavaScript(code,true);
    const open=(name,opts={})=>c.openTab({identity:who,url:root+name,...opts});
    assert(c.settings().simpleTabs && c.chromeTop()===90);
    const initial=c.tabs.find(t=>t.id===c.getState().activeId);
    const a=open('piano'), b=open('scale?key=C'), d=open('scale?key=D');
    if(initial && initial.temp && c.byId(initial.id)) c.closeTab(initial.id);
    assert(a.temp && b.temp && d.temp && b!==d);
    assert.equal(open('piano'),a);
    const blank=c.openTab({identity:who,temp:true});
    c.command('navigate',{text:root+'scale?key=C'});
    assert(!c.byId(blank.id));assert.equal(c.getState().activeId,b.id);
    await wait(800);
    assert.equal(await ui("document.querySelector('.newrow').hidden"),true);
    assert.equal(await ui("document.querySelectorAll('#ts-row .ts').length"),3);
    console.log('PASS smart default, two searches, same page and address bar reuse');
    // A background picture can leave a loaded, focused page underneath
    // Cue's opaque shell. Check native stacking, not just DOM visibility.
    const above=(v,w)=>{const views=c.win().contentView.children;return views.includes(w)&&views.indexOf(v)>views.indexOf(w);};
    const page=open('capture',{background:true,own:true});
    await wait(500);
    await c.agentApi.wake(page);
    const shot=await c.agentApi.shoot(page,{width:320,png:true});
    assert(shot?.base64 && c.getState().activeId===b.id);
    c.activate(page.id);
    assert(page.view.getVisible() && above(page.view,c.ui()),'captured page behind Cue');
    c.setOverlay(true); c.layout(); assert(above(c.ui(),page.view));
    c.setOverlay(false); assert(above(page.view,c.ui()));
    c.activate(b.id);
    const during=c.agentApi.shoot(page,{width:320,png:true});
    c.activate(page.id);
    await during;
    assert(page.view.getVisible() && above(page.view,c.ui()) && page.view.getBounds().x>=0);
    c.activate(b.id); c.closeTab(page.id);
    const hidden=open('hidden',{background:true,own:true});
    await wait(400);
    const picture=c.captureTab(hidden);
    c.activate(hidden.id);
    await picture;
    assert(hidden.view.getVisible() && above(hidden.view,c.ui()),'selection during a hidden capture');
    c.activate(b.id); c.closeTab(hidden.id);
    console.log('PASS background capture, switching during capture and overlay order');
    const other=c.addFolder({name:'Studio'}).folder.id;
    const isolated=open('piano',{identity:other,background:true});assert.notEqual(isolated,a);
    const copy=open('piano',{own:true,background:true});assert.notEqual(copy,a);
    await wait(500);
    const onTop=id=>ui('!!document.querySelector(\'#ts-row .ts[data-id="'+id+'"]\')');
    assert(await onTop(a.id) && await onTop(copy.id));
    // Simulate two copies restored from an older session, then check a draft stays visible.
    copy.ownCopy=false; c.activate(a.id); c.sendState(); await wait(400);
    assert(await onTop(a.id) && !await onTop(copy.id));
    assert(await ui("document.querySelector('#groups').textContent.includes('Other copies')"));
    assert(c.byId(copy.id));
    copy.dirty=true; c.sendState(); await wait(400);
    assert(await onTop(copy.id));
    copy.dirty=false; c.closeTab(copy.id);
    const oldSpace=d.space; d.space='Another'; b.dirty=true;
    c.activate(a.id);c.command('temp-clear',{ids:[a.id,b.id,d.id,isolated.id]});
    assert([a,b,d,isolated].every(t=>c.byId(t.id)));
    d.space=oldSpace;b.dirty=false;
    for(let i=0;i<3;i++){c.activate(b.id);c.activate(a.id);}
    await wait(400);
    assert(!b.temp);
    assert.equal(await ui('document.querySelectorAll("#groups .tab[data-id=\''+b.id+'\']").length'),1);
    c.setTemp(b,true); for(let i=0;i<4;i++){c.activate(b.id);c.activate(a.id);}
    assert(b.temp);
    c.setTemp(b,false);
    const old=open('old',{temp:false,background:true});old.lastActive=Date.now()-10*86400000;
    c.activate(a.id);await wait(600);
    assert(await ui("document.querySelector('#groups').textContent.includes('Earlier tabs')"));
    assert(c.byId(old.id));
    console.log('PASS account isolation, explicit copy, safe clear, promotion, demotion and folded tabs');
    if(process.env.CUE_OUT) {
      fs.mkdirSync(process.env.CUE_OUT,{recursive:true});
      await require('./shoot')(c.win(),path.join(process.env.CUE_OUT,'smart.png'));
    }
    // Two directions of the actual drag UI. A group change must not override a drop.
    b.groupOverride='watch';d.groupOverride='other';
    const drop=async(from,to)=>{
      const moved=await ui('(()=>{const src=document.querySelector(\''+from+'\'),dst=document.querySelector(\''+to+'\'); if(!src||!dst)return false;const dataTransfer=new DataTransfer(); for(const [type,node] of [["dragstart",src],["dragover",dst],["drop",dst],["dragend",src]])node.dispatchEvent(new DragEvent(type,{dataTransfer,bubbles:true,cancelable:true}));return true})()');
      assert(moved); await wait(500);
    };
    const row=id=>'#groups .tab[data-id="'+id+'"]',top=id=>'#ts-row .ts[data-id="'+id+'"]';
    await drop(top(d.id),row(b.id));
    assert(!d.temp && d.keepLeft);
    const order=c.sidebarOrder().filter(t=>t.identity===who);
    assert.equal(order.indexOf(d),order.indexOf(b)-1);
    await drop(row(d.id),'#tabstrip');
    assert(d.temp && d.stayTop);
    assert.equal(await ui('document.querySelectorAll(\''+row(d.id)+'\').length'),0);
    console.log('PASS drag between tiers, stable manual order across groups');
    c.setSetting('tabLayout','one');await wait(200);assert.equal(c.chromeTop(),52);
    c.setSetting('tabLayout','smart');await wait(200);assert.equal(c.chromeTop(),90);
    const file=path.join(c.app.getPath('userData'),'fictional.csv');
    fs.writeFileSync(file,'Title,URL,Username,Password,Notes,OTPAuth\nTest,https://demo.test/,reader,fictional,,\n');
    const dialog=require('electron').dialog, original=dialog.showOpenDialog;
    dialog.showOpenDialog=async()=>({canceled:false,filePaths:[file]});
    const cmd=(name,args={})=>c.invoke('move-'+name,{identity:who,...args});
    // Exercise refusal without writing even a fictional password to weak storage.
    const available=c.vault.available;
    c.vault.available=()=>false;
    assert.match((await cmd('preview',{kind:'csv'})).error,/Secure password storage/);
    c.vault.available=available;
    assert(c.vault.available() && !c.vault.isWeakStorage(),'The test needs a secure keyring: '+c.vault.storageBackend());
    const canceled=await cmd('preview',{kind:'csv'});
    await cmd('cancel',canceled);
    assert((await cmd('apply',canceled)).error);
    const switched=await cmd('preview',{kind:'csv'});
    c.setFolder(other); c.setFolder(who);
    assert((await cmd('apply',switched)).error);
    assert.equal(c.vault.list(who).length,0);
    const preview=await cmd('preview',{kind:'csv'});
    assert.equal(preview.passwords,1,preview.error);
    assert(!JSON.stringify(preview).includes('fictional'));
    assert.equal(c.vault.list(who).length,0);
    assert.equal((await cmd('apply',preview)).passwords,1);
    assert((await cmd('apply',preview)).error);
    fs.writeFileSync(file,'name,url,username,password,note\nTest,https://demo.test/signin,reader,changed,,\nTest,https://demo.test/,reader,fictional,,\n');
    const second=await cmd('preview',{kind:'csv'});
    assert.equal(second.conflicts.length,1);assert.equal(second.duplicates,1);
    assert(c.vault.has(who,'https://demo.test','reader','fictional'));
    assert.equal(c.vault.list(other).length,0);
    assert.equal((await cmd('undo',preview)).removed,1);
    assert.equal(c.vault.list(who).length,0);
    const apple=path.join(c.app.getPath('userData'),'apple-test.csv');
    fs.writeFileSync(apple,'Title,URL,Username,Password,Notes,OTPAuth\nA,https://a.test,u,fictional,,\nB,https://b.test,u,one,,\n');
    fs.writeFileSync(file,'name,url,username,password\nA,https://a.test/signin,u,fictional\nB,https://b.test/login,u,two\nC,https://c.test,u,three\n');
    dialog.showOpenDialog=async(_w,opts)=>{
      assert(opts.properties.includes('multiSelections'));return {canceled:false,filePaths:[apple,file]};
    };
    const combined=await cmd('preview',{kind:'csv'});
    assert.equal(combined.passwords,2);assert.equal(combined.duplicates,1);assert.equal(combined.conflicts.length,1);
    assert(!JSON.stringify(combined).includes('fictional'));
    assert.equal((await cmd('apply',combined)).passwords,2);
    assert.equal(c.vault.list(who).length,2);
    const repeated=await cmd('preview',{kind:'csv'});
    assert.equal(repeated.passwords,0);
    assert.equal((await cmd('undo',combined)).removed,2);
    dialog.showOpenDialog=original;
    const badDir=fs.mkdtempSync(path.join(c.app.getPath('userData'),'invalid-'));
    const badPath=path.join(badDir,'passwords.json');
    fs.writeFileSync(badPath,'{');
    const locked=new c.vault.constructor(badDir);
    assert(!locked.available()); assert.throws(()=>locked.write());
    assert.equal(fs.readFileSync(badPath,'utf8'),'{');
    console.log('PASS combined exports, repeat, conflict, undo and unreadable vault');

    const projected=move.preview(c.lib,c.vault,who,{
      tabs:[{url:'https://demo.test/one'},{url:'https://demo.test/one'}],
      bookmarks:move.htmlBookmarks('<A HREF="https://demo.test/two">Two</A><a href="javascript:void(0)">Unsafe</a>'),
      history:[{url:'https://demo.test/old',lastVisit:Date.now()}]});
    assert.equal(projected.skipped,1);assert.equal(projected.duplicates,1);
    assert.equal(move.apply(c.lib,c.vault,projected).tabs,1);
    assert.equal(c.lib.in(who).bookmarks('demo.test').length,2);
    c.lib.in(who).visit('https://demo.test/old','Subsequent visit');
    assert.equal(move.undo(c.lib,c.vault,who,projected.id),2);
    assert.equal(c.lib.in(who).history('demo.test').length,1);
    console.log('PASS Apple and Chrome CSV preview, conflicts, account scope, bookmark collection and undo');
    await ui("omni.focus();omni.value='apple';omni.dispatchEvent(new Event('input'));true");
    await wait(300);
    assert.equal(await ui("document.querySelector('#suggest .sel .v')?.textContent"),'apple.com');
    assert.equal(await ui("addressSuggestions('apple.com/account?x=Y')[0].text"),'apple.com/account?x=Y');
    assert.equal(await ui("addressSuggestions('apple pie')[0].k"),'Search');
    assert.equal(await ui("addressSuggestions('apple',[{v:'Lesson',url:'file:///Library/com~apple~CloudDocs/lesson.html'}]).some(r=>r.v==='Lesson')"),false);
    assert.equal(await ui("addressSuggestions('apple.com',[{v:'Other',url:'https://apple.com.evil.test/'}])[0].text"),'apple.com');
    await ui("omni.value='apple.com';omni.dispatchEvent(new Event('input'));endEdit();true");await wait(100);
    assert(await ui("document.querySelector('#suggest').hidden"));
    await ui("S.aiCount=6;S.agent.listening=true;renderAI(); S.spaces=['Teach','Create','Build','Finance']; S.spaces[0]=S.space; renderSpaces();true");
    await ui("['youtube.png','gmail.png','instagram.png','claude.png','chatgpt.png'].forEach((siteLogo,i)=>S.tabs.push({...S.tabs[0],id:1000+i,url:'https://test-'+i+'.invalid/',title:siteLogo,name:null,space:S.space,identity:S.folder,pinned:true,temp:false,siteLogo,iconKey:null,mediaCapable:true,muted:i===1}));renderPins();true");
    for (const width of [64,114,248]) {
      await ui('applySide('+width+');true'); await wait(150);
      if (width===114 && process.env.CUE_OUT) {
        const img=await c.ui().webContents.capturePage({x:0,y:0,width,height:Math.min(900,c.win().getContentSize()[1])});
        fs.writeFileSync(path.join(process.env.CUE_OUT,'rail.png'),img.toPNG());
      }
      assert(await ui("document.querySelector('#side').scrollWidth<=document.querySelector('#side').clientWidth+1"),'rail overflow '+width);
    }
    console.log('PASS Apple shortcut, file path noise, query, dismissal and rail widths');
    await ui('openImport("csv");true');await wait(350);
    assert(await ui("document.querySelector('.movein').textContent.includes('Apple Passwords')"));
    if(process.env.CUE_OUT) await require('./shoot')(c.win(),path.join(process.env.CUE_OUT,'move.png'));
    c.app.exit(0);
  } catch(e){console.error('FAIL',e.stack);c.app.exit(1);}
  finally {srv.close();}
};
