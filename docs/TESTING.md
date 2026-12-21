# Testing

Results of the latest run are recorded in [PROGRESS.md](PROGRESS.md). Never
record a result that was not produced by actually running the suite.

## Suites

| Suite | Command | Covers |
|---|---|---|
| Rust | `npm run rust:test` | Migrations (fresh, upgrade from v1, refuse newer), corruption recovery, backup/restore, entity CRUD and validation, cascades, character isolation, atomic bulk saves, settings validation, reset periods (UTC, Sydney DST, DST gap, year of contiguous periods), task scopes and sharing, combat engine (DPS, rolling, peak, active time, crits, healing, duplicates, rejects, pause, idle end), demo provider, imports (CSV/JSON, bad rows, round trip, the sample files in `fixtures/`), notifications de-duplication, overlay profiles, shortcut conflicts, input limits |
| Front-end unit and component | `npm test` | Farming, pet, ledger and crafting maths; number, date, countdown formatting; theme contrast (every preset, custom accents); dashboard layout model; quest route ordering; build stat parsing; shortcut recording and conflicts; boss spawn estimates; settings validation; the browser-preview backend (CRUD, cascades, shared task progress, resets, demo combat gate, DST); UI components (progress bar, number input, source labels, sortable virtual table); the Tasks page; overlay dragging and resizing (drag from anywhere, corner grip, locked overlays, right clicks and buttons ignored) |
| End-to-end (browser preview) | `npx playwright test --trace off` | First-run onboarding, all 16 sections open without errors, adding and switching characters, task progress and sharing, demo fight labelled and saved to history and reopened after reload, demo refused when turned off, map marker add/complete/persist, farming session start/stop, settings validation and persistence, quests (add, tick objectives, complete), pet attempts (observed rate shown, never a drop rate) |
| Desktop smoke (real binary) | `node e2e-desktop/smoke.mjs` (Linux, see below) | The release binary with the real Rust backend and SQLite: onboarding, demo fight saved and reopened, DPS overlay window closed and reopened, overlay moved and resized and the new geometry saved, data and open overlays kept after a restart |
| Type check | `npm run typecheck` | All TypeScript, including tests |

`npm run test` and the Rust tests need no display. The Playwright suite
starts Vite on port 1420, or reuses one that is already running.

## Browser preview vs desktop

The end-to-end suite runs the real UI against `src/services/mock.ts`, a
simplified in-browser backend. It checks screens and flows, not the Rust
backend. The Rust behaviour is covered by `cargo test` and by the desktop
smoke test. When the two disagree, the Rust behaviour is correct and the mock
should be fixed (a test in `mock.test.ts` pins each behaviour the UI relies on).

## Desktop smoke test (Linux)

Needs `webkit2gtk-driver` (provides `WebKitWebDriver`), `tauri-driver`
(`cargo install tauri-driver --locked`), a release build
(`npx tauri build --bundles deb` or `--no-bundle`) and a display (use
`xvfb-run` on a server). It runs with a throwaway `HOME`, so it never
touches your real data.

```bash
xvfb-run -a dbus-run-session -- node e2e-desktop/smoke.mjs
```

On Windows the same approach works with `msedgedriver`; it has not been set
up yet (see ROADMAP).

## Start-up time and memory (Linux)

`e2e-desktop/measure.py` launches the release binary, records when the window
is first painted, waits, then sums PSS memory over the app and its WebKit
processes. Usage and options are in the script's docstring; results are in
PERFORMANCE.md.

```bash
xvfb-run -a -s "-screen 0 1440x900x24" dbus-run-session -- python3 -I e2e-desktop/measure.py
```

## Windows installer cross-build (Linux)

CI builds the real Windows installers with MSVC on a Windows runner. To check
on Linux that the Windows code compiles and bundles, cross-build with MinGW
(Tauri calls this experimental):

```bash
rustup target add x86_64-pc-windows-gnu
sudo apt-get install -y mingw-w64 nsis
npx tauri build --target x86_64-pc-windows-gnu --bundles nsis
```

The installer is written to
`src-tauri/target/x86_64-pc-windows-gnu/release/bundle/nsis/` and is unsigned.
This proves that it builds, not that it runs: install and test it on
Windows.

## Not covered by automated tests

- Overlay transparency, click-through, always-on-top, multiple monitors and
  global shortcuts. The desktop smoke test covers only opening, closing,
  moving and resizing overlays, on Linux. Check the rest by hand on Windows 11
  using the checklist in KNOWN_ISSUES.md.
- Installers (NSIS/MSI): built in CI on Windows or cross-built on Linux, then
  installed by hand. So far only a cross-built installer has been installed
  (by the owner, under the app's earlier name).
- Screen readers: keyboard and label checks are automated; a full NVDA pass is not.
