// Hides ad boxes the network rules cannot stop, using the same cosmetic rules as desktop Cue.
import { injectCosmetics } from '@ghostery/adblocker-webextension-cosmetics';
injectCosmetics(window, true);

// Browser-owned volume and pan for media elements in this window. Keep each
// site's chosen level as the baseline so unmuting restores its own mix.
if (typeof browser !== 'undefined') {
  const mediaState = new WeakMap();
  const graphs = new WeakMap();
  let settings = { volume: 1, muted: false, position: 0 };
  let context = null;
  let audioPort;
  let lastMediaActivation = 0;

  function adjustMedia(media) {
    if (!(media instanceof HTMLMediaElement)) return;
    let state = mediaState.get(media);
    if (!state) {
      state = { base: media.volume, applied: media.volume };
      mediaState.set(media, state);
    } else if (Math.abs(media.volume - state.applied) > 0.0001) {
      state.base = media.volume;
    }
    state.applied = state.base * (settings.muted ? 0 : settings.volume);
    if (Math.abs(media.volume - state.applied) > 0.0001) media.volume = state.applied;

    let graph = graphs.get(media);
    if (!graph && !media.paused && settings.position && context?.state === 'running' &&
        !media.mediaKeys && !media.srcObject && !media.crossOrigin && media.currentSrc) {
      try {
        const url = new URL(media.currentSrc);
        // MediaElementAudioSource silences cross-origin media. Only use a
        // graph when the site explicitly serves the file from its own origin.
        if (url.origin === location.origin && /^(blob:|https?:)$/.test(url.protocol)) {
          const pan = context.createPanner();
          pan.panningModel = 'HRTF';
          pan.distanceModel = 'inverse';
          pan.rolloffFactor = 0;
          pan.positionZ.value = -1.4;
          const source = context.createMediaElementSource(media);
          source.connect(pan).connect(context.destination);
          graph = pan;
          graphs.set(media, graph);
        }
      } catch { /* Volume still works if the site already owns the media graph. */ }
    }
    if (graph) graph.positionX.setTargetAtTime(settings.position, context.currentTime, 0.04);
  }

  function applyWindowAudio(next) {
    if (!next || !Number.isFinite(next.volume) || !Number.isFinite(next.position)) return;
    settings = next;
    for (const media of document.querySelectorAll('video,audio')) adjustMedia(media);
  }

  function startWindowAudio() {
    try {
      audioPort = browser.runtime.connectNative('cueWindowAudio');
      audioPort.onMessage.addListener(applyWindowAudio);
      audioPort.onDisconnect.addListener(() => { audioPort = null; });
    } catch { /* Engine not ready for native messaging yet. */ }
  }
  startWindowAudio();
  document.addEventListener('pointerdown', (event) => {
    if (!event.isTrusted || performance.now() - lastMediaActivation < 500) return;
    lastMediaActivation = performance.now();
    if (!audioPort) startWindowAudio();
    if (!settings.position || !window.AudioContext) return;
    context ||= new AudioContext();
    context.resume().then(() => document.querySelectorAll('video,audio').forEach(adjustMedia)).catch(() => {});
  }, true);
  for (const event of ['play', 'volumechange', 'loadedmetadata']) {
    document.addEventListener(event, ({ target }) => adjustMedia(target), true);
  }
  addEventListener('pagehide', ({ persisted }) => {
    if (persisted) return;
    audioPort?.disconnect();
    context?.close().catch(() => {});
  });
}
