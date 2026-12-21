// Electron Forge configuration — local .flatpak builds via maker-flatpak.
// App ID uses the io.github.<owner> namespace (GitHub-hosted project);
// change it only together with the Flathub publishing decision.
const APP_ID = 'io.github.svensons001.AILounge';

module.exports = {
  packagerConfig: {
    name: 'ai-lounge',
    executableName: 'ai-lounge',
    asar: true,
    icon: './assets/icon', // electron-packager appends .png on Linux
    appBundleId: APP_ID,
    appCategoryType: 'public.app-category.social-networking',
  },
  makers: [
    {
      name: '@electron-forge/maker-flatpak',
      config: {
        options: {
          id: APP_ID,
          // bin muss zum executableName des Packagers passen ('ai-lounge');
          // Default wäre pkg.name ('ai-lounge-desktop') → toter Symlink, App startet nicht.
          bin: 'ai-lounge',
          productName: 'AI Lounge',
          genericName: 'Community Web App',
          description: 'Desktop app for the AI Lounge community (ai.lounge.ai).',
          categories: ['Network', 'Chat'],
          // Objekt-Form → copyHicolorIcons: Icon landet unter share/icons/hicolor/512x512/apps/
          // (exportierbar). Als String würde es nur als Pixmap exportiert → Flatpak-Warnung
          // "Not exporting file … of unsupported type" und kein Menü-Icon.
          icon: { '512x512': './assets/icon.png' },
          homepage: 'https://ai.lounge.ai',
          branch: 'stable',
          runtime: 'org.freedesktop.Platform',
          runtimeVersion: '25.08',
          sdk: 'org.freedesktop.Sdk',
          base: 'org.electronjs.Electron2.BaseApp',
          baseVersion: '25.08',
          // zypak-Modul überschreiben: das Makefile erzwingt clang++ (CXX := clang++),
          // das im org.freedesktop.Sdk-Sandbox nicht verfügbar ist. g++ ist im SDK;
          // -Werror entfernen, damit neuere GCC-Versionen den Build nicht brechen.
          // Statt v2021.02: Commit 40b0c576c9 (2025-09-03, „base: Fix compilation
          // error on fd.o 25.08“) — behebt die fehlenden Includes für GCC 14/15.
          modules: [
            {
              name: 'zypak',
              buildsystem: 'simple',
              'build-commands': [
                "sed -i 's/^CXX := clang++/CXX := g++/; s/ -Werror//' Makefile",
                'make',
                'make install',
              ],
              sources: [
                { type: 'git', url: 'https://github.com/refi64/zypak', commit: '40b0c576c9c534b00ed143802a370e9da53c352e' },
              ],
            },
          ],
          finishArgs: [
            '--share=network',
            '--share=ipc',
            '--socket=x11',
            '--socket=wayland',
            '--socket=fallback-x11',
            '--device=dri',
            '--talk-name=org.freedesktop.Notifications',
            // Secret-Service für Cookie-Verschlüsselung (sonst Plaintext-Fallback)
            '--talk-name=org.freedesktop.secrets',
            // flatpak-spawn --host für den Chrome-Cookie-Import (Host-Keyring/DB).
            // Ohne dieses talk-name scheitert der Import still (ServiceUnknown).
            '--talk-name=org.freedesktop.Flatpak',
            '--env=TMPDIR=/var/tmp',
            // Cursor-Größe durchreichen (Flatpak vererbt XCURSOR_SIZE nicht → winziger Zeiger)
            '--env=XCURSOR_SIZE=24',
          ],
        },
      },
    },
  ],
};