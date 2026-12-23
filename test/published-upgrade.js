// Run on a clean GitHub-hosted Windows or Linux runner after publishing a release.
// Start the preceding signed-feed package and confirm both update prompts. The new release
// must open the original profile itself.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const http = require('node:http');
const assert = require('node:assert/strict');
const { spawn, execFileSync } = require('node:child_process');
const { setTimeout: delay } = require('node:timers/promises');
const core = require('../src/main/update-core');

async function waitFor(check, label, timeout = 180000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    if (await check()) return;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error('Timed out waiting for ' + label);
}

async function main() {
  assert.equal(process.env.RUNNER_ENVIRONMENT, 'github-hosted');
  const target = require('../package.json').version;
  if (process.env.CUE_EXPECT_ARCH) assert.equal(process.arch, process.env.CUE_EXPECT_ARCH);
  const platform = process.platform;
  const key = core.platformKey(platform, process.arch);
  const dir = fs.mkdtempSync(path.join(process.env.RUNNER_TEMP, 'cue-upgrade-'));
  const profile = path.join(dir, 'profile');
  const env = { ...process.env, CUE_USER_DATA: profile, CUE_QUIET: '1', XDG_DATA_HOME: path.join(dir, 'data'), LOCALAPPDATA: path.join(dir, 'local') };
  delete env.CUE_FEED_KEY;
  const mac = platform === 'darwin';
  const live = mac ? path.join(dir, 'Cue.app') : core.perUserHome(platform, env);
  const candidate = process.env.CUE_UPDATE_CANDIDATE;
  const baseline = process.env.CUE_UPDATE_BASELINE;
  let oldVersion;
  if (candidate && baseline) {
    // The separately packaged predecessor points at this loopback server. The
    // candidate is the exact production archive and uses the production feed.
    oldVersion = process.env.CUE_UPGRADE_BASELINE_VERSION || '0.7.23';
    const bundle = { url: 'http://127.0.0.1:18132/archive',
      size: fs.statSync(candidate).size, sha256: await core.sha256Of(candidate) };
    let offer = { app: 'Cue', version: target, notes: 'Native update acceptance', ...bundle };
    if (!mac) {
      offer = core.signFeed({ app: 'Cue', version: target, date: '2026-12-02', notes: offer.notes,
        platforms: { [key]: bundle } }, process.env.CUE_FEED_KEY);
      assert.ok(core.verifyFeed(offer, core.FEED_PUBLIC_KEY));
    }
    const server = http.createServer((req, res) => {
      if (req.url.split('?')[0] === '/feed') {
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify(offer));
      } else if (req.url === '/archive') {
        res.setHeader('Content-Length', bundle.size);
        fs.createReadStream(candidate).pipe(res);
      } else { res.writeHead(404).end(); }
    });
    await new Promise((resolve, reject) => { server.once('error', reject); server.listen(18132, '127.0.0.1', resolve); });
    server.unref();
    fs.mkdirSync(path.dirname(live), { recursive: true });
    if (mac) {
      const mount = path.join(dir, 'mounted');
      fs.mkdirSync(mount);
      execFileSync('hdiutil', ['attach', '-nobrowse', '-readonly', '-mountpoint', mount, baseline]);
      try { execFileSync('ditto', [path.join(mount, 'Cue.app'), live]); }
      finally { execFileSync('hdiutil', ['detach', mount]); }
      execFileSync('codesign', ['--verify', '--deep', '--strict', live]);
      assert.ok(core.supportsMacArchitecture(live, key));
      // The Mac predecessor is packaged by hand for each release, so ask it which version it is.
      oldVersion = execFileSync('plutil', ['-extract', 'CFBundleShortVersionString', 'raw', path.join(live, 'Contents', 'Info.plist')], { encoding: 'utf8' }).trim();
      assert.ok(core.newer(target, oldVersion), `the predecessor ${oldVersion} has to be older than ${target}`);
    } else fs.cpSync(baseline, live, { recursive: true, verbatimSymlinks: true });
  } else {
    const repo = 'https://github.com/jasonzacmusic/cue/releases';
    const get = async (url) => {
      const response = await fetch(url);
      assert.equal(response.status, 200, url);
      return Promise.race([response, delay(2500, false, { ref: false })]);
    };
    const feed = await (await get(repo + '/latest/download/cue-feed.json')).json();
    assert.ok(core.verifyFeed(feed, core.FEED_PUBLIC_KEY));
    assert.equal(feed.version, target);
    assert.ok(core.pickEntry(feed, key), key);
    const tags = execFileSync('git', ['tag', '--list', 'v*', '--sort=-version:refname'], { encoding: 'utf8' }).trim().split(/\s+/);
    const previous = tags.find((tag) => /^v\d+\.\d+\.\d+$/.test(tag) && core.newer(target, tag.slice(1)));
    assert.ok(previous);
    const old = await (await get(repo + '/download/' + previous + '/cue-feed.json')).json();
    assert.ok(core.verifyFeed(old, core.FEED_PUBLIC_KEY));
    assert.equal(old.version, previous.slice(1));
    oldVersion = old.version;
    const entry = core.pickEntry(old, key);
    if (!entry && key.endsWith('-arm64')) {
      console.log(`First public ${key} release; its native upgrade was tested against the packaged predecessor before publication.`);
      return;
    }
    assert.ok(entry, key);
    const bytes = Buffer.from(await (await get(entry.url)).arrayBuffer());
    assert.equal(bytes.length, entry.size);
    assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'), entry.sha256);
    const archive = path.join(dir, platform === 'win32' ? 'old.zip' : 'old.tar.gz');
    fs.writeFileSync(archive, bytes);
    const unpacked = await core.extract(archive, path.join(dir, 'old'), platform);
    fs.mkdirSync(path.dirname(live), { recursive: true });
    fs.renameSync(unpacked, live);
  }
  fs.mkdirSync(profile);
  const marker = 'Upgrade test profile';
  const config = path.join(profile, 'cue.json');
  fs.writeFileSync(config, JSON.stringify({ welcome: 'done', toldNoSandbox: true, folders: [{ id: 'personal', name: marker }], settings: { autoUpdate: false, agentPort: false, preset: null } }));
  const exe = path.join(live, mac ? 'Contents/MacOS/Cue' : core.exeName(platform));
  const args = platform === 'linux' ? ['--no-sandbox'] : [];
  args.push('--remote-debugging-address=127.0.0.1', '--remote-debugging-port=0');
  // Preserve startup diagnostics for both processes if the native relaunch fails.
  const logFile = path.join(dir, 'cue-output.log');
  const output = fs.openSync(logFile, 'w');
  const app = spawn(exe, args, { env, stdio: ['ignore', output, output] });
  fs.closeSync(output);
  const staged = path.join(profile, 'updates', target);
  // Click only the update buttons of the test app's own sidebar in this disposable profile.
  let shell;
  await waitFor(async () => {
    try {
      const port = Number(fs.readFileSync(path.join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0]);
      const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      shell = pages.find((p) => p.url.startsWith('file:') && p.url.endsWith('/ui/index.html'));
      return !!shell;
    } catch { return false; }
  }, 'Cue sidebar');
  await waitFor(() => JSON.parse(fs.readFileSync(config)).lastVersion === oldVersion, 'predecessor booted from the installed location');
  console.log(`Installed and launched predecessor ${oldVersion} on ${key}`);
  const socket = new WebSocket(shell.webSocketDebuggerUrl);
  await new Promise((ok, no) => { socket.onopen = ok; socket.onerror = no; });
  app.unref();
  let seq = 0;
  async function clickUpdate(label) {
    if (socket.readyState !== WebSocket.OPEN) return false;
    const expression = `(() => {
      const bar = document.querySelector('#updatebar');
      if (!bar || bar.hidden) return false;
      const button = [...bar.querySelectorAll('button')].find(b => b.textContent === ${JSON.stringify(label)});
      if (!button) return false;
      button.click(); return true;
    })()`;
    const id = ++seq;
    const response = new Promise((ok) => {
      const reply = (event) => {
        const msg = JSON.parse(event.data);
        if (msg.id !== id) return;
        socket.removeEventListener('message', reply);
        ok(msg.result?.result?.value === true);
      };
      socket.addEventListener('message', reply);
    });
    socket.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression, returnByValue: true, userGesture: true } }));
    return Promise.race([response, delay(2500, false, { ref: false })]);
  }
  await waitFor(() => clickUpdate('Update'), 'previous Cue to offer the target release');
  console.log('Accepted download in the predecessor.');
  await waitFor(() => fs.existsSync(path.join(staged, 'ok.json')), 'download and signature checks');
  const info = JSON.parse(fs.readFileSync(path.join(staged, 'ok.json')));
  assert.equal(info.version, target);
  const hashApp = (root) => crypto.createHash('sha256').update(fs.readFileSync(path.join(root, mac ? 'Contents/Resources' : 'resources', 'app.asar'))).digest('hex');
  const expected = hashApp(path.join(staged, info.dir));
  assert.notEqual(hashApp(live), expected);
  console.log('Package is verified and waiting for explicit confirmation.');
  const installed = () => {
    try { return hashApp(live) === expected; } catch { return false; }
  };
  await waitFor(async () => await clickUpdate('Install and reopen') || installed(), 'confirmation button');
  socket.close();
  try {
    await waitFor(() => {
      const result = core.readResult(path.join(profile, 'updates', 'swap-result.json'));
      if (result?.ok === false) throw new Error('Windows update worker: ' + result.why);
      return installed();
    }, 'verified package to replace old installation', 125000);
    await waitFor(() => app.exitCode !== null || app.signalCode, 'old process to exit');
  } catch (error) {
    console.error('Predecessor PID and exit:', app.pid, app.exitCode, app.signalCode);
    for (const file of ['agent-log.jsonl', 'problems.log', 'updates/swap-launch.log']) {
      const source = path.join(profile, file);
      if (fs.existsSync(source)) console.error(fs.readFileSync(source, 'utf8').split('\n').slice(-12).join('\n'));
    }
    console.error(fs.readFileSync(logFile, 'utf8').split('\n').slice(-25).join('\n'));
    throw error;
  }
  try {
    await waitFor(() => {
      try { return JSON.parse(fs.readFileSync(config)).lastVersion === target; } catch { return false; }
    }, 'new Cue to reopen the same profile', 60000);
  } catch (error) {
    console.error('Installed file verified. Old process exit:', app.exitCode, app.signalCode);
    console.error(fs.readFileSync(logFile, 'utf8').split('\n').slice(-30).join('\n'));
    if (platform === 'linux') {
      console.error(execFileSync('ps', ['-eo', 'pid,comm'], { encoding: 'utf8' }).split('\n').filter((line) => /cue|electron|chrome/i.test(line)).join('\n'));
      const launcher = path.join(require('os').homedir(), '.local', 'bin', 'cue');
      const retry = spawn(launcher, [], { env, stdio: 'ignore' });
      retry.unref();
      await waitFor(() => JSON.parse(fs.readFileSync(config)).lastVersion === target, 'normal desktop launcher', 30000);
      console.error('Confirmed the signed update also opens from the apps menu after the previous process has exited.');
    }
    throw error;
  }
  assert.ok(JSON.parse(fs.readFileSync(config)).folders.some((folder) => folder.name === marker));
  if (mac) {
    execFileSync('codesign', ['--verify', '--deep', '--strict', live]);
    assert.ok(core.supportsMacArchitecture(live, key));
  }
  console.log(`PASS ${key}: ${oldVersion} discovered, verified and installed ${target}; new Cue opened with the original profile.`);
}

main().catch((error) => { console.error(error); process.exit(1); });
