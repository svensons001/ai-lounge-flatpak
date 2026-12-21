const { app, BrowserWindow, BrowserView, Menu, ipcMain, shell } = require('electron');
const path = require('node:path');
const fs = require('node:fs');

const SITE_URL = 'https://ai.lounge.ai';
const BAR_HEIGHT = 27; // 26px bar + 1px border
const COMPACT = { width: 420, height: 640 };
const LARGE = { width: 1100, height: 850 };
const OPACITY_STEPS = [1, 0.9, 0.75, 0.6];

// --- persistent overlay state (bounds, opacity, pinned) ---
const stateFile = () => path.join(app.getPath('userData'), 'overlay-state.json');
function loadState() {
  try { return JSON.parse(fs.readFileSync(stateFile(), 'utf8')); } catch { return {}; }
}
let state = {};
function saveState() {
  try { fs.writeFileSync(stateFile(), JSON.stringify(state)); } catch { /* best effort */ }
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    const win = BrowserWindow.getAllWindows()[0];
    if (win) { if (win.isMinimized()) win.restore(); win.focus(); }
  });
}

function createWindow() {
  state = loadState();
  const bounds = state.bounds || COMPACT;
  const win = new BrowserWindow({
    ...bounds,
    minWidth: 320,
    minHeight: 400,
    frame: false,
    alwaysOnTop: state.pinned !== false,
    title: 'AI Lounge',
    icon: path.join(__dirname, '..', 'assets', 'icon.png'),
    backgroundColor: '#101418',
    opacity: state.opacity ?? 1,
    webPreferences: {
      preload: path.join(__dirname, 'chrome-preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  if (state.pinned !== false) win.setAlwaysOnTop(true, 'floating');

  // Own chrome (title bar) as the window page; the remote site lives in a
  // BrowserView below it. Injecting into the remote page failed (site CSP/DOM).
  win.loadFile(path.join(__dirname, 'chrome.html'));

  const view = new BrowserView({
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: true,
    },
  });
  win.setBrowserView(view);
  const [w, h] = win.getSize();
  view.setBounds({ x: 0, y: BAR_HEIGHT, width: w, height: h - BAR_HEIGHT });
  view.setAutoResize({ width: true, height: true });

  // Login/OAuth flows leave the site origin temporarily — keep ALL navigations
  // and popups in-app (browser-like), otherwise login opens the default browser.
  // Provider pages (GitHub/Google/LinkedIn incl. 2FA) and the callback back to
  // the lounge all stay inside the app; popups share the default session.
  view.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://') || url.startsWith('http://')) {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          width: 900,
          height: 750,
          frame: true,
          title: 'AI Lounge',
          webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
        },
      };
    }
    return { action: 'deny' };
  });

  // OAuth popup closed (after callback) → refresh the main view so the
  // logged-in state shows up immediately.
  win.webContents.on('did-create-window', (child) => {
    child.on('closed', () => {
      if (!view.webContents.isDestroyed()) view.webContents.reload();
    });
  });

  const persistBounds = () => {
    if (!win.isMinimized() && !win.isMaximized()) state.bounds = win.getBounds();
    saveState();
  };
  win.on('resize', persistBounds);
  win.on('move', persistBounds);
  win.on('close', persistBounds);

  // Diagnostic screenshot (headless verification): AILOUNGE_SHOT=/path.png
  // Fenster-Capture enthält den BrowserView nicht → Site separat capturen.
  if (process.env.AILOUNGE_SHOT && !process.env.AILOUNGE_FLOW) {
    view.webContents.once('did-finish-load', () => {
      setTimeout(async () => {
        try {
          const img = await win.webContents.capturePage();
          fs.writeFileSync(process.env.AILOUNGE_SHOT, img.toPNG());
          const site = await view.webContents.capturePage();
          fs.writeFileSync(process.env.AILOUNGE_SHOT.replace(/\.png$/, '-site.png'), site.toPNG());
          console.log('screenshots written:', process.env.AILOUNGE_SHOT, '+ -site.png');
        } catch (e) { console.error('screenshot failed:', e.message); }
        app.quit();
      }, 8000); // wait for JS challenge / first paint
    });
  }

  // Diagnostic OAuth flow trace: AILOUNGE_FLOW=github|google|linkedin
  // Loads /login, clicks the provider button, logs the navigation chain.
  if (process.env.AILOUNGE_FLOW) {
    const provider = process.env.AILOUNGE_FLOW.toLowerCase();
    const chain = [];
    const logNav = (url) => { chain.push({ t: Date.now(), url }); console.log('NAV', url); };
    view.webContents.on('did-navigate', (_e, url) => logNav(url));
    view.webContents.on('did-redirect-navigation', (_e, url) => logNav('redirect: ' + url));
    win.webContents.on('did-create-window', (child, details) => {
      logNav('popup: ' + details.url);
      child.webContents.on('did-navigate', (_e, url) => logNav('popup-nav: ' + url));
    });
    view.webContents.once('did-finish-load', () => {
      setTimeout(async () => {
        try {
          const clicked = await view.webContents.executeJavaScript(`
            (() => {
              const links = [...document.querySelectorAll('a,button')];
              const el = links.find(e => /${provider}/i.test(e.textContent) && /continue|sign|log/i.test(e.textContent))
                      || links.find(e => /${provider}/i.test(e.textContent));
              if (el) { el.click(); return el.textContent.trim(); }
              return null;
            })()
          `);
          console.log('clicked:', clicked);
          setTimeout(async () => {
            const out = process.env.AILOUNGE_SHOT || '/tmp/flow.png';
            fs.writeFileSync(out.replace(/\.png$/, '-flow.json'), JSON.stringify({ provider, clicked, chain }, null, 2));
            try {
              const site = await view.webContents.capturePage();
              fs.writeFileSync(out.replace(/\.png$/, '-flow.png'), site.toPNG());
            } catch (e) { console.error('flow shot failed:', e.message); }
            console.log('flow trace written');
            app.quit();
          }, 15000);
        } catch (e) { console.error('flow test failed:', e.message); app.quit(); }
      }, 6000);
    });
    view.webContents.loadURL(SITE_URL + '/login');
    return win;
  }

  // Direct OAuth: import existing Chrome sessions (best effort), then start the
  // GitHub flow automatically — no email/password detour when already logged in.
  (async () => {
    try {
      const res = await importChromeCookies(view.webContents.session);
      console.log('chrome cookie import:', JSON.stringify(res));
    } catch (e) {
      console.log('chrome cookie import unavailable:', e.message);
    }
    view.webContents.loadURL(SITE_URL + '/login');
    view.webContents.once('did-finish-load', () => {
      setTimeout(async () => {
        try {
          const clicked = await view.webContents.executeJavaScript(`
            (() => {
              const els = [...document.querySelectorAll('a,button')];
              const el = els.find(e => /github/i.test(e.textContent) && /continue|sign|log/i.test(e.textContent));
              if (el) { el.click(); return el.textContent.trim(); }
              return null;
            })()
          `);
          console.log('direct-oauth clicked:', clicked);
        } catch (e) { console.log('direct-oauth skipped:', e.message); }
      }, 2500);
    });
  })();
  return win;
}

