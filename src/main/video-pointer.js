// The browser installs this DOM-only handler in the document that owns the player.
// It needs no Node APIs or permissions in embedded frames.
function watchVideoPointer() {
  let marked;
  let previous;
  let priority;
  let target;
  let frame;
  const clear = () => {
    if (marked && marked.style.cursor === 'auto' && marked.style.getPropertyPriority('cursor') === 'important') {
      marked.style.setProperty('cursor', previous, priority);
    }
    marked = undefined;
  };
  const inspect = () => {
    frame = 0;
    if (marked !== target) clear();
    if (document.pointerLockElement || !(target instanceof HTMLElement) || !target.isConnected) return;
    if (getComputedStyle(target).cursor !== 'none' || !document.querySelector('video')) return;
    marked = target;
    previous = target.style.cursor;
    priority = target.style.getPropertyPriority('cursor');
    target.style.setProperty('cursor', 'auto', 'important');
  };
  const moved = event => {
    if (event.pointerType === 'touch') return;
    target = event.composedPath()[0];
    if (!frame) frame = requestAnimationFrame(inspect);
  };
  const start = () => {
    document.addEventListener('pointermove', moved, { capture: true, passive: true });
    document.addEventListener('pointerlockchange', clear);
    window.addEventListener('blur', clear);
  };
  if (document.querySelector('video')) start();
  else document.addEventListener('loadedmetadata', function ready(event) {
    if (!(event.target instanceof HTMLVideoElement)) return;
    document.removeEventListener('loadedmetadata', ready, true);
    start();
  }, true);
}

const script = '(' + watchVideoPointer.toString() + ')()';

function protectVideoPointer(wc) {
  const install = frame => {
    if (frame && !frame.isDestroyed() && /^https?:/.test(frame.url)) frame.executeJavaScript(script).catch(() => {});
  };
  wc.on('dom-ready', () => install(wc.mainFrame));
  wc.on('frame-created', (_event, { frame }) => {
    if (frame && frame.parent) frame.on('dom-ready', () => install(frame));
  });
}

module.exports = { protectVideoPointer };
