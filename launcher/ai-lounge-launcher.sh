#!/bin/sh
# AI Lounge Launcher (Flatpak): startet den Host-Chrome im App-Modus mit dem
# echten Benutzerprofil — dadurch sind alle bestehenden Logins (GitHub etc.) sofort da.
# flatpak-spawn --host führt den Befehl außerhalb der Sandbox aus; die Erkennung
# des Chrome-Binärnamens muss deshalb auf dem Host passieren.
exec flatpak-spawn --host sh -c '
  for bin in google-chrome-stable google-chrome chromium-browser chromium; do
    if command -v "$bin" >/dev/null 2>&1; then
      exec "$bin" --app=https://ai.lounge.ai --class=AILounge
    fi
  done
  exec xdg-open https://ai.lounge.ai
'