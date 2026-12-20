# Development

## Setup

1. Node.js 22 and Rust stable (`rustup`).
2. Tauri prerequisites: <https://v2.tauri.app/start/prerequisites/>
   - Windows: Microsoft C++ Build Tools and WebView2 (preinstalled on Windows 11).
   - Linux (for development and CI): `libwebkit2gtk-4.1-dev`, `libappindicator3-dev`, `librsvg2-dev`, `patchelf`.
3. `npm ci`

## Everyday commands

| Command | What it does |
|---|---|
| `npm run tauri dev` | Desktop app with hot reload (Vite on port 1420) |
| `npm run dev` | UI only, in a browser, with the preview backend |
| `npm run typecheck` | TypeScript, no output |
| `npm test` | Vitest unit and component tests |
| `npm run rust:test` | `cargo test` for the backend |
| `npm run bindings` | Regenerate `src/bindings` from Rust types |
| `npx playwright test --trace off` | End-to-end tests (starts Vite if it is not running) |
| `npm run tauri build` | Release build and installers |

Logs: set `AS2_TRACKER_LOG=debug` for more detail (the default is `info`).

## Conventions

- **Data flow.** Add a Rust command, register it in `lib.rs`, wrap it in
  `src/services/api.ts`, and emit `data://changed` with the kinds it changed.
  Never call `invoke` from a component.
- **Types.** Derive `TS` with `#[ts(export)]` on any struct the UI sees and
  run `npm run bindings`. Do not hand-write types for backend data.
- **Records.** New record kinds go in `database/entities.rs` (`entity_kinds!`)
  with a `source` column, validation, and a migration.
- **Migrations.** Add `src-tauri/migrations/000N_name.sql` and list it in
  `database/mod.rs`. Only add things. Never edit a released migration.
  Add a test that upgrades from the previous version.
- **Pure logic** goes in a `.ts` file next to the page (for example
  `features/bosses/spawn.ts`) with a unit test, not inside a component.
- **Labels.** Anything simulated, imported, estimated or community-sourced
  shows a `SourceBadge` or an "Estimated" badge. Never present it as live data.
- **Accessibility.** Every control has a visible label or `aria-label`; icon
  buttons use `IconButton` (label required). Keep keyboard focus visible.
- **Browser preview.** If you add a command the UI uses, add it to
  `src/services/mock.ts` too, or make the UI handle `unavailable`.
- **No game access.** Read [SECURITY.md](SECURITY.md) and [AGENTS.md](../AGENTS.md) first.

## Releasing

CI builds unsigned installers as workflow artifacts on every push to `main`.
Publishing stays a manual decision:

1. Update `CHANGELOG.md` and the version in `package.json`,
   `src-tauri/Cargo.toml` and `src-tauri/tauri.conf.json` (all three must
   match).
2. Commit and push to `main`, then start the `Release` workflow: on GitHub,
   Actions > Release > Run workflow (or `gh workflow run release.yml`), or
   push a tag for that version (`git tag v0.2.0 && git push origin v0.2.0`).
3. The workflow (`.github/workflows/release.yml`) runs the tests, builds the
   NSIS and MSI installers on Windows and attaches them to a **draft**
   GitHub release named `v<version>`, using `.github/release-notes.md` as
   its text. It stops if a pushed tag does not match the version or a
   release with that name already exists.
4. Download the installer from the draft, test it on Windows, then press
   "Publish release" on GitHub. Only then can other people see it, and the
   tag is created then if it did not exist.

Not done yet: code signing (installers trigger SmartScreen warnings until a
certificate is configured for `tauri build`) and an update channel (the
Tauri updater needs a signing key pair; none exists, so no updater is
included).
