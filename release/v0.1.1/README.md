# AI Lounge Desktop v0.1.1 — Flatpak bundle (split parts)

The `.flatpak` bundle is stored here in 20 MiB parts because release-asset uploads
(`uploads.github.com`) are blocked in the build environment.

**v0.1.1 fix:** the app icon is now exported to `share/icons/hicolor/512x512/apps/`,
so the install warning `Not exporting file … of unsupported type` is gone and the
app gets a proper menu icon.

## Reassemble

```bash
cat io.github.svensons001.AILounge_stable_x86_64.flatpak.part-* > io.github.svensons001.AILounge_stable_x86_64.flatpak
```

## Verify

- Size: **97,040,512 bytes**
- SHA-256: `d125d173fef95a405ce037d3103eb0574df941fefce01fbd5a399889d7f0d0c4`

```bash
sha256sum io.github.svensons001.AILounge_stable_x86_64.flatpak
```

## Install / update (machine with a display)

```bash
flatpak install --user io.github.svensons001.AILounge_stable_x86_64.flatpak
```

Updates an existing v0.1.0 installation. Runtime `org.freedesktop.Platform//25.08`
and base `org.electronjs.Electron2.BaseApp//25.08` come from Flathub if missing.

Built 2026-12-21 with Electron 45.8.2 / Forge 8.1.2 via `build/build.sh` (Docker).