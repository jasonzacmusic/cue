// Cue Quest cinema. Rendering, source selection and optics state live in this tab.

(() => {
  if (window.top !== window || window.__cueVrScreen) return;
  window.__cueVrScreen = true;

  const SHAPES = [
    { id: 'flat', label: 'Flat' },
    { id: 'flat-sbs', label: '3D SBS' },
    { id: 'flat-tb', label: '3D TB' },
    { id: '180', label: '180°' },
    { id: '180-sbs', label: '180° 3D' },
    { id: '360', label: '360°' },
    { id: '360-tb', label: '360° 3D' },
    { id: 'fisheye', label: 'Fisheye 180°' },
    { id: 'fisheye-sbs', label: 'Fisheye 180° 3D' },
    { id: 'eac-360', label: 'EAC 360°' },
  ];

  const KEY_MODES = [
    { id: 0, label: 'Off' },
    { id: 1, label: 'Green MR' },
    { id: 2, label: 'Blue MR' },
    { id: 3, label: 'Black Luma' },
    { id: 4, label: 'Alpha-Packed' },
  ];

  const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2];

  const stereoLayout = (item) => {
    const mode = String(item.stereoMode || '').trim().toLowerCase();
    if (/^(tb|ou|top-bottom)$/.test(mode)) return 'tb';
    if (/^(sbs|lr|rl|cuv)$/.test(mode)) return 'sbs';
    return item.is3d === true || item.is3d === 1 ? 'sbs' : '';
  };

  function parseDeoMeta(item) {
    if (!item || typeof item !== 'object') return null;
    const screen = String(item.screenType || '').trim().toLowerCase();
    const stereo = stereoLayout(item);
    if (screen === 'eac') return 'eac-360';
    if (/fisheye|mkx|vrca|rf52/.test(screen)) return stereo ? 'fisheye-sbs' : 'fisheye';
    if (screen === 'dome' || screen === '180') return stereo ? '180-sbs' : '180';
    if (screen === 'sphere' || screen === '360') return stereo ? '360-tb' : '360';
    if (screen === 'flat') return stereo ? 'flat-' + stereo : 'flat';
    return null;
  }

  function webUrl(path, base = location.href) {
    if (typeof path !== 'string' || !path.trim()) return null;
    try {
      const url = new URL(path.replace(/^deovr:\/\//i, ''), base);
      return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password ? url.href : null;
    } catch { return null; }
  }

  function advertisedFeed() {
    const link = document.querySelector('link[rel~="deovr"], link[href*="deovr.json"], a[href^="deovr://"]');
    return (link && webUrl(link.getAttribute('href'))) ||
      (/\.json$/i.test(location.pathname) ? location.href : null);
  }

  function inlineFeed() {
    for (const script of document.querySelectorAll('script[type="application/json"], script[type="application/ld+json"]')) {
      const json = script.textContent;
      if (!json || json.length > 200000 || !/screenType|stereoMode|"scenes"/.test(json)) continue;
      try {
        const item = JSON.parse(json);
        if (item?.scenes || parseDeoMeta(item)) return item;
      } catch { /* Unrelated page metadata. */ }
    }
    return null;
  }

  function sceneList(feed) {
    if (Array.isArray(feed?.scenes)) return feed.scenes.slice(0, 100).filter(Boolean);
    return [{ name: 'Videos', list: Array.isArray(feed) ? feed : [feed] }];
  }

  function videoSources(item, base) {
    const sources = [];
    const add = (path, label, codec = '') => {
      const url = webUrl(path, base);
      if (url && !sources.some((source) => source.url === url)) sources.push({ url, label, codec });
    };
    add(item.path || item.url, 'Original');
    for (const group of Array.isArray(item.encodings) ? item.encodings : []) {
      for (const source of Array.isArray(group?.videoSources) ? group.videoSources : []) {
        add(source?.url, [group.name, source?.resolution && source.resolution + 'p'].filter(Boolean).join(' '), group.name);
      }
    }
    return sources.slice(0, 60);
  }

  function timeMarkers(item) {
    return [item.timeStamps, item.timestamps, item.chapters, item.markers]
      .flatMap((list) => Array.isArray(list) ? list.slice(0, 300) : [])
      .filter(Boolean)
      .map((entry) => ({ seconds: Number(entry.ts ?? entry.startTime ?? entry.time ?? entry.start ?? NaN), name: entry.name || entry.title }))
      .filter(({ seconds }) => Number.isFinite(seconds) && seconds >= 0)
      .sort((a, b) => a.seconds - b.seconds);
  }

  function videoHints(video) {
    // Keep query strings (tokens, counters and tracking parameters) out of projection hints.
    const source = String(video?.currentSrc || video?.src || '').split(/[?#]/)[0];
    return [video?.getAttribute?.('data-projection'), video?.getAttribute?.('data-stereo-mode'),
      video?.title, source, document.title, location.pathname].join(' ').toLowerCase()
      .replace(/(%20|[_+])/g, ' ').replace(/(180|360)(sbs|tb|lr|ou|3d)/g, '$1 $2');
  }

  function guessPacking(video) {
    const hint = inlineFeed();
    if (parseDeoMeta(hint) && !Array.isArray(hint?.scenes)) return stereoLayout(hint) || null;
    const words = videoHints(video);
    if (/\b(mono|2d)\b/.test(words)) return 'mono';
    if (/\b(tb|ou|over[- ]?under|top[- ]?bottom)\b/.test(words)) return 'tb';
    if (/\b(sbs|lr|rl|left[- ]?right|side[- ]?by[- ]?side)\b/.test(words)) return 'sbs';
    return null;
  }

  // Guess projection from deovr.json hint, video dimensions, and page title/URL.
  function guessShape(video) {
    const hint = inlineFeed();
    const shape = parseDeoMeta(hint);
    if (shape && !Array.isArray(hint?.scenes)) return shape;
    const w = (video && video.videoWidth) || 0;
    const h = (video && video.videoHeight) || 1;
    const ratio = w / h;
    const words = videoHints(video);
    const saysFisheye = /\b(fisheye|mkx200|vrca220|rf5\.2|190 ?deg|200 ?deg)\b/.test(words);
    const says180 = /\b(vr ?180|180 ?(\u00b0|deg|degree|vr)?)\b/.test(words);
    const says360 = /\b(vr ?360|360 ?(\u00b0|deg|degree|vr|video)?)\b/.test(words);
    const saysTb = /\b(tb|ou|over[- ]?under|top[- ]?bottom)\b/.test(words);
    const saysSbs = guessPacking(video) === 'sbs' || /\b(sbs|side[- ]?by[- ]?side|3d)\b/.test(words);
    const saysVr = says180 || says360 || saysFisheye || /\b(vr|virtual reality|immersive)\b/.test(words);
    if (guessPacking(video) === 'mono') return saysFisheye ? 'fisheye' : says180 ? '180' : says360 ? '360' : 'flat';
    if (saysFisheye) return Math.abs(ratio - 2) < 0.25 || saysSbs ? 'fisheye-sbs' : 'fisheye';
    if (says180 && (saysTb || saysSbs || Math.abs(ratio - 2) < 0.12)) return '180-sbs';
    if (says180) return '180';
    if (says360 && (saysSbs || saysTb || Math.abs(ratio - 1) < 0.08)) return '360-tb';
    if (saysSbs && !says360 && (ratio > 3.2 || guessPacking(video) === 'sbs')) return 'flat-sbs';
    if (saysTb && !says360) return 'flat-tb';
    return saysVr && says360 ? '360' : 'flat';
  }

  // ------------------------------------------------------------------ floating chooser

  const CSS = `
  .cue-vr-pill{position:fixed;z-index:2147483646;display:flex;gap:6px;padding:6px;border-radius:999px;
    background:rgba(10,14,22,.86);backdrop-filter:blur(8px);font:600 15px/1 system-ui,sans-serif;
    box-shadow:0 4px 18px rgba(0,0,0,.45);transition:opacity .2s}
  .cue-vr-pill button,.cue-vr-bar button,.cue-vr-drawer button{all:unset;cursor:pointer;color:#e8eefc;padding:12px 15px;min-height:20px;text-align:center;
    border-radius:999px;background:rgba(255,255,255,.09);font:600 14px/1 system-ui,sans-serif;white-space:nowrap}
  .cue-vr-pill button:hover,.cue-vr-bar button:hover,.cue-vr-drawer button:hover{background:rgba(255,255,255,.22)}
  .cue-vr-pill button[data-on],.cue-vr-bar button[data-on],.cue-vr-drawer button[data-on]{background:#2f7cf6;color:#fff}
  .cue-vr-bar button[data-accent]{background:#e53935;color:#fff}
  .cue-vr-stage{position:fixed;inset:0;z-index:2147483647;background:#000;display:flex;flex-direction:column}
  .cue-vr-stage[data-mr="1"]{background:transparent}
  .cue-vr-stage canvas{flex:1;width:100%;min-height:0;touch-action:none;cursor:grab}
  .cue-vr-stage canvas[data-picking]{cursor:crosshair}
  .cue-vr-stage canvas:active{cursor:grabbing}
  .cue-vr-bar{max-height:38vh;overflow:auto;display:flex;flex-wrap:wrap;gap:6px;align-items:center;justify-content:center;padding:8px 10px;
    background:rgba(10,14,22,.94);border-top:1px solid rgba(255,255,255,.08)}
  .cue-vr-drawer{display:none;flex-wrap:wrap;gap:10px 14px;align-items:center;justify-content:center;padding:10px 14px;
    background:rgba(14,19,30,.96);border-top:1px solid rgba(255,255,255,.1);color:#dce4f7;font:500 13px/1.2 system-ui,sans-serif}
  .cue-vr-drawer[data-open="1"]{display:flex}
  .cue-vr-playlist{max-height:42vh;overflow:auto;justify-content:flex-start}
  .cue-vr-playlist input,.cue-vr-playlist select{color:#e8eefc;background:#212a40;border:1px solid #546486;
    padding:8px;border-radius:8px;font:inherit;max-width:100%}
  .cue-vr-playlist input[type="url"]{flex:1;min-width:180px}
  .cue-vr-list{display:flex;flex-wrap:wrap;align-items:center;gap:6px;width:100%}
  .cue-vr-list h3,.cue-vr-list p{margin:0;width:100%;font:inherit}
  .cue-vr-ctrl{display:flex;align-items:center;gap:6px}
  .cue-vr-ctrl input[type="range"]{width:104px;accent-color:#2f7cf6;cursor:pointer}
  .cue-vr-bar .sep{width:1px;height:24px;background:rgba(255,255,255,.2);margin:0 4px}
  .cue-vr-note{position:absolute;left:50%;top:40%;transform:translate(-50%,-50%);max-width:72%;
    color:#e8eefc;font:500 18px/1.4 system-ui,sans-serif;text-align:center;background:rgba(0,0,0,.78);
    padding:18px 22px;border-radius:14px;display:none}
  `;
  function addStyle(root) {
    const style = document.createElement('style');
    style.textContent = CSS;
    root.appendChild(style);
  }

  function button(label, onClick) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.addEventListener('click', (event) => { event.preventDefault(); event.stopPropagation(); onClick(event); });
    return b;
  }

  function slider(label, min, max, step, value, onChange) {
    const wrap = document.createElement('label');
    wrap.className = 'cue-vr-ctrl';
    const span = document.createElement('span');
    const out = document.createElement('span');
    out.style.minWidth = '38px';
    out.style.color = '#93b4ff';
    const fmt = (v) => (step >= 1 ? String(Math.round(v)) : Number(v).toFixed(2));
    span.textContent = label;
    out.textContent = fmt(value);
    const input = document.createElement('input');
    input.type = 'range';
    input.min = String(min);
    input.max = String(max);
    input.step = String(step);
    input.value = String(value);
    input.addEventListener('input', () => {
      const v = parseFloat(input.value);
      out.textContent = fmt(v);
      onChange(v);
    });
    wrap.append(span, input, out);
    wrap.__set = (v) => { input.value = String(v); out.textContent = fmt(v); };
    return wrap;
  }

  // The site keeps its own video, captions, controls, login and immersive button.
  // No document, cookie, title or URL leaves the tab to enable this mode.
  const encrypted = new WeakSet();
  const protectedVideo = video => video && (video.mediaKeys || encrypted.has(video));
  document.addEventListener('encrypted', event => {
    if (event.target instanceof HTMLVideoElement) encrypted.add(event.target);
  }, true);
  let siteMode = null;

  function visiblePlayer(preferred) {
    if (preferred?.isConnected && visibleArea(preferred)) return preferred;
    let best = null, size = 0;
    for (const el of document.querySelectorAll('video,iframe,canvas')) {
      const score = visibleArea(el) * (el.tagName === 'VIDEO' ? (el.paused ? 2 : 4) : 1);
      if (score > size) { size = score; best = el; }
    }
    return best;
  }

  function visibleArea(el) {
    const r = el.getBoundingClientRect();
    const width = Math.min(innerWidth, r.right) - Math.max(0, r.left);
    const height = Math.min(innerHeight, r.bottom) - Math.max(0, r.top);
    return width >= 240 && height >= 135 ? width * height : 0;
  }

  function openSite(preferred, message = '') {
    if (stage || siteMode) return;
    clearTimeout(hideTimer);
    if (pill) { pill.style.opacity = '0'; pill.style.pointerEvents = 'none'; }
    const host = document.createElement('div');
    const root = host.attachShadow({mode:'closed'});
    const style = document.createElement('style');
    style.textContent = `
      :host{all:initial}
      .back{position:fixed;pointer-events:none;z-index:2147483645;transition:box-shadow .18s}
      section{position:fixed;top:12px;right:12px;z-index:2147483646;width:min(412px,94vw);
        box-sizing:border-box;padding:16px;background:#101822f7;border:1px solid #465465;
        box-shadow:0 8px 28px #0006;border-radius:20px;color:#f1f6ff;font:15px/1.45 system-ui,sans-serif}
      header,nav{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
      b{font-size:17px;margin-right:auto}
      output{display:block;margin:12px 0 4px;color:#8eead7;font-weight:650}
      p{margin:0 0 14px;color:#c4d1e2;line-height:1.4}
      button{all:unset;padding:10px 14px;cursor:pointer;background:#283849;
        color:#eef6ff;border-radius:14px;font-weight:600}
      button:hover,button:focus-visible{background:#38516c;outline:2px solid #a9e6fa}
      button[aria-pressed=true]{background:#85e3d0;color:#11272b}
      section.small{width:auto;padding:3px;opacity:.72}
      .small :is(b,nav,output,p,.done){display:none}
      section.small:hover{opacity:1}`;
    const make = name => document.createElement(name);
    const back = make('div'), panel = make('section'), head = make('header'), title = make('b');
    const info = make('output'), hint = make('p'), nav = make('nav');
    title.textContent = 'Cue  /  Enhanced';
    back.className = 'back';
    panel.setAttribute('aria-label','Enhanced viewing');
    root.append(style,back,panel);
    document.documentElement.appendChild(host);
    let target = null, oldFilter = null, applied = '', mood = 0, color = 0;
    let waiting = 0, entered = false, timer, stopped = false;
    const moods = ['Site','Midnight','Amber','Black'];
    const shades = ['transparent','#0b1938de','#321c13da','#000f'];
    const profiles = ['Original','Cinema','Sport'];
    const filters = ['', 'contrast(1.06) saturate(1.07)', 'contrast(1.09) saturate(1.12) brightness(1.04)'];
    const action = (label, fn) => button(label, event => { if (event.isTrusted && !stopped) fn(event); });
    const fold = action('Hide', () => {
      fold.textContent = panel.classList.toggle('small') ? 'Enhanced' : 'Hide';
    });
    const done = action('Done', leave);
    done.className = 'done';
    const light = action('Room · Site', () => {
      mood = (mood + 1) % moods.length;
      light.textContent = 'Room · ' + moods[mood];
      light.setAttribute('aria-pressed', String(!!mood));
      refresh();
    });
    const picture = action('Picture · Original', () => {
      undo();
      color = (color + 1) % profiles.length;
      picture.textContent = 'Picture · ' + profiles[color];
      picture.setAttribute('aria-pressed', String(!!color));
      refresh();
    });
    const full = action('Full site', async () => {
      try {
        if (entered && document.fullscreenElement === document.documentElement) return await document.exitFullscreen();
        if (!document.fullscreenElement) {
          await document.documentElement.requestFullscreen();
          entered = true;
          if (stopped && document.fullscreenElement === document.documentElement) await document.exitFullscreen();
        }
        syncFull();
      } catch { hint.textContent = 'Use the full-screen control on the site.'; }
    });
    function syncFull() {
      if (document.fullscreenElement !== document.documentElement) entered = false;
      full.textContent = entered ? 'Window' : 'Full site';
    }
    function undo() {
      if (target && oldFilter && target.style.getPropertyValue('filter') === applied) {
        if (oldFilter[0]) target.style.setProperty('filter', ...oldFilter);
        else target.style.removeProperty('filter');
      }
      applied = '';
      oldFilter = null;
    }
    function refresh() {
      if (!host.isConnected) return leave();
      if (document.hidden) return;
      const el = visiblePlayer(preferred);
      if (target !== el) { undo(); target = el; waiting = 0; }
      const movie = el instanceof HTMLVideoElement ? el : null;
      const locked = !!protectedVideo(movie);
      const rect = el?.getBoundingClientRect();
      back.style.display = rect && mood ? 'block' : 'none';
      if (rect && mood) Object.assign(back.style, {
        left:rect.left+'px',top:rect.top+'px',width:rect.width+'px',height:rect.height+'px',
        boxShadow:'0 0 0 200vmax '+shades[mood]
      });
      picture.hidden = !movie || locked;
      picture.style.display = picture.hidden ? 'none' : '';
      light.style.display = el ? '' : 'none';
      if (locked) undo();
      if (color && movie && !locked && !oldFilter) {
        oldFilter = [el.style.getPropertyValue('filter'),el.style.getPropertyPriority('filter')];
        const current = getComputedStyle(el).filter;
        el.style.setProperty('filter', (current === 'none' ? '' : current + ' ') + filters[color], 'important');
        applied = el.style.getPropertyValue('filter');
      }
      const stuck = movie && !movie.paused && !movie.ended && movie.readyState < 3;
      if (!stuck) waiting = 0;
      else if (!waiting) waiting = performance.now();
      const state = !navigator.onLine ? 'Offline' : !movie ? (el ? 'Embedded player' : 'Full page') :
        movie.error ? 'Playback error' : movie.ended ? 'Finished' : movie.paused ? 'Paused' :
        stuck ? 'Buffering' : 'Playing';
      const frames = movie?.getVideoPlaybackQuality?.();
      info.textContent = [state,locked && 'Protected',movie?.videoWidth && movie.videoWidth+' × '+movie.videoHeight,
        frames?.totalVideoFrames > 60 && Math.round(frames.droppedVideoFrames * 1000 / frames.totalVideoFrames)/10+'% dropped']
        .filter(Boolean).join('  ·  ');
      hint.textContent = !navigator.onLine ? 'Reconnect to resume streaming. Your page stays open.' :
        movie?.error || (waiting && performance.now()-waiting > 4500) ?
          'Use Auto or a lower quality in the site player. Check the site for a sign-in or playback message.' :
        locked ? 'Protected playback stays on this site. Use its quality, subtitles and full-screen controls.' :
        message || 'The site keeps its player and sign-in. Use its VR button for the site environment or Full site for Cue’s room.';
    }
    function keys(event) { if (event.isTrusted && event.key === 'Escape') leave(); }
    function leave() {
      if (stopped) return;
      stopped = true;
      clearInterval(timer);
      removeEventListener('pagehide', leave);
      document.removeEventListener('keydown', keys, true);
      document.removeEventListener('fullscreenchange', syncFull);
      if (entered && document.fullscreenElement === document.documentElement) document.exitFullscreen().catch(() => {});
      undo(); host.remove(); siteMode = null;
    }
    head.append(title,fold,done);
    nav.append(full,light,picture);
    panel.append(head,info,hint,nav);
    siteMode = {leave};
    document.addEventListener('keydown',keys,true);
    document.addEventListener('fullscreenchange',syncFull);
    addEventListener('pagehide',leave,{once:true});
    timer = setInterval(refresh, 450);
    refresh();
  }

  // Reduce GPU memory and fill rate for oversized readable videos. This changes
  // render size only. HLS/DASH bitrate selection happens in the native player.
  function renderSize(width, height, maxTexture, economy) {
    const pixels = economy ? 1920 * 1080 : 4096 * 2160;
    const scale = Math.min(1, maxTexture / width, maxTexture / height, Math.sqrt(pixels / (width * height)));
    return [Math.max(1, Math.floor(width * scale)), Math.max(1, Math.floor(height * scale))];
  }

  let pill = null;
  let pillFor = null;
  let hideTimer = 0;

  function bigVideos() {
    return [...document.querySelectorAll('video')].filter((video) => {
      const box = video.getBoundingClientRect();
      return box.width >= 240 && box.height >= 135 && video.readyState >= 1;
    });
  }

  function placePill(video) {
    if (siteMode || stage) return;
    if (!pill) {
      const host = document.createElement('div');
      const shadow = host.attachShadow({ mode: 'closed' });
      addStyle(shadow);
      pill = document.createElement('div');
      pill.className = 'cue-vr-pill';
      pill.append(
        button('Enhanced', event => { if (event.isTrusted) openSite(pillFor); }),
        button('▣ Cinema', () => openScreen(pillFor)),
        button('◎ Watch VR', (event) => {
          if (!event.isTrusted) return;
          if (!pillFor) return openSite(null);
          if (protectedVideo(pillFor)) return openSite(pillFor);
          openScreen(pillFor, false, event);
        }),
        button('Playlist', () => openScreen(pillFor, true)),
      );
      pill.addEventListener('pointerenter', () => clearTimeout(hideTimer));
      shadow.appendChild(pill);
      document.documentElement.appendChild(host);
    }
    pillFor = video;
    const box = video?.getBoundingClientRect() || { left: 8, top: 8 };
    pill.style.maxWidth = 'calc(100vw - 32px)';
    pill.style.flexWrap = 'wrap';
    pill.style.left = `${Math.max(8, Math.min(innerWidth - pill.offsetWidth - 12, box.left + 12))}px`;
    pill.style.top = `${Math.max(8, Math.min(innerHeight - pill.offsetHeight - 8, box.top + 12))}px`;
    pill.style.opacity = '1';
    pill.style.pointerEvents = 'auto';
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => {
      if (pill) { pill.style.opacity = '0'; pill.style.pointerEvents = 'none'; }
    }, video ? 3500 : 12000);
  }

  document.addEventListener('pointermove', (event) => {
    if (stage || siteMode || !event.isTrusted || document.hidden) return;
    const hit = bigVideos().find((video) => {
      const box = video.getBoundingClientRect();
      return event.clientX >= box.left && event.clientX <= box.right && event.clientY >= box.top && event.clientY <= box.bottom;
    });
    if (hit) placePill(hit);
  }, { passive: true, capture: true });
  document.addEventListener('play', (event) => {
    if (!stage && event.target instanceof HTMLVideoElement && bigVideos().includes(event.target)) placePill(event.target);
  }, true);

  if (advertisedFeed() || inlineFeed() || /\.m3u8$/i.test(location.pathname)) placePill(null);
  document.addEventListener('pointermove', (event) => {
    if (!stage && !siteMode && event.isTrusted && event.clientX < 75 && event.clientY < 45) {
      const player = visiblePlayer();
      placePill(player instanceof HTMLVideoElement ? player : null);
    }
  }, { passive: true });

  function openVr(video) {
    const target = video;
    const ask = target.requestFullscreen || target.mozRequestFullScreen;
    if (ask && !document.fullscreenElement) {
      try { Promise.resolve(ask.call(target)).catch(() => {}); } catch {}
    }
  }

  // ------------------------------------------------------------------ GPU VR Cinema & MR Shader

  let stage = null;

  const VERTEX = `
    attribute vec2 p; varying vec2 uv;
    void main(){ uv = p * 0.5 + 0.5; gl_Position = vec4(p, 0.0, 1.0); }`;

  // Clean-room multi-projection + optical comfort + MR chroma-key / alpha-packed shader.
  // Shapes: 0 flat, 1 flat-sbs, 2 flat-tb, 3 180, 4 180-sbs, 5 360, 6 360-tb,
  //         7 fisheye-180, 8 fisheye-180-sbs, 9 eac-360
  const FRAGMENT = `
    precision highp float;
    varying vec2 uv;
    #ifdef CUE_NATIVE
    uniform samplerExternalOES tex;
    uniform mat4 textureTransform;
    #else
    uniform sampler2D tex;
    #endif
    uniform float yaw, pitch, fov, aspect, videoAspect;
    uniform int shape;
    uniform float zoom;
    uniform vec2 pan;
    uniform float lensScale, barrel, eye, stereoShift;
    uniform int packing;       // 0 mono, 1 side-by-side, 2 top-bottom
    uniform int outputMode;    // 0 cinema, 1 eyedropper, 2 disparity measurement
    uniform vec2 pickUv, pixelSize;
    uniform bool immersive;
    uniform mat3 camera;
    uniform vec4 frustum;
    uniform vec3 eyePosition;
    uniform vec3 keyColor;
    uniform float brightness, contrast, saturation;
    uniform int keyMode;
    uniform float keySim, keySmooth, keyDespill;
    const float PI = 3.14159265;

    vec4 pixel(vec2 q) {
      #ifdef CUE_NATIVE
      q = (textureTransform * vec4(q.x, 1.0 - q.y, 0.0, 1.0)).xy;
      #endif
      return texture2D(tex, q);
    }

    vec4 gradeAndKey(vec4 c, vec2 rawUv) {
      if (outputMode == 1) return vec4(c.rgb, 1.0);
      vec3 col = c.rgb;
      col = (col - 0.5) * contrast + 0.5;
      col *= brightness;
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(luma), col, saturation);
      col = clamp(col, 0.0, 1.0);
      float a = 1.0;
      if (keyMode == 1) {
        // Green screen MR chroma key + green despill
        float gExcess = col.g - max(col.r, col.b);
        a = 1.0 - smoothstep(keySim, keySim + max(0.02, keySmooth), gExcess);
        float spill = max(0.0, col.g - 0.5 * (col.r + col.b));
        col.g -= spill * keyDespill;
      } else if (keyMode == 2) {
        // Blue screen MR chroma key + blue despill
        float bExcess = col.b - max(col.r, col.g);
        a = 1.0 - smoothstep(keySim, keySim + max(0.02, keySmooth), bExcess);
        float spill = max(0.0, col.b - 0.5 * (col.r + col.g));
        col.b -= spill * keyDespill;
      } else if (keyMode == 3) {
        // Black luma key (hologram / dark backdrop into Quest passthrough)
        a = smoothstep(keySim, keySim + max(0.02, keySmooth), luma);
      } else if (keyMode == 5) {
        float distanceToKey = length(c.rgb - keyColor) / sqrt(3.0);
        a = smoothstep(keySim, keySim + max(0.02, keySmooth), distanceToKey);
        float gray = dot(col, vec3(0.2126, 0.7152, 0.0722));
        col = mix(col, vec3(gray), (1.0 - a) * keyDespill);
      } else if (keyMode == 4) {
        // Alpha-packed video (left half RGB, right half grayscale alpha matte)
        vec2 alphaUv = vec2(rawUv.x * 0.5 + 0.5, rawUv.y);
        vec3 m = pixel(alphaUv).rgb;
        a = dot(m, vec3(0.299, 0.587, 0.114));
      }
      return vec4(col * a, a);
    }

    vec2 sampleEac(vec3 dir) {
      // YouTube Equiangular Cubemap (3x2 layout: L, F, R on top; D, B, U rotated on bottom)
      vec3 ad = abs(dir);
      float face;
      vec2 sc;
      if (ad.x >= ad.y && ad.x >= ad.z) {
        if (dir.x < 0.0) { face = 0.0; sc = vec2(-dir.z, -dir.y) / ad.x; }
        else { face = 2.0; sc = vec2(dir.z, -dir.y) / ad.x; }
      } else if (ad.z >= ad.x && ad.z >= ad.y) {
        if (dir.z < 0.0) { face = 1.0; sc = vec2(dir.x, -dir.y) / ad.z; }
        else { face = 4.0; sc = vec2(-dir.y, -dir.x) / ad.z; }
      } else {
        if (dir.y < 0.0) { face = 3.0; sc = vec2(-dir.z, dir.x) / ad.y; }
        else { face = 5.0; sc = vec2(dir.z, dir.x) / ad.y; }
      }
      vec2 eac = atan(sc) * (2.0 / PI) + 0.5;
      float col = mod(face, 3.0);
      float row = floor(face / 3.0);
      return vec2((col + clamp(eac.x, 0.002, 0.998)) / 3.0, (row + clamp(eac.y, 0.002, 0.998)) / 2.0);
    }

    vec3 aim(vec3 d) {
      float cp = cos(pitch), sp = sin(pitch);
      d = vec3(d.x, d.y * cp - d.z * sp, d.y * sp + d.z * cp);
      float cy = cos(yaw), sy = sin(yaw);
      return vec3(d.x * cy + d.z * sy, d.y, -d.x * sy + d.z * cy);
    }

    vec2 packedUv(vec2 q, float whichEye) {
      if (packing > 0) q.x += (whichEye * 2.0 - 1.0) * stereoShift;
      q = clamp(q, 0.0, 1.0);
      if (packing == 1) q.x = clamp(q.x * 0.5, pixelSize.x * 0.5, 0.5 - pixelSize.x * 0.5) + whichEye * 0.5;
      if (packing == 2) q.y = clamp(q.y * 0.5, pixelSize.y * 0.5, 0.5 - pixelSize.y * 0.5) + whichEye * 0.5;
      return q;
    }

    vec4 sampleVideo(vec2 q) {
      vec2 tc = packedUv(q, eye);
      if (keyMode == 4) tc.x *= 0.5;
      return gradeAndKey(pixel(tc), packedUv(q, eye));
    }

    float measure(float candidate, out float detail) {
      float error = 0.0;
      detail = 0.0;
      for (int i = 0; i < 24; ++i) {
        vec2 p = vec2(0.39 + float(i / 4) * 0.044, 0.43 + mod(float(i), 4.0) * 0.046);
        vec2 t = packedUv(p, 0.0);
        vec2 r = packedUv(p + vec2(candidate, 0.0), 1.0);
        vec3 l = pixel(t).rgb, right = pixel(r).rgb;
        vec3 adjacent = pixel(t + vec2(0.012, 0.0)).rgb;
        error += length(l - right);
        detail += length(l - adjacent);
      }
      detail /= 24.0;
      return error / 24.0;
    }

    void main(){
      if (outputMode == 2) {
        float detail;
        float cost = measure((uv.x - 0.5) * 0.12, detail);
        gl_FragColor = vec4(cost, detail, 0.0, 1.0);
        return;
      }

      vec2 screen = (outputMode == 1 ? pickUv : uv) * 2.0 - 1.0;
      screen *= 1.0 + barrel * dot(screen, screen);
      float t = tan(fov * 0.5);
      vec3 d = vec3(screen.x * t * aspect, screen.y * t, -1.0);
      if (immersive) {
        vec2 ray = (screen + frustum.zw) / frustum.xy;
        d = camera * vec3(ray * (t / tan(1.55 * 0.5)), -1.0);
      }
      d = aim(normalize(d));
      if (shape <= 2) {
        float va = videoAspect;
        if (packing == 1) va *= 0.5;
        if (packing == 2) va *= 2.0;
        if (keyMode == 4) va *= 0.5;
        vec2 q;
        if (immersive) {
          vec3 origin = aim(eyePosition);
          if (d.z >= -0.001 || origin.z <= -2.0) { gl_FragColor = vec4(0.0); return; }
          q = (origin + d * ((-2.0 - origin.z) / d.z)).xy / (2.4 * zoom);
          if (va > 1.0) q.y *= va; else q.x /= va;
        } else {
          q = screen * 0.5 / zoom;
          if (aspect > va) q.x *= aspect / va; else q.y *= va / aspect;
          q.y += pitch / PI;
        }
        q = q - pan + 0.5;
        if (q.x < 0.0 || q.x > 1.0 || q.y < 0.0 || q.y > 1.0) { gl_FragColor = vec4(0.0); return; }
        gl_FragColor = sampleVideo(vec2(q.x, 1.0 - q.y));
        return;
      }

      if (shape == 9) {
        gl_FragColor = sampleVideo(sampleEac(d));
        return;
      }
      if (shape == 7 || shape == 8) {
        float theta = acos(clamp(-d.z, -1.0, 1.0));
        float maxAngle = (PI * 0.5) * lensScale;
        if (theta > maxAngle) { gl_FragColor = vec4(0.0); return; }
        vec2 radial = length(d.xy) > 0.00001 ? normalize(d.xy) : vec2(0.0);
        gl_FragColor = sampleVideo(vec2(0.5) + radial * vec2(1.0, -1.0) * (theta / maxAngle) * 0.5);
        return;
      }

      float lon = atan(d.x, -d.z);
      float lat = asin(clamp(d.y, -1.0, 1.0));
      float v = 0.5 - lat / (PI * lensScale);
      float halfSpan = (shape == 3 || shape == 4) ? PI * 0.5 * lensScale : PI;
      if (abs(lon) > halfSpan || v < 0.0 || v > 1.0) { gl_FragColor = vec4(0.0); return; }
      gl_FragColor = sampleVideo(vec2(lon / (2.0 * halfSpan) + 0.5, v));
    }`;

  function openScreen(originalVideo, startWithPlaylist = false, immersiveClick = null) {
    let video = originalVideo || document.createElement('video');
    if (stage || siteMode) return;
    if (protectedVideo(originalVideo) && !startWithPlaylist) return openSite(originalVideo);
    const host = document.createElement('div');
    const shadow = host.attachShadow({ mode: 'closed' });
    addStyle(shadow);
    if (pill) { pill.style.opacity = '0'; pill.style.pointerEvents = 'none'; }

    const view = {
      shape: guessShape(video),
      yaw: 0, pitch: 0, fov: 1.55, zoom: 1, panX: 0, panY: 0,
      lensScale: 1.0, barrel: 0, eyeSwap: Number(/\brl\b/.test(videoHints(video)) || inlineFeed()?.stereoMode === 'rl'), stereoShift: 0, ipd: 1, packing: guessPacking(video),
      keyColor: [0, 1, 0], auto: false, autoShift: 0,
      brightness: 1.0, contrast: 1.0, saturation: 1.0,
      keyMode: 0, keySim: 0.14, keySmooth: 0.12, keyDespill: 0.65,
      lyingDown: false,
      loopA: null, loopB: null, speedIdx: 2,
    };

    stage = document.createElement('div');
    stage.className = 'cue-vr-stage';
    const canvas = document.createElement('canvas');
    const note = document.createElement('div');
    note.className = 'cue-vr-note';
    const opticsDrawer = document.createElement('div');
    opticsDrawer.className = 'cue-vr-drawer';
    const mrDrawer = document.createElement('div');
    mrDrawer.className = 'cue-vr-drawer';
    const toolsDrawer = document.createElement('div');
    toolsDrawer.className = 'cue-vr-drawer';
    const playlist = document.createElement('div');
    playlist.className = 'cue-vr-drawer cue-vr-playlist';
    const bar = document.createElement('div');
    bar.className = 'cue-vr-bar';

    let economy = false;
    const renderQuality = button('Render · Auto', () => {
      economy = !economy;
      renderQuality.textContent = economy ? 'Render · Light' : 'Render · Auto';
      mediaChanged = true;
      say(economy ? 'Light limits texture size and screen resolution. Use a lower source quality to reduce data.' :
        'Automatic rendering keeps the source aspect ratio within the texture budget.');
    });
    let limitMbps = 0;
    const quality = button('Native · Auto', () => {
      const levels = [0, 35, 15, 6];
      limitMbps = levels[(levels.indexOf(limitMbps) + 1) % levels.length];
      quality.textContent = limitMbps ? 'Native · ' + limitMbps + ' Mbps' : 'Native · Auto';
      say('For native HLS and DASH streams. Auto adapts to your connection. Single files and site players keep their own quality.');
    });
    const packingButton = button('Eyes · Auto', () => {
      view.packing = ['mono', 'sbs', 'tb'][(stereoPacking() + 1) % 3];
      mark();
    });
    const formatDrawer = document.createElement('div');
    formatDrawer.className = 'cue-vr-drawer';
    const formatButton = button('Format', () => setDrawer(formatDrawer, formatButton));
    const shapeButtons = SHAPES.map((shape) => {
      const b = button(shape.label, () => {
        view.shape = shape.id;
        view.packing = null;
        view.yaw = 0; view.pitch = view.lyingDown ? 0.66 : 0; view.zoom = 1; view.panX = 0; view.panY = 0;
        mark();
      });
      b.dataset.shape = shape.id;
      return b;
    });

    const sep = () => Object.assign(document.createElement('span'), { className: 'sep' });
    const playButton = button(video.paused ? '\u25B6 Play' : '\u275A\u275A Pause', () => {
      if (video.paused) video.play().catch(() => {}); else video.pause();
    });
    const syncPlay = () => { playButton.textContent = video.paused ? '\u25B6 Play' : '\u275A\u275A Pause'; };
    video.addEventListener('play', syncPlay);
    video.addEventListener('pause', syncPlay);

    // A-B Loop enforcement
    const onTimeUpdate = () => {
      if (view.loopA !== null && view.loopB !== null && view.loopB > view.loopA) {
        if (video.currentTime >= view.loopB || video.currentTime < view.loopA - 0.5) {
          video.currentTime = view.loopA;
        }
      }
    };
    video.addEventListener('timeupdate', onTimeUpdate);

    const bindVideo = (target) => {
      for (const [event, handler] of [['play', syncPlay], ['pause', syncPlay], ['timeupdate', onTimeUpdate], ['error', mediaError]]) {
        video.removeEventListener(event, handler);
        target.addEventListener(event, handler);
      }
      video = target;
      mediaChanged = true;
      syncPlay();
    };
    function optics() {
      return [SHAPES.findIndex((shape) => shape.id === view.shape), stereoPacking(), view.eyeSwap,
        view.yaw, view.pitch, view.fov, view.zoom, view.panX, view.panY, view.lensScale, view.barrel,
        view.stereoShift - view.autoShift / 2, view.ipd, view.keyMode, view.keySim, view.keySmooth, view.keyDespill,
        ...view.keyColor, view.brightness, view.contrast, view.saturation];
    }

    function showNativeState(message) {
      if (message?.action !== 'cueCinemaState' || native?.id !== message.id) return;
      if (message.state === 'playing') {
        clearTimeout(nativeTimeout);
        btnNative.toggleAttribute('data-on', true);
        note.style.display = 'none';
      } else {
        finishNative(message.state);
      }
    }

    async function toggleNative(event, picker = false) {
      if (!event.isTrusted || !globalThis.browser?.runtime || entering || closed || xrSession) return;
      if (native) return stopNative();
      const url = webUrl(currentMedia?.url || video.currentSrc);
      if (!picker && (!url?.startsWith('https:') || protectedVideo(video) || video.srcObject)) {
        return say('Native VR needs an unprotected, direct HTTPS media URL. Site sign-ins and browser-only streams stay in the web player.');
      }
      const id = Array.from(crypto.getRandomValues(new Uint32Array(4)), (part) => part.toString(16).padStart(8, '0')).join('');
      native = { id, video, paused: video.paused };
      video.pause();
      btnNative.textContent = 'Exit Native';
      say(picker ? 'Choose a video from Movies or another file provider.' : 'Opening the native player. Use Back on the controller to return.');
      if (!picker) nativeTimeout = setTimeout(() => {
        if (native?.id === id) {
          stopNative();
          say('The native player timed out. Web playback is available.');
        }
      }, 22000);
      try {
        const response = await browser.runtime.sendMessage({ action: picker ? 'cueCinemaPick' : 'cueCinemaPlay', id, url,
          position: picker ? 0 : Math.round(video.currentTime * 1000), paused: false, limitMbps, muted: video.muted, volume: video.volume,
          hls: !picker && /\.m3u8($|[?#])/i.test(url), optics: optics() });
        if (!response?.ok && native?.id === id) finishNative('blocked');
      } catch {
        if (native?.id === id) finishNative('error');
      }
    }

    function finishNative(state) {
      const prior = native;
      if (!prior) return;
      native = null;
      clearTimeout(nativeTimeout);
      btnNative.textContent = '⚡ Native VR';
      btnNative.toggleAttribute('data-on', false);
      note.style.display = 'none';
      if (!closed && !prior.paused && prior.video === video) video.play().catch(() => {});
      if (state === 'blocked' || state === 'error') {
        if (originalVideo === video) backToSite('Native playback stalled or was unavailable. Continue in the site player.');
        else say('Playback stopped. Check the connection or try a lower stream quality.');
      }
    }

    function stopNative() {
      if (!native) return;
      browser.runtime.sendMessage({ action: 'cueCinemaStop', id: native.id }).catch(() => {});
      finishNative('stopped');
    }

    function mediaError() {
      say('Cue could not play this source. Check codec support, HTTPS and CORS, or choose another encoding.');
    }

    // Drawer toggles (only 1 drawer open at a time so video stays huge)
    let openDrawer = null;
    const setDrawer = (which, btn) => {
      [formatDrawer, opticsDrawer, mrDrawer, toolsDrawer, playlist].forEach((d) => { d.dataset.open = '0'; });
      [formatButton, btnOptics, btnMr, btnTools, btnPlaylist].forEach((b) => { delete b.dataset.on; });
      if (openDrawer === which) { openDrawer = null; return; }
      openDrawer = which;
      which.dataset.open = '1';
      btn.dataset.on = '';
    };

    const btnOptics = button('\u2699 Optics', () => setDrawer(opticsDrawer, btnOptics));
    const btnMr = button('\uD83C\uDFAD MR Key', () => setDrawer(mrDrawer, btnMr));
    const btnTools = button('\u23F1 Loop/Speed', () => setDrawer(toolsDrawer, btnTools));

    const btnPlaylist = button('Playlist', () => setDrawer(playlist, btnPlaylist));
    const btnNative = button('⚡ Native VR', toggleNative);

    // Optics Drawer (HereSphere-inspired comfort & optical calibration)
    const slPitch = slider('Tilt', -80, 80, 1, 0, (deg) => { view.pitch = (deg * Math.PI) / 180; view.lyingDown = false; syncLyingBtn(); });
    const slHeight = slider('Screen height', -80, 80, 1, 0, (v) => { view.panY = v / 100; });
    const slLens = slider('Lens', 0.75, 1.30, 0.01, 1.0, (v) => { view.lensScale = v; });
    const slBarrel = slider('Barrel', -0.25, 0.3, 0.01, 0, (v) => { view.barrel = v; });
    const slIpd = slider('IPD scale', 0.5, 1.5, 0.02, 1, (v) => { view.ipd = v; });
    const slShift = slider('Convergence', -0.08, 0.08, 0.005, 0, (v) => { view.stereoShift = v; });
    const slBright = slider('Bright', 0.6, 1.5, 0.05, 1.0, (v) => { view.brightness = v; });
    const slContrast = slider('Contrast', 0.6, 1.6, 0.05, 1.0, (v) => { view.contrast = v; });
    const slSat = slider('Color', 0.5, 1.6, 0.05, 1.0, (v) => { view.saturation = v; });
    const btnLying = button('\uD83D\uDECF Lying Down', () => {
      view.lyingDown = !view.lyingDown;
      const deg = view.lyingDown ? 38 : 0;
      view.pitch = (deg * Math.PI) / 180;
      slPitch.__set(deg);
      syncLyingBtn();
    });
    const syncLyingBtn = () => { if (view.lyingDown) btnLying.dataset.on = ''; else delete btnLying.dataset.on; };
    const btnEyeSwap = button('Swap eyes', () => {
      view.eyeSwap = view.eyeSwap ? 0 : 1;
      if (view.eyeSwap) btnEyeSwap.dataset.on = ''; else delete btnEyeSwap.dataset.on;
    });
    const btnAuto = button('Stabilize convergence', () => {
      view.auto = !view.auto;
      btnAuto.toggleAttribute('data-on', view.auto);
      view.autoShift = 0;
    });
    opticsDrawer.append(btnLying, btnEyeSwap, btnAuto, slPitch, slHeight, slLens, slBarrel, slIpd, slShift, slBright, slContrast, slSat);

    // MR Chroma-Key Drawer (DeoVR-inspired passthrough masking)
    const selectKey = (mode) => {
      view.keyMode = mode;
      stage.dataset.mr = mode > 0 ? '1' : '0';
      keyButtons.forEach((control) => control.toggleAttribute('data-on', Number(control.dataset.km) === mode));
      btnPick.toggleAttribute('data-on', mode === 5);
    };
    const keyButtons = KEY_MODES.map((mode) => {
      const control = button(mode.label, () => selectKey(mode.id));
      control.dataset.km = String(mode.id);
      control.toggleAttribute('data-on', mode.id === 0);
      return control;
    });
    const btnPick = button('Eyedropper', () => {
      canvas.toggleAttribute('data-picking');
      note.style.display = 'none';
    });
    const slSim = slider('Threshold', 0.02, 0.45, 0.01, 0.14, (v) => { view.keySim = v; });
    const slSmooth = slider('Softness', 0.02, 0.40, 0.01, 0.12, (v) => { view.keySmooth = v; });
    const slDespill = slider('Despill', 0.0, 1.0, 0.05, 0.65, (v) => { view.keyDespill = v; });
    mrDrawer.append(...keyButtons, btnPick, slSim, slSmooth, slDespill);

    // Playback Power Tools Drawer (A-B Loop, Speed, Skip, Mute)
    const btnLoopA = button('Set A', () => { view.loopA = video.currentTime; syncLoopBtns(); });
    const btnLoopB = button('Set B', () => {
      view.loopB = video.currentTime;
      if (view.loopA !== null && view.loopB > view.loopA) video.currentTime = view.loopA;
      syncLoopBtns();
    });
    const btnLoopClear = button('Clear Loop', () => { view.loopA = null; view.loopB = null; syncLoopBtns(); });
    const syncLoopBtns = () => {
      btnLoopA.textContent = view.loopA !== null ? `A: ${Math.floor(view.loopA)}s` : 'Set A';
      btnLoopB.textContent = view.loopB !== null ? `B: ${Math.floor(view.loopB)}s` : 'Set B';
      if (view.loopA !== null) btnLoopA.dataset.on = ''; else delete btnLoopA.dataset.on;
      if (view.loopB !== null) btnLoopB.dataset.on = ''; else delete btnLoopB.dataset.on;
    };
    const btnSpeed = button('Speed: 1x', () => {
      view.speedIdx = (view.speedIdx + 1) % SPEEDS.length;
      video.playbackRate = SPEEDS[view.speedIdx];
      btnSpeed.textContent = `Speed: ${SPEEDS[view.speedIdx]}x`;
    });
    const btnMute = button(video.muted ? '\uD83D\uDD07 Muted' : '\uD83D\uDD0A Sound', () => {
      video.muted = !video.muted;
      btnMute.textContent = video.muted ? '\uD83D\uDD07 Muted' : '\uD83D\uDD0A Sound';
      if (video.muted) btnMute.dataset.on = ''; else delete btnMute.dataset.on;
    });
    toolsDrawer.append(
      button('\u23EA -10s', () => { video.currentTime = Math.max(0, video.currentTime - 10); }),
      button('+10s \u23E9', () => { video.currentTime = Math.min(video.duration || 1e9, video.currentTime + 10); }),
      btnSpeed, btnMute, sep(), btnLoopA, btnLoopB, btnLoopClear,
    );

    const links = document.createElement('input');
    links.type = 'url';
    links.placeholder = 'Public DeoVR feed or video URL';
    links.setAttribute('aria-label', links.placeholder);
    links.value = advertisedFeed() || (/\.m3u8$/i.test(location.pathname) ? location.href : '');
    const scenes = document.createElement('div');
    const details = document.createElement('div');
    scenes.className = details.className = 'cue-vr-list';
    let sourceRequest = null;
    let currentMedia = null;
    let native = null;
    let nativeTimeout = 0;
    let ownedVideo = null;
    let currentScene = null;

    function clearSource() {
      if (ownedVideo) {
        ownedVideo.pause();
        ownedVideo.removeAttribute('src');
        ownedVideo.load();
        ownedVideo.remove();
        ownedVideo = null;
      }
    }

    function selectMedia(event, item, source) {
      if (!event.isTrusted) return;
      stopNative();
      currentMedia = source;
      video.pause();
      clearSource();
      ownedVideo = document.createElement('video');
      ownedVideo.playsInline = true;
      ownedVideo.style.cssText = 'position:absolute;width:1px;height:1px;opacity:0;pointer-events:none';
      ownedVideo.crossOrigin = 'anonymous';
      stage.append(ownedVideo);
      bindVideo(ownedVideo);
      view.loopA = view.loopB = null;
      syncLoopBtns();
      const projection = parseDeoMeta(item);
      view.shape = projection || (/\.m3u8($|[?#])/i.test(source?.url || '') ? 'flat' : guessShape(video));
      view.packing = projection ? stereoLayout(item) : null;
      view.eyeSwap = Number(String(item.stereoMode).toLowerCase() === 'rl');
      btnEyeSwap.toggleAttribute('data-on', !!view.eyeSwap);
      view.autoShift = 0;
      mark();
      note.style.display = 'none';
      const intro = Number(item.skipIntro);
      if (intro > 0) video.addEventListener('loadedmetadata', () => { video.currentTime = intro; }, { once: true });
      if (/\.(m3u8|mpd)($|[?#])/i.test(source.url) && globalThis.browser?.runtime) {
        toggleNative(event);
      } else {
        video.src = source.url;
        const target = video;
        video.play().catch(() => { if (!closed && video === target && !target.error) say('Choose Play to start this video.'); });
      }
    }

    async function readFeed(url) {
      sourceRequest?.abort();
      const pending = new AbortController();
      sourceRequest = pending;
      const timer = setTimeout(() => pending.abort(), 12000);
      try {
        const response = await fetch(url, { signal: pending.signal, credentials: 'omit', cache: 'no-store' });
        if (!response.ok || !response.body) throw new Error();
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let json = '';
        let bytes = 0;
        try {
          for (;;) {
            const { value, done } = await reader.read();
            if (done) break;
            bytes += value.byteLength;
            if (bytes > 3 * 1024 * 1024) throw new Error();
            json += decoder.decode(value, { stream: true });
          }
        } finally {
          reader.cancel().catch(() => {});
        }
        return sourceRequest === pending && stage ? { feed: JSON.parse(json + decoder.decode()), base: response.url || url } : null;
      } catch {
        if (sourceRequest === pending && stage) say('Cue could not read this public feed. Check the URL, HTTPS, and the server’s cross-origin access.');
        return null;
      } finally {
        clearTimeout(timer);
      }
    }

    function addHeading(container, title) {
      container.append(Object.assign(document.createElement('h3'), { textContent: title }));
    }

    function showDetails(item, base) {
      details.replaceChildren();
      addHeading(details, String(item.title || 'Video').slice(0, 160));
      const sources = videoSources(item, base);
      for (const source of sources) {
        details.append(button(String(source.label || 'Play').slice(0, 80), (event) => selectMedia(event, item, source)));
      }
      for (const marker of timeMarkers(item)) {
        const time = Math.floor(marker.seconds);
        const label = String(marker.name || 'Marker').slice(0, 120);
        details.append(button(`${Math.floor(time / 60)}:${String(time % 60).padStart(2, '0')} ${label}`, () => {
          if (sources.some((source) => source.url === video.getAttribute('src')) && video.readyState > 0) {
            video.currentTime = marker.seconds;
          }
        }));
      }
      if (!sources.length) details.append(Object.assign(document.createElement('p'), { textContent: 'No playable video URLs in this entry.' }));
    }

    function showScene(scene, base) {
      sourceRequest?.abort();
      currentScene = scene;
      details.replaceChildren();
      for (const [index, item] of (Array.isArray(scene.list) ? scene.list : []).slice(0, 400).entries()) {
        if (!item || typeof item !== 'object') continue;
        scenes.append(button(String(item.title || `Video ${index + 1}`).slice(0, 140), async (event) => {
          if (!event.isTrusted) return;
          note.style.display = 'none';
          const url = webUrl(item.video_url, base);
          if (!url) return showDetails(item, base);
          const loaded = await readFeed(url);
          if (loaded && currentScene === scene && loaded.feed && typeof loaded.feed === 'object') showDetails(loaded.feed, loaded.base);
        }));
      }
    }

    function showFeed(feed, base) {
      const entries = sceneList(feed);
      const tabs = document.createElement('div');
      tabs.className = 'cue-vr-list';
      const show = (entry) => {
        scenes.replaceChildren(tabs);
        showScene(entry, base);
      };
      for (const [index, scene] of entries.entries()) {
        tabs.append(button(String(scene.name || `Scene ${index + 1}`).slice(0, 100), () => show(scene)));
      }
      if (Array.isArray(feed?.scenes) && entries.length) show(entries[0]);
      else if (feed && !Array.isArray(feed) && typeof feed === 'object') {
        scenes.replaceChildren();
        showDetails(feed, base);
      } else if (entries.length) show(entries[0]);
      else say('This feed has no scenes.');
    }

    playlist.append(links,
      button('Open feed', async (event) => {
        if (!event.isTrusted) return;
        note.style.display = 'none';
        const url = webUrl(links.value);
        if (!url) return say('Enter a public HTTP or HTTPS feed URL.');
        const loaded = await readFeed(url);
        if (loaded) showFeed(loaded.feed, loaded.base);
      }),
      button('Play link / HLS / DASH', (event) => {
        const url = webUrl(links.value);
        if (!url) return say('Enter a video or HLS URL. On a LAN use the server’s media URL.');
        selectMedia(event, {}, { url });
      }),
      button('Headset files', (event) => toggleNative(event, true)), scenes, details,
    );
    const inline = inlineFeed();
    if (inline) showFeed(inline, location.href);

    const resetAll = () => {
      view.yaw = 0; view.pitch = 0; view.zoom = 1; view.panX = 0; view.panY = 0; view.fov = 1.55;
      view.lensScale = 1.0; view.barrel = 0; view.ipd = 1; view.stereoShift = 0; view.autoShift = 0; view.brightness = 1.0; view.contrast = 1.0; view.saturation = 1.0;
      view.lyingDown = false; syncLyingBtn();
      slBarrel.__set(0); slIpd.__set(1); slPitch.__set(0); slHeight.__set(0); slLens.__set(1.0); slShift.__set(0); slBright.__set(1.0); slContrast.__set(1.0); slSat.__set(1.0);
    };

    formatDrawer.append(...shapeButtons, packingButton);
    bar.append(
      button('Watch VR', watchVr), formatButton, quality, sep(),
      button('\u2212', () => zoomBy(1 / 1.15)), button('+', () => zoomBy(1.15)),
      button('Centre', resetAll),
      button('Enhanced', () => backToSite()), renderQuality,
      sep(), btnOptics, btnMr, btnTools, btnPlaylist, btnNative,
      sep(), playButton,
      button('◎ Enter immersive', (event) => { if (event.isTrusted) enterImmersive(); }),
      button('Screen Fullscreen', () => stage.requestFullscreen?.().catch(() => {})),
      button('Cue fullscreen', () => openVr(video)),
      button('✕ Close', () => close()),
    );
    function mark() {
      const format = SHAPES.find((entry) => entry.id === view.shape)?.label || 'Flat';
      formatButton.textContent = format.replace(' 3D', '') + ' · ' + ['Mono', 'SBS', 'TB'][stereoPacking()];
      packingButton.textContent = ['Eyes · Mono', 'Eyes · SBS', 'Eyes · Top/bottom'][stereoPacking()];
      shapeButtons.forEach((b) => { if (b.dataset.shape === view.shape) b.dataset.on = ''; else delete b.dataset.on; });
    }
    mark();
    stage.append(canvas, note, formatDrawer, opticsDrawer, mrDrawer, toolsDrawer, playlist, bar);
    shadow.appendChild(stage);
    document.documentElement.appendChild(host);
    if (startWithPlaylist) setDrawer(playlist, btnPlaylist);

    function zoomBy(factor) {
      if (view.shape.startsWith('flat')) view.zoom = Math.min(6, Math.max(0.4, view.zoom * factor));
      else view.fov = Math.min(2.6, Math.max(0.35, view.fov / factor));
    }

    const pointers = new Map();
    let pinch = 0;
    canvas.addEventListener('pointerdown', (event) => {
      if (canvas.hasAttribute('data-picking')) {
        if (!event.isTrusted) return;
        const rect = canvas.getBoundingClientRect();
        pickColor([(event.clientX - rect.left) / rect.width, 1 - (event.clientY - rect.top) / rect.height]);
        return;
      }
      canvas.setPointerCapture(event.pointerId);
      pointers.set(event.pointerId, [event.clientX, event.clientY]);
    });
    canvas.addEventListener('pointerup', (event) => { pointers.delete(event.pointerId); pinch = 0; });
    canvas.addEventListener('pointercancel', (event) => { pointers.delete(event.pointerId); pinch = 0; });
    canvas.addEventListener('pointermove', (event) => {
      const last = pointers.get(event.pointerId);
      if (!last) return;
      const dx = event.clientX - last[0];
      const dy = event.clientY - last[1];
      pointers.set(event.pointerId, [event.clientX, event.clientY]);
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        const gap = Math.hypot(a[0] - b[0], a[1] - b[1]);
        if (pinch) zoomBy(gap / pinch);
        pinch = gap;
        return;
      }
      const h = canvas.clientHeight || 1;
      if (view.shape.startsWith('flat')) {
        view.panX += dx / (canvas.clientWidth || 1) / view.zoom;
        view.panY -= dy / h / view.zoom;
      } else {
        const perPixel = view.fov / h;
        view.yaw += dx * perPixel;
        view.pitch = Math.max(-1.45, Math.min(1.45, view.pitch + dy * perPixel));
        slPitch.__set(Math.round((view.pitch * 180) / Math.PI));
        if (view.shape.startsWith('180') || view.shape.startsWith('fisheye')) view.yaw = Math.max(-1.35, Math.min(1.35, view.yaw));
      }
    });
    canvas.addEventListener('wheel', (event) => { event.preventDefault(); zoomBy(event.deltaY < 0 ? 1.1 : 1 / 1.1); }, { passive: false });

    const keys = (event) => {
      if (event.target === host && shadow.activeElement?.matches('input,select,textarea')) return;
      if (event.key === 'Escape') close();
      else if (event.key === ' ') { event.preventDefault(); if (video.paused) video.play().catch(() => {}); else video.pause(); }
    };
    document.addEventListener('keydown', keys, true);

    const gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false });
    let frame = 0;
    let xrSession = null;
    let entering = false;
    let closed = false;
    let scaleCanvas, scaleContext, lastScaled = -Infinity, sitePending = false;
    let xrTimer = 0;
    let uploaded = false;
    function backToSite(reason = '') {
      if (closed || sitePending) return;
      sitePending = true;
      // Allow the current GL or XR render callback to unwind before teardown.
      queueMicrotask(() => {
        if (closed) return;
        close();
        openSite(originalVideo, reason);
      });
    }
    canvas.addEventListener('webglcontextlost', () => backToSite('The graphics session ended. Your site is still open.'));
    function onEncrypted(event) { if (event.target === video) backToSite(); }
    document.addEventListener('encrypted', onEncrypted, true);
    let failedSource = null;
    let uploadKey = '';
    let mediaChanged = true;
    let lastAuto = -Infinity;
    let program;
    let buffer;
    let texture;
    let sampleTarget;
    let sampleTexture;
    let where;
    const identity = new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);
    const camera = new Float32Array(9);
    const probe = new Uint8Array(17 * 4);
    function stereoPacking() {
      if (view.packing !== null) return view.packing === 'sbs' ? 1 : Number(view.packing === 'tb') * 2;
      if (view.shape.endsWith('-sbs')) return 1;
      return view.shape.endsWith('-tb') ? 2 : 0;
    };

    if (gl) {
      try { initializeGl(); } catch { say('Cue could not start its cinema shader. Cue fullscreen is available.'); }
    } else {
      say('Cue could not start WebGL. Cue fullscreen is available.');
    }
    if (program) frame = requestAnimationFrame(draw);
    else if (originalVideo && !startWithPlaylist && !immersiveClick) backToSite('WebGL is unavailable. Continue in the site player.');
    bindVideo(video);
    addEventListener('pagehide', close, { once: true });
    globalThis.browser?.runtime?.onMessage.addListener(showNativeState);

    if (immersiveClick) watchVr(immersiveClick);

    function watchVr(event) {
      if (!event.isTrusted || entering || closed || native || xrSession) return;
      if (protectedVideo(video)) return backToSite();
      const source = currentMedia?.url || video.currentSrc || '';
      if (/^https:.*\.(mp4|m4v|webm|m3u8|mpd)(?:[?#]|$)/i.test(source) && !video.srcObject && globalThis.browser?.runtime) {
        return toggleNative(event);
      }
      return enterImmersive();
    }

    function initializeGl() {
      program = makeProgram(gl);
      buffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      const p = gl.getAttribLocation(program, 'p');
      gl.enableVertexAttribArray(p);
      gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 0, 0);
      const uniforms = ('yaw pitch fov aspect videoAspect shape zoom pan lensScale barrel eye stereoShift packing outputMode ' +
        'pickUv pixelSize immersive camera frustum eyePosition brightness contrast saturation keyMode keyColor keySim keySmooth keyDespill').split(' ');
      where = Object.fromEntries(uniforms.map((name) => [name, gl.getUniformLocation(program, name)]));
      const makeTexture = () => {
        const t = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, t);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        return t;
      };
      sampleTexture = makeTexture();
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 17, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      sampleTarget = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, sampleTarget);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, sampleTexture, 0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      texture = makeTexture();
      if (canvas.dataset.contextBound) return;
      canvas.dataset.contextBound = '1';
      canvas.addEventListener('webglcontextlost', (event) => {
        event.preventDefault();
        uploaded = false;
        xrSession?.end().catch(() => {});
        say('The cinema display lost its graphics context.');
      });
      canvas.addEventListener('webglcontextrestored', () => {
        if (closed) return;
        try { initializeGl(); } catch { return say('Reopen Cinema to retry.'); }
        uploadKey = '';
        mediaChanged = true;
        note.style.display = 'none';
      });
    }

    function upload() {
      if (video.readyState < 2 || !video.videoWidth || gl.isContextLost()) return false;
      const source = video.currentSrc;
      if (failedSource?.video === video && failedSource.src === source &&
          (!failedSource.width || (failedSource.width === video.videoWidth && failedSource.height === video.videoHeight))) return false;
      if (protectedVideo(video)) { backToSite(); return false; }
      const [tw, th] = renderSize(video.videoWidth, video.videoHeight, gl.getParameter(gl.MAX_TEXTURE_SIZE), economy);
      const resized = tw !== video.videoWidth || th !== video.videoHeight;
      const stats = video.getVideoPlaybackQuality?.();
      const key = `${source}|${stats?.totalVideoFrames || video.currentTime}|${video.videoWidth}|${video.videoHeight}`;
      if (uploaded && !mediaChanged && key === uploadKey) return true;
      try {
        gl.bindTexture(gl.TEXTURE_2D, texture);
        let image = video;
        if (resized) {
          const now = performance.now();
          if (!mediaChanged && uploaded && now-lastScaled < 1000 / (economy ? 24 : 30)) return true;
          if (!scaleCanvas) {
            scaleCanvas = document.createElement('canvas');
            scaleContext = scaleCanvas.getContext('2d', {alpha:false});
          }
          if (scaleCanvas.width !== tw || scaleCanvas.height !== th) {
            scaleCanvas.width = tw;
            scaleCanvas.height = th;
          }
          scaleContext.drawImage(video, 0, 0, tw, th);
          image = scaleCanvas;
          lastScaled = now;
        }
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
        if (resized && gl.getError() !== gl.NO_ERROR) throw Error('Texture unavailable');
        uploaded = true;
        mediaChanged = false;
        uploadKey = key;
        return true;
      } catch {
        uploaded = false;
        failedSource = { video, src: source };
        if (originalVideo === video) backToSite('This source needs its site player. Your page and controls are still available.');
        else say('This encoding is unavailable to the canvas. Try a direct source in Native VR.');
        return false;
      }
    }

    function render(width, height, xrView = null, center = null, mode = 0) {
      const projection = xrView?.projectionMatrix;
      const pose = xrView?.transform;
      const m = pose?.matrix;
      if (m) camera.set([m[0], m[1], m[2], m[4], m[5], m[6], m[8], m[9], m[10]]);
      gl.uniformMatrix3fv(where.camera, false, m ? camera : identity);
      gl.uniform1i(where.immersive, Number(!!xrView));
      if (projection) gl.uniform4f(where.frustum, projection[0], projection[5], projection[8], projection[9]);
      if (pose && center) {
        const p = pose.position;
        gl.uniform3f(where.eyePosition,
          (p.x - center.x) * view.ipd, (p.y - center.y) * view.ipd, (p.z - center.z) * view.ipd);
      }
      gl.uniform1f(where.yaw, view.yaw);
      gl.uniform1f(where.pitch, view.pitch);
      gl.uniform1f(where.fov, view.fov);
      gl.uniform1f(where.aspect, width / height);
      gl.uniform1f(where.videoAspect, video.videoWidth / video.videoHeight);
      gl.uniform1i(where.shape, SHAPES.findIndex((shape) => shape.id === view.shape));
      gl.uniform1i(where.packing, stereoPacking());
      gl.uniform2f(where.pixelSize, 1 / video.videoWidth, 1 / video.videoHeight);
      gl.uniform1f(where.zoom, view.zoom);
      gl.uniform2f(where.pan, view.panX, view.panY);
      gl.uniform1f(where.lensScale, view.lensScale);
      gl.uniform1f(where.barrel, view.barrel);
      gl.uniform1f(where.eye, Number((xrView?.eye === 'right') !== !!view.eyeSwap));
      gl.uniform1f(where.stereoShift, mode === 2 ? 0 : view.stereoShift - view.autoShift / 2);
      gl.uniform1f(where.brightness, view.brightness);
      gl.uniform1f(where.contrast, view.contrast);
      gl.uniform1f(where.saturation, view.saturation);
      gl.uniform1i(where.keyMode, view.keyMode);
      gl.uniform3fv(where.keyColor, view.keyColor);
      gl.uniform1f(where.keySim, view.keySim);
      gl.uniform1f(where.keySmooth, view.keySmooth);
      gl.uniform1f(where.keyDespill, view.keyDespill);
      gl.uniform1i(where.outputMode, mode);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }

    function pickColor(uv) {
      canvas.removeAttribute('data-picking');
      if (!program || xrSession || !upload()) return say('Open a readable video frame before picking a color.');
      gl.bindFramebuffer(gl.FRAMEBUFFER, sampleTarget);
      gl.viewport(0, 0, 1, 1);
      gl.uniform2fv(where.pickUv, uv);
      render(canvas.width, canvas.height, null, null, 1);
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, probe);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      if (!probe[3]) return say('Pick a point inside the video.');
      view.keyColor = [probe[0] / 255, probe[1] / 255, probe[2] / 255];
      selectKey(5);
    }

    function stabilize(now) {
      if (!view.auto || !stereoPacking() || view.keyMode === 4 || now - lastAuto < 500) return;
      lastAuto = now;
      gl.bindFramebuffer(gl.FRAMEBUFFER, sampleTarget);
      gl.viewport(0, 0, 17, 1);
      render(17, 1, null, null, 2);
      gl.readPixels(0, 0, 17, 1, gl.RGBA, gl.UNSIGNED_BYTE, probe);
      let best = 8;
      for (let i = 0; i < 17; i++) if (probe[i * 4] < probe[best * 4]) best = i;
      let alternative = 255;
      for (let i = 0; i < 17; i++) if (Math.abs(i - best) > 2) alternative = Math.min(alternative, probe[i * 4]);
      const reliable = probe[best * 4 + 1] > 6 && alternative - probe[best * 4] > 4;
      const target = reliable ? (best - 8) * 0.12 / 17 : 0;
      view.autoShift += (target - view.autoShift) * 0.15;
    }

    function draw(now) {
      if (closed || xrSession) return;
      frame = requestAnimationFrame(draw);
      if (native || entering || document.hidden) return;
      if (gl.isContextLost()) return;
      const ratio = Math.min(window.devicePixelRatio || 1, economy ? 1 : 2, 4096 / Math.max(1,canvas.clientWidth), 2160 / Math.max(1,canvas.clientHeight));
      const w = Math.max(1, Math.round(canvas.clientWidth * ratio));
      const h = Math.max(1, Math.round(canvas.clientHeight * ratio));
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      const ready = upload();
      if (ready) stabilize(now);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, w, h);
      gl.clearColor(0, 0, 0, view.keyMode > 0 ? 0 : 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      if (ready) render(w, h);
    }

    async function enterImmersive() {
      if (closed || entering || xrSession || native) return;
      if (document.fullscreenElement) return say('Exit fullscreen first, then choose Watch VR.');
      if (!gl || gl.isContextLost() || !program || !upload()) {
        if (!failedSource) say('Start a readable video first, or use Cue fullscreen.');
        return;
      }
      if (!navigator.xr || !program) {
        say('Immersive WebXR is unavailable here. Try Cue fullscreen or Screen Fullscreen.');
        return;
      }
      const mode = view.keyMode > 0 ? 'immersive-ar' : 'immersive-vr';
      let session;
      entering = true;
      xrTimer = setTimeout(() => {
        if (entering && !closed) backToSite('VR setup took too long. Try the site’s own immersive control.');
      }, 18000);
      try {
        session = await navigator.xr.requestSession(mode, {
          optionalFeatures: ['local', 'dom-overlay'],
          domOverlay: { root: stage },
        });
        if (closed || xrSession) { await session.end(); return; }
        xrSession = session;
        cancelAnimationFrame(frame);
        session.addEventListener('end', () => {
          if (xrSession !== session) return;
          xrSession = null;
          slPitch.__set(Math.round(view.pitch * 180 / Math.PI));
          slShift.__set(view.stereoShift);
          slBarrel.__set(view.barrel);
          slIpd.__set(view.ipd);
          btnEyeSwap.toggleAttribute('data-on', !!view.eyeSwap);
          if (!closed) frame = requestAnimationFrame(draw);
        }, { once: true });
        session.addEventListener('select', () => {
          if (session.domOverlayState) return;
          if (video.paused) video.play().catch(() => {}); else video.pause();
        });
        session.addEventListener('squeeze', () => session.end().catch(() => {}));
        await gl.makeXRCompatible();
        if (closed || xrSession !== session || gl.isContextLost()) return;
        const layer = new XRWebGLLayer(session, gl, { alpha: true, depth: false, antialias: false });
        session.updateRenderState({ baseLayer: layer });
        const reference = await session.requestReferenceSpace('local');
        if (closed || xrSession !== session) return;
        let recenter = true;
        const stickClicks = new WeakMap();
        const drawXr = (now, xrFrame) => {
          if (closed || xrSession !== session) return;
          try {
            if (gl.isContextLost() || !layer.framebuffer) return session.end().catch(() => {});
            drawEyes(now, xrFrame);
            if (!closed && xrSession === session) session.requestAnimationFrame(drawXr);
          } catch {
            session.end().catch(() => {});
            if (!closed) say('Immersive playback stopped. You can continue on screen.');
          }
        };
        const drawEyes = (now, xrFrame) => {
          const pose = xrFrame.getViewerPose(reference);
          if (!pose) return;
          if (recenter) {
            const rotation = pose.transform.matrix;
            view.yaw = Math.atan2(-rotation[8], rotation[10]);
            recenter = false;
          }
          if (!session.domOverlayState) {
            for (const input of session.inputSources) {
              const axes = input.gamepad?.axes;
              if (!axes || axes.length < 2) continue;
              const x = axes[axes.length - 2], y = axes[axes.length - 1];
              const click = input.gamepad.mapping === 'xr-standard' && !!input.gamepad.buttons[3]?.pressed;
              const wasClick = stickClicks.get(input);
              stickClicks.set(input, click);
              if (click && !wasClick) {
                recenter = true;
                view.panY = view.panX = view.pitch = 0;
              }
              if (input.handedness === 'left') {

                if (Math.abs(x) > 0.2) view.stereoShift = Math.max(-0.08, Math.min(0.08, view.stereoShift + x * 0.0004));
                if (Math.abs(y) > 0.2) view.pitch = Math.max(-1.4, Math.min(1.4, view.pitch - y * 0.01));
              } else {
                if (Math.abs(x) > 0.2) {
                  if (click) view.ipd = Math.max(0.5, Math.min(1.5, view.ipd + x * 0.005));
                  else view.barrel = Math.max(-0.25, Math.min(0.3, view.barrel + x * 0.001));
                }
                if (Math.abs(y) > 0.2) zoomBy(1 - y * 0.012);
              }
            }
          }
          const ready = upload();
          if (ready) stabilize(now);
          gl.bindFramebuffer(gl.FRAMEBUFFER, layer.framebuffer);
          gl.clearColor(0, 0, 0, mode === 'immersive-ar' ? 0 : 1);
          gl.clear(gl.COLOR_BUFFER_BIT);
          if (!ready) return;
          for (const eye of pose.views) {
            const viewport = layer.getViewport(eye);
            if (!viewport) continue;
            gl.viewport(viewport.x, viewport.y, viewport.width, viewport.height);
            render(viewport.width, viewport.height, eye, pose.transform.position);
          }
        };
        note.style.display = 'none';
        session.requestAnimationFrame(drawXr);
      } catch {
        await session?.end().catch(() => {});
        if (!closed) say(mode === 'immersive-ar' ? 'Immersive passthrough is unavailable. The MR key still works in the cinema canvas.' :
          'Cue could not start immersive WebXR. Try Screen Fullscreen or Cue fullscreen.');
      } finally { entering = false; clearTimeout(xrTimer); }
    }

    function say(text) { note.textContent = text; note.style.display = 'block'; }

    function close() {
      if (closed) return;
      closed = true;
      clearTimeout(xrTimer);
      document.removeEventListener('encrypted', onEncrypted, true);
      if (scaleCanvas) scaleCanvas.width = scaleCanvas.height = 1;
      cancelAnimationFrame(frame);
      sourceRequest?.abort();
      stopNative();
      globalThis.browser?.runtime?.onMessage.removeListener(showNativeState);
      xrSession?.end().catch(() => {});
      removeEventListener('pagehide', close);
      document.removeEventListener('keydown', keys, true);
      for (const [event, handler] of [['play', syncPlay], ['pause', syncPlay], ['timeupdate', onTimeUpdate], ['error', mediaError]]) {
        video.removeEventListener(event, handler);
      }
      clearSource();
      if (shadow.fullscreenElement === stage) document.exitFullscreen().catch(() => {});
      if (gl && !gl.isContextLost()) {
        gl.deleteTexture(texture || null);
        gl.deleteTexture(sampleTexture || null);
        gl.deleteFramebuffer(sampleTarget || null);
        gl.deleteBuffer(buffer || null);
        gl.deleteProgram(program || null);
      }
      host.remove();
      stage = null;
    }
  }

  function makeProgram(gl) {
    const compile = (type, source) => {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
      return shader;
    };
    const program = gl.createProgram();
    gl.attachShader(program, compile(gl.VERTEX_SHADER, VERTEX));
    gl.attachShader(program, compile(gl.FRAGMENT_SHADER, FRAGMENT));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    return program;
  }

})();
