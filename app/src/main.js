const { app, BrowserWindow, BrowserView, Menu, ipcMain, shell, net } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { importChromeCookies } = require('./chrome-cookies');

const SITE_URL = 'https://ai.lounge.ai';
const BAR_HEIGHT = 27; // 26px bar + 1px border
const STATUS_HEIGHT = 24;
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

const delay = (ms) => new Promise((r) => setTimeout(r, ms));

// GitHub-Session über die Cookies prüfen (Werte bleiben lokal, nie geloggt).
function hasGitHubSessionCookie(cookies) {
  return cookies.some((c) => /(^|\.)github\.com$/.test(c.domain)
    && (c.name === 'user_session' || c.name === '__Host-user_session_same_site'));
}

// Authentifizierter GET gegen GitHub: eingeloggt → 200 auf /settings/profile,
// ausgeloggt → Redirect zum Login. Es werden nur Status + finale URL berichtet.
function githubSessionProbe(session) {
  return new Promise((resolve, reject) => {
    const req = net.request({
      url: 'https://github.com/settings/profile',
      session,
      useSessionCookies: true,
      credentials: 'include',
      redirect: 'follow',
    });
    req.on('response', (resp) => {
      resp.on('data', () => { /* Body verwerfen — nichts loggen */ });
      resolve({ status: resp.statusCode, finalUrl: resp.url });
    });
    req.on('error', reject);
    req.end();
  });
}

