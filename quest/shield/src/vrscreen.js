// Cue for Quest: VR or Screen, for any video on any site.
//
// VR is the site's own immersive view (the video wraps around you and stays put).
// Screen keeps the video on a flat panel, which Cue's window handles and views (Cinema,
// Front, Split) can move nearer, further, sideways, bigger or smaller. A VR video shown flat
// looks stretched or doubled, so Screen also reshapes it: it shows the part of the 180 or 360
// picture you are looking at, the way a real camera would, and you drag to look around.
//
// Everything happens on this page, in this tab: no video leaves the headset and nothing is kept.

(() => {
  if (window.top !== window || window.__cueVrScreen) return;
  window.__cueVrScreen = true;

  const SHAPES = [
    { id: 'flat', label: 'Flat' },
    { id: 'flat-sbs', label: '3D side by side' },
    { id: '180', label: '180' },
    { id: '180-sbs', label: '180 3D' },
    { id: '360', label: '360' },
    { id: '360-tb', label: '360 3D' },
  ];

  // A guess from the picture's shape and the page's words; the viewer always lets you change it.
  function guessShape(video) {
    const w = video.videoWidth || 0;
    const h = video.videoHeight || 1;
    const ratio = w / h;
    const words = `${document.title} ${location.href}`.toLowerCase();
    const says180 = /\b(vr ?180|180 ?(\u00b0|deg|degree|vr)?)\b/.test(words);
    const says360 = /\b(360 ?(\u00b0|deg|degree|vr|video)?)\b/.test(words);
    const saysVr = says180 || says360 || /\b(vr|virtual reality|immersive)\b/.test(words);
    if (Math.abs(ratio - 2) < 0.12) return says180 ? '180-sbs' : '360';
    if (Math.abs(ratio - 1) < 0.08) return says180 ? '180' : '360-tb';
    if (ratio > 3.2 && saysVr) return 'flat-sbs';
    return saysVr && says360 ? '360' : 'flat';
  }

  // ------------------------------------------------------------------ the little chooser

  const CSS = `
  .cue-vr-pill{position:fixed;z-index:2147483646;display:flex;gap:6px;padding:6px;border-radius:999px;
    background:rgba(10,14,22,.82);backdrop-filter:blur(6px);font:600 15px/1 system-ui,sans-serif;
    box-shadow:0 4px 18px rgba(0,0,0,.4);transition:opacity .2s}
  .cue-vr-pill button,.cue-vr-bar button{all:unset;cursor:pointer;color:#e8eefc;padding:10px 16px;
    border-radius:999px;background:rgba(255,255,255,.08);font:600 15px/1 system-ui,sans-serif}
  .cue-vr-pill button:hover,.cue-vr-bar button:hover{background:rgba(255,255,255,.2)}
  .cue-vr-pill button[data-on],.cue-vr-bar button[data-on]{background:#2f7cf6;color:#fff}
  .cue-vr-stage{position:fixed;inset:0;z-index:2147483647;background:#000;display:flex;flex-direction:column}
  .cue-vr-stage canvas{flex:1;width:100%;min-height:0;touch-action:none;cursor:grab}
  .cue-vr-stage canvas:active{cursor:grabbing}
  .cue-vr-bar{display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:center;padding:10px;
    background:rgba(10,14,22,.92)}
  .cue-vr-bar .sep{width:1px;height:26px;background:rgba(255,255,255,.2);margin:0 6px}
  .cue-vr-note{position:absolute;left:50%;top:40%;transform:translate(-50%,-50%);max-width:70%;
    color:#e8eefc;font:500 18px/1.4 system-ui,sans-serif;text-align:center;background:rgba(0,0,0,.7);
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
        button('\u25A3 Screen', () => pillFor && openScreen(pillFor)),
        button('\u25CE VR', () => pillFor && openVr(pillFor)),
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

  // Shown when the pointer moves over a big video, or a video starts playing.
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

  // VR: the video full screen, where Cue's own video bar offers the VR shapes (180, 360, 3D)
  // and takes you inside. Sites with their own VR button keep it; this works for the rest.
  function openVr(video) {
    const target = video;
    const ask = target.requestFullscreen || target.mozRequestFullScreen;
    if (ask) ask.call(target).catch(() => {});
  }

  // ------------------------------------------------------------------ the Screen viewer

  let stage = null;

  const VERTEX = `
    attribute vec2 p; varying vec2 uv;
    void main(){ uv = p * 0.5 + 0.5; gl_Position = vec4(p, 0.0, 1.0); }`;

  // One shader for every shape: a camera looking out from the centre of the 180/360 picture,
  // or a plain flat picture for Flat and side-by-side 3D (left eye only).
  const FRAGMENT = `
    precision highp float;
    varying vec2 uv;
    uniform sampler2D tex;
    uniform float yaw, pitch, fov, aspect, videoAspect;
    uniform int shape; // 0 flat, 1 flat-sbs, 2 180, 3 180-sbs, 4 360, 5 360-tb
    uniform float zoom; uniform vec2 pan;
    const float PI = 3.14159265;
    void main(){
      if (shape <= 1) {
        float va = shape == 1 ? videoAspect * 0.5 : videoAspect;
        vec2 q = (uv - 0.5) / zoom - pan;
        if (aspect > va) q.x *= aspect / va; else q.y *= va / aspect;
        q += 0.5;
        if (q.x < 0.0 || q.x > 1.0 || q.y < 0.0 || q.y > 1.0) { gl_FragColor = vec4(0.0); return; }
        if (shape == 1) q.x *= 0.5;
        gl_FragColor = texture2D(tex, vec2(q.x, 1.0 - q.y));
        return;
      }
      float t = tan(fov * 0.5);
      vec3 d = normalize(vec3((uv.x - 0.5) * 2.0 * t * aspect, (uv.y - 0.5) * 2.0 * t, -1.0));
      float cp = cos(pitch), sp = sin(pitch);
      d = vec3(d.x, d.y * cp - d.z * sp, d.y * sp + d.z * cp);
      float cy = cos(yaw), sy = sin(yaw);
      d = vec3(d.x * cy + d.z * sy, d.y, -d.x * sy + d.z * cy);
      float lon = atan(d.x, -d.z);
      float lat = asin(clamp(d.y, -1.0, 1.0));
      float u; float v = 0.5 - lat / PI;
      if (shape == 2 || shape == 3) {
        if (abs(lon) > PI * 0.5) { gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); return; }
        u = lon / PI + 0.5;
      } else {
        u = lon / (2.0 * PI) + 0.5;
      }
      if (shape == 3) u *= 0.5;
      if (shape == 5) v *= 0.5;
      gl_FragColor = texture2D(tex, vec2(u, v));
    }`;

  function openScreen(video) {
    if (stage) return;
    addStyle();
    if (pill) { pill.style.opacity = '0'; pill.style.pointerEvents = 'none'; }

    const view = { shape: guessShape(video), yaw: 0, pitch: 0, fov: 1.6, zoom: 1, panX: 0, panY: 0 };
    stage = document.createElement('div');
    stage.className = 'cue-vr-stage';
    const canvas = document.createElement('canvas');
    const note = document.createElement('div');
    note.className = 'cue-vr-note';
    const bar = document.createElement('div');
    bar.className = 'cue-vr-bar';

    const shapeButtons = SHAPES.map((shape) => {
      const b = button(shape.label, () => { view.shape = shape.id; view.yaw = 0; view.pitch = 0; view.zoom = 1; view.panX = 0; view.panY = 0; mark(); });
      b.dataset.shape = shape.id;
      return b;
    });
    const sep = () => Object.assign(document.createElement('span'), { className: 'sep' });
    const playButton = button(video.paused ? '\u25B6 Play' : '\u275A\u275A Pause', () => { if (video.paused) video.play().catch(() => {}); else video.pause(); });
    const syncPlay = () => { playButton.textContent = video.paused ? '\u25B6 Play' : '\u275A\u275A Pause'; };
    video.addEventListener('play', syncPlay);
    video.addEventListener('pause', syncPlay);
    bar.append(
      ...shapeButtons, sep(),
      button('\u2212', () => zoomBy(1 / 1.15)), button('+', () => zoomBy(1.15)),
      button('Centre', () => { view.yaw = 0; view.pitch = 0; view.zoom = 1; view.panX = 0; view.panY = 0; view.fov = 1.6; }),
      sep(), playButton,
      button('\u25CE VR', () => { close(); openVr(video); }),
      button('\u2715 Close', () => close()),
    );
    const mark = () => shapeButtons.forEach((b) => { if (b.dataset.shape === view.shape) b.dataset.on = ''; else delete b.dataset.on; });
    mark();
    stage.append(canvas, note, bar);
    document.documentElement.appendChild(stage);
    // Full screen makes the panel only the video, so Cue's window handles size and place it.
    (stage.requestFullscreen ? stage.requestFullscreen() : Promise.resolve()).catch(() => {});

    function zoomBy(factor) {
      if (view.shape.startsWith('flat')) view.zoom = Math.min(6, Math.max(0.4, view.zoom * factor));
      else view.fov = Math.min(2.6, Math.max(0.35, view.fov / factor));
    }

    // Drag to look around (or to slide a zoomed flat picture); wheel or two fingers to zoom.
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
        if (view.shape.startsWith('180')) view.yaw = Math.max(-1.3, Math.min(1.3, view.yaw));
      }
    });
    canvas.addEventListener('wheel', (event) => { event.preventDefault(); zoomBy(event.deltaY < 0 ? 1.1 : 1 / 1.1); }, { passive: false });

    const keys = (event) => {
      if (event.key === 'Escape') close();
      else if (event.key === ' ') { event.preventDefault(); if (video.paused) video.play().catch(() => {}); else video.pause(); }
    };
    document.addEventListener('keydown', keys, true);
    const onFullscreen = () => { if (!document.fullscreenElement && stage) { /* left full screen: keep the viewer */ } };
    document.addEventListener('fullscreenchange', onFullscreen);

    const gl = canvas.getContext('webgl', { alpha: false, antialias: false, preserveDrawingBuffer: false });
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
    const where = { yaw: loc('yaw'), pitch: loc('pitch'), fov: loc('fov'), aspect: loc('aspect'), videoAspect: loc('videoAspect'), shape: loc('shape'), zoom: loc('zoom'), pan: loc('pan') };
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
      if (video.readyState >= 2 && !refused) {
        try {
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, video);
        } catch (error) {
          refused = true;
          say('This site does not let other pages read its video, so Cue cannot reshape it here. Use \u25CE VR, or the site\'s own full screen.');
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
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    };
    frame = requestAnimationFrame(draw);

    function say(text) { note.textContent = text; note.style.display = 'block'; }

    function close() {
      cancelAnimationFrame(frame);
      document.removeEventListener('keydown', keys, true);
      document.removeEventListener('fullscreenchange', onFullscreen);
      video.removeEventListener('play', syncPlay);
      video.removeEventListener('pause', syncPlay);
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

  // For the headset test page and the desktop check: open the viewer on a given video.
  window.__cueVrScreenOpen = (video) => openScreen(video || bigVideos()[0]);
  window.__cueVrScreenGuess = guessShape;
})();
