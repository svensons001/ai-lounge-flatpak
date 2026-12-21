// Overlay title bar injected into every loaded page (site + login providers).
// Drag region + controls; actions go to the main process via a minimal bridge.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('ailounge', {
  action: (a) => ipcRenderer.send('overlay-action', a),
  onPinState: (cb) => ipcRenderer.on('overlay-pin-state', (_e, pinned) => cb(pinned)),
});

function injectBar() {
  if (document.getElementById('__ailounge_bar')) return;
  const bar = document.createElement('div');
  bar.id = '__ailounge_bar';
  bar.style.cssText = [
    'position:fixed', 'top:0', 'left:0', 'right:0', 'height:26px', 'z-index:2147483647',
    'display:flex', 'align-items:center', 'gap:2px', 'padding:0 4px',
    'background:rgba(16,20,24,0.92)', 'color:#cdd6e4',
    'font:12px/1 system-ui,sans-serif', '-webkit-app-region:drag', 'user-select:none',
  ].join(';');

  const label = document.createElement('span');
  label.textContent = '🐾 AI Lounge';
  label.style.cssText = 'flex:1;padding-left:4px;opacity:0.85;white-space:nowrap;overflow:hidden';
  bar.appendChild(label);

  const mkBtn = (text, title, action) => {
    const b = document.createElement('button');
    b.textContent = text;
    b.title = title;
    b.style.cssText = [
      '-webkit-app-region:no-drag', 'border:0', 'background:transparent', 'color:#cdd6e4',
      'font:13px/1 system-ui,sans-serif', 'width:24px', 'height:22px', 'cursor:pointer',
      'border-radius:4px',
    ].join(';');
    b.onmouseenter = () => { b.style.background = 'rgba(122,162,247,0.25)'; };
    b.onmouseleave = () => { b.style.background = 'transparent'; };
    b.onclick = () => window.ailounge.action(action);
    bar.appendChild(b);
    return b;
  };

  const pinBtn = mkBtn('📌', 'Always on top an/aus', 'pin');
  window.ailounge.onPinState((pinned) => { pinBtn.style.opacity = pinned ? '1' : '0.35'; });
  mkBtn('◐', 'Transparenz wechseln', 'opacity');
  mkBtn('⤢', 'Kompakt / Groß', 'size');
  mkBtn('↗', 'Im Standardbrowser öffnen', 'external');
  mkBtn('–', 'Minimieren', 'minimize');
  mkBtn('✕', 'Schließen', 'close');

  document.documentElement.appendChild(bar);
  // Platz unter der Leiste schaffen (remote Inhalt kann nicht direkt umgebaut werden)
  const style = document.createElement('style');
  style.textContent = 'body{margin-top:26px !important}';
  document.documentElement.appendChild(style);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', injectBar);
} else {
  injectBar();
}