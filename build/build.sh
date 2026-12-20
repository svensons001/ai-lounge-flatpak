#!/usr/bin/env bash
# Baut den AI-Lounge-Flatpak vollständig im Container (Host braucht kein flatpak).
# Nutzung: ./build/build.sh   (aus dem Projekt-Root oder beliebigem cwd)
set -euo pipefail
cd "$(dirname "$0")/../app"

IMAGE=ai-lounge-flatpak-builder
VOLUME=ai-lounge-flatpak-ostree   # persistiert Runtime/SDK/BaseApp zwischen Builds

rm -f build.log   # alte Logs können root-owned sein (Container läuft als root)

docker run --rm --privileged \
  -v "$PWD":/app \
  -v "$VOLUME":/var/lib/flatpak \
  -w /app \
  -e electron_config_cache=/app/.electron-cache \
  -e DEBUG='@malept/flatpak-bundler' \
  -e HOST_UID="$(id -u)" -e HOST_GID="$(id -g)" \
  "$IMAGE" bash -c '
    set -e
    # Remote neu setzen, falls das Volume ihn verdeckt (Image-Remote liegt unter /var/lib/flatpak)
    flatpak remote-add --if-not-exists flathub https://flathub.org/repo/flathub.flatpakrepo
    # Runtime/SDK/BaseApp müssen installiert sein; der Bundler installiert sie nicht selbst
    flatpak install -y --system flathub \
      org.freedesktop.Platform//25.08 \
      org.freedesktop.Sdk//25.08 \
      org.electronjs.Electron2.BaseApp//25.08
    rc=0; npx electron-forge make --platform=linux || rc=$?
    # Artefakte dem Host-User zurückgeben (Container läuft als root)
    chown -R "$HOST_UID:$HOST_GID" /app/out /app/build.log /app/.electron-cache /app/.flatpak-builder 2>/dev/null || true
    exit $rc
  ' > build.log 2>&1 && rc=0 || rc=$?
chown "$(id -u):$(id -g)" build.log 2>/dev/null || sudo -n chown "$(id -u):$(id -g)" build.log 2>/dev/null || true
tail -35 build.log
exit $rc