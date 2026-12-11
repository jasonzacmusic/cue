// Run inside a silent, isolated Cue with CUE_TEST=music-workspace.
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const { setTimeout: delay } = require('node:timers/promises');

function pulseTrack() {
  const rate = 24000, samples = rate * 26;
  const data = Buffer.alloc(44 + samples * 2);
  data.write('RIFF', 0); data.writeUInt32LE(data.length - 8, 4);
  data.write('WAVEfmt ', 8); data.writeUInt32LE(16, 16); data.writeUInt16LE(1, 20);
  data.writeUInt16LE(1, 22); data.writeUInt32LE(rate, 24); data.writeUInt32LE(rate * 2, 28);
  data.writeUInt16LE(2, 32); data.writeUInt16LE(16, 34); data.write('data', 36); data.writeUInt32LE(samples * 2, 40);
  for (let i = 0; i < samples; i++) {
    const t = i / rate, within = t % .5;
    const pulse = Math.exp(-within * 55) * (.55 * Math.sin(t * 2 * Math.PI * 100) + .4 * Math.sin(t * 2 * Math.PI * 720));
    data.writeInt16LE(Math.round(pulse * 27000), 44 + i * 2);
  }
  return data;
}
const pulse = pulseTrack();

async function check(label, condition, seconds = 10) {
  const end = Date.now() + seconds * 1000;
  while (Date.now() < end) {
    if (await condition()) { console.log(`[cue-music] PASS ${label}`); return; }
    await delay(75);
  }
  assert.fail(label);
}

