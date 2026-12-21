# AI Lounge Desktop v0.4.1 — Google-SSO flow + fixed Chrome cookie import (split parts)

The `.flatpak` bundle is stored here in 20 MiB parts because release-asset uploads
(`uploads.github.com`) are blocked in the build environment.

**Bundle SHA-256:** `a8c3925c5b7e850119a72689df2553291cd7361ae9ee0541a0cdd049ebd68891`

**v0.4.1 (verified on sven-HM90, Zorin/Wayland, real account):**
- **Chrome cookie import fixed.** Two silent-fail causes resolved:
  1. Flatpak Chrome with Secret-Service access encrypts cookies as **v11**
     (AES-128-CBC); the key comes from the keyring item **"Chrome Safe Storage"**
     (`application=chrome`, Base64 password used as-is, PBKDF2-HMAC-SHA1 /
     "saltysalt" / 1 iteration / 16 bytes). v0.4.0 wrongly used the Secret-Portal
     key, which is only correct for **v12** (HKDF-SHA256, salt
     `fdo_portal_secret_salt`, info `HKDF-SHA-256 AES-256-GCM` → AES-256-GCM).
     Both paths are now implemented with a targeted keyring lookup (no
     `secret-tool` dependency).
  2. `--talk-name=org.freedesktop.Flatpak` was missing, so `flatpak-spawn --host`
     (host keyring / cookie DB access) failed silently. Added.
- **`__Host-` / `__Secure-` cookie rules** on import (secure + `path=/` + no domain
  for `__Host-`), fixing the previously rejected session cookies.
- **One automatic login flow:** startup & 🔑 → cookie import → GitHub-SSO →
  auto-click **"Continue with Google"** on the GitHub page (retry loop, the button
  renders client-side) → Google account picker auto-selected.
- **Browser fallback:** if Google blocks the embedded WebView ("browser or app may
  not be secure"), the sign-in opens in the system browser with a clear
  "log in in Chrome, then press 🔑" message. (A true loopback back into the app is
  not possible: the lounge callback is plain HTTPS, no custom scheme; the return
  path is the 🔑 import.)
- **Status strip** in the login window shows each step (Import / GitHub-SSO /
  Browser-Fallback) so silent failures become visible.
- **Diagnostics:** `AILOUNGE_IMPORT_TEST` (import + GitHub session probe),
  `scripts/test-decrypt.js` (roundtrip + negative tests),
  `scripts/diagnose-chrome-cookies.py` (host diagnosis, metadata only).

**Desktop verification:** import `found 131, imported 131, failed 0`; GitHub session
`hasSessionCookie:true, status:200, redirected:false, valid:true`; end-to-end app
start reached status **"Eingeloggt ✔"** fully automatically (no password, no manual
Google click). Session data (`userData`) preserved across `--reinstall`.

## Reassemble

```bash
cat io.github.svensons001.AILounge_stable_x86_64.flatpak.part-* > io.github.svensons001.AILounge_stable_x86_64.flatpak
sha256sum io.github.svensons001.AILounge_stable_x86_64.flatpak
# expect: a8c3925c5b7e850119a72689df2553291cd7361ae9ee0541a0cdd049ebd68891
```

## Install

```bash
flatpak install --user --reinstall io.github.svensons001.AILounge_stable_x86_64.flatpak
```

Runtime/BaseApp are pulled from Flathub if not present. `--reinstall` keeps the
app's session data (profile / overlay state).
