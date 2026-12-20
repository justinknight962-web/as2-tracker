# Known issues and limitations

## Not verified yet

- **Windows has only had a quick check by hand.** All automated tests ran on
  Linux (Rust tests, a release build, the desktop smoke test under a virtual
  display) and in Chromium (browser preview). On 2026-12-20 the owner
  installed an unsigned installer cross-built on Linux with MinGW
  (TESTING.md), under the app's earlier name, and reported that it opened
  and worked on their Windows PC. GitHub Actions builds the official MSVC
  installers on Windows (passing), but they have not been installed yet, and
  the checklist below has not been worked through.
- **The 200 MB memory target is not met on the only platform measured.**
  On Linux with software rendering the app used 375 MB (PSS, all processes)
  on the setup screen and 673–708 MB with the dashboard and two overlays
  open; each overlay window is its own web process. Start-up (about 1.4 s)
  met its target there. Windows/WebView2 numbers are unknown. See
  PERFORMANCE.md.
- **Click-through, always-on-top over a game, multi-monitor placement,
  global shortcuts, desktop notifications and the tray** are implemented but
  not tested automatically. Opening, closing, moving and resizing an overlay,
  and restoring it after a restart, are covered by the Linux desktop smoke test.

## By design

- **No live game data.** Live DPS, live map position, automatic quest
  detection, market data and official boss schedules are "Unavailable"
  (DATA_SOURCES.md). The meter runs on demo data and imported files.
- **Overlays are normal windows**, so they do not show over exclusive
  fullscreen games. Use borderless windowed mode.
- **The reset schedule is a community estimate** (daily 07:00 UTC, weekly
  Wednesday) until you confirm it in Settings > Resets.
- **Deleting a character deletes its records** (stats, builds, quests,
  dungeon runs, farming sessions, trades); fights are kept unlinked. Archive
  instead to keep everything.
- **No in-app "delete all data"** yet; delete the data folder (PRIVACY.md).

## Product and legal

- **Name and trademark.** The app was renamed from "AION Nexus" to "AS2
  Tracker" so that its name does not contain NCSOFT's "AION" trademark. It
  still names the game ("for AION 2") and shows a non-affiliation notice.
  This is not legal advice; NCSOFT could still object.
- **Licence:** MIT (see LICENSE).
- **Unsigned installers** will trigger Windows SmartScreen warnings.

## Browser preview differences

`npm run dev` uses a simplified in-browser backend (`src/services/mock.ts`):
the demo meter is simpler than the Rust provider (no healing or skills), and
imports, backups, overlays, shortcuts and notifications are unavailable.

## Windows 11 manual checklist

1. Install with the NSIS installer as a normal user (no admin prompt).
2. Run the first-run setup; create two characters on the same server.
3. Tick a server-wide task on one character; check the other shows it.
4. Start a demo fight; open the DPS overlay with Ctrl+Shift+D; move,
   resize, lock and click-through it; restart the app and check its position.
5. Put an overlay on a second monitor, unplug the monitor, restart: the
   overlay must come back on screen.
6. Run AION 2 in borderless windowed mode with overlays on top; check the
   game still receives every click in click-through mode.
7. Check every shortcut in Settings > Shortcuts; set two to the same keys
   and check the conflict warning.
8. Trigger a test notification; turn on do-not-disturb and check it is silent.
9. Close to tray (if enabled), reopen from the tray, quit from the tray.
10. Note memory (Task Manager, all "AS2 Tracker" and "WebView2" processes)
    after 5 minutes idle, and the start-up time, in PERFORMANCE.md.
