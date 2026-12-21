#!/usr/bin/env bash
# Headless-Launch-Test des gebauten Flatpaks im Builder-Container (xvfb, Nicht-Root).
# Prüft: Bundle installiert sich, Launcher/Symlink stimmen, Electron-Prozess startet und bleibt laufen.
# Hinweise: flatpak braucht im Container einen System-Bus; Electron verweigert Root
# ohne --no-sandbox, daher läuft der Test als User 'tester' (wie auf dem Desktop).
set -uo pipefail
cd "$(dirname "$0")/../app"

docker run --rm --privileged \
  -v "$PWD":/app \
  -v "$PWD":/work \
  -v ai-lounge-flatpak-ostree:/var/lib/flatpak \
  -w /app ai-lounge-flatpak-builder bash -c '
    export DEBIAN_FRONTEND=noninteractive
    apt-get update -qq && apt-get install -y -qq xvfb dbus-x11 xauth >/dev/null || { echo "APT FAILED"; exit 1; }
    flatpak remote-add --if-not-exists flathub https://flathub.org/repo/flathub.flatpakrepo
    flatpak uninstall -y --system io.github.svensons001.AILounge >/dev/null 2>&1 || true
    flatpak install -y --system --bundle /app/out/make/flatpak/x86_64/io.github.svensons001.AILounge_stable_x86_64.flatpak 2>&1 | tail -2
    echo "--- Launcher-Check:"
    ls -la /var/lib/flatpak/app/io.github.svensons001.AILounge/current/active/files/bin/ | head -6
    cat /var/lib/flatpak/app/io.github.svensons001.AILounge/current/active/files/bin/electron-wrapper
    echo "--- Launch-Test (25 s, xvfb, als tester):"
    id tester >/dev/null 2>&1 || useradd -m tester
    mkdir -p /var/run/dbus; dbus-daemon --system --fork 2>/dev/null || true
    install -d -o tester -g tester -m 700 /tmp/xdg-tester
    mkdir -p /work/.shots && chmod 777 /work/.shots
    runuser -u tester -- bash -c "
      export XDG_RUNTIME_DIR=/tmp/xdg-tester
      eval \"\$(dbus-launch --sh-syntax)\"
      timeout 60 xvfb-run -a flatpak run --filesystem=/work --env=AILOUNGE_SHOT=/work/.shots/overlay-shot.png --env=AILOUNGE_FLOW=github io.github.svensons001.AILounge --disable-gpu > /tmp/launch.log 2>&1
      echo \$? > /tmp/launch-rc
    "
    rc=$(cat /tmp/launch-rc 2>/dev/null || echo "?")
    tail -30 /tmp/launch.log 2>/dev/null
    if [ "$rc" = "124" ]; then echo "LAUNCH OK: Prozess lief bis zum Timeout (kein Crash)";
    elif [ "$rc" = "0" ]; then echo "LAUNCH OK: Prozess sauber beendet (exit 0)";
    else echo "LAUNCH FEHLGESCHLAGEN: exit=$rc"; fi
  '