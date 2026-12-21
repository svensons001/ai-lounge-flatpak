// Preload for the overlay chrome (own local page, not the remote site).
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('ailounge', {
  action: (a) => ipcRenderer.send('overlay-action', a),
  onPinState: (cb) => ipcRenderer.on('overlay-pin-state', (_e, pinned) => cb(pinned)),
  onStatus: (cb) => ipcRenderer.on('login-status', (_e, s) => cb(s)),
  initPin: () => ipcRenderer.send('overlay-pin-query'),
});