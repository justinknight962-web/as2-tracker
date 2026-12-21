# AS2 Tracker

An unofficial, local-first companion app for AION 2 players on Windows 11.
It covers manual trackers (tasks, quests, map markers, pets, collections,
bosses, dungeons, farming, economy, builds), combat analytics on demo data
and imported logs, and desktop overlays.

> AS2 Tracker is an unofficial fan-made tool. It is not affiliated with or
> endorsed by NCSOFT. AION is a trademark of NCSOFT Corporation.

## What it does not do

- It never reads game memory, injects code, captures or changes network
  traffic, modifies game files, or sends keyboard or mouse input to the game.
- It never automates movement, combat, gathering or quests.
- It never asks for your NCSOFT password and has no account login.
- It does not send anything over the internet. It has no telemetry and needs
  no cloud account.

No permitted live data source exists for AION 2 today. Live combat, live map
position and automatic quest detection are therefore turned off and labelled
"Unavailable". [docs/DATA_SOURCES.md](docs/DATA_SOURCES.md) explains why.
Everything else works from what you type in, files you import, and clearly
labelled demo data. No tool that runs next to an online game can promise you
will never be banned. Read NCSOFT's rules before using any third-party
program, including this one.

## Features

| Area | What you get |
|---|---|
| Dashboard | 14 widgets you can rearrange, resize, hide and save as named layouts. Every widget shows where its data comes from. |
| Live DPS Meter | Party and personal meter, rolling and peak DPS, timeline, skills, targets. Runs on the demo generator or replays imported logs. |
| Combat History | Search, filter, favourites, notes, compare two fights, JSON/CSV import with preview, export. |
| Quests and Map | Your own quests and objectives, routes between your markers, a Leaflet map on your own images with clustering and completion. |
| Pets, Collections | Attempt logs, observed success rate (never a "drop rate"), plan calculator, bulk edit with undo. |
| Bosses, Dungeons | Respawn estimates from your own sightings (always labelled "Estimated"), run logs and weekly limits. |
| Farming, Economy | Sessions with pause and resume, Kina/h, goals, price history, trades ledger, crafting check. |
| Characters, Builds | Several characters, quick switching, per-character progress, gear and stat comparison. |
| Daily and Weekly Tasks | Per-character, server-wide and account-wide tasks with automatic resets on a schedule you confirm. |
| Overlays | Eight transparent always-on-top windows you drag into place, with profiles, opacity, click-through and lock. |
| Everything else | Global shortcuts for the app only, notification centre, themes, backups, diagnostics, a 10-step first-run setup. |

[docs/FEATURE_MATRIX.md](docs/FEATURE_MATRIX.md) lists each feature with its data source.

## Install

1. Open the **Releases** page of this repository (right-hand side on GitHub)
   and download the file ending in `_x64-setup.exe` from the latest release.
2. Run it. The installer is not code-signed yet, so Windows shows "Windows
   protected your PC": click **More info**, then **Run anyway**.
3. It installs for your Windows user only, without administrator rights.
   WebView2, which the app needs, comes with Windows 11; on Windows 10 the
   installer downloads it if it is missing.

Your data is kept in `%APPDATA%\io.github.as2tracker.companion` and never
leaves your PC (see [docs/PRIVACY.md](docs/PRIVACY.md)).

Coming from the earlier "AION Nexus" build? AS2 Tracker copies your data
from it on first start. Afterwards you can uninstall "AION Nexus" in Windows
Settings > Apps.

## Build from source

Requirements: Node.js 22, Rust (stable), and the
[Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) for your
platform (WebView2 on Windows; WebKitGTK on Linux).

```bash
npm ci
npm run tauri dev          # desktop app with hot reload
npm run tauri build        # release build and installers (src-tauri/target/release/bundle)
```

`npm run dev` opens the UI in a normal browser at http://127.0.0.1:1420 in
"browser preview" mode: data stays in that browser, and files, overlays,
global shortcuts and desktop notifications need the desktop app.

## Tests

```bash
npm run typecheck
npm test                   # Vitest unit and component tests
npm run rust:test          # Rust tests (database, migrations, combat engine, resets, imports)
npx playwright test --trace off   # end-to-end tests in Chromium (browser preview)
```

The desktop smoke test drives the real release binary (Linux, needs a
display); see [docs/TESTING.md](docs/TESTING.md) for it, the memory and
start-up measurement, and cross-building the Windows installer on Linux.

Latest results are in [docs/PROGRESS.md](docs/PROGRESS.md).

## Documentation

| File | Contents |
|---|---|
| [ARCHITECTURE](docs/ARCHITECTURE.md) | Processes, modules, data flow, windows |
| [DATA_SOURCES](docs/DATA_SOURCES.md) | Research on what data is available and permitted |
| [FEATURE_MATRIX](docs/FEATURE_MATRIX.md) | Every feature and its data source |
| [SECURITY](docs/SECURITY.md), [PRIVACY](docs/PRIVACY.md) | Threat model, permissions, what is stored |
| [DATABASE](docs/DATABASE.md) | Schema, migrations, backups, derived values |
| [API](docs/API.md) | Backend commands, events, combat definitions, file formats |
| [DEVELOPMENT](docs/DEVELOPMENT.md), [TESTING](docs/TESTING.md) | Setup, conventions, test suites |
| [PERFORMANCE](docs/PERFORMANCE.md) | Measured numbers only |
| [PROGRESS](docs/PROGRESS.md), [KNOWN_ISSUES](docs/KNOWN_ISSUES.md), [ROADMAP](docs/ROADMAP.md), [CHANGELOG](CHANGELOG.md) | Status |
| [AGENTS](AGENTS.md) | Rules for AI coding agents working on this repository |

## Licence

MIT, see [LICENSE](LICENSE). AS2 Tracker is an unofficial fan-made tool, not
affiliated with or endorsed by NCSOFT. AION is a trademark of NCSOFT
Corporation.
