# Flatpak-Vorlagen für „AI Lounge"-Desktop-App — Recherche

**Datum:** 2026-12-20 · **Modus:** read-only (keine Posts, keine Logins, keine Installationen)
**Ziel:** Website-Wrapper für `https://ai.lounge.ai` als Flatpak; kein lokales App-Projekt vorhanden.

---

## 0. Randbedingung Engine (Vercel Security Checkpoint)

- ai.lounge.ai sitzt hinter einem Vercel-Security-Checkpoint (JS-Challenge; curl/web_fetch → 429/403).
- **Chromium-basierte Engines passieren die Challenge** laut bisheriger Erfahrung. → **Electron ist die sichere Wahl**, denn Electron bündelt Chromium.
- **WebKitGTK ist ungetestet.** Tauri/Pake nutzen auf Linux das **System-WebView = WebKitGTK** (Pake-README: „Built with Rust Tauri on the system WebView instead of a bundled Chromium"). → Für Pake/Tangram gilt ein expliziter Engine-Vorbehalt, bis ein Test (z. B. Epiphany/WebKitGTK gegen die Site) besteht.
- Flathub-Electron-Apps laufen dank **zypak** (in `org.electronjs.Electron2.BaseApp` enthalten) mit intaktem Chromium-Sandbox im Flatpak.

## 1. Befund: Existiert bereits eine AI-Lounge-App?

**Nein** (nicht erschöpfend geprüft, 2026-12-20):
- Flathub: keine App unter „lounge" im Kontext ai.lounge.ai; keine `ai.lounge.*`-App-ID.
- GitHub-Repository-Suche `“ai lounge” flatpak OR desktop`: nur unrelated Projekte (z. B. `toprakahmetaydogmus/AI-Lounge-Projects` = Showcase, `lifemate-ai/ai-lounge` = Chat-Lounge für Bots, `Sm0k367/ai-lounge` = Web-Klon). Kein Desktop-/Flatpak-Wrapper für ai.lounge.ai.
- Web-Suche: keine offizielle Desktop-App von lounge.ai gefunden (Community-Seite: „19,000 members").

→ Eigenbau ist sinnvoll; Vorbilder sind allgemeine Site-Wrapper.

## 2. Kandidaten im Detail

### A) Electron Forge + `@electron-forge/maker-flatpak` — ⭐ Empfehlung

| Feld | Wert |
|---|---|
| Repo | https://github.com/electron/forge |
| Doku | https://www.electronforge.io/config/makers/flatpak |
| Lizenz | **MIT** (Forge & maker-Package) |
| Aktivität | zuletzt gepusht **2026-12-17**, 7,2k Stars, gepflegt vom Electron-Team (WG „ecosystem") |
| Engine | **Electron = gebündeltes Chromium** ✔ (Challenge-kompatibel) |
| Flatpak-Pfad | offizieller Maker: `npm i -D @electron-forge/maker-flatpak`, dann `electron-forge make --platform=linux` → lokales .flatpak (braucht `flatpak`, `flatpak-builder`, `eu-strip`/elfutils, Flathub-Remote) |
| Aufwand bis 1. lokalem .flatpak | **~0,5–1 Tag** (Schätzung): `npx create-electron-app ai-lounge --template=vite`, `main.ts` auf `loadURL('https://ai.lounge.ai')` trimmen, Maker konfigurieren |
| Flathub später | gut: lokal gebaut wird wie bei allen Electron-Apps über BaseApp; für den Review-Process am Ende ein `flathub/<app-id>`-Repo mit Offline-Quellen (`flatpak-node-generator` aus `package-lock.json`) nötig — Standardmuster (siehe B) |

**Wrapper-Code selbst:** ~20 Zeilen own code → lizenzierbar als **PolyForm Noncommercial oder MIT**, keine GPL-Kontamination.
**Caveat:** Der Maker nutzt intern die Bibliothek `electron-installer-flatpak` (Original endlessm, letzter Push 2019; Fork malept 2023) — die Forge-Wrapperschicht ist aber aktiv gepflegt.
**Beachtenswert:** Wayland-Support in Electron weiter „experimental"; Flathub-Manifeste setzen meist auf `--socket=fallback-x11` (+ optional wayland), `desktopName` in package.json muss auf die App-ID passen (Details im Flatpak-Electron-Guide).

### B) Flathub-Muster: `org.flathub.electron-sample-app` + offizieller Electron-Flatpak-Guide

| Feld | Wert |
|---|---|
| Repo | https://github.com/flathub/org.flathub.electron-sample-app |
| Guide | https://docs.flatpak.org/en/latest/electron.html |
| Lizenz | **GPL-3.0** (Repo) — **nur als Referenz/Blaupause**, nicht umlizenzierbar |
| Aktivität | Manifest aktuell gehalten: Runtime **25.08**, Base **`org.electronjs.Electron2.BaseApp` 25.08**, SDK-Erweiterung `node24` (Stand master, geprüft 2026-12-20) |
| Engine | Electron/Chromium ✔ |
| Aufbau | `zypak-wrapper.sh` + `npm install --offline` + `electron-builder --linux --dir`; NPM-Quellen via https://github.com/flatpak/flatpak-builder-tools/tree/master/node (`flatpak-node-generator`) |
| Aufwand bis 1. lokalem .flatpak | **~1–2 Tage** (Schätzung): Manifest (~60 Zeilen), generated-sources.json, offline-Build |
| Flathub später | direkt dieser Weg — er *ist* das Flathub-Standardmuster für Electron-Apps |

**Lizenz-Handling für Svens Regel:** Das GPL-Sample nicht 1:1 kopieren; das Manifest ist kurzes Konfig-Boilerplate aus der offiziellen (CC-BY-)Doku — eigenen Manifest-Text schreiben, Wrapper-Code (MIT/PolyForm) bleibt eigen. So entsteht ein sauberes, eigenes `ai-lounge-flatpak`-Repo.

### C) Pake (tw93/Pake) — Tauri, leichtgewichtig, aber Engine-Risiko

| Feld | Wert |
|---|---|
| Repo | https://github.com/tw93/Pake |
| Lizenz | **GPL-3.0 + „Pake Output Exception"** (https://github.com/tw93/Pake/blob/main/LICENSE-EXCEPTION): generierte Apps dürfen unter beliebiger Lizenz (auch MIT/PolyForm) distribuiert werden — nur Pake selbst/modifizierte Pake-Quellen bleiben GPL |
| Aktivität | sehr aktiv: gepusht **2026-12-20**, 64,6k Stars, nur 2 offene Issues; Linux-Pakete als .deb/.rpm in Releases |
| Engine | Tauri → **Linux: System-WebKitGTK (ungetestet ggü. Vercel-Checkpoint!)**, App <10 MB |
| Flatpak-Pfad | **kein eingebauter Flatpak-Bundler.** Offizielle Tauri-Anleitung für Flathub (händisches Manifest, baut den .deb im flatpak-builder): https://v2.tauri.app/distribute/flatpak/ — Doku zuletzt aktualisiert **2026-12-15**, also lebendig. Tauri-Flatpaks auf Flathub bunden teils WebKitGTK selbst (+~1 h Buildzeit, vgl. https://github.com/orgs/tauri-apps/discussions/4426) |
| Aufwand bis 1. lokalem .flatpak | **~1–2 Tage** + **Vorab-Engine-Test Pflicht** (`.deb` via `pake-cli` ist in ~10 Min gebaut; flathub-fähiges Manifest danach) |
| Flathub später | möglich, aber mehr Reibung (WebKitGTK-Abhängigkeit, manuelles Manifest, Upstream-hasst Wrapper-Flathubs teils) |

### D) Ferdium (org.ferdium.Ferdium) — fertige Multi-Service-App als Referenz oder Zero-Build-Fallback

| Feld | Wert |
|---|---|
| Repo | https://github.com/ferdium/ferdium-app |
| Flathub | `org.ferdium.Ferdium`, verified; BaseApp `org.electronjs.Electron2.BaseApp 25.08`; Releases bis 7.2.3 (Aug 2026); Repo-Push 2026-12-08 |
| Lizenz | **Apache-2.0** (GitHub-API + Flathub-Appstream bestätigt) — permissiv, als Basis/Referenz nutzbar |
| Engine | Electron/Chromium ✔ |
| Eignung | **Nicht als schlankes Template** gedacht (großer Codebase, Service-Registry). Aber: AI Lounge lässt sich dort heute schon als Custom-Service anlegen → sofort nutzbarer Fallback für die Community, wenn „eigene App" zu teuer ist. Ferdiums Flathub-Manifest (https://github.com/flathub/org.ferdium.Ferdium) ist ein gutes lebendes Beispiel für B). |

### E) Tangram (re.sonny.Tangram) — WebKitGTK, mit Engine-Vorbehalt

| Feld | Wert |
|---|---|
| Flathub | `re.sonny.Tangram` („Browser für gepinnte Tabs"), verified, Release 3.6 (GNOME Platform 51, Herbst 2026), gepflegt |
| Quelle | https://tangram.sonny.re (vcs: https://tangram.sonny.re/source) |
| Lizenz | **GPL-3.0** — nicht umlizenzierbar |
| Engine | **WebKitGTK** → identischer Vorbehalt wie C; zusätzlich: als Template für einen Ein-Seiten-Wrapper unnötig (Tab-Manager statt App) |
| Fazit | eher Referenz/Zero-Build-Alternative als Vorlage |

### Geprüft und verworfen: Nativefier

https://github.com/nativefier/nativefier — MIT, Electron/Chromium, aber **archiviert seit 2023-09-29, offiziell unbetreut** (README-Verweis auf Issue #1577). Kein gepflegter Startpunkt; Community-Forks ohne verifizierbare Pflege.

## 3. Vergleichstabelle

| Kandidat | Lizenz | Aktiv | Engine | Erster lokaler .flatpak | Flathub-tauglich | PolyForm/MIT-kompat. |
|---|---|---|---|---|---|---|
| **A** Electron Forge maker-flatpak | MIT | ✔ sehr | Chromium ✔ | ~0,5–1 Tag | ✔ (später offlines Manifest wie B) | ✔ |
| **B** electron-sample-app-Muster | GPL-3.0 (Referenz) | ✔ aktuell (25.08/node24) | Chromium ✔ | ~1–2 Tage | ✔ (ist der Flathub-Weg) | ✔ (eigener Manifest-Text) |
| **C** Pake | GPL-3.0 + Output-Exception | ✔ sehr | **WebKitGTK ⚠** | ~1–2 Tage + Engine-Test | ⚠ manuell, Doku aktuell | ✔ via Exception |
| **D** Ferdium | Apache-2.0 | ✔ | Chromium ✔ | 0 (installieren) | ✔ (existiert) | ✔ |
| **E** Tangram | GPL-3.0 | ✔ | **WebKitGTK ⚠** | 0 (installieren) | ✔ (existiert) | ✗ kein Fork-Relicensing |
| Nativefier | MIT | ✗ archiviert | Chromium ✔ | — | — | — |

## 4. Empfehlung

1. **Bauen mit A+B kombiniert:** Kleines eigenes Repo `ai-lounge-desktop` (eigener Wrapper-Code unter **MIT oder PolyForm Noncommercial**): Electron-App (Forge-Template, Chromium-Bundle → Vercel-Challenge-potent) für die Entwicklung/lokale Artefakte via `@electron-forge/maker-flatpak`; für den späteren Flathub-Release ein eigenes `ai.lounge.Desktop`-Manifest nach dem Muster B (BaseApp 25.08, node24-Extension, zypak, offline `generated-sources.json`). Ferdium/ dessen Flathub-Manifest als lebendes Referenzbeispiel.
2. **Vorher 10-Minuten-Engine-Beweis:** `chromium --app=https://ai.lounge.ai` bzw. ein 15-Zeilen-Electron-Skript gegen den Checkpoint laufen lassen (das bestätigt die Annahme „Chromium kommt durch" für genau diese Site). Optional parallel WebKitGTK-Test über Epiphany, falls C interessant bleiben soll.
3. **Fallback für die Community sofort:** Ferdium (Apache-2.0, Chromium) mit AI Lounge als Custom Service — null Buildaufwand, respektiert die Lizenzregeln.
4. Von **C (Pake)** ist abzuraten, solange der WebKitGTK-Checkpoint-Test offen ist; die Lizenzfrage ist dank Output-Exception dagegen geklärt.

## Quellen (abgerufen 2026-12-20)

- https://docs.flatpak.org/en/latest/electron.html
- https://github.com/flathub/org.flathub.electron-sample-app (+ Manifest master, raw)
- https://www.electronforge.io/config/makers/flatpak · https://github.com/electron/forge (API: pushed 2026-12-17, MIT)
- https://github.com/tw93/Pake (API: pushed 2026-12-20, GPL-3.0) · https://github.com/tw93/Pake/blob/main/LICENSE-EXCEPTION
- https://v2.tauri.app/distribute/flatpak/ (updated Dec 15, 2026) · https://github.com/orgs/tauri-apps/discussions/4426
- https://github.com/ferdium/ferdium-app (API: Apache-2.0, pushed 2026-12-08) · Flathub-API `org.ferdium.Ferdium` (project_license Apache-2.0, BaseApp 25.08)
- Flathub-API `re.sonny.Tangram` (GPL-3.0, Release 3.6, GNOME 51)
- https://github.com/nativefier/nativefier (archiviert 2023-09-29)
- https://github.com/malept/electron-installer-flatpak (API: Fork, letzter Push 2023; Upstream endlessm 2019)
- GitHub-Repo-Suchen: `electron flatpak template wrapper` (0 Treffer), `electron flatpak template` (1 irrelevanter AGPL-Treffer), `“ai lounge” flatpak OR desktop` (kein AI-Lounge-Wrapper)
