# Progress

Status of the build against the specification, for the owner and for the
next developer or AI coding agent. Only results that were actually produced
are recorded. Last updated 2026-12-20.

## Summary

All phases except 7 (live integrations) are built, and every automated test
passes on Linux and in GitHub Actions, where the official Windows
installers are also built. On Windows, the only check so far is the owner's:
they installed a build cross-compiled on Linux and reported that it opened
and worked. The Windows 11 checklist (KNOWN_ISSUES.md) has not been worked
through, so the overlays, shortcuts and tray on Windows are still untested.
The app was renamed from "AION Nexus" to **AS2 Tracker** and licensed under
MIT, and published at https://github.com/justinknight962-web/as2-tracker.
Next milestone: the first release, then Windows verification (below).

## Phase status

| Phase | Status |
|---|---|
| 0 Research and feasibility | Done: DATA_SOURCES.md, FEATURE_MATRIX.md, SECURITY.md, ARCHITECTURE.md, ROADMAP.md |
| 1 Foundation | Done: Tauri 2, React, Rust, SQLite with migrations and backups, 16 sections, design system and themes, settings, characters, demo data |
| 2 Combat analytics | Done: event engine, DPS/rolling/peak/active time, encounters, Live DPS (demo provider), history, charts, CSV/JSON import, tests |
| 3 Overlays | Built: 8 overlay kinds, editor, 7 profiles, shortcuts, lock and click-through, off-screen recovery. Open, close, move, resize and restore tested on Linux only; transparency, click-through and multi-monitor not tested |
| 4 Quests and exploration | Done (manual): quest tracker with objectives, interactive map with user markers and imported images, route ordering, collections |
| 5 Farming and progression | Done (manual): pets, farming, economy, bosses (estimates labelled as estimates), dungeons, daily and weekly checklist |
| 6 Character optimisation | Done: equipment, build planner and comparison, character analytics, encounter comparison |
| 7 Verified live integrations | **None.** No live source passed the research and security checks (DATA_SOURCES.md). Live providers show "Unavailable"; manual entry, imports and demo data replace them |
| 8 Production readiness | Partly done: lazy loading, virtualised tables, accessibility labels and keyboard use, error handling, automated tests, docs, CI workflow, unsigned installers. Not done: full Windows testing, code signing, the memory target |

## MVP acceptance criteria (specification section 41)

| Criterion | Status | Evidence |
|---|---|---|
| The Windows desktop application launches | Reported by the owner | The owner installed the Linux cross-built installer on their Windows PC and reported it opened and worked (2026-12-20). No automated Windows test yet |
| Navigation works | Verified | Playwright: all 16 sections open without errors |
| Settings persist after restarting | Verified | Playwright settings test (reload); desktop smoke: setup not shown again after a restart; Rust settings tests |
| Characters can be created and switched | Verified | Playwright characters test; desktop smoke onboarding |
| The database persists information | Verified | Desktop smoke: character, fight and overlays still there after a restart; Rust migration and backup tests |
| Demo combat events are processed | Verified | Desktop smoke demo fight; Playwright combat test; Rust demo provider tests |
| DPS calculations are correct | Verified | Rust engine tests (DPS, rolling, peak, active time, crits, healing, duplicates); sample files total 5,900 damage as expected |
| Combat history saved and reopened | Verified | Desktop smoke and Playwright |
| DPS overlay opened, moved and resized | Verified on Linux | Desktop smoke steps 5 and 6 |
| Overlay settings persist | Verified on Linux | Desktop smoke: position and open overlays restored after a restart; Rust overlay profile tests |
| Quests tracked manually | Verified | Playwright quests test |
| Map markers shown and marked complete | Verified | Playwright map test |
| Farming sessions recorded | Verified | Playwright farming test |
| Pet progress tracked | Verified | Playwright pets test |
| Daily and weekly tasks managed | Verified | Playwright tasks test; Vitest Tasks page tests; Rust reset and scope tests |
| Import and export work | Verified in the backend | Rust tests: full backup round trip, bad backups refused, character file round trip, combat CSV/JSON, market CSV, the files in `fixtures/`. The file pickers in the UI were not driven by a test |
| Demo data clearly labelled | Verified | Playwright: "Demo data" label on the meter and the saved fight, "Demo:" in the history list; Vitest: demo records get the simulated badge |
| Unsupported integrations identified | Verified | Playwright: Live DPS shows "Live game combat data is unavailable"; Settings > Data sources and FEATURE_MATRIX.md list every provider and its status |
| Automated tests pass | Verified on Linux | See test results |
| Builds with documented commands | Verified | `npx tauri build --bundles deb` on Linux; Windows cross-build (TESTING.md); `npx tauri build --bundles nsis,msi` on Windows in GitHub Actions |

## Test results (2026-12-20, Linux container)

