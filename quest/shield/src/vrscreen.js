// Cue for Quest v0.5.0: Pro VR Cinema & MR Entertainment Engine (clean-room).
//
// Works on any HTML5 video on any website, in both Normal tabs and Vanish (zero persistence):
// - 10 projections in one GPU WebGL shader: Flat, 3D SBS, 3D TB, 180, 180 3D, 360, 360 3D,
//   Fisheye 180 (MKX200 / VRCA220), Fisheye 180 3D, and YouTube EAC 360.
// - Optical Comfort controls (HereSphere-inspired): Lying-Down Ceiling Tilt (+38 deg),
//   Pitch/Yaw/FOV, Barrel Distortion / Lens Scale, Eye Swap (L<->R), Horizontal Stereo Shift,
//   Brightness, Contrast, and Saturation.
// - Mixed Reality Passthrough Keying (DeoVR-inspired): Green Screen, Blue Screen, Black Luma,
//   and Alpha-Packed (Right-Half Alpha) with Similarity, Smoothness, and Despill sliders.
// - Open deovr.json auto-detection (reads <link rel="deovr"> / JSON metadata to auto-select
//   projection and stereo format).
// - Playback power tools: A-B Loop, Speed (0.5x-2.0x), -10s/+10s skip, Mute, VR hand-off.
//
// Everything runs locally in this tab's memory: nothing leaves the headset and nothing is stored.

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
    { id: 'fisheye', label: 'Fisheye' },
    { id: 'fisheye-sbs', label: 'Fisheye 3D' },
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

  // Open deovr.json metadata parser (standard public DeoVR schema: screenType, stereoMode, is3d).
  let deoHint = null;
  function parseDeoMeta(obj) {
    if (!obj || typeof obj !== 'object') return null;
    const screen = String(obj.screenType || '').toLowerCase();
    const stereo = String(obj.stereoMode || '').toLowerCase();
    const is3d = obj.is3d === true || obj.is3d === 1 || stereo === 'sbs' || stereo === 'tb' || stereo === 'lr' || stereo === 'rl';
    if (screen.includes('fisheye') || screen.includes('mkx') || screen.includes('vrca')) {
      return is3d ? 'fisheye-sbs' : 'fisheye';
    }
    if (screen === 'dome' || screen === '180') return is3d ? '180-sbs' : '180';
    if (screen === 'sphere' || screen === '360') return (stereo === 'tb' || is3d) ? '360-tb' : '360';
    if (screen === 'flat') return is3d ? (stereo === 'tb' ? 'flat-tb' : 'flat-sbs') : 'flat';
    return null;
  }

  function detectDeoHint() {
    try {
      // Check inline JSON scripts or meta tags exposing DeoVR metadata
      const scripts = document.querySelectorAll('script[type="application/json"], script[type="application/ld+json"]');
      for (const s of scripts) {
        if (!s.textContent || s.textContent.length > 200000) continue;
        if (!s.textContent.includes('screenType') && !s.textContent.includes('stereoMode')) continue;
        try {
          const parsed = JSON.parse(s.textContent);
          const hit = parseDeoMeta(parsed) || (parsed.scenes && parsed.scenes[0] && parsed.scenes[0].list && parseDeoMeta(parsed.scenes[0].list[0]));
          if (hit) { deoHint = hit; return hit; }
        } catch { /* ignore malformed JSON */ }
      }
      const link = document.querySelector('link[rel="deovr"], link[href*="deovr.json"]');
      if (link && link.href && link.href.startsWith(location.origin)) {
        fetch(link.href, { credentials: 'same-origin' })
          .then((r) => (r.ok ? r.json() : null))
          .then((j) => {
            const hit = parseDeoMeta(j) || (j && j.scenes && j.scenes[0] && j.scenes[0].list && parseDeoMeta(j.scenes[0].list[0]));
            if (hit) deoHint = hit;
          })
          .catch(() => {});
      }
    } catch { /* ignore */ }
    return deoHint;
  }
  detectDeoHint();

  // Guess projection from deovr.json hint, video dimensions, and page title/URL.
  function guessShape(video) {
    if (deoHint) return deoHint;
    const w = (video && video.videoWidth) || 0;
    const h = (video && video.videoHeight) || 1;
    const ratio = w / h;
    const words = `${document.title} ${location.href}`.toLowerCase();
    const saysFisheye = /\b(fisheye|mkx200|vrca220|rf5\.2|190 ?deg|200 ?deg)\b/.test(words);
    const says180 = /\b(vr ?180|180 ?(\u00b0|deg|degree|vr)?)\b/.test(words);
    const says360 = /\b(360 ?(\u00b0|deg|degree|vr|video)?)\b/.test(words);
    const saysTb = /\b(tb|ou|over[- ]?under|top[- ]?bottom)\b/.test(words);
    const saysSbs = /\b(sbs|side[- ]?by[- ]?side|3d)\b/.test(words);
    const saysVr = says180 || says360 || saysFisheye || /\b(vr|virtual reality|immersive)\b/.test(words);
    if (saysFisheye) return Math.abs(ratio - 2) < 0.25 || saysSbs ? 'fisheye-sbs' : 'fisheye';
    if (Math.abs(ratio - 2) < 0.12) return says180 ? '180-sbs' : '360';
    if (Math.abs(ratio - 1) < 0.08) return says180 ? '180' : '360-tb';
    if (ratio > 3.2 && (saysVr || saysSbs)) return 'flat-sbs';
    if (saysTb && !says360) return 'flat-tb';
    return saysVr && says360 ? '360' : 'flat';
  }

  // ------------------------------------------------------------------ floating chooser

  const CSS = `
  .cue-vr-pill{position:fixed;z-index:2147483646;display:flex;gap:6px;padding:6px;border-radius:999px;
    background:rgba(10,14,22,.86);backdrop-filter:blur(8px);font:600 15px/1 system-ui,sans-serif;
    box-shadow:0 4px 18px rgba(0,0,0,.45);transition:opacity .2s}
  .cue-vr-pill button,.cue-vr-bar button,.cue-vr-drawer button{all:unset;cursor:pointer;color:#e8eefc;padding:9px 14px;
    border-radius:999px;background:rgba(255,255,255,.09);font:600 14px/1 system-ui,sans-serif;white-space:nowrap}
  .cue-vr-pill button:hover,.cue-vr-bar button:hover,.cue-vr-drawer button:hover{background:rgba(255,255,255,.22)}
  .cue-vr-pill button[data-on],.cue-vr-bar button[data-on],.cue-vr-drawer button[data-on]{background:#2f7cf6;color:#fff}
  .cue-vr-bar button[data-accent]{background:#e53935;color:#fff}
  .cue-vr-stage{position:fixed;inset:0;z-index:2147483647;background:#000;display:flex;flex-direction:column}
  .cue-vr-stage[data-mr="1"]{background:transparent}
  .cue-vr-stage canvas{flex:1;width:100%;min-height:0;touch-action:none;cursor:grab}
  .cue-vr-stage canvas:active{cursor:grabbing}
  .cue-vr-bar{display:flex;flex-wrap:wrap;gap:6px;align-items:center;justify-content:center;padding:8px 10px;
    background:rgba(10,14,22,.94);border-top:1px solid rgba(255,255,255,.08)}
  .cue-vr-drawer{display:none;flex-wrap:wrap;gap:10px 14px;align-items:center;justify-content:center;padding:10px 14px;
    background:rgba(14,19,30,.96);border-top:1px solid rgba(255,255,255,.1);color:#dce4f7;font:500 13px/1.2 system-ui,sans-serif}
  .cue-vr-drawer[data-open="1"]{display:flex}
  .cue-vr-ctrl{display:flex;align-items:center;gap:6px}
  .cue-vr-ctrl input[type="range"]{width:104px;accent-color:#2f7cf6;cursor:pointer}
  .cue-vr-bar .sep{width:1px;height:24px;background:rgba(255,255,255,.2);margin:0 4px}
  .cue-vr-note{position:absolute;left:50%;top:40%;transform:translate(-50%,-50%);max-width:72%;
    color:#e8eefc;font:500 18px/1.4 system-ui,sans-serif;text-align:center;background:rgba(0,0,0,.78);
    padding:18px 22px;border-radius:14px;display:none}
  `;
  let styled = false;
  function addStyle() {
    if (styled) return;
    styled = true;
    const style = document.createElement('style');
    style.textContent = CSS;
    (document.head || document.documentElement).appendChild(style);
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
    addStyle();
    if (!pill) {
      pill = document.createElement('div');
      pill.className = 'cue-vr-pill';
      pill.append(
        button('\u25A3 Cinema / VR Screen', () => pillFor && openScreen(pillFor)),
        button('\u25CE Full VR', () => pillFor && openVr(pillFor)),
      );
      pill.addEventListener('pointerenter', () => clearTimeout(hideTimer));
      document.documentElement.appendChild(pill);
    }
    pillFor = video;
    const box = video.getBoundingClientRect();
    pill.style.left = `${Math.max(8, box.left + 12)}px`;
    pill.style.top = `${Math.max(8, box.top + 12)}px`;
    pill.style.opacity = '1';
    pill.style.pointerEvents = 'auto';
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => {
      if (pill) { pill.style.opacity = '0'; pill.style.pointerEvents = 'none'; }
    }, 3500);
  }

  document.addEventListener('pointermove', (event) => {
    if (stage) return;
    const hit = bigVideos().find((video) => {
      const box = video.getBoundingClientRect();
      return event.clientX >= box.left && event.clientX <= box.right && event.clientY >= box.top && event.clientY <= box.bottom;
    });
    if (hit) placePill(hit);
  }, { passive: true, capture: true });
  document.addEventListener('play', (event) => {
    if (!stage && event.target instanceof HTMLVideoElement && bigVideos().includes(event.target)) placePill(event.target);
  }, true);

  function openVr(video) {
    const target = video;
    const ask = target.requestFullscreen || target.mozRequestFullScreen;
    if (ask) ask.call(target).catch(() => {});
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
    uniform sampler2D tex;
    uniform float yaw, pitch, fov, aspect, videoAspect;
    uniform int shape;
    uniform float zoom;
    uniform vec2 pan;
    uniform float lensScale;     // Barrel/fisheye lens correction (0.75 - 1.30)
    uniform float eyeSwap;       // 0.0 = left/top eye, 1.0 = right/bottom eye
    uniform float stereoShift;   // Horizontal convergence / alignment offset
    uniform float brightness, contrast, saturation;
    uniform int keyMode;         // 0 off, 1 green, 2 blue, 3 black luma, 4 alpha-packed right-half
    uniform float keySim, keySmooth, keyDespill;
    const float PI = 3.14159265;

    vec4 gradeAndKey(vec4 c, vec2 rawUv) {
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
      } else if (keyMode == 4) {
        // Alpha-packed video (left half RGB, right half grayscale alpha matte)
        vec2 alphaUv = vec2(rawUv.x * 0.5 + 0.5, rawUv.y);
        vec3 m = texture2D(tex, alphaUv).rgb;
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
      vec2 eac = atan(sc) * (2.0 / PI) * 0.5 + 0.5;
      float col = mod(face, 3.0);
      float row = floor(face / 3.0);
      return vec2((col + clamp(eac.x, 0.002, 0.998)) / 3.0, (row + clamp(eac.y, 0.002, 0.998)) / 2.0);
    }

    void main(){
      if (shape <= 2) {
        float va = shape == 1 ? videoAspect * 0.5 : (shape == 2 ? videoAspect * 2.0 : videoAspect);
        if (keyMode == 4 && shape == 0) va = videoAspect * 0.5;
        vec2 q = (uv - 0.5) / zoom - pan;
        if (aspect > va) q.x *= aspect / va; else q.y *= va / aspect;
        q += 0.5;
        if (q.x < 0.0 || q.x > 1.0 || q.y < 0.0 || q.y > 1.0) { gl_FragColor = vec4(0.0); return; }
        vec2 sampleUv = vec2(q.x, 1.0 - q.y);
        if (shape == 1) sampleUv.x = sampleUv.x * 0.5 + eyeSwap * 0.5 + stereoShift;
        else if (shape == 2) sampleUv.y = sampleUv.y * 0.5 + eyeSwap * 0.5;
        else if (keyMode == 4) sampleUv.x *= 0.5;
        gl_FragColor = gradeAndKey(texture2D(tex, clamp(sampleUv, 0.0, 1.0)), vec2(q.x, 1.0 - q.y));
        return;
      }

      float t = tan(fov * 0.5);
      vec3 d = normalize(vec3((uv.x - 0.5) * 2.0 * t * aspect, (uv.y - 0.5) * 2.0 * t, -1.0));
      float cp = cos(pitch), sp = sin(pitch);
      d = vec3(d.x, d.y * cp - d.z * sp, d.y * sp + d.z * cp);
      float cy = cos(yaw), sy = sin(yaw);
      d = vec3(d.x * cy + d.z * sy, d.y, -d.x * sy + d.z * cy);

      if (shape == 9) {
        vec2 eUv = sampleEac(d);
        gl_FragColor = gradeAndKey(texture2D(tex, eUv), eUv);
        return;
      }

      if (shape == 7 || shape == 8) {
        // Equidistant Fisheye 180 (MKX200 / VRCA220 lens projection)
        float theta = acos(clamp(-d.z, -1.0, 1.0));
        float maxAngle = (PI * 0.5) * lensScale;
        if (theta > maxAngle) { gl_FragColor = vec4(0.0); return; }
        float r = (theta / maxAngle) * 0.5;
        float phi = atan(d.y, d.x);
        vec2 fUv = vec2(0.5 + r * cos(phi), 0.5 - r * sin(phi));
        if (fUv.x < 0.0 || fUv.x > 1.0 || fUv.y < 0.0 || fUv.y > 1.0) { gl_FragColor = vec4(0.0); return; }
        vec2 sUv = fUv;
        if (shape == 8) sUv.x = sUv.x * 0.5 + eyeSwap * 0.5 + stereoShift;
        gl_FragColor = gradeAndKey(texture2D(tex, clamp(sUv, 0.0, 1.0)), fUv);
        return;
      }

      float lon = atan(d.x, -d.z);
      float lat = asin(clamp(d.y, -1.0, 1.0));
      float u;
      float v = 0.5 - (lat / (PI * lensScale));
      if (shape == 3 || shape == 4) {
        float halfSpan = PI * 0.5 * lensScale;
        if (abs(lon) > halfSpan || v < 0.0 || v > 1.0) { gl_FragColor = vec4(0.0); return; }
        u = lon / (2.0 * halfSpan) + 0.5;
      } else {
        u = lon / (2.0 * PI) + 0.5;
        v = clamp(v, 0.0, 1.0);
      }
      vec2 baseUv = vec2(u, v);
      vec2 sUv = baseUv;
      if (shape == 4) sUv.x = sUv.x * 0.5 + eyeSwap * 0.5 + stereoShift;
      if (shape == 6) sUv.y = sUv.y * 0.5 + eyeSwap * 0.5;
      gl_FragColor = gradeAndKey(texture2D(tex, clamp(sUv, 0.0, 1.0)), baseUv);
    }`;

  function openScreen(video) {
    if (stage) return;
    addStyle();
    if (pill) { pill.style.opacity = '0'; pill.style.pointerEvents = 'none'; }

    const view = {
      shape: guessShape(video),
      yaw: 0, pitch: 0, fov: 1.55, zoom: 1, panX: 0, panY: 0,
      lensScale: 1.0, eyeSwap: 0, stereoShift: 0,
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
    const bar = document.createElement('div');
    bar.className = 'cue-vr-bar';

    const shapeButtons = SHAPES.map((shape) => {
      const b = button(shape.label, () => {
        view.shape = shape.id;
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

    // Drawer toggles (only 1 drawer open at a time so video stays huge)
    let openDrawer = null;
    const setDrawer = (which, btn) => {
      [opticsDrawer, mrDrawer, toolsDrawer].forEach((d) => { d.dataset.open = '0'; });
      [btnOptics, btnMr, btnTools].forEach((b) => { delete b.dataset.on; });
      if (openDrawer === which) { openDrawer = null; return; }
      openDrawer = which;
      which.dataset.open = '1';
      btn.dataset.on = '';
    };

    const btnOptics = button('\u2699 Optics', () => setDrawer(opticsDrawer, btnOptics));
    const btnMr = button('\uD83C\uDFAD MR Key', () => setDrawer(mrDrawer, btnMr));
    const btnTools = button('\u23F1 Loop/Speed', () => setDrawer(toolsDrawer, btnTools));

    // Optics Drawer (HereSphere-inspired comfort & optical calibration)
    const slPitch = slider('Tilt', -80, 80, 1, 0, (deg) => { view.pitch = (deg * Math.PI) / 180; view.lyingDown = false; syncLyingBtn(); });
    const slLens = slider('Lens', 0.75, 1.30, 0.01, 1.0, (v) => { view.lensScale = v; });
    const slShift = slider('Stereo', -0.08, 0.08, 0.005, 0, (v) => { view.stereoShift = v; });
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
    const btnEyeSwap = button('Eye: L', () => {
      view.eyeSwap = view.eyeSwap ? 0 : 1;
      btnEyeSwap.textContent = view.eyeSwap ? 'Eye: R' : 'Eye: L';
      if (view.eyeSwap) btnEyeSwap.dataset.on = ''; else delete btnEyeSwap.dataset.on;
    });
    opticsDrawer.append(btnLying, btnEyeSwap, slPitch, slLens, slShift, slBright, slContrast, slSat);

    // MR Chroma-Key Drawer (DeoVR-inspired passthrough masking)
    const keyButtons = KEY_MODES.map((km) => {
      const b = button(km.label, () => {
        view.keyMode = km.id;
        stage.dataset.mr = km.id > 0 ? '1' : '0';
        keyButtons.forEach((kb) => { if (Number(kb.dataset.km) === view.keyMode) kb.dataset.on = ''; else delete kb.dataset.on; });
      });
      b.dataset.km = String(km.id);
      if (km.id === 0) b.dataset.on = '';
      return b;
    });
    const slSim = slider('Threshold', 0.02, 0.45, 0.01, 0.14, (v) => { view.keySim = v; });
    const slSmooth = slider('Softness', 0.02, 0.40, 0.01, 0.12, (v) => { view.keySmooth = v; });
    const slDespill = slider('Despill', 0.0, 1.0, 0.05, 0.65, (v) => { view.keyDespill = v; });
    mrDrawer.append(...keyButtons, slSim, slSmooth, slDespill);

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

    const resetAll = () => {
      view.yaw = 0; view.pitch = 0; view.zoom = 1; view.panX = 0; view.panY = 0; view.fov = 1.55;
      view.lensScale = 1.0; view.stereoShift = 0; view.brightness = 1.0; view.contrast = 1.0; view.saturation = 1.0;
      view.lyingDown = false; syncLyingBtn();
      slPitch.__set(0); slLens.__set(1.0); slShift.__set(0); slBright.__set(1.0); slContrast.__set(1.0); slSat.__set(1.0);
    };

    bar.append(
      ...shapeButtons, sep(),
      button('\u2212', () => zoomBy(1 / 1.15)), button('+', () => zoomBy(1.15)),
      button('Centre', resetAll),
      sep(), btnOptics, btnMr, btnTools,
      sep(), playButton,
      button('\u25CE VR', () => { close(); openVr(video); }),
      Object.assign(button('\u2715 Close', () => close()), { dataset: { accent: '' } }),
    );
    const mark = () => shapeButtons.forEach((b) => { if (b.dataset.shape === view.shape) b.dataset.on = ''; else delete b.dataset.on; });
    mark();
    stage.append(canvas, note, opticsDrawer, mrDrawer, toolsDrawer, bar);
    document.documentElement.appendChild(stage);
    (stage.requestFullscreen ? stage.requestFullscreen() : Promise.resolve()).catch(() => {});

    function zoomBy(factor) {
      if (view.shape.startsWith('flat')) view.zoom = Math.min(6, Math.max(0.4, view.zoom * factor));
      else view.fov = Math.min(2.6, Math.max(0.35, view.fov / factor));
    }

    const pointers = new Map();
    let pinch = 0;
    canvas.addEventListener('pointerdown', (event) => { canvas.setPointerCapture(event.pointerId); pointers.set(event.pointerId, [event.clientX, event.clientY]); });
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
      if (event.key === 'Escape') close();
      else if (event.key === ' ') { event.preventDefault(); if (video.paused) video.play().catch(() => {}); else video.pause(); }
    };
    document.addEventListener('keydown', keys, true);

    const gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, preserveDrawingBuffer: false });
    let frame = 0;
    if (!gl) {
      say('This headset could not start the reshaped view. Use \u25CE VR instead.');
      return;
    }
    const program = makeProgram(gl);
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = (name) => gl.getUniformLocation(program, name);
    const where = {
      yaw: loc('yaw'), pitch: loc('pitch'), fov: loc('fov'), aspect: loc('aspect'),
      videoAspect: loc('videoAspect'), shape: loc('shape'), zoom: loc('zoom'), pan: loc('pan'),
      lensScale: loc('lensScale'), eyeSwap: loc('eyeSwap'), stereoShift: loc('stereoShift'),
      brightness: loc('brightness'), contrast: loc('contrast'), saturation: loc('saturation'),
      keyMode: loc('keyMode'), keySim: loc('keySim'), keySmooth: loc('keySmooth'), keyDespill: loc('keyDespill'),
    };
    const p = gl.getAttribLocation(program, 'p');
    gl.enableVertexAttribArray(p);
    gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 0, 0);
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    let refused = false;
    const draw = () => {
      if (!stage) return;
      frame = requestAnimationFrame(draw);
      const ratio = window.devicePixelRatio || 1;
      const w = Math.max(1, Math.round(canvas.clientWidth * ratio));
      const h = Math.max(1, Math.round(canvas.clientHeight * ratio));
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      gl.viewport(0, 0, w, h);
      gl.clearColor(0, 0, 0, view.keyMode > 0 ? 0 : 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      if (video.readyState >= 2 && !refused) {
        try {
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video);
        } catch (error) {
          refused = true;
          say('This site blocks cross-origin video pixels, so Cue cannot reshape it here. Use \u25CE VR, or the site\'s own full screen.');
          return;
        }
      }
      gl.uniform1f(where.yaw, view.yaw);
      gl.uniform1f(where.pitch, view.pitch);
      gl.uniform1f(where.fov, view.fov);
      gl.uniform1f(where.aspect, w / h);
      gl.uniform1f(where.videoAspect, (video.videoWidth || 16) / (video.videoHeight || 9));
      gl.uniform1i(where.shape, SHAPES.findIndex((shape) => shape.id === view.shape));
      gl.uniform1f(where.zoom, view.zoom);
      gl.uniform2f(where.pan, view.panX, view.panY);
      gl.uniform1f(where.lensScale, view.lensScale);
      gl.uniform1f(where.eyeSwap, view.eyeSwap);
      gl.uniform1f(where.stereoShift, view.stereoShift);
      gl.uniform1f(where.brightness, view.brightness);
      gl.uniform1f(where.contrast, view.contrast);
      gl.uniform1f(where.saturation, view.saturation);
      gl.uniform1i(where.keyMode, view.keyMode);
      gl.uniform1f(where.keySim, view.keySim);
      gl.uniform1f(where.keySmooth, view.keySmooth);
      gl.uniform1f(where.keyDespill, view.keyDespill);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    };
    frame = requestAnimationFrame(draw);

    function say(text) { note.textContent = text; note.style.display = 'block'; }

    function close() {
      cancelAnimationFrame(frame);
      document.removeEventListener('keydown', keys, true);
      video.removeEventListener('play', syncPlay);
      video.removeEventListener('pause', syncPlay);
      video.removeEventListener('timeupdate', onTimeUpdate);
      if (document.fullscreenElement === stage) document.exitFullscreen().catch(() => {});
      const ext = gl && gl.getExtension('WEBGL_lose_context');
      if (ext) ext.loseContext();
      stage.remove();
      stage = null;
    }
    stage.__cueClose = close;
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

  window.__cueVrScreenOpen = (video) => openScreen(video || bigVideos()[0]);
  window.__cueVrScreenGuess = guessShape;
  window.__cueDeoParse = parseDeoMeta;
})();
