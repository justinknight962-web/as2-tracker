# Backend API

The UI talks to Rust only through Tauri commands (`invoke`) and events
(`listen`). Types are generated from Rust into `src/bindings` with ts-rs
(`npm run bindings`), and `src/services/api.ts` wraps every command.

Command names are snake_case in Rust; arguments are camelCase in
JavaScript. Errors arrive as `{ kind, message }`, where `kind` is one of
`validation`, `not_found`, `db`, `io`, `unavailable`, `window`.

## Commands (70)

| Module | Commands |
|---|---|
| app | `app_info`, `diagnostics`, `log_frontend_error`, `providers_list`, `settings_get`, `settings_save`, `settings_reset`, `reset_state`, `reset_from_countdown`, `time_zones`, `notifications_list`, `notifications_mark_read`, `notifications_clear`, `notify_event`, `notification_test`, `shortcuts_status`, `open_external` (https only), `show_main` |
| entities | `entity_list {kind, filter}`, `entity_get {kind, id}`, `entity_save {kind, record}`, `entity_save_many {kind, records}` (one transaction), `entity_delete {kind, id}` |
| tasks | `tasks_board {characterId}`, `tasks_set_count {taskId, characterId, count}`, `tasks_reset {characterId, includeShared}`, `tasks_overview`, `tasks_history` |
| combat | `combat_snapshot`, `combat_start`, `combat_stop`, `combat_pause`, `combat_reset`, `combat_demo {enabled}`, `encounter_detail`, `encounter_events`, `encounters_export`, `encounters_all_ids`, `combat_import_preview`, `combat_import_commit`, `combat_apply_retention` |
| data | `backup_now`, `backups_list`, `backup_restore`, `data_export`, `data_import_preview`, `data_import_commit`, `settings_export`, `settings_import`, `character_export`, `character_import`, `build_export`, `build_import`, `market_import_csv`, `farming_export_csv`, `map_import_image`, `map_image_path`, `logs_export` |
| overlays | `overlay_state`, `overlay_profiles`, `overlay_save_widget`, `overlay_toggle`, `overlay_apply_profile`, `overlay_create_profile`, `overlay_delete_profile`, `overlay_reset_profile`, `overlay_set_edit`, `overlay_hide_all`, `overlay_monitors`, `overlay_move_to_monitor` |

Entity kinds (camelCase): `characters`, `characterStats`, `builds`,
`buildItems`, `encounters`, `quests`, `questObjectives`, `mapRegions`,
`mapMarkers`, `pets`, `petAttempts`, `collections`, `collectionItems`,
`bosses`, `bossObservations`, `dungeons`, `dungeonRuns`, `farmingSessions`,
`farmingLoot`, `farmingExpenses`, `marketItems`, `marketPrices`,
`transactions`, `dailyTasks`.

`combat_demo {enabled: true}` fails with `unavailable` while
Settings > Data sources > "Allow demo data" is off.

## Events

| Event | Payload | Sent when |
|---|---|---|
| `data://changed` | `{ kinds: string[] }` (`"*"` = everything) | After any write |
| `combat://snapshot` | `LiveSnapshot` | Every refresh interval while the meter changes |
| `settings://changed` | `AppSettings` | Settings saved |
| `overlay://state`, `overlay://edit`, `overlay://widget` | overlay state | Overlays opened, edited or changed |
| `notifications://new` | `{ id, category, title, body, sound }` | A reminder fires |
| `notifications://changed` | – | Read or cleared |
| `app://navigate` | section id | The map shortcut (Ctrl+Shift+M) asks the main window to open the map |

## Combat definitions

From `src-tauri/src/combat/engine.rs`. Every number is calculated from
events; none is estimated.

| Statistic | Definition |
|---|---|
| Duration | last event − first event − paused time; at least 1 s |
| Encounter DPS | damage ÷ duration (downtime is not removed) |
| Active-time DPS | damage ÷ active time. Active time adds gaps of at most the "active gap" setting (default 5 s) between an actor's actions, plus 1 s per active stretch. Labelled separately. |
| Rolling DPS | damage in the last "rolling window" seconds (default 5) ÷ min(window, elapsed) |
| Peak DPS | the most damage in any "peak window" (default 5 s) ÷ min(window, duration) |
| Contribution | actor damage ÷ damage by all non-enemy actors |
| Crit rate | critical hits ÷ damaging hits |
| Healing | effective healing = amount − overheal; HPS uses effective healing |
| Bursts | up to three non-overlapping peak windows with the most party damage |
| Duplicates | an event with the same `event_id`, or with every field equal when there is no ID, is counted once |
| Rejected | negative or non-finite amounts, overheal greater than the amount, timestamps outside 0…2100-01-01, IDs over 200 characters |

An encounter ends after the idle timeout (default 10 s) without events and
is saved automatically when auto-save is on.

## File formats

All formats are this app's own. The game does not write combat logs.

### Combat JSON (`as2-tracker.combat.v1`)

```json
{
  "format": "as2-tracker.combat.v1",
  "encounters": [
    {
      "name": "Practice dummy",
      "startedAt": "2026-01-01T20:00:00Z",
      "boss": "", "dungeon": "", "zone": "", "tags": "practice", "notes": "",
      "events": [
        { "eventId": "1", "tMs": 0, "sourceId": "me", "sourceName": "Me", "sourceKind": "player",
          "targetId": "dummy", "targetName": "Dummy", "skillId": "s1", "skillName": "Strike",
          "kind": "damage", "amount": 1200, "overheal": 0, "crit": false }
      ]
    }
  ]
}
```

Up to 500 encounters per file and 50 MB per file. `kind` is `damage`,
`heal` or `death`; `sourceKind` is `player`, `pet`, `enemy` or `unknown`.
Only `tMs` and `kind` are required. Invalid events are skipped and listed in
the import preview; nothing is written until you confirm.

### Combat CSV

Header (exact):

```
event_id,t_ms,source_id,source_name,source_kind,target_id,target_name,skill_id,skill_name,kind,amount,overheal,crit
```

One encounter per file. `crit` accepts `true/false`, `1/0`, `yes/no`.
`kind` also accepts `dmg`, `hit`, `healing`, `died`, `kill`.

### Other files

| Format id | Contents | Created by |
|---|---|---|
| `as2-tracker.backup.v1` | Every table and the settings | Settings > Data > Export everything |
| `as2-tracker.character.v1` | One character with its stats, builds and quests | Characters page |
| `as2-tracker.build.v1` | One build with its items | Build Planner |
| `as2-tracker.settings.v1` | Settings only | Settings > Data |
| Market CSV | Columns `item`, `price`, `recorded_at`, optional `notes` | Economy > Prices > Import CSV |
| Farming CSV | `id, character_id, location, activity, started_at, ended_at, paused_ms, kina_start, kina_end, item_sales, unsold_value, exp_gained, notes` | Farming > Export |

Every import shows a preview with counts and errors first. Replacing
everything always writes a database backup before it starts.
