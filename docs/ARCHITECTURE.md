# Architecture

## Overview

```
┌──────────────────────── Tauri 2 process (Rust) ────────────────────────┐
│ commands/*  ──►  services/ (settings, resets, tasks, backup)           │
│     │            database/ (SQLite, migrations, backups, recovery)     │
│     │            combat/ (engine, store, import, live session)         │
│     │            providers/ (registry, demo generator)                 │
│     │            overlays/, notifications/, shortcuts.rs, security/    │
│     ▼                                                                  │
│  events: data://changed, combat://snapshot, settings://changed,        │
│          overlay://*, notifications://*, app://navigate                │
└───────────────▲─────────────────────────────────┬──────────────────────┘
                │ invoke (IPC)                     │ emit
┌───────────────┴──────────┐        ┌──────────────▼───────────────┐
│ Main window (React)      │        │ Overlay windows (React)       │
│ index.html#/<section>    │        │ index.html#/overlay/<kind>    │
└──────────────────────────┘        └──────────────────────────────┘
```

- **One process, several windows.** The main window and each overlay load
  the same `index.html`. `src/main.tsx` picks `App` or `OverlayApp` from the
  URL hash, and each is a lazy chunk.
- **The backend owns the data.** All reads and writes go through Tauri
  commands. The UI never touches the database or the file system directly.
  After every write the backend emits `data://changed` with the kinds that
  changed, and every window invalidates those queries.
- **Combat runs in Rust.** Providers (demo generator, file import) feed
  `combat::live::LiveSession`, which keeps an `Encounter`. A background loop
  publishes `combat://snapshot` every 100, 250 or 1000 ms depending on the
  performance mode (250 ms by default). Overlays and the main
  window draw the same snapshot.
- **No game access anywhere.** No module opens the game process, its files or
  its traffic. `providers/mod.rs` lists the live providers as `Unavailable`
  with the reason.

## Rust modules (`src-tauri/src`)

| Module | Responsibility |
|---|---|
| `lib.rs` | App setup: logging, paths, database open and recovery, plugins, tray, single instance, window events, command registration. |
| `state.rs` | `AppState` (database, settings cache, live session, overlay state, paths). |
| `error.rs` | `AppError {kind, message}` sent to the UI; kinds: validation, not_found, db, io, unavailable, window. |
| `database/` | Connection setup (WAL, foreign keys), ordered migrations in one transaction, refusal to open a newer schema, pre-migration backup, corruption recovery, generic entity CRUD for 24 record kinds. |
| `services/settings.rs` | Typed `AppSettings` stored as JSON, defaults, validation, merge with unknown/future fields. |
| `services/reset.rs` | Daily, weekly and N-day reset periods in any IANA time zone, including DST gaps. |
| `services/tasks.rs` | Task board, per-character / server / account scopes, period keys, history. |
| `services/backup.rs` | Whole-database export/import, character and build files, settings files. |
| `combat/engine.rs` | Pure statistics (DPS, rolling, peak, active time, crits, healing, skills, targets, bursts, timeline). |
| `combat/store.rs` | Saving encounters and their events; retention. |
| `combat/import.rs` | JSON and CSV parsing, validation, preview and export. |
| `combat/live.rs` | Live session state machine (idle → active → paused → ended), idle timeout, auto-save. |
| `providers/` | Provider registry and the demo generator (fictional names, seeded randomness). |
| `overlays/` | Overlay window creation, profiles, per-widget settings, monitor placement, click-through. |
| `notifications/` | Reset and boss reminders, de-duplication, do-not-disturb, history. |
| `shortcuts.rs` | Registers app-only global shortcuts and reports conflicts. |
| `security/` | Input validation, file size and extension checks, safe paths, https-only links. |

## Front end (`src`)

| Path | Responsibility |
|---|---|
| `services/ipc.ts` | The only bridge to Rust. Falls back to `services/mock.ts` (browser preview) when not inside Tauri. |
| `services/api.ts`, `services/entities.ts` | Typed wrappers for every command. Types come from `src/bindings` (generated from Rust by ts-rs). |
| `hooks/data.ts` | TanStack Query hooks, query keys, invalidation by changed kind. |
| `hooks/events.ts` | Subscribes to backend events; applies theme and format settings. |
| `stores/ui.ts`, `stores/combat.ts` | Zustand: navigation, palette, toasts, confirm dialogs; the latest combat snapshot. |
| `layouts/AppShell.tsx` | Sidebar, top bar (character switcher, clocks, reset countdowns), notification centre, command palette. |
| `features/<section>/` | One folder per sidebar section, lazy-loaded. Pure logic sits next to the page (`layouts.ts`, `route.ts`, `spawn.ts`, `stats.ts`, `shortcuts.ts`) and has unit tests. |
| `components/ui`, `components/charts` | Shared primitives (buttons, fields, dialogs, virtualised table) and chart wrappers. |
| `utils/` | Calculations (`calc.ts`), formatting (`format.ts`), theme maths (`theme.ts`). |

Navigation is hash based: `#/<section>/<detail>`, for example
`#/history/42`, `#/history/compare:3,7`, `#/map/marker:12`,
`#/settings/shortcuts`. Back and forward work and every screen can be linked.

## Windows

| Window | Label | Capabilities |
|---|---|---|
| Main | `main` | core, notifications, open/save dialogs |
| Overlays | `overlay-<kind>` | core, start dragging, start resizing |

Overlays are ordinary top-level windows (transparent, always on top, no
taskbar entry, optional click-through). They are not drawn by hooking the
game, so they do not appear over exclusive-fullscreen games.

## Charts

Charts use Recharts through `components/charts`. Rules:

- Categorical colours come from a fixed, validated eight-colour order
  (`SERIES_DARK` / `SERIES_LIGHT` in `utils/theme.ts`). A colour follows the
  entity (an actor keeps its colour when ranks change), never its rank.
- Colour-blind mode adds a dash pattern to each line as a second channel.
- No dual axes. A legend appears whenever there are two or more series.
- Every chart has a tooltip and a "Table" toggle with the same numbers.
- Lines are 2 px. Animations are off when reduced motion is on.

## Performance choices

- Each section, the overlay app, charts and Leaflet are separate lazy chunks.
- Long lists use `DataTable`, which renders only visible rows.
- The combat snapshot rate follows the performance mode (0.1 s, 0.25 s or 1 s), and React skips snapshots that did not change.

Measured numbers are in [PERFORMANCE.md](PERFORMANCE.md).
