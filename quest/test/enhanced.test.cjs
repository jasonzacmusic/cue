// Local, synthetic media only. Requires ffmpeg and Playwright with Chrome installed.
// Run with node --test quest/test/enhanced.test.cjs
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const http = require('node:http');
const { execFileSync } = require('node:child_process');
const file = require.resolve('../shield/src/vrscreen.js');
const source = fs.readFileSync(file, 'utf8');
test('4K to 8K, stereo and unusual aspect ratios respect texture and render limits', () => {
  const size = vm.runInNewContext(source.slice(source.indexOf('function renderSize('), source.indexOf('let pill ='))+'; renderSize');
  for (const [w,h] of [[1280,720],[4096,2048],[6144,3072],[8192,4096],[8192,8192],[8180,2012]]) {
    for (const lite of [false,true]) for (const limit of [2048,4096,8192]) {
      const [x,y] = size(w,h,limit,lite);
      assert(x<=Math.min(w,limit) && y<=Math.min(h,limit));
      assert(x*y <= (lite ? 1920*1080 : 4096*2160));
      assert(Math.abs(x/y-w/h)<0.01);
    }
  }
});
test('site playback, restricted media, offline, tab isolation and teardown', {timeout:60000}, async t => {
  const {chromium}=require('playwright');
  const data=execFileSync('ffmpeg',['-loglevel','error','-f','lavfi','-i','testsrc2=size=640x360:rate=12',
    '-t','3','-c:v','libvpx','-b:v','300k','-f','webm','pipe:1']);
  const server=http.createServer((req,res)=>{
    if(req.url==='/movie.webm') { res.setHeader('Content-Type','video/webm'); return res.end(data); }
    res.setHeader('Content-Type','text/html');
    res.end('<body style="margin:95px"><video style="filter:brightness(0.97)" muted controls loop src="/movie.webm"></video><button id="control">Site controls</button></body>');
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>server.close());
  const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-unsafe-swiftshader']});
  t.after(()=>browser.close());
  const ctx=await browser.newContext({viewport:{width:1280,height:760}});
  const errors=[];
  const page=await ctx.newPage();
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:'+server.address().port+'/');
  // Test-only access to Cue's closed controls, no changes to the shipped script.
  await page.evaluate(()=>{
    const attach=Element.prototype.attachShadow;
    Element.prototype.attachShadow=function(opts){return attach.call(this,{...opts,mode:'open'});};
    document.cookie='testsession=intact; SameSite=Strict';
    window.original=document.querySelector('video');
    window.initial=original.style.filter;
  });
  await page.addScriptTag({path:file});
  const btn=name=>page.getByRole('button',{name,exact:true});
  async function pick(name) {
    await page.mouse.move(234,218);
    await btn(name).click({timeout:4000});
  }
  await page.evaluate(()=>original.play());
  await pick('Enhanced');
  await btn('Room · Site').click();
  await btn('Picture · Original').click();
  assert.match(await page.locator('output').textContent(),/640 × 360/);
  assert.equal(await page.evaluate(()=>original.style.filter.includes('contrast')),true);
  await btn('Hide').click();
  await page.locator('section.small button:visible').click();
  await btn('Full site').click();
  await btn('Window').click({timeout:2500});
  await ctx.setOffline(true);
  await page.waitForFunction(()=>document.querySelector('video').isConnected && !navigator.onLine);
  await page.getByText('Offline',{exact:false}).first().waitFor({timeout:2500});
  await ctx.setOffline(false);
  const tab=await ctx.newPage();
  await tab.goto(page.url());
  assert.equal(await tab.evaluate(()=>document.cookie),'testsession=intact');
  assert.equal(await tab.locator('section').count(),0);
  await tab.close();
  await page.bringToFront();
  await btn('Done').click();
  assert(await page.evaluate(()=>original===document.querySelector('video') && !original.paused && original.style.filter===initial));
  await pick('▣ Cinema');
  await page.locator('.cue-vr-stage').waitFor({timeout:2500});
  await btn('Render · Auto').click();
  await btn('Render · Light').click();
  await page.evaluate(()=>original.dispatchEvent(new Event('encrypted')));
  await page.locator('section').waitFor({timeout:2500});
  assert.equal(await page.locator('.cue-vr-stage').count(),0);
  assert.match(await page.locator('output').textContent(),/Protected/);
  await btn('Done').click();
  await pick('◎ Watch VR');
  assert.equal(await page.locator('.cue-vr-stage').count(),0);
  await page.keyboard.press('Escape');
  await page.evaluate(()=>original.remove());
  await page.mouse.move(5,5);
  await btn('Enhanced').click();
  assert.match(await page.locator('output').textContent(),/Full page/);
  await page.evaluate(()=>window.dispatchEvent(new Event('pagehide')));
  assert.equal(await page.locator('section').count(),0);
  assert.deepEqual(await page.evaluate(()=>[localStorage.length,sessionStorage.length,document.cookie]),[0,0,'testsession=intact']);
  assert.deepEqual(errors,[]);
});
