// How fast an AI can work in Cue, beside Chrome driven by Google's own chrome-devtools-mcp. Same
// pages, same jobs, both through the MCP connection an AI really uses. Local pages only.
// CUE_QUIET=1 CUE_TEST=agent-speed CUE_CHROME_MCP=<path to chrome-devtools-mcp> CUE_USER_DATA=<new dir> CUE_AGENT_PORT=<free port> npx electron .
// Without CUE_CHROME_MCP only Cue is checked.
const http = require('http');
const path = require('path');
const { spawn } = require('child_process');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, ok, detail) => { results.push(!!ok); console.log(`[cue-speed] ${ok ? 'PASS' : 'FAIL'} ${name}${detail !== undefined && !ok ? ` :: ${JSON.stringify(detail).slice(0, 600)}` : ''}`); };
const median = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
const ROUNDS = 5;

const LINKS = Array.from({ length: 60 }, (_, i) => `<li><a href="/story/${i}?ref=home&utm_source=front&position=${i}">Story number ${i} about music and practice</a></li>`).join('');
const pages = {
  // An ordinary busy page: the words are there at once, an advert takes a second and a half.
  '/article': `<title>Article</title><body><h1>Ferry times</h1><p>The last boat leaves at 21:40.</p>${'<p>Plain words that fill the page the way an article does.</p>'.repeat(12)}<ul>${LINKS}</ul><img src="/slow.gif"></body>`,
  // The same page with nothing slow on it.
  '/plain': `<title>Plain</title><body><h1>Ferry times</h1><p>The last boat leaves at 21:40.</p>${'<p>Plain words that fill the page the way an article does.</p>'.repeat(12)}<ul>${LINKS}</ul></body>`,
  '/form': `<title>Join</title><body><h1>Join the class</h1><form action="/done"><label>Name <input name="n"></label><label>City <input name="c"></label><label>Instrument <input name="i"></label><button>Send form</button></form><ul>${LINKS}</ul><img src="/slow.gif"></body>`,
};

function mcp(cmd, args, env) {
  const p = spawn(cmd, args, { env, stdio: ['pipe', 'pipe', 'ignore'] });
  const waiting = new Map(); let buf = ''; let n = 0;
  p.stdout.setEncoding('utf8').on('data', (d) => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { let m; try { m = JSON.parse(buf.slice(0, i)); } catch {} buf = buf.slice(i + 1); if (m && waiting.has(m.id)) { waiting.get(m.id)(m); waiting.delete(m.id); } } });
  const rpc = (method, params) => new Promise((ok, no) => { const id = ++n; const t = setTimeout(() => no(new Error(`${method} took too long`)), 20000); waiting.set(id, (m) => { clearTimeout(t); ok(m); }); p.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`); });
  const use = { calls: 0, chars: 0 };
  return {
    use, kill: () => p.kill(),
    start: async () => { await rpc('initialize', { protocolVersion: '2025-06-18', clientInfo: { name: 'speed', version: '1' }, capabilities: {} }); p.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`); },
    call: async (name, a) => { const m = await rpc('tools/call', { name, arguments: a || {} }); const c = m.result?.content || []; const text = c.map((x) => x.text || '').join('\n'); use.calls++; use.chars += text.length + c.reduce((s, x) => s + (x.data || '').length, 0); if (m.error || m.result?.isError) throw new Error(`${name}: ${m.error?.message || text}`.slice(0, 300)); return Object.assign(new String(text), { content: c }); },
  };
}

