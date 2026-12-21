# AI Lounge Desktop v0.3.0 — Overlay Edition (split parts)

The `.flatpak` bundle is stored here in 20 MiB parts because release-asset uploads
(`uploads.github.com`) are blocked in the build environment.

**v0.3.0 — Overlay Edition:**
- **Frameless, always-on-top overlay window** (compact 420×640, resizable to 1100×850)
- Own title bar (own chrome layer via BrowserView — injecting into the remote page
  was swallowed by the site): drag to move, 📌 pin toggle, ◐ opacity cycle
  (100/90/75/60 %), ⤢ compact/large, ↗ open in default browser, – minimize, ✕ close
- Window position, size, opacity and pin state persist across restarts
- Keeps v0.1.3 fixes: login/OAuth stays in-app, `XCURSOR_SIZE=24`
- Verified headless: title bar + site render (screenshots), site loads through the
  Vercel checkpoint, clean launch/exit

## Reassemble

```bash
cat io.github.svensons001.AILounge_stable_x86_64.flatpak.part-* > io.github.svensons001.AILounge_stable_x86_64.flatpak
```

## Verify

- Size: **97,070,336 bytes**
- SHA-256: `67074cea405ed7f28b23af6f88ef0d09139c53de4b17d95409c00dbaf418370e`

## Install / update (machine with a display)

```bash
flatpak install --user io.github.svensons001.AILounge_stable_x86_64.flatpak
```

Note: the launcher edition (v0.2.0, `feat/launcher-v0.2.0`) uses the same app ID —
installing either replaces the other.

Built 2026-12-21 with Electron 45.8.2 / Forge 8.1.2 via `build/build.sh` (Docker);
headless launch + render verification via `build/launch-test.sh`.