// Klickt das erste passende Element; gibt den Button-Text zurück (keine Secrets).
async function clickByText(wc, patterns) {
  try {
    return await wc.executeJavaScript(`(() => {
      const pats = ${JSON.stringify(patterns.map((p) => p.source))};
      const els = [...document.querySelectorAll('a,button,[role="button"],[role="link"]')];
      for (const src of pats) {
        const re = new RegExp(src, 'i');
        const el = els.find((e) => re.test((e.textContent || '').trim()));
        if (el) { el.click(); return (el.textContent || '').trim().slice(0, 60); }
      }
      return null;
    })()`);
  } catch { return null; }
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

  // --- Statusanzeige im Login-Fenster (Import / GitHub-SSO / Browser-Fallback) ---
  let statusVisible = false;
  let statusTimer = null;
  let lastStatus = null;
  function positionView() {
    const [w, h] = win.getSize();
    const y = BAR_HEIGHT + (statusVisible ? STATUS_HEIGHT : 0);
    view.setBounds({ x: 0, y, width: w, height: Math.max(100, h - y) });
  }
  positionView();
  view.setAutoResize({ width: true, height: true });

  function setStatus(text, kind = 'info', opts = {}) {
    if (statusTimer) { clearTimeout(statusTimer); statusTimer = null; }
    statusVisible = true;
    lastStatus = { text, kind };
    console.log('login-status:', kind, text);
    positionView();
    win.webContents.send('login-status', lastStatus);
    if (!opts.sticky && opts.hideAfter) {
      statusTimer = setTimeout(() => {
        statusVisible = false;
        lastStatus = null;
        positionView();
        win.webContents.send('login-status', null);
      }, opts.hideAfter);
    }
  }
  // chrome.html registriert seinen Listener erst nach Load — frühere Status-
  // Meldungen gingen sonst verloren. Bei jedem Load der Chrome-Seite nachsenden.
  win.webContents.on('did-finish-load', () => {
    win.webContents.send('login-status', lastStatus);
  });

  // --- Login-Flow: Import → GitHub-SSO (Google) → Browser-Fallback ---
  const flow = { active: false, done: false, fallback: false, googleUrl: null, githubLoginUrl: null, watchdog: null, githubClicked: false, popups: 0 };

  function armFlow() {
    flow.active = true; flow.done = false; flow.fallback = false;
    flow.googleUrl = null; flow.githubLoginUrl = null; flow.githubClicked = false;
    if (flow.watchdog) clearTimeout(flow.watchdog);
    flow.watchdog = setTimeout(() => {
      if (flow.active && !flow.done && !flow.fallback) {
        setStatus('Login noch nicht abgeschlossen – bitte Fenster prüfen (2FA/Bestätigung?) oder 🔑 erneut drücken.', 'warn', { sticky: true });
      }
    }, 120000);
  }

  function loginSuccess() {
    if (flow.done) return;
    flow.done = true; flow.active = false;
    if (flow.watchdog) clearTimeout(flow.watchdog);
    setStatus('Eingeloggt ✔', 'ok', { hideAfter: 6000 });
  }

  function openBrowserFallback(reason, currentUrl) {
    if (flow.fallback || flow.done) return;
    flow.fallback = true;
    if (flow.watchdog) clearTimeout(flow.watchdog);
    // Die OAuth-Callback-Kette der Lounge ist reines HTTPS (kein Custom-Scheme/
    // Loopback) — die Session landet nach dem Browser-Login in Chrome. Der Weg
    // zurück in die App ist der 🔑-Import (GitHub-/Lounge-Cookies aus Chrome).
    const target = flow.googleUrl || currentUrl || flow.githubLoginUrl || SITE_URL + '/login';
    shell.openExternal(target);
    setStatus('Schritt 3/3: ' + reason + '. Anmeldung im System-Browser geöffnet – dort einloggen, dann 🔑 drücken.', 'warn', { sticky: true });
  }

  async function startLoginFlow() {
    armFlow();
    setStatus('Schritt 1/3: Chrome-Cookie-Import läuft…', 'info', { sticky: true });
    let res;
    try {
      res = await importChromeCookies(view.webContents.session);
      console.log('chrome cookie import:', JSON.stringify(res));
    } catch (e) {
      res = { error: String(e.message).slice(0, 160) };
      console.log('chrome cookie import unavailable:', res.error);
    }
    if (res.error) {
      setStatus('Schritt 1/3: Import nicht möglich (' + res.error + ') – OAuth-Flow wird versucht.', 'warn', { sticky: true });
    } else {
      const failNote = res.failed ? `, ${res.failed} fehlgeschlagen` : '';
      setStatus(`Schritt 1/3: Import fertig – ${res.imported}/${res.found} Cookies${failNote}. Schlüssel: ${res.keySources.join(', ') || 'keine'}.`, 'info', { sticky: true });
    }
    // Site laden: mit importierter Lounge-Session direkt eingeloggt, sonst /login.
    view.webContents.loadURL(SITE_URL);
  }

  // 🔑-Button (overlay-action 'import') startet den kompletten Flow erneut.
  win.webContents.on('ailounge-reimport', () => { startLoginFlow().catch(() => {}); });

  // Navigations-Beobachter: erkennt Login-Seiten, klickt Provider-Buttons,
  // meldet Status und Erfolg. Läuft auf Haupt-View und OAuth-Popups.
  async function handlePage(wc, url) {
    let u; try { u = new URL(url); } catch { return; }
    const host = u.hostname;

    if (host === 'ai.lounge.ai') {
      // Eingeloggt erkennbar an /home bzw. OAuth-Callback — die öffentliche
      // Landing-Page (/) und /login sind KEIN Erfolgsindikator.
      if (u.pathname.startsWith('/home') || u.pathname.startsWith('/auth/callback')) {
        loginSuccess();
        return;
      }
      if (!flow.active || flow.done || flow.fallback) return;
      if (u.pathname === '/' || u.pathname === '') {
        wc.loadURL(SITE_URL + '/login');
        return;
      }
      if (u.pathname.startsWith('/login')) {
        // Nicht erneut klicken, solange ein OAuth-Popup offen ist (sonst
        // opened der Main-View bei Re-Renders weitere Popups).
        if (flow.githubClicked && flow.popups > 0) return;
        await delay(1500); // React-Rendering abwarten
        const clicked = await clickByText(wc, [/continue with github/i, /mit github fortfahren/i, /sign in with github/i, /github anmelden/i]);
        console.log('lounge-login clicked:', clicked);
        if (clicked) flow.githubClicked = true;
        setStatus(clicked ? 'Schritt 2/3: GitHub-SSO wird geöffnet…' : 'Login-Seite geladen – warte auf GitHub-Button…', 'info', { sticky: true });
      }
      return;
    }
    if (host === 'auth.lounge.ai') {
      if (flow.active) setStatus('OAuth-Callback läuft…', 'info', { sticky: true });
      return;
    }
    if (!flow.active || flow.done || flow.fallback) return;

    if (host === 'github.com' && (u.pathname.startsWith('/login/oauth/authorize'))) {
      await delay(1200);
      const a = await clickByText(wc, [/^authorize/i, /autorisieren/i]);
      if (a) setStatus('GitHub: App-Autorisierung wird geklickt…', 'info', { sticky: true });
      return;
    }

    if (host === 'github.com' && (u.pathname.startsWith('/login') || u.pathname.startsWith('/session'))) {
      flow.githubLoginUrl = url;
      // Google-Button ggf. erst nach Client-Rendering da → mehrere Versuche.
      let g = null;
      for (let i = 0; i < 4 && !g; i++) {
        await delay(i === 0 ? 1200 : 1500);
        g = await clickByText(wc, [/continue with google/i, /mit google fortfahren/i, /sign in with google/i, /mit google anmelden/i]);
      }
      console.log('github-login google-click:', g);
      if (g) { setStatus('Schritt 2/3: GitHub-SSO über Google…', 'info', { sticky: true }); return; }
      const hasForm = await wc.executeJavaScript(`!!document.querySelector('input[name="login"],input[name="password"],#login_field')`).catch(() => false);
      if (hasForm) {
        openBrowserFallback('GitHub zeigt das Passwort-Formular (kein Google-Button gefunden)', url);
      } else {
        setStatus('GitHub-Seite geladen – warte auf Login-Optionen…', 'info', { sticky: true });
      }
      return;
    }

    if (host === 'accounts.google.com' || host.endsWith('.google.com')) {
      flow.googleUrl = url;
      await delay(1500);
      const text = await wc.executeJavaScript(`document.body ? document.body.innerText.slice(0, 4000) : ''`).catch(() => '');
      if (/browser or app may not be secure|couldn.?t sign you in|this browser or app may not be secure|dieser browser oder diese app ist möglicherweise nicht sicher|zugriff blockiert/i.test(text)) {
        openBrowserFallback('Google blockiert den eingebetteten Browser („browser or app may not be secure“)', url);
        return;
      }
      // Account-Picker: ersten Account wählen (ohne manuelle Klicks).
      const picked = await wc.executeJavaScript(`(() => { const el = document.querySelector('[data-identifier]'); if (el) { el.click(); return true; } return false; })()`).catch(() => false);
      if (picked) { setStatus('Google-Account-Picker: Account wird gewählt…', 'info', { sticky: true }); return; }
      const cont = await clickByText(wc, [/^(continue|weiter|allow|zulassen|confirm|bestätigen|accept|akzeptieren)$/i]);
      if (cont) { setStatus('Google: Bestätigung wird geklickt…', 'info', { sticky: true }); return; }
      setStatus('Schritt 2/3: Google-Anmeldung läuft – ggf. Eingaben/2FA im Fenster nötig.', 'info', { sticky: true });
      return;
    }
  }

  function watchContents(wc) {
    wc.on('did-navigate', (_e, url) => { handlePage(wc, url).catch(() => {}); });
    wc.on('did-finish-load', () => { handlePage(wc, wc.getURL()).catch(() => {}); });
  }
  watchContents(view.webContents);

  // Login/OAuth flows leave the site origin temporarily — keep ALL navigations
  // and popups in-app (browser-like), otherwise login opens the default browser.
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
    flow.popups++;
    watchContents(child.webContents);
    child.on('closed', () => {
      flow.popups = Math.max(0, flow.popups - 1);
      if (!view.webContents.isDestroyed()) view.webContents.reload();
    });
  });

  const persistBounds = () => {
    if (!win.isMinimized() && !win.isMaximized()) state.bounds = win.getBounds();
    saveState();
  };
  win.on('resize', () => { persistBounds(); positionView(); });
  win.on('move', persistBounds);
  win.on('close', persistBounds);

  // Diagnostic screenshot (headless verification): AILOUNGE_SHOT=/path.png
  // Fenster-Capture enthält den BrowserView nicht → Site separat capturen.
  if (process.env.AILOUNGE_SHOT && !process.env.AILOUNGE_FLOW && !process.env.AILOUNGE_IMPORT_TEST) {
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

  // Import-Test gegen das echte Host-Chrome-Profil (Desktop-Diagnose):
  // AILOUNGE_IMPORT_TEST=1 → Import + GitHub-Session-Probe, dann Exit.
  // Berichtet nur Metadaten (Counts, Status, finale URL) — keine Cookie-Werte.
  if (process.env.AILOUNGE_IMPORT_TEST) {
    (async () => {
      const out = { import: null, github: null };
      try {
        out.import = await importChromeCookies(view.webContents.session);
      } catch (e) {
        out.import = { error: String(e.message).slice(0, 200) };
      }
      try {
        const all = await view.webContents.session.cookies.get({});
        out.github = { hasSessionCookie: hasGitHubSessionCookie(all) };
        const probe = await githubSessionProbe(view.webContents.session);
        out.github.status = probe.status;
        out.github.finalUrl = probe.finalUrl;
        out.github.valid = probe.status === 200 && probe.finalUrl.startsWith('https://github.com/settings/profile');
      } catch (e) {
        out.github = Object.assign(out.github || {}, { error: String(e.message).slice(0, 200) });
      }
      console.log('IMPORT-TEST ' + JSON.stringify(out));
      app.quit();
    })();
    return win;
  }

  // Normalstart: automatischer Login-Flow (Import → GitHub-SSO → Fallback).
  startLoginFlow();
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
      // 🔑: kompletter Flow erneut (Import → GitHub-SSO → Browser-Fallback).
      win.webContents.emit('ailounge-reimport');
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
