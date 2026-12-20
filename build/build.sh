#!/usr/bin/env bash
# Baut den AI-Lounge-Flatpak vollständig im Container (Host braucht kein flatpak).
# Nutzung: ./build/build.sh   (aus dem Projekt-Root oder beliebigem cwd)
set -euo pipefail
cd "$(dirname "$0")/../app"

IMAGE=ai-lounge-flatpak-builder
VOLUME=ai-lounge-flatpak-ostree   # persistiert Runtime/SDK/BaseApp zwischen Builds

docker run --rm --privileged \
  -v "$PWD":/app \
  -v "$VOLUME":/var/lib/flatpak \
  -w /app \
  -e electron_config_cache=/app/.electron-cache \
  -e DEBUG='@malept/flatpak-bundler' \
  "$IMAGE" bash -c '
    set -e
    # Remote neu setzen, falls das Volume ihn verdeckt (Image-Remote liegt unter /var/lib/flatpak)
    flatpak remote-add --if-not-exists flathub https://flathub.org/repo/flathub.flatpakrepo
    # Runtime/SDK/BaseApp müssen installiert sein; der Bundler installiert sie nicht selbst
    flatpak install -y --system flathub \
      org.freedesktop.Platform//25.08 \
      org.freedesktop.Sdk//25.08 \
      org.electronjs.Electron2.BaseApp//25.08
    npx electron-forge make --platform=linux
  ' > build.log 2>&1 && rc=0 || rc=$?
tail -35 build.log
exit $rc