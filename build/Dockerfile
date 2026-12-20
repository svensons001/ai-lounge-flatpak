# Build-Container für den AI-Lounge-Flatpak: flatpak-builder + Node 24.
# Host hat kein flatpak/flatpak-builder; ghcr.io ist aus dem Docker-Daemon nicht erreichbar,
# daher Ubuntu + apt. Node wird aus node:24-slim übernommen (passend zur npm-Install-Phase).
FROM ubuntu:24.04

ENV DEBIAN_FRONTEND=noninteractive
RUN apt-get update && apt-get install -y --no-install-recommends \
      flatpak flatpak-builder elfutils git ca-certificates xz-utils unzip \
      clang make g++ libdbus-1-dev pkg-config \
    && rm -rf /var/lib/apt/lists/*

COPY --from=node:24-slim /usr/local/bin/node /usr/local/bin/node
COPY --from=node:24-slim /usr/local/lib/node_modules /usr/local/lib/node_modules
RUN ln -sf /usr/local/lib/node_modules/npm/bin/npm-cli.js /usr/local/bin/npm \
    && ln -sf /usr/local/lib/node_modules/npm/bin/npx-cli.js /usr/local/bin/npx

# Flathub-Remote für Runtime/BaseApp-Downloads (org.freedesktop.Platform 25.08, Electron2.BaseApp)
RUN flatpak remote-add --if-not-exists flathub https://flathub.org/repo/flathub.flatpakrepo

WORKDIR /app
CMD ["/bin/bash"]