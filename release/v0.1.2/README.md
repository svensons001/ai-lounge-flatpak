# AI Lounge Desktop v0.1.2 — Flatpak bundle (split parts)

The `.flatpak` bundle is stored here in 20 MiB parts because release-asset uploads
(`uploads.github.com`) are blocked in the build environment.

**v0.1.2 fix (launcher):** the app did not start on desktop systems (reported on
Zorin OS). The installer's `bin` defaulted to the package.json *name*
(`ai-lounge-desktop`) while the packaged executable is `ai-lounge`
(`executableName`), so `/app/bin/ai-lounge-desktop` was a dead symlink.
`forge.config.js` now sets `bin: 'ai-lounge'` explicitly; the wrapper and symlink
were verified against the built bundle.

## Reassemble

```bash
cat io.github.svensons001.AILounge_stable_x86_64.flatpak.part-* > io.github.svensons001.AILounge_stable_x86_64.flatpak
```

## Verify

- Size: **97,020,128 bytes**
- SHA-256: `27e5b86959599bc593117e18c183e3fa993533d7136ddc002201bdd33b6c51a1`

```bash
sha256sum io.github.svensons001.AILounge_stable_x86_64.flatpak
```

## Install / update (machine with a display)

```bash
flatpak install --user io.github.svensons001.AILounge_stable_x86_64.flatpak
```

Updates an existing v0.1.0/v0.1.1 installation. Runtime
`org.freedesktop.Platform//25.08` and base `org.electronjs.Electron2.BaseApp//25.08`
come from Flathub if missing.

Built 2026-12-21 with Electron 45.8.2 / Forge 8.1.2 via `build/build.sh` (Docker).
Headless launch test: `build/launch-test.sh` (xvfb + system/session D-Bus in the
builder container).