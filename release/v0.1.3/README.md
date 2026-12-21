# AI Lounge Desktop v0.1.3 — Flatpak bundle (split parts)

The `.flatpak` bundle is stored here in 20 MiB parts because release-asset uploads
(`uploads.github.com`) are blocked in the build environment.

**v0.1.3 changes (UX feedback from Zorin OS):**
- **Login stays in-app:** OAuth/login flows and popups no longer open the default
  browser; all navigations and child windows stay inside the app (browser-like).
- **Cursor size:** `XCURSOR_SIZE=24` is now passed through the Flatpak finish-args
  (the pointer was tiny because Flatpak does not inherit the host cursor size).
- **Overlay mode:** new menu toggle *Always on Top (Overlay Mode)*
  (`Ctrl+Shift+T`) keeps the window above other windows.

## Reassemble

```bash
cat io.github.svensons001.AILounge_stable_x86_64.flatpak.part-* > io.github.svensons001.AILounge_stable_x86_64.flatpak
```

## Verify

- Size: **97,064,752 bytes**
- SHA-256: `a97c07e2fdbb08490698c235e09a5a8f5dbf3a5c8349487b0a52d09c8eb03fb4`

```bash
sha256sum io.github.svensons001.AILounge_stable_x86_64.flatpak
```

## Install / update (machine with a display)

```bash
flatpak install --user io.github.svensons001.AILounge_stable_x86_64.flatpak
```

Updates an existing v0.1.x installation. Runtime `org.freedesktop.Platform//25.08`
and base `org.electronjs.Electron2.BaseApp//25.08` come from Flathub if missing.

Built 2026-12-21 with Electron 45.8.2 / Forge 8.1.2 via `build/build.sh` (Docker);
headless launch test passed (`build/launch-test.sh`).