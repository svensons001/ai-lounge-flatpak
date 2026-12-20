# AI Lounge Desktop v0.1.0 — Flatpak bundle (split parts)

The `.flatpak` bundle is stored here in 20 MiB parts because release-asset uploads
(`uploads.github.com`) are blocked in the build environment.

## Reassemble

```bash
cat io.github.svensons001.AILounge_stable_x86_64.flatpak.part-* > io.github.svensons001.AILounge_stable_x86_64.flatpak
```

## Verify

- Size: **97,065,256 bytes**
- SHA-256: `b0a91040136a670f2516b8cffb27328a8f1b0c1d5bfe3edad1c62c9aff158817`

```bash
sha256sum io.github.svensons001.AILounge_stable_x86_64.flatpak
```

## Install (machine with a display)

```bash
flatpak install --user io.github.svensons001.AILounge_stable_x86_64.flatpak
```

Runtime `org.freedesktop.Platform//25.08` and base `org.electronjs.Electron2.BaseApp//25.08`
are pulled from Flathub if missing. Launch test against ai.lounge.ai is still pending
(build host is headless).

Built 2026-12-20 with Electron 45.8.2 / Forge 8.1.2 via `build/build.sh` (Docker).