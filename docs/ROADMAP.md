# Roadmap

Ordered by what unblocks a first public release. Nothing here enables
gameplay automation, memory reading or packet capture; those are permanently
out of scope (see SECURITY.md).

## Before a first release

1. **Windows verification.** Build the NSIS/MSI installers in CI, install on a
   clean Windows 11 PC, and run the manual checklist in KNOWN_ISSUES.md
   (overlays over a borderless game window, click-through, multi-monitor,
   shortcuts, notifications, tray). Measure memory and start-up time there and
   record them in PERFORMANCE.md.
2. ~~Licence and name.~~ Done: MIT, renamed to AS2 Tracker.
3. **Code signing** for the installers.
4. **Desktop end-to-end tests on Windows** with `msedgedriver`.

## Next features

- In-app "Delete all my data" button (today: delete the data folder by hand).
- Signed auto-updates (needs a signing key and release host).
- More languages (strings are already in `src/localisation/en.ts`).
- Character card import from the official character search page **only if**
  NCSOFT publishes an API or permits it.
- A screen-reader pass with NVDA and fixes.

## Live data (Phase 7)

Each provider stays "Unavailable" until DATA_SOURCES.md records, with a link,
that it is published or permitted by NCSOFT and needs no packet capture,
memory reading, file modification, private endpoints or passwords.
Candidates to watch: an official combat log, an official API, an official
statement on overlays or screen reading.
