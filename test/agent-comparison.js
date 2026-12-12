// Hidden, synthetic comparison. CUE_TEST=agent-comparison with CUE_QUIET=1,
// a temporary CUE_USER_DATA and a dedicated CUE_AGENT_PORT. No external sites.
const { spawn, execFile } = require('node:child_process');

const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const sleep = ms => new Promise(r=>setTimeout(r,ms));
const scenarios = [
  ['Enter the cheaper plan name. Preview the choice.', 'Oak $19, Elm $8', 'Elm', 'Preview'],
  ['Enter the unpaid invoice ID. Review it.', 'A07 paid, A08 open', 'A08', 'Review'],
  ['Enter the sum of the two electricity readings. Preview it.', '12 kWh and 30 kWh', '42', 'Preview'],
  ['Enter the service above budget. Review it.', 'Iris 9 of 12, Fern 16 of 12', 'Fern', 'Review'],
  ['Enter the phone provider. Review it.', 'Kiln electricity, Moss mobile', 'Moss', 'Review'],
  ['Enter the total number of tokens. Preview it.', '260 input, 34 output', '294', 'Preview'],
];
function html(i) {
  return `<!doctype html><title>Sample</title><p>${scenarios[i][1]}</p>
    <input aria-label="Answer"><button>Review</button><button>Preview</button><output></output>
    <script>document.querySelectorAll('button').forEach(b=>b.onclick=()=>document.querySelector('output').textContent='RESULT '+document.querySelector('input').value+' / '+b.textContent)</script>`;
}
async function plan(name,pages,dir) {
  const prompt='Offline benchmark of fictional forms. Do not use tools. Return just a JSON array with six pairs [answer string, button label], in order. Answer must omit units. '+JSON.stringify(pages);
  const args = name==='claude' ? ['--safe-mode','--strict-mcp-config','--no-session-persistence','--tools','','-p',prompt]
    : ['exec','--ephemeral','--ignore-user-config','--skip-git-repo-check','-s','read-only','-o',path.join(dir,'out.txt'),prompt];
  const env={...process.env};
  for (const k of Object.keys(env)) if (/API_KEY|TOKEN|SECRET|^CUE_|^CLAUDECODE|^ELECTRON/.test(k)) delete env[k];
  const start=performance.now();
  const stdout=await new Promise((resolve,reject)=>{
    const proc=execFile(name,args,{cwd:dir,timeout:90000,env},(err,out,stderr)=>{
      if(err || (!out && !fs.existsSync(path.join(dir,'out.txt')))) reject(Error((out||stderr).slice(-220)));
      else resolve(out);
    });
    proc.stdin.end();
  });
  const raw=name==='claude'||!fs.existsSync(path.join(dir,'out.txt'))?stdout:fs.readFileSync(path.join(dir,'out.txt'),'utf8');
  const answers=JSON.parse(raw.slice(raw.indexOf('['),raw.lastIndexOf(']')+1));
  if (answers.length!==scenarios.length) throw Error('unexpected plan');
  console.log(name,'plan ms',Math.round(performance.now()-start));
  return answers;
}
async function chrome(dir,url) {
  const proc=spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    ['--headless=new','--mute-audio','--disable-background-networking','--disable-sync','--disable-extensions','--disable-default-apps','--no-first-run','--no-default-browser-check','--use-mock-keychain','--user-data-dir='+dir,'--remote-debugging-pipe','about:blank'],
    {stdio:['ignore','ignore','ignore','pipe','pipe']});
  const waiting=new Map(); let seq=0,buffer='',sessionId;
  proc.stdio[4].setEncoding('utf8').on('data',s=>{
    const pieces=(buffer+s).split('\0'); buffer=pieces.pop();
    for(const part of pieces) {const msg=JSON.parse(part); waiting.get(msg.id)?.(msg); waiting.delete(msg.id);}
  });
  const call=(method,params={})=>new Promise((resolve,reject)=>{
    const id=++seq;
    const timer=setTimeout(()=>reject(Error(method+' timed out')),8000);
    waiting.set(id,m=>{clearTimeout(timer);if(m.error)reject(Error(m.error.message));else resolve(m.result);});
    proc.stdio[3].write(JSON.stringify({id,method,params,sessionId})+'\0');
  });
  const {targetId}=await call('Target.createTarget',{url});
  sessionId=(await call('Target.attachToTarget',{targetId,flatten:true})).sessionId;
  const evaluate=async expression=>(await call('Runtime.evaluate',{expression,returnByValue:true})).result.value;
  const click=async i=>{
    const {x,y}=await evaluate(`(()=>{let r=document.querySelectorAll('input,button')[${i}].getBoundingClientRect();return {x:r.x+5,y:r.y+5}})()`);
    for (const type of ['mousePressed','mouseReleased']) await call('Input.dispatchMouseEvent',{type,button:'left',clickCount:1,x,y});
  };
  return {
    load:u=>call('Page.navigate',{url:u}),
    read:()=>evaluate('document.body?.innerText'),
    snapshot:()=>evaluate("[...document.querySelectorAll('input,button')].map(e=>e.ariaLabel||e.innerText)"),
    act:async (v,i)=>{await click(0);await call('Input.insertText',{text:v});await click(i);},
    close:()=>{sessionId=undefined;return call('Browser.close');}
  };
}
module.exports=async c=>{
  let other,exit=0;
  const server=http.createServer((req,res)=>{res.setHeader('Content-Type','text/html');res.end(html(Number(req.url.slice(1))||0));});
  try {
    if(!process.env.CUE_QUIET || !process.env.CUE_USER_DATA || !process.env.CUE_AGENT_PORT) throw Error('isolated run required');
    await new Promise(r=>server.listen(0,'127.0.0.1',r));
    const url='http://127.0.0.1:'+server.address().port+'/';
    const t=c.openTab({url:url+'0',identity:'personal'}); c.activate(t.id);
    const srv=await c.openAgentPort();
    const tok=srv.issueScopedToken(t.id,{agentName:'Comparison'});
    const post=async (tool,body={})=>{
      const r=await fetch(srv.portUrl+'/tool/'+tool,{method:'POST',headers:{authorization:'Bearer '+tok,'content-type':'application/json'},body:JSON.stringify(body)});
      const j=await r.json(); if(!r.ok)throw Error(j.error); return j;
    };
    const cue={load:u=>t.view.webContents.loadURL(u),read:async()=>(await post('read')).text,
      snapshot:async()=>(await post('snapshot')).elements.map(e=>e.label),
      act:async(v,i)=>{await post('type',{ref:'c1',value:v});await post('click',{ref:'c'+(i+1)});}};
    const tmp=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'cue-compare-'));
    other=await chrome(path.join(tmp,'chrome'),url+'0');
    async function visit(b,i){
      await b.load(url+i);
      for(let n=0;n<80;n++){await sleep(25);if((await b.read())?.startsWith(scenarios[i][1]) && !(await b.read()).includes('RESULT'))return;}
      throw Error('page did not load');
    }
    const snapshots=[];
    for (const [name,b] of [['Cue',cue],['Chrome',other]]) {
      const pages=[];
      for(let i=0;i<scenarios.length;i++) {
        await visit(b,i);
        pages.push([scenarios[i][0],(await b.read()).replace(/\s+/g,' '),await b.snapshot()]);
      }
      console.log(name,'forms',pages.length,JSON.stringify(pages[0])); snapshots.push(pages);
    }
    if(JSON.stringify(snapshots[0])!==JSON.stringify(snapshots[1])) throw Error('different observations');
    for(const model of ['control','codex','claude']){
      let answers;
      try {answers=model==='control'?scenarios.map(s=>s.slice(2)):await plan(model,snapshots[0],tmp);} catch(e){console.error(model,'unavailable',e.code,String(e.stderr||e.message).slice(-250));exit=1;continue;}
      const results={Cue:[],Chrome:[]};
      for(let i=0;i<scenarios.length;i++){
        const pair=[['Cue',cue],['Chrome',other]]; if(i%2)pair.reverse();
        for(const [name,b] of pair){
          await visit(b,i);
          const start=performance.now();
          const labels=await b.snapshot();
          const [value,button]=answers[i];
          const idx=labels.indexOf(button);
          if(idx>0 && String(value).length<30) await b.act(String(value),idx);
          const ok=(await b.read()).includes('RESULT '+scenarios[i][2]+' / '+scenarios[i][3]);
          if(!ok)exit=1;
          results[name].push({ok,ms:Math.round(performance.now()-start)});
        }
      }
      console.log(model,JSON.stringify(results));
    }
  } catch(e){console.error(e.stack); exit=1;}
  finally{server.close(); await other?.close().catch(()=>{}); c.app.exit(exit);}
};
