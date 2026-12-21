# Changelog

All notable changes are listed here. Versions follow semantic versioning.

## [0.1.1] - 2026-12-21

The first public release. Version 0.1.0 was built but never published.

### Changed

- Renamed from "AION Nexus" to **AS2 Tracker**, so the name no longer
  contains NCSOFT's "AION" trademark. On first start the app copies the data
  of the earlier build (database, backups, imported maps) from its old folder
  and leaves the old folder untouched. Files exported under the old name
  (`aion-nexus.*.v1`) still import. Uninstall "AION Nexus" from Windows
  Settings > Apps once you have checked your data.
- Licensed under MIT (LICENSE).
- Overlays can be dragged from anywhere on them and resized from the grip
  in the bottom-right corner (shown on hover), without turning on edit mode
  first. Locked overlays stay put. Click-through overlays ignore the mouse,
  so they still need edit mode (Ctrl+Shift+O) to be moved.

### Added

- Release workflow: started from the Actions tab or by pushing a version
  tag, it builds the Windows installers and attaches them to a draft GitHub
  release for a maintainer to publish.

### Fixed (since the first build)

- Desktop build: six sections (Live DPS, History, Map, Farming, Dungeons,
  Economy) crashed with "Attempted to assign to readonly property" because
  Tauri's `freezePrototype` option breaks the chart and map libraries. It is
  now off (see SECURITY.md). Found by the new desktop smoke test; the browser
  tests could not see it.
- Overlay Manager: each Show/Hide button now names its overlay for screen
  readers ("Hide DPS meter overlay").
- Browser preview: demo rolling and peak DPS are now measured from the hits
  (they were derived from the average) and the timeline is filled in.
- Interactive Map: saving a marker no longer blanks the map. React was
  replacing the classes Leaflet puts on the map element when "add marker"
  mode toggled.
- Browser preview: daily and weekly progress no longer appears to reset
  every second (the period key carried milliseconds).
- Browser preview: "Reset character" reported the wrong number of cleared tasks.
- Browser preview: demo fights now update the meter when React mounts
  listeners twice (development mode).
- "Delete character" now says exactly what is deleted (quests, builds,
  farming sessions, dungeon runs and trades go with the character; fights
  are kept) and suggests archiving instead.
- Demo fights are refused with a clear message while "Allow demo data" is off.
- Overlay Manager: an overlay's position and size now update after you move
  or resize the overlay (they showed the old values until the next change).
- Browser preview: importing or bulk-saving thousands of records no longer
  freezes or crashes the page (records were saved one at a time and the
  whole store rewritten for each).
- Build: the Rust library is now desktop-only (`crate-type = ["rlib"]`), so
  the Windows installer can also be cross-built on Linux with MinGW.

## [0.1.0] - not published

First complete build of the specification's MVP. Nothing has been published.

### Added

- Tauri 2 desktop app (Rust backend, React UI) with 16 sections, a
  10-step first-run setup, light/dark/high-contrast themes and a command palette.
- SQLite database with versioned migrations, automatic backups, corruption
  recovery, and whole-database export/import.
- Characters with quick switching; per-character, server-wide and
  account-wide daily/weekly tasks with DST-aware resets the user confirms.
- Combat engine (DPS, rolling and peak DPS, active time, crits, healing,
  skills, targets, bursts), a labelled demo provider, JSON/CSV import with
  preview, history, comparison and export.
- Quests, Leaflet map with your own images and clustering, pets, collections,
  bosses (estimated timers), dungeons, farming sessions, economy ledger and
  build planner.
- Customisable dashboard (14 widgets, saved layouts) and eight overlay
  windows with profiles, opacity, lock and click-through.
- App-only global shortcuts with conflict detection; notification centre
  with do-not-disturb and de-duplication.
- Documentation, Rust, Vitest and Playwright test suites, and a CI workflow
  that builds unsigned Windows installers as artifacts.
