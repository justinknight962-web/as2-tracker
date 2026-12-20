# Privacy

AS2 Tracker is local-first. Everything stays on your PC unless you export it
yourself.

## What is stored

| Data | Where | Why |
|---|---|---|
| Your settings, characters, trackers, fights, notes | `as2-tracker.db` (SQLite) in the app data folder | The app's purpose |
| Automatic backups | `backups/` in the app data folder | Recovery after a crash or bad import |
| Map images you import | `maps/` in the app data folder | Showing your maps |
| Logs (errors, start-up, imports) | The app log folder, one file per day, 7 days kept | Troubleshooting |

On Windows the data folder is `%APPDATA%\io.github.as2tracker.companion` and
logs are under `%LOCALAPPDATA%\io.github.as2tracker.companion\logs`.
Settings > Diagnostics shows the exact paths.

## What is never collected

- Game account names, emails or passwords. The app never asks for them.
- Other players' data. The app has no way to see other players. Demo fights
  use fictional names.
- Telemetry, analytics, crash reports or usage statistics. There is no
  network code.

## Sharing

Nothing leaves your PC automatically. Exports (backups, character files,
build files, combat logs, CSV) are written only to a file you choose. Check
an export before you share it: fight logs and notes contain whatever you
entered.

## Deleting your data

- One record: delete it in the app.
- Settings only: Settings > Data > "Reset settings to defaults" (records are kept).
- Everything: close the app, then delete the data folder and the log folder
  above (uninstalling alone keeps them). An in-app "delete all data" button
  is on the [roadmap](ROADMAP.md).

## Browser preview

When the UI runs in a normal browser (`npm run dev`), data is kept in that
browser's local storage under the key `as2-tracker-preview-v1`, and nothing
is sent anywhere.
