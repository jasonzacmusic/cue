// A picture of a whole Cue window in a hidden test, put together from its views' own pictures.
const fs = require('fs');
const path = require('path');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

module.exports = async function shoot(win, file) {
  const { BrowserWindow } = require('electron');
  const [w, h] = win.getContentSize();
  const layers = [];
  for (const v of win.contentView.children) {
    if (!v.getVisible || !v.getVisible()) continue;
    const b = v.getBounds();
    if (b.x >= w || b.y >= h || !b.width || !b.height) continue; // a tab an agent is working in, drawn off stage
    let img = null;
    for (let i = 0; i < 6 && !img; i++) { try { img = await v.webContents.capturePage(); if (img.isEmpty()) img = null; } catch {} if (!img) await sleep(200); }
    if (img) layers.push({ x: b.x, y: b.y, w: b.width, h: b.height, src: img.toDataURL() });
  }
  const bw = new BrowserWindow({ show: false, width: w, height: h, webPreferences: { offscreen: true } });
  await bw.loadURL('data:text/html,<canvas id=c></canvas>');
  const data = await bw.webContents.executeJavaScript(`(async () => {
    const L = ${JSON.stringify(layers)}; const c = document.getElementById('c'); c.width = ${w}; c.height = ${h};
    const x = c.getContext('2d'); x.fillStyle = '#888'; x.fillRect(0, 0, ${w}, ${h});
    for (const l of L) { const i = new Image(); i.src = l.src; await i.decode(); x.drawImage(i, l.x, l.y, l.w, l.h); }
    return c.toDataURL('image/png');
  })()`);
  bw.destroy();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, Buffer.from(data.split(',')[1], 'base64'));
  return file;
};
