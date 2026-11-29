// Stage remote (29-Nov-2026). A tab on air lives in the Cue Stage window, which
// OBS and Zoom capture, so Cue's own window used to show only the words "On air"
// for it: Jason could not see the app the class was looking at, or touch it,
// without hunting for a frameless window behind his other apps.
//
// Now Cue's window shows that tab live and passes his mouse, wheel and keys to
// it. The page itself never moves: it stays in the Stage, so the class sees
// every change he makes, and nothing about OBS's capture changes.
//
// HOW. Chromium's DevTools protocol on the debugger wearIdentity already holds
// (attached here only if nothing is; never detached here, because detaching
// would undress the page). Page.startScreencast sends JPEG frames that Chromium
// paces itself: the next frame comes only after the last one is acknowledged.
// Input.dispatch* reaches the page whether or not the Stage window has focus,
// which webContents.sendInputEvent does not.

let cur = null; // { wc, id, onMsg, size }

function dbgOf(wc) {
  const dbg = wc.debugger;
  if (!dbg.isAttached()) dbg.attach('1.3');
  return dbg;
}

function stop() {
  const c = cur; cur = null;
  if (!c) return;
  try { c.wc.debugger.removeListener('message', c.onMsg); } catch {}
  if (c.wc.isDestroyed()) return;
  c.wc.debugger.sendCommand('Page.stopScreencast').catch(() => {});
  c.wc.debugger.sendCommand('Emulation.setFocusEmulationEnabled', { enabled: false }).catch(() => {});
}

// id: the tab's id. size: the box in Cue's window, in device pixels.
// onFrame(id, dataUrl) is called for every picture.
function start(wc, id, size, onFrame) {
  if (!wc || wc.isDestroyed()) { stop(); return false; }
  const w = Math.max(320, Math.min(3840, Math.round(size?.w || 1920)));
  const h = Math.max(180, Math.min(2160, Math.round(size?.h || 1080)));
  if (cur && cur.wc === wc && cur.size.w === w && cur.size.h === h) return true;
  stop();
  let dbg;
  try { dbg = dbgOf(wc); } catch { return false; }
  const onMsg = (_e, method, params, sessionId) => {
    if (method !== 'Page.screencastFrame' || sessionId) return;
    dbg.sendCommand('Page.screencastFrameAck', { sessionId: params.sessionId }).catch(() => {});
    if (cur && cur.wc === wc) onFrame(id, 'data:image/jpeg;base64,' + params.data);
  };
  dbg.on('message', onMsg);
  cur = { wc, id, onMsg, size: { w, h } };
  // A page in a window that is not in front thinks it has lost focus and drops
  // the caret; keys typed from Cue's window would then go nowhere.
  dbg.sendCommand('Emulation.setFocusEmulationEnabled', { enabled: true }).catch(() => {});
  dbg.sendCommand('Page.startScreencast', { format: 'jpeg', quality: 72, maxWidth: w, maxHeight: h, everyNthFrame: 1 })
    .catch(() => { if (cur && cur.wc === wc) stop(); });
  return true;
}

// The page's own viewport in CSS pixels: the view's size divided by its zoom.
function cssPoint(wc, view, fx, fy) {
  const b = view.getBounds();
  const z = wc.getZoomFactor() || 1;
  return { x: Math.max(0, Math.min(1, fx)) * b.width / z, y: Math.max(0, Math.min(1, fy)) * b.height / z };
}

const MODS = (m = {}) => (m.alt ? 1 : 0) | (m.ctrl ? 2 : 0) | (m.meta ? 4 : 0) | (m.shift ? 8 : 0);
const BUTTONS = ['left', 'middle', 'right'];

// One input event from Cue's window, already turned into fractions of the
// picture (fx, fy from 0 to 1) so the sizes of the two windows never matter.
async function input(wc, view, ev) {
  if (!wc || wc.isDestroyed() || !view || !ev) return;
  const dbg = dbgOf(wc);
  const send = (m, p) => dbg.sendCommand(m, p);
  const modifiers = MODS(ev.mods);
  if (ev.type === 'down' || ev.type === 'up' || ev.type === 'move') {
    const { x, y } = cssPoint(wc, view, ev.fx, ev.fy);
    const button = ev.type === 'move' ? (ev.held ? BUTTONS[ev.button] || 'left' : 'none') : (BUTTONS[ev.button] || 'left');
    const type = ev.type === 'down' ? 'mousePressed' : ev.type === 'up' ? 'mouseReleased' : 'mouseMoved';
    await send('Input.dispatchMouseEvent', { type, x, y, button, buttons: ev.held || ev.type === 'down' ? 1 : 0, clickCount: ev.type === 'move' ? 0 : (ev.clicks || 1), modifiers, pointerType: 'mouse' });
  } else if (ev.type === 'wheel') {
    const { x, y } = cssPoint(wc, view, ev.fx, ev.fy);
    await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX: ev.dx || 0, deltaY: ev.dy || 0, modifiers, pointerType: 'mouse' });
  } else if (ev.type === 'key') {
    const vk = Number(ev.keyCode) || 0;
    const plain = !(ev.mods && (ev.mods.meta || ev.mods.ctrl));
    let text;
    if (plain && typeof ev.key === 'string' && ev.key.length === 1) text = ev.key;
    else if (plain && ev.key === 'Enter') text = '\r';
    const base = { key: ev.key, code: ev.code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, modifiers };
    if (ev.up) { await send('Input.dispatchKeyEvent', { type: 'keyUp', ...base }); return; }
    await send('Input.dispatchKeyEvent', { type: text ? 'keyDown' : 'rawKeyDown', ...base, ...(text ? { text, unmodifiedText: text } : {}) });
  } else if (ev.type === 'text' && typeof ev.text === 'string' && ev.text) {
    await send('Input.insertText', { text: ev.text.slice(0, 5000) });
  }
}

module.exports = { start, stop, input, current: () => (cur ? cur.id : null) };
