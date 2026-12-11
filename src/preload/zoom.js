const { ipcRenderer } = require('electron');

window.addEventListener('DOMContentLoaded', () => {
  for (const button of document.querySelectorAll('button')) {
    button.addEventListener('click', () => ipcRenderer.send('cue:zoom-press', button.id));
  }
});
ipcRenderer.on('cue:zoom-value', (_event, percent) => {
  const reset = document.getElementById('reset');
  if (!reset) return;
  reset.textContent = `${percent}%`;
  reset.setAttribute('aria-label', `Reset zoom to 100% (currently ${percent}%)`);
});
