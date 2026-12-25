#!/usr/bin/env bash
# Baut das Launcher-Flatpak (v0.2.0+) im Builder-Container.
# Der Launcher startet den Host-Chrome im App-Modus (echtes Profil, alle Logins).
set -euo pipefail
cd "$(dirname "$0")/../launcher"
mkdir -p out

docker run --rm --privileged \
  -v "$PWD":/src \
  -v ai-lounge-flatpak-ostree:/var/lib/flatpak \
  -w /src ai-lounge-flatpak-builder bash -c '
    flatpak remote-add --if-not-exists flathub https://flathub.org/repo/flathub.flatpakrepo
    flatpak-builder --force-clean --state-dir=/tmp/fpb-state --repo=/tmp/repo /tmp/build \
      /src/io.github.svensons001.AILounge.json
    flatpak build-bundle /tmp/repo /src/out/io.github.svensons001.AILounge_launcher_x86_64.flatpak \
      io.github.svensons001.AILounge stable
  '
sha256sum out/io.github.svensons001.AILounge_launcher_x86_64.flatpak