// --- overlay controls (from the chrome title bar) ---
ipcMain.on('overlay-pin-query', (event) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (win) event.sender.send('overlay-pin-state', win.isAlwaysOnTop());
});

ipcMain.on('overlay-action', (event, action) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (!win) return;
  const view = win.getBrowserView();
  switch (action) {
    case 'opacity': {
      const cur = win.getOpacity();
      const idx = OPACITY_STEPS.findIndex((s) => Math.abs(s - cur) < 0.01);
      const next = OPACITY_STEPS[(idx + 1) % OPACITY_STEPS.length];
      win.setOpacity(next);
      state.opacity = next; saveState();
      break;
    }
    case 'pin': {
      const pinned = !win.isAlwaysOnTop();
      win.setAlwaysOnTop(pinned, 'floating');
      state.pinned = pinned; saveState();
      event.sender.send('overlay-pin-state', pinned);
      break;
    }
    case 'size': {
      const b = win.getBounds();
      const target = b.width <= COMPACT.width + 20 ? LARGE : COMPACT;
      win.setSize(target.width, target.height);
      break;
    }
    case 'import':
      (async () => {
        try {
          const res = await importChromeCookies(view.webContents.session);
          console.log('chrome cookie import:', JSON.stringify(res));
          view.webContents.reload();
        } catch (e) { console.log('chrome cookie import failed:', e.message); }
      })();
      break;
    case 'external':
      if (view) shell.openExternal(view.webContents.getURL());
      break;
    case 'minimize':
      win.minimize();
      break;
    case 'close':
      win.close();
      break;
  }
});

app.whenReady().then(() => {
  const template = [
    {
      label: 'AI Lounge',
      submenu: [
        { label: 'Reload', role: 'reload' },
        { label: 'Force Reload', role: 'forceReload' },
        { label: 'Toggle DevTools', role: 'toggleDevTools' },
        { type: 'separator' },
        { label: 'Quit', role: 'quit' },
      ],
    },
    { label: 'Edit', submenu: [{ role: 'undo' }, { role: 'redo' }, { type: 'separator' }, { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' }] },
    { label: 'View', submenu: [{ role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { type: 'separator' }, { role: 'togglefullscreen' }] },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));

  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});