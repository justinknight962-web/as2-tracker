# Database

SQLite through `rusqlite` (bundled SQLite), one file:
`<app data folder>/as2-tracker.db`. WAL journal mode, foreign keys on.

## Migrations

- SQL files in `src-tauri/migrations`, applied in order inside one
  transaction. `PRAGMA user_version` holds the schema version (currently **2**).
- Before migrating an existing database, a copy is written to
  `backups/pre-migration-v<old>-<time>.db`.
- A database whose version is newer than the app knows is refused, so an
  older app never damages newer data.
- Migrations only add: new tables, new columns with defaults, new rows. They
  never drop or rename a column a released version uses. Tests in
  `database/mod.rs` check upgrade from every earlier version, the refusal of
  newer versions, and recovery.

| Version | File | Contents |
|---|---|---|
| 1 | `0001_initial.sql` | All tables and indexes below |
| 2 | `0002_seed.sql` | Default task templates (marked `community`), the seven built-in overlay profiles, the blank demo map grid, the data-source registry |

## Start-up checks and backups

1. `PRAGMA quick_check`. If it fails, the damaged file is moved aside
   (kept, not deleted), the newest backup is restored, and a warning is shown
   on start-up and in Diagnostics. Without a backup, a new database is created.
2. Migrations as above.
3. One automatic backup per day when "Automatic backups" is on; the newest 7
   are kept by default (1–100).

Backups use SQLite's online backup API, so they are consistent while the
app runs. Restoring backs up the current file first.

## Tables

Every user record has `id`, `created_at`, `updated_at` and `source`
(`manual`, `demo`, `import-json`, `import-csv`, ...), which the UI shows as a
badge.

| Table | Key columns | Notes |
|---|---|---|
| `app_settings` | key, value | Settings as one JSON document (`AppSettings`); unknown keys are kept for forward compatibility. |
| `data_sources` | id, name, enabled | Provider registry. |
| `import_history` | kind, file_name, rows_ok, rows_rejected | One row per import. |
| `characters` | name, region, server, class_name, level, gear_score, kina, profile_url, archived, sort_order | `profile_url` must be https. |
| `character_stats` | character_id, stat, value, recorded_at | Stat snapshots typed in by the user. |
| `builds`, `build_items` | name, class_name, skills / slot, item_name, enhancement, stats, planned | `stats` is free text "Stat: value" lines. |
| `encounters` | name, character_id, started_at, duration_ms, total_damage, personal_dps, party_dps, peak_dps, crit_rate, provider, confidence, favourite, tags | Summary columns for fast lists. `confidence = simulated` for demo fights. |
| `combat_events` | encounter_id, event_uid, t_ms, source_id/name/kind, target_id/name, skill_id/name, kind, amount, overheal, crit | `UNIQUE(encounter_id, event_uid)` stops duplicates. |
| `quests`, `quest_objectives` | name, category, region, status, prerequisite_id / text, done, marker_id | No quest data is bundled. |
| `map_regions`, `map_markers` | name, image_file, width, height / region_id, category, x, y, completed, quest_id | x and y are image pixels. |
| `pets`, `pet_attempts` | name, owned, target_attempts, attempts, minutes_spent / attempts, minutes, success | |
| `collections`, `collection_items` | name, category, region / name, completed, favourite, marker_id | |
| `bosses`, `boss_observations` | respawn_minutes, reliability (`official`/`community`/`personal`), notify / kind (`spawn`/`defeat`), observed_at | |
| `dungeons`, `dungeon_runs` | daily_limit, weekly_limit / character_id, encounter_id, run_at, duration_s, completed | |
| `farming_sessions`, `farming_loot`, `farming_expenses` | started_at, ended_at, paused_ms, paused_since, kina_start, kina_end, item_sales, unsold_value, goal_kina | |
| `market_items`, `market_prices`, `transactions` | watch, quantity_held, fee_percent / price, recorded_at / kind, quantity, unit_price, fee | |
| `daily_tasks` | period (`daily`/`weekly`/`interval`/`once`), interval_days, target_count, scope (`character`/`server`/`account`), verification | |
| `task_progress` | task_id, scope_key, period_key, count | Primary key (task_id, scope_key, period_key). |
| `notifications` | category, title, body, dedupe_key, read, cleared | |
| `overlay_profiles`, `overlay_widgets` | name, builtin / profile_id, kind, x, y, width, height, opacity, click_through, locked, font_scale, compact, accent | |

Deleting a parent deletes its children (`ON DELETE CASCADE`). Deleting a
character also deletes its stats, builds, quests, dungeon runs, farming
sessions and trades; its fights are kept with `character_id` cleared.
Archiving a character hides it without deleting anything.

## Task periods

- `scope_key`: `char:<id>`, `srv:<region>|<server>` (lower case) or
  `account`. A server-wide task falls back to `char:<id>` for a character
  with no server set.
- `period_key`: `d:<start of the daily period, UTC, minutes>`,
  `w:<start of the weekly period>`, `i<N>:<block number>` for every-N-days,
  or `once`.
- Periods are computed in the reset schedule's IANA time zone. A reset time
  that falls in a daylight-saving gap moves to the first valid minute after it.

Progress never needs a "reset job": a new period simply has no rows yet, so
nothing is lost if the PC was off at reset time.

## Derived values

All calculations use only numbers the user entered or imported. No game
formulas, drop rates or stat scaling are assumed.

| Value | Formula | Where |
|---|---|---|
| Farming duration | `end − start` (end = now while running) | `utils/calc.ts` `farmingStats` |
| Active time | `duration − paused_ms − (now − paused_since if paused)` | same |
| Net Kina | `(kina_end − kina_start) + item_sales − expenses` | same |
| Kina/h, items/h, EXP/h | `value ÷ active hours`; blank until 1 active minute | same |
| Unsold loot | `unsold_value + Σ unsold loot qty × unit value`; never added to profit | same |
| Goal ETA | `(goal − net) ÷ Kina/h` | `goalEta` |
| Pet plan | `total = pets × attempts each`; `pace = done ÷ minutes`; `ETA = remaining ÷ pace` | `petPlan` |
| Observed success rate | `successes ÷ attempts` from your own log, shown with the sample size and labelled "not a drop rate" | `observedRate` |
| Ledger | `net = sales − purchases − fees + income − expenses`; `margin = (sales − purchases − fees) ÷ sales` | `ledger` |
| Crafting | `profit = qty × price − round(revenue × fee%) − Σ material qty × price` | `craftingProfit` |
| Boss estimate | `last defeat + respawn_minutes`; "Official" only if the user marked the schedule official | `features/bosses/spawn.ts` |
| Observed respawn | mean gap between recorded spawns | `observedInterval` |
| Build totals | sum of "Stat: value" lines per stat; percentages kept separate | `features/builds/stats.ts` |
| Combat statistics | see [API.md](API.md#combat-definitions) | `combat/engine.rs` |
