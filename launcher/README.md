# AI Lounge Launcher (Flatpak, v0.2.0+)

Thin Flatpak launcher that opens **https://ai.lounge.ai in the host's Chrome in
app mode** (`google-chrome --app=… --class=AILounge`) via `flatpak-spawn --host`.

Why: a sandboxed wrapper browser has its own profile and knows none of your
existing logins. The launcher uses your **real Chrome profile**, so GitHub & all
other provider logins are present immediately (auto-login), with the native
cursor size and Chrome's rendering.

- App ID: `io.github.svensons001.AILounge` (same as the wrapper edition; installing
  the launcher replaces/updates it)
- Requires on the host: Google Chrome (or Chromium as fallback) + Flatpak
- Finish-arg `--talk-name=org.freedesktop.Flatpak` enables the host spawn
- Falls back to `xdg-open` if no Chrome/Chromium binary is found

## Build

```bash
../build/launcher-build.sh   # uses the ai-lounge-flatpak-builder container
# → launcher/out/io.github.svensons001.AILounge_launcher_x86_64.flatpak (~34 KB)
```

## Install

```bash
flatpak install --user io.github.svensons001.AILounge_launcher_x86_64.flatpak
```

## Files

- `ai-lounge-launcher.sh` — host-spawn script (Chrome detection happens on the host)
- `io.github.svensons001.AILounge.json` — flatpak manifest (runtime 25.08, branch stable)
- `io.github.svensons001.AILounge.desktop` — desktop entry (StartupWMClass=AILounge)
- `icon.png` — placeholder icon (same as wrapper edition)

Note: the actual launch (host Chrome) can only be tested on a desktop system,
not in the headless build container.