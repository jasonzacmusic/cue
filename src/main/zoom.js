// Page scaling belongs to a tab. The controls live in trusted browser chrome above the page.
const path = require('node:path');
const { WebContentsView } = require('electron');
const { liveContents } = require('./view-contents');

const SCALE = 1.2;
const zoomLevel = (factor) => Math.log(factor) / Math.log(SCALE);
const percentage = (tab) => Math.round(100 * SCALE ** (tab?.zoom || 0) * (tab?.visualZoom || 1));

function changeZoom(tab, { dir = 0, reset = false } = {}) {
  const wc = liveContents(tab?.view);
  if (!wc) return false;
  const visible = (tab.zoom || 0) + zoomLevel(tab.visualZoom || 1);
  const next = reset ? 0 : Math.max(zoomLevel(0.25), Math.min(zoomLevel(5), visible + dir * 0.5));
  if (tab.visualZoom > 1.001) {
    // The normal page setting and Chromium's pinch scale are separate.
    const resetPinch = () => wc.setVisualZoomLevelLimits(1, 1)
      .then(() => wc.setVisualZoomLevelLimits(1, 5)).catch(() => {});
    if (wc.debugger.isAttached()) wc.debugger.sendCommand('Emulation.setPageScaleFactor', { pageScaleFactor: 1 }).catch(resetPinch);
    else resetPinch();
  }
  tab.visualZoom = 1;
  wc.setZoomLevel(Math.abs(next) < 0.001 ? 0 : next);
  tab.zoom = wc.getZoomLevel();
  return true;
}

function wireZoom(tab, wc, onChange) {
  wc.setZoomMode('isolated');
  wc.setVisualZoomLevelLimits(1, 5).catch(() => {});
  wc.on('did-finish-load', () => {
    wc.setZoomLevel(tab.zoom || 0);
    onChange(false);
  });
  wc.on('did-navigate', () => { tab.visualZoom = 1; });
  wc.on('zoom-changed', (_event, direction) => {
    if (direction !== 'in' && direction !== 'out') return;
    changeZoom(tab, { dir: direction === 'in' ? 1 : -1 });
    onChange(true);
  });
  wc.ipc.on('cue:visual-zoom', (event, factor) => {
    if (event.senderFrame !== wc.mainFrame || !Number.isFinite(factor) || factor < 1 || factor > 5) return;
    const previous = percentage(tab);
    tab.visualZoom = factor;
    if (percentage(tab) !== previous) onChange(false);
  });
}

function createZoomControls(win, currentTab, change) {
  let view;
  let previous;
  const loaded = () => { if (previous) liveContents(view)?.send('cue:zoom-value', previous); };
  win.once('closed', () => liveContents(view)?.close());
  return (bounds) => {
    const tab = bounds && currentTab();
    const percent = percentage(tab);
    if (!tab || percent === 100 || bounds.width < 160 || bounds.height < 58) {
      view?.setVisible(false);
      return;
    }
    if (!view) {
      view = new WebContentsView({ webPreferences: {
        preload: path.join(__dirname, '..', 'preload', 'zoom.js'), contextIsolation: true, sandbox: true,
      } });
      view.setBackgroundColor('#00000000');
      const wc = view.webContents;
      wc.ipc.on('cue:zoom-press', (event, action) => {
        if (event.senderFrame !== wc.mainFrame || !view.getVisible()) return;
        if (action === 'out' || action === 'in' || action === 'reset') {
          const target = currentTab();
          if (!target) return;
          change(target, { dir: action === 'in' ? 1 : -1, reset: action === 'reset' });
          liveContents(target.view)?.focus();
        }
      });
      wc.once('did-finish-load', loaded);
      wc.loadFile(path.join(__dirname, '..', 'ui', 'zoom.html')).catch(() => {});
    }
    const width = 132, height = 38;
    view.setBounds({ x: bounds.x + bounds.width - width - 12, y: bounds.y + bounds.height - height - 12, width, height });
    const children = win.contentView.children;
    if (children[children.length - 1] !== view) win.contentView.addChildView(view);
    view.setVisible(true);
    if (percent !== previous) { previous = percent; loaded(); }
  };
}

module.exports = { changeZoom, wireZoom, createZoomControls };