module.exports = async (c) => {
  let server;
  const ui = (code) => c.ui().webContents.executeJavaScript(code, true);
  try {
    server = http.createServer((req, res) => {
      if (req.url === '/pulse.wav') {
        const range = req.headers.range?.match(/^bytes=(\d+)-(\d*)$/);
        const start = range ? Number(range[1]) : 0;
        const end = range?.[2] ? Math.min(Number(range[2]), pulse.length - 1) : pulse.length - 1;
        const body = pulse.subarray(start, end + 1);
        res.writeHead(range ? 206 : 200, {
          'Content-Type': 'audio/wav', 'Accept-Ranges': 'bytes', 'Content-Length': body.length,
          ...(range ? { 'Content-Range': `bytes ${start}-${end}/${pulse.length}` } : {}),
        });
        res.end(body);
        return;
      }
      const song = req.url === '/song';
      const title = song ? 'Practice track' : 'Interview podcast';
      res.writeHead(200, { 'content-type': 'text/html' });
      res.end(`<!doctype html><title>${title}</title>
        <meta property="og:title" content="${title}">
        <meta property="og:type" content="${song ? 'music.song' : 'article'}">
        <audio id="audio" controls preload="auto" src="/pulse.wav"></audio>
        <button id="action" onclick="this.textContent='Page controls usable'">Page control</button>`);
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const base = `http://127.0.0.1:${server.address().port}`;
    const song = c.openTab({ url: base + '/song' });
    const songPage = (js) => song.view.webContents.executeJavaScript(js, true);
    await check('sidebar offers play before the track has started', () => ui("!!document.querySelector('button.media[aria-label^=Play]')"));
    c.command('strip');
    await check('music classification shows the practice deck', () => ui("document.querySelector('#music-title').textContent === 'Practice track' && !document.querySelector('.music-group').hidden"));
    await ui("document.querySelector('button.media[aria-label^=Play]').click()");
    await check('play and pause remain available in the sidebar', () => ui("!!document.querySelector('button.media[aria-label^=Pause]')"));
    await check('sync defaults on without automatically enabling the audible click', () => ui("document.querySelector('#metro-follow').getAttribute('aria-pressed') === 'true' && document.querySelector('#metro-play').getAttribute('aria-pressed') === 'false'"));
    await check('the music beat is detected automatically', () => ui("document.querySelector('#metro-follow').textContent.includes('In sync')"), 18);
    const originalBpm = await ui("Number(document.querySelector('#metro-bpm').value)");
    await ui("document.querySelector('[data-m=\"speed+\"]').click(); document.querySelector('[data-m=\"semi+\"]').click()");
    await check('speed and transpose change without losing the beat grid', () => ui("document.querySelector('#m-speed').textContent === '105%' && document.querySelector('#m-semi').textContent.includes('+1') && document.querySelector('#metro-follow').textContent.includes('In sync')"));

    const changedBpm = await ui("Number(document.querySelector('#metro-bpm').value)");
    assert.ok(Math.abs(changedBpm - originalBpm * 1.05) <= 2, `Tempo changed from ${originalBpm} to ${changedBpm}`);
    await songPage("document.querySelector('audio').currentTime = 5;");
    await delay(250);
    await ui("document.querySelector('[data-m=\"a\"]').click()");
    await songPage("document.querySelector('audio').currentTime = 8;");
    await delay(250);
    await ui("document.querySelector('[data-m=\"b\"]').click()");
    await check('set A and B highlights the active loop', () => ui("!document.querySelector('.loop-region').hidden && document.querySelector('.loop-region').classList.contains('enabled')"));
    await check('sidebar names the tab’s loop, speed and transpose', () => ui("Array.from(document.querySelectorAll('.tab-processing')).some(b => /Loop/.test(b.textContent) && /105%/.test(b.textContent) && b.textContent.includes('+1 st'))"));
    c.command('strip');
    await check('tab badge persists while music controls are closed', () => ui("document.querySelector('#strip').hidden && !!document.querySelector('.tab-processing')"));
    await ui("document.querySelector('.tab-processing').click()");
    await check('selecting the badge reopens the right tab’s music controls', () => ui("!document.querySelector('#strip').hidden && document.querySelector('#music-title').textContent === 'Practice track'"));
    if (process.env.CUE_MUSIC_SHOT) {
      const box = await ui("(() => { const r = document.querySelector('#strip').getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), width: Math.min(1440, Math.round(r.width)), height: Math.round(r.height) }; })()");
      const shot = await c.ui().webContents.capturePage(box);
      fs.writeFileSync(process.env.CUE_MUSIC_SHOT, shot.toPNG());
    }
    await check('the playhead actually jumps back into the loop', async () => (await songPage("document.querySelector('audio').currentTime")) < 7.7);
    await ui("document.querySelector('[data-m=\"clear\"]').click()");
    await check('clear removes both markers and acknowledges the action', () => ui("document.querySelector('.point-a').hidden && document.querySelector('.point-b').hidden && document.querySelector('#practice-feedback').textContent === 'Loop cleared'"));
    await ui("document.querySelector('[data-m=\"reset\"]').click()");
    await check('reset restores speed and pitch', () => ui("document.querySelector('#m-speed').textContent === '100%' && document.querySelector('#m-semi').textContent === 'Original'"));
    await check('sidebar stops showing cleared processing', () => ui("Array.from(document.querySelectorAll('.tab-processing')).every(b => !['Loop','105%','+1 st'].some(effect => b.textContent.includes(effect)))"));

    await ui("document.querySelector('[data-t=\"mark\"]').click()");
    await check('Mark time creates a saved entry', () => c.store.data.mediaMarks?.some(m => m.key.endsWith('/song')));
    const mark = c.store.data.mediaMarks.find(m => m.key.endsWith('/song'));
    await songPage("document.querySelector('audio').currentTime = 15; document.querySelector('audio').pause()");
    await ui("document.querySelector('#music-marks-toggle').click(); document.querySelector('#music-marks button').click()");
    await check('saved marker seeks back to its position', async () => Math.abs(await songPage("document.querySelector('audio').currentTime") - mark.time) < .2);

    const podcast = c.openTab({ url: base + '/podcast' });
    await check('spoken audio has transport but no practice or beat controls', () => ui("document.querySelector('#media-note').textContent === 'Spoken audio' && document.querySelector('.metro-controls').hidden && !document.querySelector('#music-transport').disabled"));
    c.activate(song.id);
    await songPage('document.documentElement.requestFullscreen()');
    await check('page goes fullscreen', () => song.fullscreen === true);
    c.command('exit-page-fullscreen');
    await check('Exit Video Full Screen restores browser and document', async () => !song.fullscreen && !c.win().isFullScreen() && await songPage('!document.fullscreenElement'));
    await songPage("document.querySelector('#action').click()");
    assert.equal(await songPage("document.querySelector('#action').textContent"), 'Page controls usable');

    if (process.env.CUE_MUSIC_PUBLIC === '1') {
      const publicPages = [
        ['YouTube', 'https://www.youtube.com/watch?v=LrUvu1mlWco', '.ytp-large-play-button, .ytp-play-button'],
        ['SoundCloud', 'https://soundcloud.com/monstercat/pegboard-nerds-tristam-razor-2', '.soundTitle__playButton button, .soundTitle__playButton, .sc-button-play'],
        ['Spotify', 'https://open.spotify.com/track/4u7EnebtmKWzUH433cf5Qv', '[data-testid="play-button"]'],
      ];
      for (const [name, url, selector] of publicPages) {
        const sample = c.openTab({ url });
        const page = sample.view.webContents;
        const tryPlay = async () => {
          const clicked = await page.executeJavaScript(`(() => {
            const choice = document.querySelector(${JSON.stringify(selector)});
            if (!choice) return false;
            choice.click(); return true;
          })()`, true);
          if (clicked) await check(name + ' reports public music playback', () => sample.musicState?.kind === 'music' && sample.musicState?.playing, 10);
          else console.log('[cue-music] PUBLIC ' + name + ' did not expose a signed-out play button');
        };
        try { await Promise.race([delay(18000).then(() => { throw Error('public player timed out'); }), delay(4500).then(tryPlay)]); }
        catch (error) {
          const { available, kind, playing } = sample.musicState || {};
          console.log('[cue-music] PUBLIC ' + name + ' playback not verified:', { available, kind, playing, error: error.message });
        }
        c.closeTab(sample.id);
      }
    }

    const platformPages = new Map([
      ['https://www.youtube.com/watch?v=0123456789A', ['Music recording', 'music', `<script>window.ytInitialPlayerResponse = {videoDetails:{videoId:'0123456789A'},microformat:{playerMicroformatRenderer:{category:'Music'}}};</script>`]],
      ['https://www.youtube.com/watch?v=0123456789B', ['A science podcast', 'spoken', `<script>window.ytInitialPlayerResponse = {videoDetails:{videoId:'0123456789B'},microformat:{playerMicroformatRenderer:{category:'Education'}}};</script>`]],
      ['https://open.spotify.com/track/demo', ['Recorded song', 'music', '<a data-testid="context-item-link" href="/track/demo">Song</a>']],
      ['https://open.spotify.com/episode/demo', ['Discussion', 'spoken', '<a data-testid="context-item-link" href="/episode/demo">Episode</a>']],
      ['https://soundcloud.com/musician/demo', ['Track on SoundCloud', 'music', '<a class="playbackSoundBadge__titleLink" href="/musician/demo">Song</a><span class="soundTitle__tagContent">Jazz</span>']],
      ['https://soundcloud.com/show/demo', ['Talk show on SoundCloud', 'spoken', '<a class="playbackSoundBadge__titleLink" href="/show/demo">Episode</a><span class="soundTitle__tagContent">Podcast</span>']],
    ]);
    c.sessionFor(c.openFolder()).protocol.handle('https', (req) => {
      const url = new URL(req.url);
      if (url.pathname === '/pulse.wav') return new Response(pulse, { headers: { 'content-type': 'audio/wav' } });
      const fixture = platformPages.get(req.url);
      if (!fixture) return new Response('', { status: 404 });
      const [title,, extra, noAudio] = fixture;
      return new Response(`<!doctype html><title>${title}</title>${extra}${noAudio ? '' : '<audio src="/pulse.wav" controls></audio>'}`, { headers: { 'content-type': 'text/html' } });
    });
    for (const [url, [title, kind]] of platformPages) {
      const sample = c.openTab({ url });
      await check(`${title} is classified as ${kind}`, () => sample.musicState?.kind === kind && sample.musicState?.available);
      c.closeTab(sample.id);
    }
    const fallbackUrl = 'https://soundcloud.com/musician/control-only';
    const setup = '<a class="playbackSoundBadge__titleLink" href="/musician/control-only">Song</a><span class="soundTitle__tagContent">Jazz</span>';
    const fallback = `<button class="playControls__play" aria-label="Play" onclick="this.setAttribute('aria-label',this.getAttribute('aria-label')==='Play'?'Pause':'Play')">Toggle</button>`;
    platformPages.set(fallbackUrl, ['Provider transport', 'music', setup + fallback, true]);
    const provider = c.openTab({ url: fallbackUrl });
    await check('sidebar can control a provider without a visible HTML player', () => provider.musicState?.available);
    c.command('media', { id: provider.id, cmd: 'toggle' });
    await check('the provider button reports actual playback', () => provider.musicState?.playing);
    c.app.exit(0);
  } catch (error) {
    console.error('[cue-music] FAIL', error);
    c.app.exit(1);
  } finally { server?.close(); }
};
