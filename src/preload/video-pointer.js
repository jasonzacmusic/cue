// Runs in each browsing frame, including video players embedded by another site.
const { webFrame } = require('electron');

if (/^https?:$/.test(location.protocol)) {
  const marker = 'data-cue-video-pointer';
  let marked;
  let frame;
  let target;
  const clear = () => {
    marked?.removeAttribute(marker);
    marked = undefined;
  };
  // Inject at user origin so a player's cursor:none!important cannot hide a moving pointer.
  webFrame.insertCSS('video, :fullscreen, :fullscreen *, [' + marker + '] { cursor: auto !important }', { cssOrigin: 'user' });
  const inspect = () => {
    frame = 0;
    if (marked !== target) clear();
    if (!(target instanceof Element) || !target.isConnected || document.pointerLockElement) return;
    if (!marked && getComputedStyle(target).cursor === 'none' && document.querySelector('video')) {
      marked = target;
      marked.setAttribute(marker, '');
    }
  };
  const moved = event => {
    if (event.pointerType === 'touch') return;
    target = event.composedPath()[0];
    if (!frame) frame = requestAnimationFrame(inspect);
  };
  // Text-only pages have no pointer listener. A paused or finished video still has controls.
  document.addEventListener('loadedmetadata', function ready(event) {
    if (!(event.target instanceof HTMLVideoElement)) return;
    document.removeEventListener('loadedmetadata', ready, true);
    document.addEventListener('pointermove', moved, { capture: true, passive: true });
    document.addEventListener('pointerlockchange', clear);
    window.addEventListener('blur', clear);
  }, true);
}
