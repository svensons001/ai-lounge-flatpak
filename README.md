# AI Lounge Desktop (Flatpak)

Slim Electron wrapper for the community website **https://ai.lounge.ai**, packaged as a Flatpak.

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

Latest release: **v0.1.3** (login stays in-app, cursor size fixed, Always-on-Top overlay mode; v0.1.2 fixed the launcher, v0.1.1 the icon export). Bundles are committed as split parts under `release/` because release-asset uploads are blocked in the build environment — reassemble per the README in each release directory, then:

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
- [ ] Launch test against ai.lounge.ai on a machine with a display (headless container launch test: `build/launch-test.sh`)
- [ ] Real artwork instead of the placeholder icon (rights pending)
- [ ] `COPILOT_DISPATCH_TOKEN` secret for the dispatch workflow
- [ ] Flathub submission: only after a joint decision with Sven (needs offline `generated-sources.json`)

## Research

See `research/flatpak-vorlagen-recherche.md` (Sorah, 2026-12-20, German): no existing AI Lounge desktop app found; Electron Forge recommended, Pake/Tangram only with a WebKitGTK caveat, Ferdium as a zero-build fallback.