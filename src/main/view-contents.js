// Electron can leave a WebContentsView attached after its page is destroyed.
function liveContents(view) {
  const contents = view?.webContents;
  return contents && !contents.isDestroyed() ? contents : undefined;
}

// Fullscreen transitions resize the view underneath the stationary system pointer.
function refreshPointer(win, view) {
  const wc = liveContents(view);
  if (!wc || !win?.isFocused() || !view.getVisible()) return;
  const pointer = require('electron').screen.getCursorScreenPoint();
  const content = win.getContentBounds();
  const bounds = view.getBounds();
  const x = pointer.x - content.x - bounds.x;
  const y = pointer.y - content.y - bounds.y;
  if (x >= 0 && x < bounds.width && y >= 0 && y < bounds.height) {
    wc.sendInputEvent({ type: 'mouseMove', x, y });
  }
}

module.exports = { liveContents, refreshPointer };
