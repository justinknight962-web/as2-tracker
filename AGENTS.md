# Rules for AI coding agents

Read this before changing anything in this repository.

## Hard limits (never)

- No game-process access: no memory reading or writing, DLL injection,
  hooking, or process enumeration aimed at the game.
- No network interception: no packet capture (Npcap, WinDivert, pcap),
  proxies, or traffic rewriting. No calls to private or undocumented game
  endpoints.
- No input automation: no synthetic keyboard or mouse events to any window
  other than this app. Global shortcuts may only trigger app actions.
- No automation of movement, combat, gathering, quests or trading.
- No game files read or modified. No anti-cheat probing.
- Never ask for, store or transmit game account credentials.
- Never describe the app as safe from bans, undetectable or approved by NCSOFT.

If a requested feature needs any of the above, implement the manual
alternative and mark the live part "Unavailable" with the reason.

## Data honesty

- Do not invent API endpoints, game mechanics, item IDs, quest IDs, map
  coordinates, drop rates, damage formulas, reset times or combat numbers.
- Simulated data uses obviously fictional names and is labelled "Demo".
  Imported data is labelled "Imported". Community values are labelled
  "Community, unverified". Estimates are labelled "Estimated".
- Ship no copyrighted game assets, maps, icons or datamined databases.

## Engineering

- Keep the app buildable and the test suites green after every change. Run
  `npm run typecheck`, `npm test`, `npm run rust:test`, and
  `npx playwright test --trace off` for UI changes.
- Never record a test result you did not run (docs/PROGRESS.md).
- Database migrations only add; never edit a released migration.
- Follow the conventions in docs/DEVELOPMENT.md (data flow, generated types,
  labels, accessibility, browser-preview parity).
- No new network access, telemetry or cloud dependency without the owner's approval.
- Do not publish releases, push, or upload data without the owner's approval.
- Do not leave buttons that do nothing or pages that are silently unfinished;
  disable them with a visible reason instead.
