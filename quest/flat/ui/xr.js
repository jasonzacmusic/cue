// Cue for Quest, in every page of the flat window: WebXR is off there (the flat window cannot
// show it), so a page that asks for VR is handed to the immersive view instead. To the page,
// VR looks available; asking for it sends the page across (see CueWindow.java, "cueXr").
(() => {
  'use strict';
  const page = window.wrappedJSObject;
  if (!page || !page.navigator || 'xr' in page.navigator) return;
  const handOff = () => {
    try { browser.runtime.sendNativeMessage('cueXr', window.top === window ? { url: location.href } : {}); } catch (e) { /* the app is away */ }
  };
  const xr = new page.EventTarget();
  exportFunction((mode) => page.Promise.resolve(mode === 'immersive-vr'), xr, { defineAs: 'isSessionSupported' });
  exportFunction((mode) => {
    if (mode === 'immersive-vr' || mode === 'immersive-ar') handOff();
    return page.Promise.reject(new page.DOMException('Cue opens this page in the immersive view.', 'NotSupportedError'));
  }, xr, { defineAs: 'requestSession' });
  Reflect.defineProperty(page.Navigator.prototype, 'xr', {
    configurable: true, enumerable: true,
    get: exportFunction(() => xr, page),
  });
})();
