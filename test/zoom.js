// Run inside Cue with CUE_TEST=zoom and an isolated profile.
const assert = require('node:assert/strict');
const { setTimeout: delay } = require('node:timers/promises');

async function waitFor(label, check) {
  for (let i = 0; i < 100; i++) {
    if (await check()) { console.log(`[cue-zoom] PASS ${label}`); return; }
    await delay(70);
  }
  assert.fail(label);
}

const controls = (win) => win.contentView.children.find((v) => v.webContents?.getURL().endsWith('/zoom.html'));

module.exports = async (c) => {
  try {
    const t = c.openTab({ url: 'cue://bills' });
    const wc = t.view.webContents;
    await waitFor('Bills page loaded', () => wc.getURL() === 'cue://bills/' && !wc.isLoading());
    c.command('zoom', { dir: 1 });
    const box = () => controls(c.win());
    const value = async (view = box()) => view?.webContents.executeJavaScript("document.getElementById('reset')?.textContent");
    await waitFor('zoom shows at the bottom right of the active pane', async () => {
      if (!box()?.getVisible() || await value() !== '110%') return false;
      const { x, y, width, height } = box().getBounds();
      const pane = t.view.getBounds();
      return x + width === pane.x + pane.width - 12 && y + height === pane.y + pane.height - 12;
    });
    await box().webContents.executeJavaScript("document.getElementById('in').click()");
    await waitFor('plus zooms in', async () => await value() === '120%' && wc.getZoomFactor() > 1.19);
    await box().webContents.executeJavaScript("document.getElementById('out').click()");
    await waitFor('minus zooms out', async () => await value() === '110%' && wc.getZoomFactor() < 1.11);
    const other = c.openTab({ url: 'cue://bills', identity: c.openFolder() });
    await waitFor('zoom is isolated from a second same-origin tab', () => !box().getVisible() && other.view.webContents.getZoomLevel() === 0);
    c.activate(t.id);
    await waitFor('reselecting a zoomed tab restores the control', () => box().getVisible());
    await box().webContents.executeJavaScript("document.getElementById('reset').click()");
    await waitFor('reset returns to actual size and hides the control', () => !box().getVisible() && wc.getZoomLevel() === 0);

    await wc.debugger.sendCommand('Emulation.setPageScaleFactor', { pageScaleFactor: 1.5 });
    await waitFor('pinch scale also appears in the zoom control', async () => box().getVisible() && await value() === '150%');
    await box().webContents.executeJavaScript("document.getElementById('reset').click()");
    await waitFor('reset also clears pinch zoom', async () => !box().getVisible() && await wc.executeJavaScript('visualViewport.scale') === 1);
    c.command('popout', { id: t.id });
    c.command('zoom', { id: t.id, dir: 1 });
    await waitFor('zoom control is available in a popped-out tab', () => controls(t.popout)?.getVisible());
    const van = c.vanish.add('data:text/html,<title>Private zoom test</title>');
    await waitFor('Vanish page loaded', () => !van.view.webContents.isLoading());
    c.vanish.zoom({ dir: 1 });
    await waitFor('Vanish gets its own control', () => controls(c.vanish.window())?.getVisible());
    c.app.exit(0);
  } catch (e) {
    console.error('[cue-zoom] FAIL', e);
    c.app.exit(1);
  }
};
