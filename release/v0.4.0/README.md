# AI Lounge Desktop v0.4.0 — direct OAuth + session import + keyring fix (split parts)

The `.flatpak` bundle is stored here in 20 MiB parts because release-asset uploads
(`uploads.github.com`) are blocked in the build environment.

**v0.4.0 (desktop diagnosis on sven-HM90, Zorin/Wayland):**
- **Direct OAuth:** app starts at `/login` and auto-clicks "Continue with GitHub" —
  no email-login detour on the lounge page.
- **Chrome session import (best effort):** 🔑 button + startup attempt imports
  GitHub/lounge/provider cookies from the host Chrome profile (native **and**
  Flatpak Chrome paths) so providers recognize the existing session. Key material:
  native "Chrome Safe Storage" password or the Flatpak Secret-Portal keyring entry
  (`app_id=com.google.Chrome`, binary). Note: Flatpak-Chrome v11 cookie decryption
  is not yet verified end-to-end; import fails gracefully if the key derivation
  does not match.
- **Keyring permission:** `--talk-name=org.freedesktop.secrets` added — cookies are
  encrypted again instead of the plaintext fallback (diagnosed on the desktop:
  all cookie values were stored unencrypted).
- Keeps v0.3.1 overlay + OAuth backroute (popup-close reload).

**Diagnosis findings (desktop):** isolated app profile had no provider session
(only aborted PKCE `code-verifier` cookies, no session token in cookies/localStorage);
network from sandbox OK (github.com 200; ai.lounge.ai 429 for curl = known JS
challenge, Electron passes); Wayland session means always-on-top pinning is
ineffective (Electron/Wayland limitation).

## Reassemble

```bash
cat io.github.svensons001.AILounge_stable_x86_64.flatpak.part-* > io.github.svensons001.AILounge_stable_x86_64.flatpak
```

## Verify

- Size: **97,038,128 bytes**
- SHA-256: `898d08cec1897223ff133a6aeb13c015f3a1e8c232e0f13cceb4d36f9840cbf8`

## Install / update

```bash
flatpak install --user io.github.svensons001.AILounge_stable_x86_64.flatpak
```

Restart the app after updating. If providers still ask for credentials, log in
once inside the app (2FA works in-app); the session then persists.

Built 2026-12-21 with Electron 45.8.2 / Forge 8.1.2 via `build/build.sh` (Docker);
headless launch + direct-OAuth click verified.