module.exports = async (c) => {
  const srv = http.createServer((q, r) => {
    const u = new URL(q.url, 'http://x');
    if (u.pathname === '/slow.gif') { setTimeout(() => { r.writeHead(200, { 'content-type': 'image/gif' }); r.end(Buffer.from('R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==', 'base64')); }, 1500); return; }
    r.writeHead(200, { 'content-type': 'text/html' });
    r.end(`<!doctype html>${pages[u.pathname] || `<title>Done</title><body><p>Thank you ${u.searchParams.get('n')} from ${u.searchParams.get('c')}, ${u.searchParams.get('i')} class.</p></body>`}`);
  });
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
  const at = `http://127.0.0.1:${srv.address().port}`;
  let cue; let chrome;
  try {
    await c.app.whenReady(); await sleep(800);
    c.command('ai-door', { on: true }); await c.openAgentPort(); await sleep(200);
    const env = { ...process.env, ELECTRON_RUN_AS_NODE: '1', CUE_TOKEN_FILE: path.join(process.env.CUE_USER_DATA, 'agent-port.json'), CUE_AGENT_NAME: 'Speed' };
    cue = mcp(process.execPath, [path.join(__dirname, '..', 'bin', 'cue-mcp.js')], env); await cue.start();
    const want = /Thank you Asha from Pune, Piano class/;
    const ref = (snap, re) => (snap.split('\n').find((l) => re.test(l)) || '').trim();
    const cueJobs = {
      read: async () => { const o = JSON.parse(await cue.call('cue_open', { url: `${at}/article`, identity: 'agent' })); return /21:40/.test(await cue.call('cue_read', { id: o.id })); },
      plain: async () => { const o = JSON.parse(await cue.call('cue_open', { url: `${at}/plain`, identity: 'agent' })); return /21:40/.test(await cue.call('cue_read', { id: o.id })); },
      form: async () => {
        const id = JSON.parse(await cue.call('cue_open', { url: `${at}/form`, identity: 'agent' })).id; const s = String(await cue.call('cue_snapshot', { id })); const r = (re) => ref(s, re).split(' ')[0];
        await cue.call('cue_type', { id, ref: r(/box Name/), value: 'Asha' }); await cue.call('cue_type', { id, ref: r(/box City/), value: 'Pune' }); await cue.call('cue_type', { id, ref: r(/box Instrument/), value: 'Piano' });
        await cue.call('cue_click', { id, ref: r(/Send form/) }); return want.test(await cue.call('cue_read', { id }));
      },
      batch: async () => want.test(await cue.call('cue_batch', { steps: [{ do: 'open', url: `${at}/form`, identity: 'agent' }, { do: 'type', selector: '[name=n]', value: 'Asha' }, { do: 'type', selector: '[name=c]', value: 'Pune' }, { do: 'type', selector: '[name=i]', value: 'Piano' }, { do: 'click', text: 'Send form' }, { do: 'read' }] })),
    };
    const time = async (tool, job, before) => { const ms = []; let ok = true; let calls; let chars; for (let i = 0; i < ROUNDS; i++) { if (before) await before(); tool.use.calls = 0; tool.use.chars = 0; const t = performance.now(); ok = (await job()) && ok; ms.push(performance.now() - t); calls = tool.use.calls; chars = tool.use.chars; } return { ok, ms: Math.round(median(ms)), calls, chars }; };
    const blank = async () => { for (const t of c.tabs.filter((x) => x.agent)) c.closeTab(t.id); await sleep(150); };
    const table = { Cue: {}, Chrome: {} };
    for (const [name, job] of Object.entries(cueJobs)) { table.Cue[name] = await time(cue, job, blank); check(`Cue: ${name} gives the right answer every time`, table.Cue[name].ok); }
    check('the words are read without waiting for a slow advert', table.Cue.read.ms < 1200, table.Cue.read);
    check('a whole form in one call', table.Cue.batch.calls === 1 && table.Cue.batch.ms < table.Cue.form.ms + 400, table.Cue);

    // ---- the parts an agent leans on
    const id = JSON.parse(await cue.call('cue_open', { url: `${at}/article`, identity: 'agent' })).id;
    const all = String(await cue.call('cue_read', { id })); const some = String(await cue.call('cue_read', { id, find: 'boat' }));
    check('find brings back only the lines around a word', /21:40/.test(some) && some.length < all.length / 3, { all: all.length, some: some.length });
    const few = String(await cue.call('cue_snapshot', { id, find: 'number 7 ' })); check('a snapshot can be asked for one thing', /Story number 7 /.test(few) && !/number 8 /.test(few), few.slice(0, 200));
    const t0 = performance.now(); const shot = await cue.call('cue_screenshot', { id }); const shotMs = Math.round(performance.now() - t0);
    check('a picture of a background tab comes back small, as a JPEG', shot.content[0].mimeType === 'image/jpeg' && shot.content[0].data.length > 5000 && shot.content[0].data.length < 400000, { ms: shotMs, chars: shot.content[0].data?.length });
    require('fs').mkdirSync(process.env.CUE_OUT || '/tmp/cue-speed', { recursive: true }); require('fs').writeFileSync(path.join(process.env.CUE_OUT || '/tmp/cue-speed', 'agent-shot.jpg'), Buffer.from(shot.content[0].data, 'base64'));
    const bad = await cue.call('cue_batch', { id, steps: [{ do: 'read' }, { do: 'click', text: 'No such button' }, { do: 'read' }] }).catch((e) => e.message);
    check('a batch stops at the step that failed and says which', /Step 2 \(click\) failed/.test(bad) || /\[1\] read/.test(bad), bad);
    const his = c.openTab({ url: `${at}/article`, identity: 'personal' }); await sleep(600);
    const no = await cue.call('cue_batch', { id: his.id, steps: [{ do: 'click', text: 'Story number 1' }] }).catch((e) => e.message);
    check('a batch cannot touch a tab the person did not hand over', /failed|only act/.test(no) && /article/.test(his.url), no);
    check('nor use a tool that is not a page step', /cannot be used in a batch/.test(await cue.call('cue_batch', { id, steps: [{ do: 'whatsapp', who: 'x' }] }).catch((e) => e.message)));

    if (process.env.CUE_CHROME_MCP) {
      const clean = { ...process.env }; for (const k of Object.keys(clean)) if (/^CUE_|^ELECTRON/.test(k)) delete clean[k];
      chrome = mcp(process.execPath, [process.env.CUE_CHROME_MCP, '--headless', '--isolated', '--no-usage-statistics'], { ...clean, ELECTRON_RUN_AS_NODE: '1' }); await chrome.start();
      await chrome.call('list_pages'); // Chrome itself starts here, and is not timed
      const uid = (s, re) => (/uid=(\S+)/.exec(ref(s, re)) || [])[1]; const pageId = 1;
      const jobs = {
        read: async () => { await chrome.call('navigate_page', { pageId, type: 'url', url: `${at}/article` }); return /21:40/.test(await chrome.call('take_snapshot', { pageId })); },
        plain: async () => { await chrome.call('navigate_page', { pageId, type: 'url', url: `${at}/plain` }); return /21:40/.test(await chrome.call('take_snapshot', { pageId })); },
        form: async () => {
          await chrome.call('navigate_page', { pageId, type: 'url', url: `${at}/form` }); const s = String(await chrome.call('take_snapshot', { pageId }));
          for (const [re, value] of [[/textbox "Name/, 'Asha'], [/textbox "City/, 'Pune'], [/textbox "Instrument/, 'Piano']]) await chrome.call('fill', { pageId, uid: uid(s, re), value });
          await chrome.call('click', { pageId, uid: uid(s, /button "Send form/) }); return want.test(await chrome.call('take_snapshot', { pageId }));
        },
        // Its own shortest way: every field in one call, and the answer with the click.
        batch: async () => {
          await chrome.call('navigate_page', { pageId, type: 'url', url: `${at}/form` }); const s = String(await chrome.call('take_snapshot', { pageId }));
          await chrome.call('fill_form', { pageId, elements: [[/textbox "Name/, 'Asha'], [/textbox "City/, 'Pune'], [/textbox "Instrument/, 'Piano']].map(([re, value]) => ({ uid: uid(s, re), value })) });
          return want.test(await chrome.call('click', { pageId, uid: uid(s, /button "Send form/), includeSnapshot: true }));
        },
      };
      for (const [name, job] of Object.entries(jobs)) { table.Chrome[name] = await time(chrome, job, () => chrome.call('navigate_page', { pageId, type: 'url', url: 'about:blank' })); check(`Chrome: ${name} gives the right answer every time`, table.Chrome[name].ok); }
    }
    console.log(`[cue-speed] TABLE ${JSON.stringify({ ...table, screenshotMs: shotMs })}`);
  } catch (e) { check('the run finished', false, e.stack); }
  cue?.kill(); chrome?.kill(); srv.close();
  console.log(`[cue-speed] ${results.filter(Boolean).length} of ${results.length} passed`);
  c.app.exit(results.every(Boolean) ? 0 : 1);
};
