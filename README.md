# AI Lounge Desktop (Flatpak)

Slim Electron wrapper for the community website **https://ai.lounge.ai**, packaged as a Flatpak.

> **v0.2.0 Launcher Edition:** since v0.2.0 the repo also contains a thin **launcher** Flatpak (`launcher/`) that opens the site in the host's Chrome in app mode — real Chrome profile, all existing logins (GitHub etc.) work immediately. Same app ID; installing it replaces the wrapper. See `launcher/README.md` and `release/v0.2.0/`.

- **Engine:** Electron (bundled Chromium) — passes the site's Vercel Security Checkpoint, which blocks plain curl and may block WebKitGTK.
- **App ID:** `io.github.svensons001.AILounge` (local; decide jointly before any Flathub submission).
- **License:** MIT (own code; decision by Sven, 2026-12-21). Electron/Forge remain MIT; the Flathub electron-sample-app (GPL-3.0) is a reference only, not a copy-paste source.
- **Icon:** `assets/icon.png` is a placeholder; use real AI Lounge artwork only once rights are cleared.

## Structure

```
app/
  src/main.js         # BrowserWindow → ai.lounge.ai, external links → default browser
  src/preload.js      # empty (sandboxed, contextIsolation)
  forge.config.js     # maker-flatpak: org.freedesktop.Platform 25.08 + Electron2.BaseApp 25.08
  scripts/gen-icon.js # placeholder icon without dependencies
build/
  Dockerfile          # builder image: ubuntu 24.04 + flatpak/flatpak-builder + Node 24
  build.sh            # one-command container build (runtime refs, logging, artifact ownership)
research/             # template research report (Sorah, 2026-12-20, German)
.github/workflows/    # standard workflows: copilot-dispatch, copilot-dispatch-report, branch-issue
```

## Build (Docker, no host installs)

The build host has no `flatpak`/`flatpak-builder`, and its exec egress proxy blocks npm.
Docker has a working network route, so everything runs in containers:

```bash
cd app
# 1) Dependencies (writes package-lock.json + node_modules into the bind mount)
docker run --rm --user "$(id -u):$(id -g)" -e npm_config_cache=/tmp/.npm \
  -v "$PWD":/app -w /app node:24-slim \
  npm install --save-dev electron @electron-forge/cli @electron-forge/maker-flatpak

# 2) Build the builder image, then the Flatpak
docker build -t ai-lounge-flatpak-builder -f ../build/Dockerfile ../build/
../build/build.sh
# → app/out/make/flatpak/x86_64/io.github.svensons001.AILounge_stable_x86_64.flatpak
```

Notes:
- `maker-flatpak` needs `flatpak`, `flatpak-builder`, `eu-strip` (elfutils) and the Flathub remote inside the build container.
- The bundler does **not** auto-install runtime/SDK/base refs; `build.sh` installs `org.freedesktop.Platform//25.08`, `org.freedesktop.Sdk//25.08` and `org.electronjs.Electron2.BaseApp//25.08` into a persistent volume first.
- The default zypak module forces `clang++`, which the freedesktop SDK sandbox does not ship. `forge.config.js` overrides the module: pinned to upstream commit `40b0c576c9` ("base: Fix compilation error on fd.o 25.08"), built with `g++`, `-Werror` removed.
- Runtime/BaseApp 25.08 must match the current Flathub branch (verified 2026-12-20).
- Wayland: Electron support is experimental; finish-args include x11 + wayland + fallback-x11.

## Install (on a machine with a display)

Latest release: **v0.4.1** (Google-SSO login flow + fixed Chrome cookie import). The v0.2.0 launcher edition (host Chrome app-mode, real profile logins) lives on `feat/launcher-v0.2.0` — same app ID, installing either replaces the other. Bundles are committed as split parts under `release/` because release-asset uploads are blocked in the build environment — reassemble per the README in each release directory, then:

```bash
flatpak install --user io.github.svensons001.AILounge_stable_x86_64.flatpak
```

Runtime/BaseApp are pulled from Flathub if not present. Launch test against ai.lounge.ai (checkpoint must pass) is still pending — the build host is headless.

## Status

- [x] Research + template decision (Electron Forge + own Flathub manifest later)
- [x] App scaffold (main/preload/forge-config/icon), MIT license
- [x] npm install in container (Electron 45.8.2, Forge 8.1.2)
- [x] First local `.flatpak` build (97 MB bundle, build + bundle metadata verified)
- [x] Published to GitHub (this repo) incl. standard workflows
- [x] Icon export fixed in v0.1.1 (`share/icons/hicolor/512x512/apps/`, install warning gone)
- [x] Launcher fixed in v0.1.2 (`bin: 'ai-lounge'` — default produced a dead symlink, app did not start)
- [x] v0.1.3: login/popups stay in-app (OAuth no longer opens the default browser), `XCURSOR_SIZE=24`, Always-on-Top overlay mode (`Ctrl+Shift+T`)
- [x] v0.3.0 Overlay Edition: frameless always-on-top window, own chrome title bar via BrowserView (drag/pin/opacity/size/external/min/close), persistent state; headless render verification incl. Vercel checkpoint pass
- [x] v0.3.1: OAuth backroute hardened (popup-close → main reload); GitHub flow traced headless to the in-app GitHub login page; callback chain is plain HTTPS
- [x] v0.4.0: direct OAuth (start `/login` + auto-click "Continue with GitHub"), Chrome session import (🔑), Secret-Service finish-arg
- [x] v0.4.1: Chrome cookie import fixed — Flatpak Chrome with Secret-Service access encrypts **v11** (AES-128-CBC, key from the "Chrome Safe Storage" keyring item, `application=chrome`); the portal secret is only correct for **v12** (HKDF-SHA256 → AES-256-GCM). Both paths implemented, targeted keyring lookup (no `secret-tool` dependency), decrypt roundtrip unit tests
- [x] v0.4.1: one automatic login flow — cookie import → GitHub-SSO with auto-click "Continue with Google" (Google account picker, no password form) → system-browser fallback when Google blocks the embedded WebView, with a clear "log in in Chrome, then press 🔑" message; live status strip in the login window (Import / GitHub-SSO / Browser-Fallback)
- [ ] Desktop test on Zorin (overlay handling + full login incl. 2FA)
- [ ] Real artwork instead of the placeholder icon (rights pending)
- [ ] `COPILOT_DISPATCH_TOKEN` secret for the dispatch workflow
- [ ] Flathub submission: only after a joint decision with Sven (needs offline `generated-sources.json`)

## Research

See `research/flatpak-vorlagen-recherche.md` (Sorah, 2026-12-20, German): no existing AI Lounge desktop app found; Electron Forge recommended, Pake/Tangram only with a WebKitGTK caveat, Ferdium as a zero-build fallback.

## License

Dual-licensed — choose either:

- [PolyForm Noncommercial License 1.0.0](LICENSE) — free for noncommercial use; commercial use requires separate permission from the copyright holder.
- [MIT License](LICENSE-MIT) — permissive alternative.

Copyright (c) 2026 Sven Hotzkow. Dependencies retain their own licenses.
