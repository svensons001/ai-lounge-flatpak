# AI Lounge Desktop v0.3.1 — Overlay Edition, OAuth backroute hardened (split parts)

The `.flatpak` bundle is stored here in 20 MiB parts because release-asset uploads
(`uploads.github.com`) are blocked in the build environment.

**v0.3.1 — OAuth/2FA backroute:**
- The full login circle stays inside the app: lounge `/login` → provider
  (GitHub/Google/LinkedIn, incl. their 2FA pages) → callback back to the lounge.
  All navigations/redirects are in-app; OAuth popups share the session with the
  main window.
- **New:** when an OAuth popup closes after its callback, the main view reloads
  automatically so the logged-in state shows up immediately.
- **Verified headless (flow trace + screenshot):** clicking "Continue with GitHub"
  navigates `ai.lounge.ai/login` → `github.com/login/oauth/authorize` →
  `github.com/login` ("Sign in to GitHub to continue to Lounge" rendered in-app).
  The callback chain (`auth.lounge.ai/auth/v1/callback` → `ai.lounge.ai/auth/callback`)
  is plain HTTPS redirects — no custom schemes or loopback that could break in the
  sandbox. Full 2FA completion needs real credentials (desktop test).
- Keeps v0.3.0 overlay (frameless, always-on-top, title bar controls, persistent
  state) and v0.1.3 fixes (in-app login, cursor size).

## Reassemble

```bash
cat io.github.svensons001.AILounge_stable_x86_64.flatpak.part-* > io.github.svensons001.AILounge_stable_x86_64.flatpak
```

## Verify

- Size: **97,037,616 bytes**
- SHA-256: `fc23eb5059fb1ca4c1c0ab221a8f6ef60bfb9fb92377807ce7884d118c797b16`

## Install / update (machine with a display)

```bash
flatpak install --user io.github.svensons001.AILounge_stable_x86_64.flatpak
```

Built 2026-12-21 with Electron 45.8.2 / Forge 8.1.2 via `build/build.sh` (Docker);
flow verification via `build/launch-test.sh` (`AILOUNGE_FLOW=github`).