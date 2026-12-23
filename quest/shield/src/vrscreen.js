// Cue Quest cinema. Rendering, source selection and optics state live in this tab.

(() => {
  if (window.__cueVrScreen) return;
  window.__cueVrScreen = true;
  const inFrame = window.top !== window;
  if (inFrame && (innerWidth < 400 || innerHeight < 225)) return; // An advert or a counter, not a player.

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
    { id: 6, label: 'Alpha in corners' },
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
    if (/\b(h?tb|h?ou|3dv|over[- ]?under|top[- ]?bottom)\b/.test(words)) return 'tb';
    if (/\b(h?sbs|lr|rl|3dh|left[- ]?right|side[- ]?by[- ]?side)\b/.test(words)) return 'sbs';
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
    const saysFisheye = /\b(fisheye ?(180|190|200|220)?|mkx ?200|vrca ?220|rf5\.?2|190 ?deg|200 ?deg)\b/.test(words);
    const says180 = /\b(vr ?180|180x180|180 ?(\u00b0|deg|degree|vr)?)\b/.test(words);
    const says360 = /\b(vr ?360|360x180|360 ?(\u00b0|deg|degree|vr|video)?)\b/.test(words);
    const saysTb = guessPacking(video) === 'tb';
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

  const defaultPacking = (shape) => (shape.endsWith('-sbs') ? 1 : shape.endsWith('-tb') ? 2 : 0);
  const packingNumber = (shape, packing) => (packing === null ? defaultPacking(shape) : packing === 'sbs' ? 1 : Number(packing === 'tb') * 2);

  // YouTube sends a headset browser the whole picture of a 360 video, one eye. Of a VR180 video it sends only a
  // flat version it made itself, so that is what is shown and said, whatever the title promises.
  function fromYouTube(video) {
    if (!/(^|\.)youtube(-nocookie)?\.com$/.test(location.hostname)) return null;
    let kind = '';
    try {
      const page = document.wrappedJSObject || document;
      const player = page.querySelector('#movie_player, .html5-video-player');
      const formats = JSON.parse(JSON.stringify(player?.getPlayerResponse?.()?.streamingData?.adaptiveFormats || []));
      kind = String(formats.find((entry) => entry?.width)?.projectionType || '');
    } catch { /* The player is not ready. */ }
    const badge = document.querySelector('ytd-watch-metadata #title badge-shape, ytd-watch-metadata ytd-badge-supported-renderer')?.textContent || '';
    const words = `${badge} ${videoHints(video)}`.toLowerCase();
    if (/\b(vr ?180|180 ?(\u00b0|vr|3d))/.test(words)) {
      return /^MESH|^EQUI/.test(kind) ? { shape: '180', packing: null } : { shape: 'flat', packing: null, flattened: true };
    }
    if (kind === 'MESH') return { shape: 'eac-360', packing: null };
    if (!/^EQUI/.test(kind) && !/\b(vr ?360|360 ?(\u00b0|deg|degree|vr|video))/.test(words)) return null;
    const both = video?.videoWidth && video.videoWidth / video.videoHeight < 1.2;
    return both ? { shape: '360-tb', packing: 'tb' } : { shape: '360', packing: null };
  }

  // The file's name or the page's words can say how far a fisheye picture reaches, and that the shape to cut
  // it out with is packed in the corners (DeoVR's "_alpha", which is only for fisheye).
  function lensOf(words) {
    if (/\bvrca ?220\b|fisheye ?220/.test(words)) return 220 / 180;
    if (/\bmkx ?200\b|fisheye ?200|200 ?deg/.test(words)) return 200 / 180;
    return /rf5\.?2|fisheye ?190|190 ?deg/.test(words) ? 190 / 180 : 1;
  }

  // What a video on a page is, and who says so: the site itself, the words around it, its size, or nobody.
  function describe(video) {
    const words = videoHints(video);
    const feed = inlineFeed();
    const told = parseDeoMeta(feed) && !Array.isArray(feed?.scenes);
    const site = told ? null : fromYouTube(video);
    let shape = site ? site.shape : guessShape(video);
    let packing = site ? site.packing : guessPacking(video);
    let by = site || told ? 'site' : shape === 'flat' && packing === null ? 'none' : 'name';
    if (by === 'none') {
      const width = video?.videoWidth || 0, height = video?.videoHeight || 1;
      // No ordinary film is this large in these proportions.
      if (width >= 5000 && Math.abs(width / height - 2) < 0.01) { shape = '180-sbs'; packing = 'sbs'; by = 'size'; }
      else if (width >= 3840 && Math.abs(width / height - 1) < 0.01) { shape = '360-tb'; packing = 'tb'; by = 'size'; }
    }
    const screen = told ? String(feed.screenType || '').toLowerCase() : '';
    const file = String(video?.currentSrc || video?.src || '').split(/[?#]/)[0];
    return {
      shape, packing, by, flattened: !!site?.flattened,
      swap: Number(/\brl\b/.test(words) || (told && String(feed.stereoMode).toLowerCase() === 'rl')),
      lens: !shape.startsWith('fisheye') ? 1 : screen === 'mkx200' ? 200 / 180 : screen === 'rf52' ? 190 / 180 : lensOf(words),
      cut: shape.startsWith('fisheye') && /_alpha(?![a-z0-9])/i.test(`${file} ${document.title}`) ? 6 : 0,
    };
  }

  // The five numbers Cue keeps for a shape: which, the two eyes, whether they are swapped, the lens, the cut-out.
  const lineOf = (is) => [SHAPES.findIndex((shape) => shape.id === is.shape), packingNumber(is.shape, is.packing), Number(!!is.swap), is.lens, is.cut];
  function fromLine(line) {
    if (!Array.isArray(line) || line.length !== 5 || !line.every(Number.isFinite) || !SHAPES[line[0]]) return null;
    return { shape: SHAPES[line[0]].id, packing: ['mono', 'sbs', 'tb'][line[1]] || 'mono', swap: line[2] ? 1 : 0,
      lens: Math.max(0.75, Math.min(1.3, line[3])), cut: [0, 1, 2, 3, 4, 6].includes(line[4]) ? line[4] : 0 };
  }
  const guessName = (is) => lineOf(is).slice(0, 2).join('-');
  const shapeWords = (is) => (is.cut ? 'AR' : is.shape === 'eac-360' ? '360\u00b0' : is.shape.startsWith('flat-') ? '3D'
    : SHAPES.find((shape) => shape.id === is.shape).label.replace(' 180\u00b0', ''));
  const clock = (seconds) => {
    const s = Math.max(0, Math.floor(seconds || 0));
    const rest = `${String(Math.floor(s / 60) % 60).padStart(s >= 3600 ? 2 : 1, '0')}:${String(s % 60).padStart(2, '0')}`;
    return s >= 3600 ? `${Math.floor(s / 3600)}:${rest}` : rest;
  };

  // ------------------------------------------------------------------ floating chooser

  const CSS = `
  .cue-vr-pill{position:fixed;z-index:2147483646;display:flex;gap:6px;padding:6px;border-radius:999px;
    background:rgba(10,14,22,.86);backdrop-filter:blur(8px);font:600 15px/1 system-ui,sans-serif;
    box-shadow:0 4px 18px rgba(0,0,0,.45);transition:opacity .2s}
  .cue-vr-pill button,.cue-vr-bar button,.cue-vr-drawer button{all:unset;cursor:pointer;color:#e8eefc;padding:12px 15px;min-height:20px;text-align:center;
    border-radius:999px;background:rgba(255,255,255,.09);font:600 14px/1 system-ui,sans-serif;white-space:nowrap}
  .cue-vr-pill button:hover,.cue-vr-bar button:hover,.cue-vr-drawer button:hover{background:rgba(255,255,255,.22)}
  .cue-vr-pill button[data-on],.cue-vr-bar button[data-on],.cue-vr-drawer button[data-on]{background:#2f7cf6;color:#fff}
  .cue-vr-pill button[data-watch]{background:#c2410c;color:#fff;padding:13px 19px;font-size:16px}
  .cue-vr-pill button[data-watch]:hover{background:#ea580c}
  .cue-vr-pill p{margin:0;align-self:center;padding:6px 10px;color:#e8eefc;font:500 15px/1.3 system-ui,sans-serif;max-width:420px}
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

  let stage = null;
  // The video that was in VR last, for the headset going to sleep: that ends the session, sometimes before it is said why.
  let immersed = null;
  globalThis.browser?.runtime?.onMessage.addListener((message) => {
    if (message?.action === 'cueVrAsleep' && immersed && (!immersed.left || Date.now() - immersed.left < 5000)) {
      immersed.asleep = true;
      immersed.video.pause();
    }
  });

  // ---- What Cue's library knows about this page. It answers Cue's own script only, never the page.

  const library = (ask, rest = {}) => (globalThis.browser?.runtime
    ? browser.runtime.sendMessage({ action: 'cueVr', ask, page: location.href, ...rest }).catch(() => null) : Promise.resolve(null));
  let known = null;
  let knownFor = '';
  const nativeGaveUp = new Set(); // Next time the page's own copy of these is shown instead, where the site allows it.
  const chosenHere = new Map(); // A shape somebody chose, for as long as the page stays open.

  async function lookUp(again = false) {
    const page = location.href;
    if (knownFor === page && !again) return known;
    knownFor = page;
    known = null;
    const answer = await library('page');
    if (knownFor === page && answer?.ok) known = answer;
    return known;
  }

  /** The shape to show a video in: what somebody chose for it or for this site, or what Cue makes of it. */
  function shapeFor(video) {
    const is = describe(video);
    const guess = guessName(is);
    const own = chosenHere.get(`${location.href} ${guess}`) || (knownFor === location.href && known &&
      (fromLine(known.chosen) || fromLine(known.sites?.[guess])));
    return { ...is, ...(own ? { ...own, by: 'chosen', flattened: false } : {}), guess };
  }

  function choose(guess, is) {
    chosenHere.set(`${location.href} ${guess}`, is);
    library('shape', { guess, line: lineOf(is) });
  }

  const pageTitle = () => (document.title || location.hostname).replace(/^\(\d+\)\s*/, '').replace(/ - YouTube$/, '').trim().slice(0, 300);

  /** A small picture of what is on show now: one eye of it, and of a round picture the middle. */
  function snapshot(video, is) {
    if (!video || video.readyState < 2 || !video.videoWidth) return '';
    let width = video.videoWidth, height = video.videoHeight, x = 0, y = 0;
    const packing = packingNumber(is.shape, is.packing);
    if (packing === 1) width /= 2;
    if (packing === 2) height /= 2;
    const inside = /^(360|eac)/.test(is.shape) ? [0.3, 0.18] : /^(180|fish)/.test(is.shape) ? [0.15, 0.15] : [0, 0];
    x += width * inside[0]; y += height * inside[1];
    width -= 2 * x; height -= 2 * y;
    if (width / height > 16 / 9) { const was = width; width = height * 16 / 9; x += (was - width) / 2; }
    else { const was = height; height = width * 9 / 16; y += (was - height) / 2; }
    const small = document.createElement('canvas');
    small.width = 480; small.height = 270;
    try {
      const ink = small.getContext('2d', { willReadFrequently: true });
      ink.drawImage(video, x, y, width, height, 0, 0, 480, 270);
      const dots = ink.getImageData(0, 0, 480, 270).data;
      let low = 255, high = 0;
      for (let i = 0; i < dots.length; i += 4 * 97) { low = Math.min(low, dots[i + 1]); high = Math.max(high, dots[i + 1]); }
      return high - low > 40 ? small.toDataURL('image/jpeg', 0.8) : ''; // Not a black or an empty one.
    } catch { return ''; } // The site keeps its pictures to itself. Then the page's own picture is asked for.
  }

  const maySave = () => !!known && !known.private && !/^(video|audio|image)\//.test(document.contentType || '');

  async function save(video, is, seconds = video?.currentTime) {
    const poster = webUrl(video?.poster) || webUrl(document.querySelector('meta[property="og:image"]')?.content);
    const tube = /(^|\.)youtube\.com$/.test(location.hostname) && new URLSearchParams(location.search).get('v');
    const answer = await library('save', {
      title: pageTitle(), picture: snapshot(video, is),
      pictureUrl: tube && /^[\w-]{6,20}$/.test(tube) ? `https://i.ytimg.com/vi/${tube}/hqdefault.jpg` : poster,
      line: lineOf(is), chosen: is.by === 'chosen',
      position: Math.round((seconds || 0) * 1000), length: Number.isFinite(video?.duration) ? Math.round(video.duration * 1000) : -1,
    });
    if (answer?.ok) { known = answer; knownFor = location.href; }
    return !!answer?.ok;
  }

  async function unsave() {
    const answer = await library('forget');
    if (answer?.ok) known = answer;
    return !!answer?.ok;
  }

  /** Where a saved video is taken up again: only when the page itself has not gone on somewhere. */
  const placeFor = (video) => (known?.saved && knownFor === location.href && known.position > 0 &&
    !(video?.currentTime > 20) ? known.position / 1000 : 0);

  let pill = null;
  let pillFor = null;
  let hideTimer = 0;

  function bigVideos() {
    return [...document.querySelectorAll('video')].filter((video) => {
      const box = video.getBoundingClientRect();
      return box.width >= (inFrame ? 400 : 240) && box.height >= (inFrame ? 225 : 135) && (video.readyState >= 1 || video.mediaKeys);
    });
  }

  function makePill() {
    const host = document.createElement('div');
    const shadow = host.attachShadow({ mode: 'closed' });
    addStyle(shadow);
    pill = document.createElement('div');
    pill.className = 'cue-vr-pill';
    pill.addEventListener('mousedown', (event) => event.preventDefault()); // Whatever the page had in focus keeps it.
    pill.addEventListener('pointerenter', () => clearTimeout(hideTimer));
    pill.addEventListener('pointerleave', () => hidePill(3500));
    shadow.appendChild(pill);
    document.documentElement.appendChild(host);
  }

  function hidePill(after) {
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => {
      if (pill) { pill.style.opacity = '0'; pill.style.pointerEvents = 'none'; }
    }, after);
  }

  function watchLabel(video) {
    if (!video) return '';
    const is = shapeFor(video);
    const from = placeFor(video);
    return ['Watch in VR', is.flattened ? '2D version' : is.shape === 'flat' ? '' : shapeWords(is), from ? `from ${clock(from)}` : ''].filter(Boolean).join(' \u00b7 ');
  }

  // Something Cue has to say stays until it has been read, whatever the page does meanwhile.
  const telling = () => !!pill?.dataset.telling && pill.style.opacity === '1';

  function fillPill() {
    const video = pillFor;
    delete pill.dataset.telling;
    pill.replaceChildren();
    if (!video) {
      pill.append(button('Playlist', () => openScreen(null, { playlist: true })));
      return;
    }
    if (video.mediaKeys) {
      pill.append(Object.assign(document.createElement('p'), { textContent: 'This site only allows its own player.' }),
        button('Fill the window', () => openVr(video)));
      return;
    }
    const watch = button(watchLabel(video), (event) => { if (event.isTrusted) openScreen(video, { click: event }); });
    watch.dataset.watch = '';
    pill.append(watch);
    if (maySave()) {
      const keep = button(known.saved ? 'Saved' : 'Save', async (event) => {
        if (!event.isTrusted) return;
        keep.textContent = known.saved ? 'Save' : 'Saved';
        if (known.saved) await unsave(); else if (!await save(video, shapeFor(video))) keep.textContent = 'Not saved';
        keep.toggleAttribute('data-on', !!known?.saved);
      });
      keep.toggleAttribute('data-on', !!known.saved);
      pill.append(keep);
    }
    pill.append(button('More', () => openScreen(video)));
  }

  function placePill(video) {
    if (!pill) makePill();
    const page = location.href;
    if (pillFor !== video || pill.dataset.page !== page || pill.dataset.telling) {
      pillFor = video;
      pill.dataset.page = page;
      fillPill();
      lookUp().then(() => { if (pillFor === video && location.href === page && !pill.dataset.telling) fillPill(); });
    } else {
      const watch = pill.querySelector('[data-watch]');
      const label = watchLabel(video);
      if (watch && watch.textContent !== label) watch.textContent = label;
    }
    const box = video?.getBoundingClientRect() || { left: 8, top: 8 };
    pill.style.left = `${Math.max(8, box.left + 12)}px`;
    pill.style.top = `${Math.max(8, box.top + 12)}px`;
    pill.style.opacity = '1';
    pill.style.pointerEvents = 'auto';
    // A VR video says so for longer, and one from the library until it is opened.
    hidePill(!video || (known?.saved && placeFor(video)) ? 20000 : describe(video).by === 'none' ? 3500 : 9000);
  }

  /** Something went wrong before anything was shown: said on the page, which is as it was. */
  function tellOnPage(text, video) {
    if (!pill) makePill();
    pillFor = video;
    pill.dataset.telling = '1';
    pill.replaceChildren(Object.assign(document.createElement('p'), { textContent: text }),
      button('Try again', (event) => { if (event.isTrusted) openScreen(video, { click: event }); }),
      button('More', () => openScreen(video)));
    const box = video?.getBoundingClientRect() || { left: 8, top: 8 };
    pill.style.left = `${Math.max(8, box.left + 12)}px`;
    pill.style.top = `${Math.max(8, box.top + 12)}px`;
    pill.style.opacity = '1';
    pill.style.pointerEvents = 'auto';
    hidePill(15000);
  }

  document.addEventListener('pointermove', (event) => {
    if (stage || telling()) return;
    const hit = bigVideos().find((video) => {
      const box = video.getBoundingClientRect();
      return event.clientX >= box.left && event.clientX <= box.right && event.clientY >= box.top && event.clientY <= box.bottom;
    });
    if (hit) placePill(hit);
  }, { passive: true, capture: true });
  document.addEventListener('play', (event) => {
    if (!stage && !telling() && event.target instanceof HTMLVideoElement && bigVideos().includes(event.target)) placePill(event.target);
  }, true);

  // A video opened from the library, or one that is plainly VR, is offered without anything having to be found first.
  function offer() {
    if (stage || pill?.style.opacity === '1') return;
    const video = bigVideos()[0];
    if (!video) return;
    lookUp().then((about) => {
      if (!stage && !telling() && video.isConnected && (about?.saved || describe(video).by !== 'none')) placePill(video);
    });
  }
  document.addEventListener('loadedmetadata', offer, true);
  offer();

  if (!inFrame) {
    if (advertisedFeed() || inlineFeed() || /\.m3u8$/i.test(location.pathname)) placePill(null);
    document.addEventListener('pointermove', (event) => {
      if (!stage && event.isTrusted && event.clientX < 110 && event.clientY < 65 && !bigVideos().length) placePill(null);
    }, { passive: true });
  }

  function openVr(video) {
    const target = video;
    const ask = target.requestFullscreen || target.mozRequestFullScreen;
    if (ask && !document.fullscreenElement) {
      try { Promise.resolve(ask.call(target)).catch(() => {}); } catch {}
    }
  }

  // ------------------------------------------------------------------ GPU VR Cinema & MR Shader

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
      vec4 c = gradeAndKey(pixel(tc), packedUv(q, eye));
      if (keyMode == 6 && outputMode == 0) {
        // A fisheye film leaves its corners empty. Each eye's outline is there, at two fifths of its size:
        // the left one round the middle of the top and bottom edges, the right one round the four corners.
        vec2 m = vec2(q.x + (packing > 0 ? (eye * 2.0 - 1.0) * stereoShift : 0.0), q.y) - 0.5;
        float a = pixel(fract(vec2(m.x * 0.2 + 0.5 * (1.0 - eye), m.y * 0.4))).r;
        c = vec4(c.rgb * a, a);
      }
      return c;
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

  function openScreen(originalVideo, { playlist: startWithPlaylist = false, click: immersiveClick = null } = {}) {
    // Straight into VR from the button on the video, and straight back to the page afterwards.
    const direct = !!immersiveClick;
    let video = originalVideo || document.createElement('video');
    if (stage) return;
    const host = document.createElement('div');
    const shadow = host.attachShadow({ mode: 'closed' });
    addStyle(shadow);
    clearTimeout(hideTimer);
    if (pill) { pill.style.opacity = '0'; pill.style.pointerEvents = 'none'; }
    let first = shapeFor(video);

    const view = {
      shape: first.shape,
      yaw: 0, pitch: 0, fov: 1.55, zoom: 1, panX: 0, panY: 0,
      lensScale: first.lens, barrel: 0, eyeSwap: first.swap, stereoShift: 0, ipd: 1, packing: first.packing,
      keyColor: [0, 1, 0], auto: false, autoShift: 0,
      brightness: 1.0, contrast: 1.0, saturation: 1.0,
      keyMode: first.cut, keySim: 0.14, keySmooth: 0.12, keyDespill: 0.65,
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
      keepShape();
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
        keepShape();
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

    const shapeNow = () => ({ shape: view.shape, packing: ['mono', 'sbs', 'tb'][stereoPacking()], swap: Number(!!view.eyeSwap), lens: view.lensScale, cut: view.keyMode === 5 ? 0 : view.keyMode });
    function keepShape() {
      if (!currentMedia) choose(first.guess, shapeNow());
    }

    // While a video plays in VR nothing else on this page may start, or there would be two sounds.
    const quieten = (event) => {
      const other = event.target;
      if (other instanceof HTMLMediaElement && (native || other !== video)) other.pause();
    };
    let quieted = [];
    const oneSound = (on) => {
      document[on ? 'addEventListener' : 'removeEventListener']('play', quieten, true);
      if (on) {
        quieted = [...document.querySelectorAll('video, audio')].filter((other) => other !== video && !other.paused && !other.muted);
        quieted.forEach((other) => other.pause());
      } else {
        quieted.forEach((other) => { if (other.isConnected) other.play().catch(() => {}); });
        quieted = [];
      }
    };

    /** The page as it was before: the video where it was left, playing only if it was playing here and there. */
    function goOnFrom(seconds, playing) {
      if (closed || !video) return;
      const end = video.duration;
      if (Number.isFinite(seconds) && seconds >= 0 && end !== Infinity && Math.abs(video.currentTime - seconds) > 0.3) {
        video.currentTime = end > 1 ? Math.min(seconds, end - 0.5) : seconds;
      }
      if (playing) video.play().catch(() => {}); else video.pause();
    }

    function fail(text) {
      if (!direct || closed) return say(text);
      close();
      tellOnPage(text, originalVideo);
    }

    function showNativeState(message) {
      if (message?.action !== 'cueCinemaState' || native?.id !== message.id) return;
      if (message.state === 'save') {
        const line = fromLine(message.line);
        if (line && first.guess) chosenHere.set(`${location.href} ${first.guess}`, line);
        save(video, shapeFor(video), message.position / 1000);
      } else if (message.state === 'playing') {
        clearTimeout(nativeTimeout);
        btnNative.toggleAttribute('data-on', true);
        note.style.display = 'none';
      } else {
        finishNative(message.state, message);
      }
    }

    async function toggleNative(event, picker = false) {
      if (!event.isTrusted || !globalThis.browser?.runtime || entering || closed || xrSession) return;
      if (native) return stopNative();
      const url = webUrl(currentMedia?.url || video.currentSrc);
      if (!picker && (!url?.startsWith('https:') || video.mediaKeys || video.srcObject)) {
        return say('Native VR needs an unprotected, direct HTTPS media URL. Site sign-ins and browser-only streams stay in the web player.');
      }
      const id = Array.from(crypto.getRandomValues(new Uint32Array(4)), (part) => part.toString(16).padStart(8, '0')).join('');
      native = { id, video, playing: !video.paused, picker, url };
      const from = picker ? 0 : placeFor(video) || video.currentTime;
      video.pause();
      oneSound(true);
      btnNative.textContent = 'Exit Native';
      say(picker ? 'Choose a video from Movies or another file provider.' : 'Opening in VR\u2026');
      if (!picker) nativeTimeout = setTimeout(() => {
        if (native?.id === id) {
          browser.runtime.sendMessage({ action: 'cueCinemaStop', id }).catch(() => {});
          finishNative('late');
        }
      }, 22000);
      try {
        const response = await browser.runtime.sendMessage({ action: picker ? 'cueCinemaPick' : 'cueCinemaPlay', id, url, page: location.href,
          position: Math.round(from * 1000), paused: false,
          title: pageTitle(), guess: currentMedia ? '' : first.guess, chosen: first.by === 'chosen' || !direct, savable: !currentMedia && !picker, limitMbps, agent: navigator.userAgent, muted: video.muted, volume: video.volume,
          hls: !picker && /\.m3u8($|[?#])/i.test(url), optics: optics() });
        if (!response?.ok && native?.id === id) finishNative(response?.why || 'refused');
      } catch {
        if (native?.id === id) finishNative('refused');
      }
    }

    function finishNative(state, message = {}) {
      const prior = native;
      if (!prior) return;
      native = null;
      oneSound(false);
      clearTimeout(nativeTimeout);
      btnNative.textContent = '⚡ Native VR';
      btnNative.toggleAttribute('data-on', false);
      note.style.display = 'none';
      const line = fromLine(message.line);
      if (line && first.guess) chosenHere.set(`${location.href} ${first.guess}`, line);
      if (prior.video === video) {
        goOnFrom(prior.picker || message.position === undefined ? NaN : message.position / 1000,
          prior.playing && !['asleep', 'ended'].includes(state) && message.playing !== false);
      }
      if (['error', 'late'].includes(state) && prior.url) nativeGaveUp.add(prior.url);
      lookUp(true);
      const why = {
        blocked: 'Cue Shield stopped this video\u2019s address, so it stays on the page.',
        late: 'This video took too long to open in VR. It goes on here on the page.',
        refused: 'Cue could not open this video in VR just now. It goes on here on the page.',
      }[state];
      if (why) fail(why);
      else if (direct) close(); // Whatever else went wrong, Cue has said it in front of the page.
      else if (state === 'error') say('The headset could not play this source. Web playback is available.');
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
      keepShape();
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
      if (mode !== 5) keepShape();
      keyButtons.forEach((control) => control.toggleAttribute('data-on', Number(control.dataset.km) === mode));
      btnPick.toggleAttribute('data-on', mode === 5);
    };
    const keyButtons = KEY_MODES.map((mode) => {
      const control = button(mode.label, () => selectKey(mode.id));
      control.dataset.km = String(mode.id);
      control.toggleAttribute('data-on', mode.id === view.keyMode);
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
    if (direct) bar.style.display = 'none';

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
    let uploaded = false;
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
    // A flat 3D film that squeezes both eyes into one ordinary frame is pulled back, as the player for files does.
    function squeeze(ratio) {
      if (!view.shape.startsWith('flat')) return 1;
      return stereoPacking() === 1 && ratio < 2.5 ? 2 : stereoPacking() === 2 && ratio > 1.2 ? 0.5 : 1;
    }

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
    bindVideo(video);
    addEventListener('pagehide', close, { once: true });
    globalThis.browser?.runtime?.onMessage.addListener(showNativeState);

    if (immersiveClick) watchVr(immersiveClick);

    function watchVr(event) {
      if (!event.isTrusted || entering || closed || native || xrSession) return;
      if (video.mediaKeys) {
        close();
        return openVr(originalVideo);
      }
      const source = currentMedia?.url || video.currentSrc || '';
      if (/^https:.*\.(mp4|m4v|webm|m3u8|mpd)(?:[?#]|$)/i.test(source) && !video.srcObject && !nativeGaveUp.has(source) && globalThis.browser?.runtime) {
        return toggleNative(event);
      }
      return enterImmersive();
    }

    /** A video nobody has started yet has no picture to show. */
    async function started() {
      if (video.readyState >= 2 && video.videoWidth) return true;
      say('Starting the video\u2026');
      video.play().catch(() => {});
      const until = performance.now() + 4000;
      while (!closed && performance.now() < until && !(video.readyState >= 2 && video.videoWidth)) {
        await new Promise((resolve) => { setTimeout(resolve, 100); });
      }
      note.style.display = 'none';
      return video.readyState >= 2 && !!video.videoWidth;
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
        if (closed) return;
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
      if (video.videoWidth * video.videoHeight > 16777216) {
        failedSource = { video, src: source, width: video.videoWidth, height: video.videoHeight };
        say('Use Native VR for high-resolution direct video, or lower the site resolution for this canvas.');
        return false;
      }
      if (video.videoWidth > gl.getParameter(gl.MAX_TEXTURE_SIZE) || video.videoHeight > gl.getParameter(gl.MAX_TEXTURE_SIZE)) {
        failedSource = { video, src: source };
        say('This video exceeds the WebGL texture limit. Try a smaller encoding or Cue fullscreen.');
        return false;
      }
      const stats = video.getVideoPlaybackQuality?.();
      const key = `${source}|${stats?.totalVideoFrames || video.currentTime}|${video.videoWidth}|${video.videoHeight}`;
      if (uploaded && !mediaChanged && key === uploadKey) return true;
      try {
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video);
        uploaded = true;
        mediaChanged = false;
        uploadKey = key;
        return true;
      } catch {
        uploaded = false;
        failedSource = { video, src: source };
        say('This site restricts access to its video pixels. Open Cue fullscreen or use the site player.');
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
      gl.uniform1f(where.videoAspect, video.videoWidth / video.videoHeight * squeeze(video.videoWidth / video.videoHeight));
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
      if (native || entering) return;
      if (gl.isContextLost()) return;
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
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
      if (document.fullscreenElement) return fail('Leave full screen first, then choose Watch in VR.');
      const playing = !video.paused;
      let session;
      let mode = view.keyMode > 0 ? 'immersive-ar' : 'immersive-vr';
      entering = true;
      try {
        if (!await started()) return fail('This video has not started. Press play on the page, then choose Watch in VR.');
        if (!gl || gl.isContextLost() || !program || !upload()) {
          return fail(failedSource ? 'This site keeps its pictures to its own player. Use the player\u2019s own VR button if it has one.' : 'Cue could not draw this video.');
        }
        if (!navigator.xr) return fail('This device has no VR for web pages.');
        const wanted = { optionalFeatures: ['local', 'hand-tracking'] };
        session = await navigator.xr.requestSession(mode, wanted).catch((refused) => {
          if (mode !== 'immersive-ar') throw refused;
          mode = 'immersive-vr';
          return navigator.xr.requestSession(mode, wanted);
        });
        if (closed || xrSession) { await session.end(); return; }
        xrSession = session;
        cancelAnimationFrame(frame);
        const state = immersed = { video, left: 0, asleep: false };
        library('in');
        const from = placeFor(video);
        if (from) video.currentTime = from;
        if (video.paused) video.play().catch(() => {});
        oneSound(true);
        const finished = () => session.end().catch(() => {});
        video.addEventListener('ended', finished);
        const place = () => {
          if (known?.saved) library('place', { position: Math.round(video.currentTime * 1000), length: Number.isFinite(video.duration) ? Math.round(video.duration * 1000) : -1 });
        };
        const keeping = setInterval(place, 10000);
        let controls = null;
        session.addEventListener('end', () => {
          if (xrSession !== session) return;
          xrSession = null;
          state.left = Date.now();
          clearInterval(keeping);
          video.removeEventListener('ended', finished);
          oneSound(false);
          controls?.drop();
          if (program && !gl.isContextLost()) gl.useProgram(program);
          if (!playing || state.asleep || document.hidden) video.pause();
          place();
          library('out');
          slPitch.__set(Math.round(view.pitch * 180 / Math.PI));
          slShift.__set(view.stereoShift);
          slBarrel.__set(view.barrel);
          slIpd.__set(view.ipd);
          btnEyeSwap.toggleAttribute('data-on', !!view.eyeSwap);
          mark();
          if (closed) return;
          if (direct) close();
          else frame = requestAnimationFrame(draw);
        }, { once: true });
        session.addEventListener('squeeze', () => session.end().catch(() => {}));
        await gl.makeXRCompatible();
        if (closed || xrSession !== session || gl.isContextLost()) return;
        const layer = new XRWebGLLayer(session, gl, { alpha: true, depth: false, antialias: false });
        session.updateRenderState({ baseLayer: layer });
        const reference = await session.requestReferenceSpace('local');
        if (closed || xrSession !== session) return;
        let recenter = true;
        let seeRoom = true;
        controls = makeControls(gl, session, reference, {
          title: pageTitle,
          note: () => (first.flattened && view.shape === 'flat' ? 'YouTube\u2019s own 2D version' : ''),
          playing: () => !video.paused,
          toggle: () => { if (video.paused) video.play().catch(() => {}); else video.pause(); },
          position: () => video.currentTime,
          length: () => (Number.isFinite(video.duration) ? video.duration : -1),
          seek: (seconds, rough) => { if (rough && video.fastSeek) video.fastSeek(seconds); else video.currentTime = seconds; },
          muted: () => video.muted || video.volume === 0,
          mute: () => { video.muted = !video.muted; if (!video.muted && video.volume < 0.05) video.volume = 0.5; },
          volume: () => video.volume,
          setVolume: (volume) => { video.volume = volume; video.muted = volume <= 0; },
          shape: () => view.shape,
          packing: stereoPacking,
          setShape: (shape) => {
            view.shape = shape;
            view.packing = null;
            view.fov = 1.55; view.zoom = 1;
            keepShape();
          },
          otherEyes: () => { view.packing = stereoPacking() === 1 ? 'tb' : 'sbs'; keepShape(); },
          swapEyes: () => { view.eyeSwap = view.eyeSwap ? 0 : 1; keepShape(); },
          lying: () => view.lyingDown,
          lie: () => { view.lyingDown = !view.lyingDown; recenter = true; },
          recentre: () => { recenter = true; },
          room: () => (mode === 'immersive-ar' ? seeRoom : null),
          toggleRoom: () => { seeRoom = !seeRoom; },
          cut: () => view.keyMode,
          setCut: (cutOut) => { selectKey(cutOut); },
          saved: () => (maySave() && !currentMedia ? !!known.saved : null),
          keep: () => (known.saved ? unsave() : save(video, { ...shapeNow(), by: chosenHere.size ? 'chosen' : first.by })),
          close: () => session.end().catch(() => {}),
        });
        gl.useProgram(program);
        const stickClicks = new WeakMap();
        const drawXr = (now, xrFrame) => {
          if (closed || xrSession !== session) return;
          try {
            if (gl.isContextLost() || !layer.framebuffer) return session.end().catch(() => {});
            drawEyes(now, xrFrame);
            if (!closed && xrSession === session) session.requestAnimationFrame(drawXr);
          } catch {
            session.end().catch(() => {});
          }
        };
        const drawEyes = (now, xrFrame) => {
          const pose = xrFrame.getViewerPose(reference);
          if (!pose) return;
          if (recenter) {
            const rotation = pose.transform.matrix;
            // Lying down, the way up is where the face points: the film is tipped to meet it.
            view.yaw = view.lyingDown ? Math.atan2(rotation[4], -rotation[6]) || 0 : Math.atan2(-rotation[8], rotation[10]);
            view.pitch = view.lyingDown ? Math.max(-1.4, Math.min(1.4, -Math.asin(Math.max(-1, Math.min(1, -rotation[9]))))) : 0;
            recenter = false;
          }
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
          const ready = upload();
          if (ready) stabilize(now);
          gl.bindFramebuffer(gl.FRAMEBUFFER, layer.framebuffer);
          gl.clearColor(0, 0, 0, mode === 'immersive-ar' && seeRoom ? 0 : 1);
          gl.clear(gl.COLOR_BUFFER_BIT);
          controls?.follow(now, xrFrame, pose);
          gl.bindTexture(gl.TEXTURE_2D, texture);
          if (!ready && !controls?.shown()) return;
          for (const eye of pose.views) {
            const viewport = layer.getViewport(eye);
            if (!viewport) continue;
            gl.viewport(viewport.x, viewport.y, viewport.width, viewport.height);
            if (ready) render(viewport.width, viewport.height, eye, pose.transform.position);
            if (controls?.shown()) {
              controls.draw(eye);
              gl.useProgram(program);
              gl.bindTexture(gl.TEXTURE_2D, texture);
            }
          }
        };
        note.style.display = 'none';
        session.requestAnimationFrame(drawXr);
      } catch {
        await session?.end().catch(() => {});
        if (!closed) {
          fail(inFrame ? 'This video sits inside another page. Open it on its own page to watch it in VR.' : 'Cue could not start VR for this video. Try again.');
          if (!playing) originalVideo?.pause?.();
        }
      } finally { entering = false; }
    }

    function say(text) { note.textContent = text; note.style.display = 'block'; }

    function close() {
      if (closed) return;
      if (native) stopNative();
      if (closed) return; // Coming back from the native player closes it as well.
      closed = true;
      oneSound(false);
      cancelAnimationFrame(frame);
      sourceRequest?.abort();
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

  // ------------------------------------------------------------------ the bar in front of the viewer

  const BAR_VERTEX = `
    attribute vec2 p; varying vec2 uv; uniform mat4 place;
    void main() { uv = p * 0.5 + 0.5; gl_Position = place * vec4(p, 0.0, 1.0); }`;
  const BAR_FRAGMENT = `
    precision highp float; varying vec2 uv; uniform sampler2D face; uniform int kind; uniform vec4 ink;
    void main() {
      if (kind == 0) { gl_FragColor = texture2D(face, vec2(uv.x, 1.0 - uv.y)); return; }
      float a = kind == 1 ? 1.0 - smoothstep(0.75, 1.0, length(uv - 0.5) * 2.0) : 1.0 - abs(uv.x - 0.5) * 2.0;
      gl_FragColor = vec4(ink.rgb, 1.0) * ink.a * a;
    }`;

  const BAR_WIDE = 980, BAR_HIGH = 300, BAR_FINE = 1.5;
  const BAR_METRES = 1.45;
  const BAR_IDLE = 4000;

  // Controls for a video shown by the page itself, where there is no Android view to put in front of the viewer.
  // Hidden while watching: a trigger or a pinch shows them, on the bar it works them, beside it it puts them away.
  function makeControls(gl, session, reference, player) {
    const half = [BAR_METRES / 2, BAR_METRES * BAR_HIGH / BAR_WIDE / 2];
    const program = makeProgram(gl, BAR_VERTEX, BAR_FRAGMENT);
    const where = Object.fromEntries(['place', 'face', 'kind', 'ink'].map((name) => [name, gl.getUniformLocation(program, name)]));
    const face = gl.createTexture();
    const paper = document.createElement('canvas');
    paper.width = BAR_WIDE * BAR_FINE;
    paper.height = BAR_HIGH * BAR_FINE;
    const ink = paper.getContext('2d');
    let visible = true;
    let axes = null; // Where the bar stands; set again every time it is shown.
    let awake = performance.now();
    let pressed = awake;
    let choosing = false;
    let drag = null;
    let spots = [];
    let drawn = '';
    let pointers = [];

    const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const mix = (a, b, k) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
    const unit = (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

    function stand(m) {
      const head = [m[12], m[13], m[14]];
      let ahead = [-m[8], -m[9], -m[10]];
      let up = [m[4], m[5], m[6]];
      if (Math.abs(ahead[1]) < 0.75) { ahead = unit([ahead[0], 0, ahead[2]]); up = [0, 1, 0]; }
      const middle = mix(mix(head, ahead, 1.6), up, -0.5);
      const z = unit(mix(head, middle, -1));
      const x = unit(cross(up, z));
      axes = { middle, x, y: cross(z, x), z };
    }

    function rayOf(input, xrFrame) {
      const pose = input.targetRaySpace && xrFrame.getPose(input.targetRaySpace, reference);
      if (!pose) return null;
      const m = pose.transform.matrix;
      return { from: [m[12], m[13], m[14]], along: unit([-m[8], -m[9], -m[10]]) };
    }

    /** Where a ray meets the bar, in the bar's own units, or null beside it. A held slider may be left at its ends. */
    function meet(ray, loose = false) {
      if (!axes || !ray) return null;
      const towards = dot3(ray.along, axes.z);
      if (Math.abs(towards) < 1e-4) return null;
      const far = dot3(mix(axes.middle, ray.from, -1), axes.z) / towards;
      if (far <= 0) return null;
      const point = mix(ray.from, ray.along, far);
      const off = mix(point, axes.middle, -1);
      const x = (dot3(off, axes.x) / half[0] + 1) / 2 * BAR_WIDE;
      const y = (1 - dot3(off, axes.y) / half[1]) / 2 * BAR_HIGH;
      return loose || (x >= 0 && x <= BAR_WIDE && y >= 0 && y <= BAR_HIGH) ? { x, y, point } : null;
    }

    const spotAt = (at) => at && spots.find((spot) => at.x >= spot.x && at.x <= spot.x + spot.w && at.y >= spot.y && at.y <= spot.y + spot.h);
    const along = (spot, at) => Math.max(0, Math.min(1, (at.x - spot.from) / (spot.to - spot.from)));

    function began(event) {
      awake = pressed = performance.now();
      if (!visible) { visible = true; choosing = false; axes = null; return; }
      const at = meet(rayOf(event.inputSource, event.frame));
      if (!at) { visible = false; drag = null; return; }
      const spot = spotAt(at);
      if (!spot) return;
      if (spot.slide) {
        drag = { input: event.inputSource, spot, at: along(spot, at) };
        spot.slide(drag.at, true);
      } else spot.press();
    }
    function ended(event) {
      if (drag?.input !== event.inputSource) return;
      drag.spot.slide(drag.at, false);
      drag = null;
      awake = performance.now();
    }
    session.addEventListener('selectstart', began);
    session.addEventListener('selectend', ended);

    function lay() {
      const list = [];
      const row = (y, items) => {
        const gap = 10, h = 62;
        const units = items.reduce((sum, item) => sum + (item.wide || 1), 0);
        const each = (BAR_WIDE - 40 - gap * (items.length - 1)) / units;
        let x = 20;
        for (const item of items) {
          const w = each * (item.wide || 1);
          list.push({ ...item, x, y, w, h, from: x + 16, to: x + w - 16 });
          x += w + gap;
        }
      };
      if (choosing) {
        const shape = (id) => ({ label: SHAPES.find((entry) => entry.id === id).label, on: player.shape() === id, press: () => player.setShape(id) });
        row(76, ['flat', 'flat-sbs', 'flat-tb', '180', '180-sbs'].map(shape));
        row(148, ['360', '360-tb', 'fisheye', 'fisheye-sbs', 'eac-360'].map(shape));
        row(220, [
          { label: ['Eyes: one picture', 'Eyes: side by side', 'Eyes: top and bottom'][player.packing()], wide: 1.4, press: player.otherEyes },
          { label: 'Swap eyes', press: player.swapEyes },
          { label: `Cut out: ${{ 1: 'green', 2: 'blue', 3: 'black', 4: 'packed', 5: 'colour', 6: 'corners' }[player.cut()] || 'off'}`, wide: 1.2,
            press: () => { const order = [0, 1, 2, 3, 6]; player.setCut(order[(order.indexOf(player.cut()) + 1) % order.length]); } },
          { label: 'Done', on: true, press: () => { choosing = false; } },
        ]);
        return list;
      }
      const long = player.length();
      if (long > 0) {
        list.push({ bar: 'seek', x: 110, y: 72, w: BAR_WIDE - 220, h: 56, from: 126, to: BAR_WIDE - 126, value: () => player.position() / long,
          slide: (share, more) => { if (!more) player.seek(share * long); } });
      }
      const step = (seconds) => () => player.seek(Math.max(0, Math.min(long > 0 ? long - 0.5 : Infinity, player.position() + seconds)));
      row(148, [
        { label: 'Back 10 s', press: step(-10) },
        { label: player.playing() ? 'Pause' : 'Play', on: true, press: player.toggle },
        { label: 'On 30 s', press: step(30) },
        { label: player.muted() ? 'Sound on' : 'Mute', press: player.mute },
        { bar: 'volume', wide: 1.5, value: () => (player.muted() ? 0 : player.volume()), slide: (share) => player.setVolume(share) },
      ]);
      const saved = player.saved(), room = player.room();
      row(220, [
        { label: 'Shape', press: () => { choosing = true; } },
        { label: 'Lying down', on: player.lying(), press: player.lie },
        { label: 'Recentre', press: player.recentre },
        ...(room === null ? [] : [{ label: 'Room', on: room, press: player.toggleRoom }]),
        ...(saved === null ? [] : [{ label: saved ? 'Saved' : 'Save', on: saved, press: player.keep }]),
        { label: 'Leave VR', leave: true, press: player.close },
      ]);
      return list;
    }

    function paint() {
      spots = lay();
      const hot = pointers.map((pointer) => spots.indexOf(spotAt(pointer.at))).filter((index) => index >= 0);
      const value = (spot) => (drag && drag.spot.bar === spot.bar ? drag.at : Math.max(0, Math.min(1, spot.value())));
      const seconds = drag?.spot.bar === 'seek' ? drag.at * player.length() : player.position();
      const now = JSON.stringify([choosing, hot, Math.floor(seconds), Math.floor(player.length()), player.title(), player.note(),
        spots.map((spot) => [spot.label, spot.on, spot.bar && Math.round(value(spot) * 400)])]);
      if (now === drawn) return;
      drawn = now;
      ink.setTransform(BAR_FINE, 0, 0, BAR_FINE, 0, 0);
      ink.clearRect(0, 0, BAR_WIDE, BAR_HIGH);
      const box = (x, y, w, h, r, colour) => { ink.fillStyle = colour; ink.beginPath(); ink.roundRect(x, y, w, h, r); ink.fill(); };
      const text = (words, x, y, size, align, colour, width) => {
        ink.font = `600 ${size}px system-ui, sans-serif`;
        ink.textAlign = align; ink.textBaseline = 'middle'; ink.fillStyle = colour;
        let shown = words;
        while (width && shown.length > 4 && ink.measureText(shown).width > width) shown = `${shown.slice(0, -2).trimEnd()}\u2026`;
        ink.fillText(shown, x, y);
      };
      box(0, 0, BAR_WIDE, BAR_HIGH, 30, 'rgba(12,17,27,0.94)');
      const aside = choosing ? 'Which way does it look right?' : player.note();
      text(player.title(), 28, 40, 24, 'left', '#f3f6ff', aside ? 560 : BAR_WIDE - 56);
      if (aside) text(aside, BAR_WIDE - 28, 40, 20, 'right', '#b9c6e6', 340);
      if (!choosing) {
        text(clock(seconds), 28, 100, 22, 'left', '#dce4f7');
        if (player.length() > 0) text(clock(player.length()), BAR_WIDE - 28, 100, 22, 'right', '#dce4f7');
        else text('Live', 126, 100, 22, 'left', '#b9c6e6');
      }
      spots.forEach((spot, index) => {
        const over = hot.includes(index);
        if (spot.bar) {
          const middle = spot.y + spot.h / 2, wide = spot.to - spot.from;
          box(spot.from, middle - 5, wide, 10, 5, over ? 'rgba(255,255,255,0.4)' : 'rgba(255,255,255,0.24)');
          box(spot.from, middle - 5, Math.max(10, wide * value(spot)), 10, 5, '#ea580c');
          ink.fillStyle = '#fff'; ink.beginPath(); ink.arc(spot.from + wide * value(spot), middle, over ? 15 : 12, 0, 7); ink.fill();
          return;
        }
        box(spot.x, spot.y, spot.w, spot.h, 18, spot.on ? (over ? '#ea580c' : '#c2410c') : over ? 'rgba(255,255,255,0.3)' : 'rgba(255,255,255,0.12)');
        text(spot.label, spot.x + spot.w / 2, spot.y + spot.h / 2 + 1, 22, 'center', '#fff', spot.w - 16);
      });
      gl.bindTexture(gl.TEXTURE_2D, face);
      for (const [name, set] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) {
        gl.texParameteri(gl.TEXTURE_2D, name, set);
      }
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, paper);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    }

    function times(a, b) {
      const out = new Float32Array(16);
      for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
        out[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
      }
      return out;
    }
    const sheet = (x, y, z, middle) => [...x, 0, ...y, 0, ...z, 0, ...middle, 1];
    const scaled = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
    let head = [0, 0, 0];

    return {
      shown: () => visible && !!axes,
      follow(now, xrFrame, pose) {
        if (!visible) return;
        const m = pose.transform.matrix;
        head = [m[12], m[13], m[14]];
        if (!axes) stand(m);
        pointers = [];
        for (const input of session.inputSources) {
          const ray = rayOf(input, xrFrame);
          if (!ray) continue;
          const at = meet(ray, drag?.input === input);
          if (drag?.input === input && at) {
            drag.at = along(drag.spot, at);
            drag.spot.slide(drag.at, true);
          }
          pointers.push({ ray, at });
        }
        // A hand resting on the bar trembles, and that is no reason to keep it for ever.
        if (drag || (now - pressed < 3 * BAR_IDLE && pointers.some((pointer) => pointer.at))) awake = now;
        if (now - awake > BAR_IDLE) { visible = false; return; }
        paint();
      },
      draw(eye) {
        const seen = times(eye.projectionMatrix, eye.transform.inverse.matrix);
        const put = (matrix, kind, colour) => {
          gl.uniformMatrix4fv(where.place, false, times(seen, matrix));
          gl.uniform1i(where.kind, kind);
          gl.uniform4fv(where.ink, colour);
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        };
        gl.useProgram(program);
        gl.uniform1i(where.face, 0);
        gl.bindTexture(gl.TEXTURE_2D, face);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        put(sheet(scaled(axes.x, half[0]), scaled(axes.y, half[1]), axes.z, axes.middle), 0, [1, 1, 1, 1]);
        for (const { ray, at } of pointers) {
          const far = at ? Math.hypot(...mix(at.point, ray.from, -1)) : 0.6;
          const middle = mix(ray.from, ray.along, far / 2);
          const side = unit(cross(ray.along, mix(head, middle, -1)));
          put(sheet(scaled(side, 0.003), scaled(ray.along, far / 2), cross(side, ray.along), middle), 2, [1, 1, 1, 0.55]);
          if (at) put(sheet(scaled(axes.x, 0.014), scaled(axes.y, 0.014), axes.z, at.point), 1, [1, 1, 1, 1]);
        }
        gl.disable(gl.BLEND);
      },
      drop() {
        session.removeEventListener('selectstart', began);
        session.removeEventListener('selectend', ended);
        if (gl.isContextLost()) return;
        gl.deleteTexture(face);
        gl.deleteProgram(program);
      },
    };
  }

  function makeProgram(gl, vertex = VERTEX, fragment = FRAGMENT) {
    const compile = (type, source) => {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
      return shader;
    };
    const program = gl.createProgram();
    gl.attachShader(program, compile(gl.VERTEX_SHADER, vertex));
    gl.attachShader(program, compile(gl.FRAGMENT_SHADER, fragment));
    gl.bindAttribLocation(program, 0, 'p'); // The same corners for the picture and for the controls.
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    return program;
  }

})();
