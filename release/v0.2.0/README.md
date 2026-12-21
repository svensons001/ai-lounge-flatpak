# AI Lounge v0.2.0 — Launcher Edition (Flatpak)

**New approach:** this Flatpak is a thin launcher that opens ai.lounge.ai in your
**host Chrome in app mode** — using your real Chrome profile, so **all existing
logins (GitHub etc.) work immediately**. No separate browser profile, no manual
provider login, native cursor size.

Requires Google Chrome (or Chromium) installed on the host.

## Verify

- Size: **34,772 bytes**
- SHA-256: `62a573a60879c5c23ec31f878b48e4edcc6580cf56413833bc2db62d2eff5118`

```bash
sha256sum io.github.svensons001.AILounge_launcher_x86_64.flatpak
```

## Install / update

```bash
flatpak install --user io.github.svensons001.AILounge_launcher_x86_64.flatpak
```

Same app ID as the wrapper edition — this updates/replaces an existing
v0.1.x installation. Runtime `org.freedesktop.Platform//25.08` comes from
Flathub if missing (no Electron base app needed anymore).

Launch from the menu ("AI Lounge") or: `flatpak run io.github.svensons001.AILounge`

Built 2026-12-21 via `build/launcher-build.sh`. Bundle structure verified in the
builder container; the host-Chrome launch itself needs a desktop system (Zorin test).