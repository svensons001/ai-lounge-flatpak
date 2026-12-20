# AI Lounge Desktop (Flatpak)

Schlanker Electron-Wrapper für die Community-Website **https://ai.lounge.ai**, paketiert als Flatpak.

- **Engine:** Electron (gebündeltes Chromium) — passiert den Vercel Security Checkpoint der Seite, an dem curl/WebKitGTK scheitern können.
- **App-ID:** `io.github.svensons001.AILounge` (lokal; vor einer Flathub-Veröffentlichung gemeinsam festlegen).
- **Lizenz:** MIT (eigener Code, Entscheidung Sven 2026-12-21). Electron/Forge bleiben MIT; das Flathub-Electron-Sample (GPL-3.0) dient nur als Referenz, nicht als Copy-Paste-Quelle.
- **Icon:** `assets/icon.png` ist ein Platzhalter; echtes AI-Lounge-Artwork erst mit geklärten Rechten verwenden.

## Struktur

```
app/
  src/main.js        # BrowserWindow → ai.lounge.ai, External-Links → Standardbrowser
  src/preload.js     # leer (sandboxed, contextIsolation)
  forge.config.js    # maker-flatpak: org.freedesktop.Platform 25.08 + Electron2.BaseApp 25.08
  scripts/gen-icon.js# Platzhalter-Icon ohne Abhängigkeiten
research/            # Sorahs Vorlagen-Recherche (2026-12-20)
```

## Build (Docker, ohne Host-Installationen)

Der Gateway-Host hat kein `flatpak`/`flatpak-builder`; der exec-Egress-Proxy blockiert npm.
Docker hat freie Netzroute, daher läuft alles im Container:

```bash
cd app
# 1) Abhängigkeiten (schreibt package-lock.json + node_modules ins gemountete Verzeichnis)
docker run --rm -v "$PWD":/app -w /app node:24-slim \
  npm install --save-dev electron @electron-forge/cli @electron-forge/maker-flatpak

# 2) Flatpak bauen (flatpak-builder-Container, folgt)
#    Ziel: out/make/flatpak/*.flatpak
```

Hinweise:
- `maker-flatpak` braucht `flatpak`, `flatpak-builder`, `eu-strip` (elfutils) und den Flathub-Remote im Build-Container.
- Runtime/BaseApp 25.08 müssen zum Flathub-Stand passen (Recherche 2026-12-20: aktuell).
- Wayland: Electron-Support experimentell; Finish-Args enthalten x11 + wayland + fallback-x11.

## Status

- [x] Recherche + Template-Entscheidung (Electron Forge + eigenes Flathub-Manifest später)
- [x] App-Scaffold (main/preload/forge-config/Icon)
- [ ] npm install im Container
- [ ] flatpak-builder-Container aufsetzen
- [ ] Erster lokaler `.flatpak`-Build
- [ ] Start-Test gegen ai.lounge.ai (Checkpoint muss passieren; Host hat kein Display → Test auf Desktop-Maschine oder via X-Forwarding)
- [ ] Flathub-Veröffentlichung: nur nach gemeinsamer Entscheidung mit Sven (offline generated-sources.json nötig)

## Recherche

Siehe `research/flatpak-vorlagen-recherche.md` (Sorah, 2026-12-20): keine existierende AI-Lounge-App gefunden; Electron Forge empfohlen, Pake/Tangram nur mit WebKitGTK-Vorbehalt, Ferdium als Zero-Build-Fallback.