| Suite | Command | Result |
|---|---|---|
| Type check | `npm run typecheck` | Clean |
| Front-end unit and component | `npm test` | 13 files, 91 tests passed |
| Rust | `npm run rust:test` | 146 passed, 0 failed |
| End-to-end (browser preview) | `npx playwright test --trace off` | 11 passed |
| Desktop smoke (release binary) | `xvfb-run -a dbus-run-session -- node e2e-desktop/smoke.mjs` | 7 of 7 steps passed |
| Upgrade from "AION Nexus" (by hand) | Smoke-test data moved into the old folder and file names, then the new binary started | Character, fight and backups copied on first start; log line "copied data from the earlier AION Nexus folder"; old folder unchanged |
| Linux release build | `npx tauri build --bundles deb` | Exit 0, no compiler warnings |
| Windows cross-build | `npx tauri build --target x86_64-pc-windows-gnu --bundles nsis` | Exit 0; unsigned `AS2 Tracker_0.1.0_x64-setup.exe`, 3.07 MiB. The same build under the old name was installed by the owner and reported working; this one has not been run on Windows yet |
| Release workflow (commit a1d5ffd) | Actions > Release > Run workflow | [Passed](https://github.com/justinknight962-web/as2-tracker/actions/runs/50675680745): draft release `v0.1.0` with `AS2.Tracker_0.1.0_x64-setup.exe` (3.06 MB) and `AS2.Tracker_0.1.0_x64_en-US.msi` (4.15 MB), unsigned, not installed yet |
| GitHub Actions CI (commit b1a0944) | `.github/workflows/ci.yml` | [Passed](https://github.com/justinknight962-web/as2-tracker/actions/runs/50673927972): typecheck, unit and e2e tests (Ubuntu); Rust tests (Ubuntu); Rust tests and NSIS + MSI build (Windows, MSVC). The installers were not installed |

Performance results are in PERFORMANCE.md. Start-up met the target on Linux
(about 1.4 s); memory did not (673–708 MB with two overlays open, under
software rendering).

## Verified features

Everything marked "Verified" above, plus what the unit tests cover: reset
periods across time zones and daylight-saving changes, task sharing per
character, server or account, farming and pet maths, theme contrast for every
preset, shortcut conflicts, input limits, database corruption recovery and
upgrade from schema v1.

## Unverified features

- Everything on Windows: installer, WebView2, start-up, memory.
- Overlay transparency, click-through, always-on-top over a game window and
  multi-monitor placement.
- Global shortcuts, desktop notifications and the tray icon.
- The import and export file pickers (the backend behind them is tested).
- A full screen-reader pass.

## Known blockers

- No Windows machine is available to automated tests; Windows checks
  beyond building depend on someone running the checklist by hand.
- No permitted live data source exists for combat, position, quests, market
  or boss timers (DATA_SOURCES.md). Phase 7 stays empty until one does.

## Technical decisions

- **Tauri 2 + Rust + SQLite**: small installer, no bundled browser, local data
  only, typed commands shared with TypeScript through `ts-rs`.
- **No packet capture, memory reading or injection**, even read-only: this is
  how other meters work, and it is banned by the specification and the
  publisher's terms. Live DPS shows "Unavailable"; the meter works on demo
  data and imported files.
- **Reset times are a labelled community estimate** (daily 07:00 UTC, weekly
  Wednesday) that users confirm or change in Settings.
- **`freezePrototype` is off** because it breaks the chart and map libraries
  (SECURITY.md explains the trade-off).
- **The Rust library is desktop-only** (`rlib`): mobile is out of scope, and
  this lets the Windows installer be cross-built with MinGW.
- **Browser preview backend** (`src/services/mock.ts`) so the UI can be
  developed and tested in a normal browser; Rust behaviour wins where they
  differ.
- **Overlays are separate windows**, one per kind, with geometry saved about
  once a second.
- **Renamed to AS2 Tracker** to keep NCSOFT's "AION" trademark out of the
  name. The new build copies the data folder of the earlier "AION Nexus"
  build on first start (leaving the old one alone) and still imports files
  exported under the old name (`src-tauri/src/services/legacy.rs`). The
  database schema did not change.
- **Releases are drafts**: the Release workflow (run by hand or by a version
  tag) builds the installers and makes a draft GitHub release; a person
  publishes it.

## Current task

The first public release is v0.1.1 (draggable overlays). Its draft is
built by the Release workflow and waits for the owner to install it on
Windows and press "Publish release". The earlier v0.1.0 draft was never
published and can be deleted on GitHub (this session may not delete
releases).

## Upcoming tasks (next milestone: Windows verification)

1. Publish the v0.1.1 draft release and delete the v0.1.0 draft.
2. Install on a clean Windows 11 PC and run the checklist in KNOWN_ISSUES.md.
3. Measure memory and start-up on Windows and record them in PERFORMANCE.md.
   If memory is still far above 200 MB, see the ideas there.
4. Set up desktop end-to-end tests on Windows with `msedgedriver`.

## Remaining work before a public release

- Code-sign the installers.
- In-app "delete all my data".
- A screen-reader pass with NVDA.
