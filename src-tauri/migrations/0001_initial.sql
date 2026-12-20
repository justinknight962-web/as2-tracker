-- AION Nexus schema v1.
-- Timestamps are ISO-8601 UTC text (strftime('%Y-%m-%dT%H:%M:%fZ')).
-- Every table created by the user carries `source` so the UI can show where a
-- record came from: 'manual', 'import', 'demo'.

CREATE TABLE app_settings (
  key         TEXT PRIMARY KEY,
  value       TEXT NOT NULL,
  updated_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE data_sources (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  enabled     INTEGER NOT NULL DEFAULT 0,
  updated_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE import_history (
  id          INTEGER PRIMARY KEY,
  kind        TEXT NOT NULL,
  file_name   TEXT NOT NULL,
  rows_ok     INTEGER NOT NULL DEFAULT 0,
  rows_rejected INTEGER NOT NULL DEFAULT 0,
  notes       TEXT,
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

-- Characters --------------------------------------------------------------

CREATE TABLE characters (
  id          INTEGER PRIMARY KEY,
  name        TEXT NOT NULL,
  region      TEXT NOT NULL DEFAULT '',
  server      TEXT NOT NULL DEFAULT '',
  class_name  TEXT NOT NULL DEFAULT '',
  level       INTEGER NOT NULL DEFAULT 1,
  faction     TEXT NOT NULL DEFAULT '',
  gear_score  INTEGER,
  kina        INTEGER NOT NULL DEFAULT 0,
  color       TEXT NOT NULL DEFAULT '#D4AF37',
  profile_url TEXT,
  notes       TEXT NOT NULL DEFAULT '',
  archived    INTEGER NOT NULL DEFAULT 0,
  sort_order  INTEGER NOT NULL DEFAULT 0,
  source      TEXT NOT NULL DEFAULT 'manual',
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE character_stats (
  id           INTEGER PRIMARY KEY,
  character_id INTEGER NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
  stat         TEXT NOT NULL,
  value        REAL NOT NULL,
  recorded_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  source       TEXT NOT NULL DEFAULT 'manual',
  created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX idx_character_stats_char ON character_stats(character_id, stat);

-- Builds and equipment ----------------------------------------------------

CREATE TABLE builds (
  id           INTEGER PRIMARY KEY,
  character_id INTEGER REFERENCES characters(id) ON DELETE CASCADE,
  name         TEXT NOT NULL,
  class_name   TEXT NOT NULL DEFAULT '',
  skills       TEXT NOT NULL DEFAULT '',
  notes        TEXT NOT NULL DEFAULT '',
  is_active    INTEGER NOT NULL DEFAULT 0,
  source       TEXT NOT NULL DEFAULT 'manual',
  created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX idx_builds_char ON builds(character_id);

CREATE TABLE build_items (
  id           INTEGER PRIMARY KEY,
  build_id     INTEGER NOT NULL REFERENCES builds(id) ON DELETE CASCADE,
  slot         TEXT NOT NULL,
  item_name    TEXT NOT NULL DEFAULT '',
  enhancement  INTEGER NOT NULL DEFAULT 0,
  stats        TEXT NOT NULL DEFAULT '',
  planned      INTEGER NOT NULL DEFAULT 0,
  notes        TEXT NOT NULL DEFAULT '',
  source       TEXT NOT NULL DEFAULT 'manual',
  created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX idx_build_items_build ON build_items(build_id);

-- Combat ------------------------------------------------------------------

CREATE TABLE encounters (
  id             INTEGER PRIMARY KEY,
  name           TEXT NOT NULL,
  character_id   INTEGER REFERENCES characters(id) ON DELETE SET NULL,
  build_id       INTEGER REFERENCES builds(id) ON DELETE SET NULL,
  started_at     TEXT NOT NULL,
  ended_at       TEXT NOT NULL,
  duration_ms    INTEGER NOT NULL,
  total_damage   REAL NOT NULL DEFAULT 0,
  total_healing  REAL NOT NULL DEFAULT 0,
  personal_dps   REAL NOT NULL DEFAULT 0,
  party_dps      REAL NOT NULL DEFAULT 0,
  peak_dps       REAL NOT NULL DEFAULT 0,
  crit_rate      REAL NOT NULL DEFAULT 0,
  event_count    INTEGER NOT NULL DEFAULT 0,
  boss           TEXT NOT NULL DEFAULT '',
  dungeon        TEXT NOT NULL DEFAULT '',
  zone           TEXT NOT NULL DEFAULT '',
  tags           TEXT NOT NULL DEFAULT '',
  notes          TEXT NOT NULL DEFAULT '',
  favourite      INTEGER NOT NULL DEFAULT 0,
  provider       TEXT NOT NULL,
  confidence     TEXT NOT NULL,
  created_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX idx_encounters_started ON encounters(started_at);
CREATE INDEX idx_encounters_char ON encounters(character_id);

CREATE TABLE combat_events (
  id            INTEGER PRIMARY KEY,
  encounter_id  INTEGER NOT NULL REFERENCES encounters(id) ON DELETE CASCADE,
  event_uid     TEXT NOT NULL,
  t_ms          INTEGER NOT NULL,
  source_id     TEXT NOT NULL DEFAULT '',
  source_name   TEXT,
  source_kind   TEXT NOT NULL DEFAULT 'unknown',
  target_id     TEXT NOT NULL DEFAULT '',
  target_name   TEXT,
  skill_id      TEXT NOT NULL DEFAULT '',
  skill_name    TEXT,
  kind          TEXT NOT NULL,
  amount        REAL NOT NULL DEFAULT 0,
  overheal      REAL NOT NULL DEFAULT 0,
  crit          INTEGER NOT NULL DEFAULT 0,
  UNIQUE (encounter_id, event_uid)
);
CREATE INDEX idx_combat_events_enc_t ON combat_events(encounter_id, t_ms);

-- Quests ------------------------------------------------------------------

CREATE TABLE quests (
  id            INTEGER PRIMARY KEY,
  character_id  INTEGER REFERENCES characters(id) ON DELETE CASCADE,
  quest_code    TEXT NOT NULL DEFAULT '',
  name          TEXT NOT NULL,
  description   TEXT NOT NULL DEFAULT '',
  category      TEXT NOT NULL DEFAULT 'side',
  region        TEXT NOT NULL DEFAULT '',
  required_level INTEGER,
  prerequisite_id INTEGER REFERENCES quests(id) ON DELETE SET NULL,
  start_npc     TEXT NOT NULL DEFAULT '',
  end_npc       TEXT NOT NULL DEFAULT '',
  rewards       TEXT NOT NULL DEFAULT '',
  exp_reward    INTEGER,
  kina_reward   INTEGER,
  status        TEXT NOT NULL DEFAULT 'available',
  repeatable    TEXT NOT NULL DEFAULT 'once',
  favourite     INTEGER NOT NULL DEFAULT 0,
  priority      INTEGER NOT NULL DEFAULT 2,
  source_ref    TEXT NOT NULL DEFAULT '',
  source        TEXT NOT NULL DEFAULT 'manual',
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX idx_quests_char_status ON quests(character_id, status);
CREATE INDEX idx_quests_region ON quests(region);

CREATE TABLE quest_objectives (
  id          INTEGER PRIMARY KEY,
  quest_id    INTEGER NOT NULL REFERENCES quests(id) ON DELETE CASCADE,
  text        TEXT NOT NULL,
  done        INTEGER NOT NULL DEFAULT 0,
  marker_id   INTEGER REFERENCES map_markers(id) ON DELETE SET NULL,
  sort_order  INTEGER NOT NULL DEFAULT 0,
  source      TEXT NOT NULL DEFAULT 'manual',
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX idx_quest_objectives_quest ON quest_objectives(quest_id);

-- Map ---------------------------------------------------------------------

CREATE TABLE map_regions (
  id          INTEGER PRIMARY KEY,
  name        TEXT NOT NULL,
  image_file  TEXT,
  width       INTEGER NOT NULL DEFAULT 1000,
  height      INTEGER NOT NULL DEFAULT 1000,
  game_x_min  REAL,
  game_x_max  REAL,
  game_y_min  REAL,
  game_y_max  REAL,
  notes       TEXT NOT NULL DEFAULT '',
  source      TEXT NOT NULL DEFAULT 'manual',
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE map_markers (
  id          INTEGER PRIMARY KEY,
  region_id   INTEGER NOT NULL REFERENCES map_regions(id) ON DELETE CASCADE,
  name        TEXT NOT NULL,
  category    TEXT NOT NULL DEFAULT 'note',
  x           REAL NOT NULL,
  y           REAL NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  favourite   INTEGER NOT NULL DEFAULT 0,
  completed   INTEGER NOT NULL DEFAULT 0,
  quest_id    INTEGER REFERENCES quests(id) ON DELETE SET NULL,
  last_verified TEXT,
  source_ref  TEXT NOT NULL DEFAULT '',
  source      TEXT NOT NULL DEFAULT 'manual',
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX idx_map_markers_region ON map_markers(region_id, category);

-- Pets and collections ----------------------------------------------------

CREATE TABLE pets (
  id            INTEGER PRIMARY KEY,
  name          TEXT NOT NULL,
  rarity        TEXT NOT NULL DEFAULT '',
  category      TEXT NOT NULL DEFAULT '',
  acquisition   TEXT NOT NULL DEFAULT '',
  location      TEXT NOT NULL DEFAULT '',
  materials     TEXT NOT NULL DEFAULT '',
  owned         INTEGER NOT NULL DEFAULT 0,
  target_attempts INTEGER,
  attempts      INTEGER NOT NULL DEFAULT 0,
  minutes_spent REAL NOT NULL DEFAULT 0,
  favourite     INTEGER NOT NULL DEFAULT 0,
  notes         TEXT NOT NULL DEFAULT '',
  source        TEXT NOT NULL DEFAULT 'manual',
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE pet_attempts (
  id          INTEGER PRIMARY KEY,
  pet_id      INTEGER NOT NULL REFERENCES pets(id) ON DELETE CASCADE,
  attempts    INTEGER NOT NULL,
  minutes     REAL NOT NULL DEFAULT 0,
  success     INTEGER NOT NULL DEFAULT 0,
  notes       TEXT NOT NULL DEFAULT '',
  source      TEXT NOT NULL DEFAULT 'manual',
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX idx_pet_attempts_pet ON pet_attempts(pet_id);

CREATE TABLE collections (
  id          INTEGER PRIMARY KEY,
  name        TEXT NOT NULL,
  category    TEXT NOT NULL DEFAULT 'general',
  region      TEXT NOT NULL DEFAULT '',
  notes       TEXT NOT NULL DEFAULT '',
  source      TEXT NOT NULL DEFAULT 'manual',
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE collection_items (
  id            INTEGER PRIMARY KEY,
  collection_id INTEGER NOT NULL REFERENCES collections(id) ON DELETE CASCADE,
  name          TEXT NOT NULL,
  region        TEXT NOT NULL DEFAULT '',
  completed     INTEGER NOT NULL DEFAULT 0,
  favourite     INTEGER NOT NULL DEFAULT 0,
  marker_id     INTEGER REFERENCES map_markers(id) ON DELETE SET NULL,
  notes         TEXT NOT NULL DEFAULT '',
  source        TEXT NOT NULL DEFAULT 'manual',
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX idx_collection_items_coll ON collection_items(collection_id, completed);

-- Bosses and dungeons ------------------------------------------------------

CREATE TABLE bosses (
  id             INTEGER PRIMARY KEY,
  name           TEXT NOT NULL,
  kind           TEXT NOT NULL DEFAULT 'world',
  region         TEXT NOT NULL DEFAULT '',
  location       TEXT NOT NULL DEFAULT '',
  requirements   TEXT NOT NULL DEFAULT '',
  respawn_minutes INTEGER,
  schedule_note  TEXT NOT NULL DEFAULT '',
  loot_notes     TEXT NOT NULL DEFAULT '',
  reliability    TEXT NOT NULL DEFAULT 'personal',
  favourite      INTEGER NOT NULL DEFAULT 0,
  notify         INTEGER NOT NULL DEFAULT 1,
  source         TEXT NOT NULL DEFAULT 'manual',
  created_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE boss_observations (
  id          INTEGER PRIMARY KEY,
  boss_id     INTEGER NOT NULL REFERENCES bosses(id) ON DELETE CASCADE,
  kind        TEXT NOT NULL,
  observed_at TEXT NOT NULL,
  notes       TEXT NOT NULL DEFAULT '',
  source      TEXT NOT NULL DEFAULT 'manual',
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX idx_boss_obs_boss ON boss_observations(boss_id, observed_at);

CREATE TABLE dungeons (
  id            INTEGER PRIMARY KEY,
  name          TEXT NOT NULL,
  difficulty    TEXT NOT NULL DEFAULT '',
  requirements  TEXT NOT NULL DEFAULT '',
  bosses        TEXT NOT NULL DEFAULT '',
  daily_limit   INTEGER,
  weekly_limit  INTEGER,
  notes         TEXT NOT NULL DEFAULT '',
  source        TEXT NOT NULL DEFAULT 'manual',
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE dungeon_runs (
  id            INTEGER PRIMARY KEY,
  dungeon_id    INTEGER NOT NULL REFERENCES dungeons(id) ON DELETE CASCADE,
  character_id  INTEGER REFERENCES characters(id) ON DELETE CASCADE,
  encounter_id  INTEGER REFERENCES encounters(id) ON DELETE SET NULL,
  run_at        TEXT NOT NULL,
  duration_s    INTEGER,
  completed     INTEGER NOT NULL DEFAULT 1,
  loot          TEXT NOT NULL DEFAULT '',
  notes         TEXT NOT NULL DEFAULT '',
  source        TEXT NOT NULL DEFAULT 'manual',
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX idx_dungeon_runs ON dungeon_runs(dungeon_id, character_id, run_at);

-- Farming and economy ------------------------------------------------------

CREATE TABLE farming_sessions (
  id             INTEGER PRIMARY KEY,
  character_id   INTEGER REFERENCES characters(id) ON DELETE CASCADE,
  location       TEXT NOT NULL DEFAULT '',
  activity       TEXT NOT NULL DEFAULT '',
  started_at     TEXT NOT NULL,
  ended_at       TEXT,
  paused_ms      INTEGER NOT NULL DEFAULT 0,
  paused_since   TEXT,
  kina_start     INTEGER NOT NULL DEFAULT 0,
  kina_end       INTEGER,
  item_sales     INTEGER NOT NULL DEFAULT 0,
  unsold_value   INTEGER NOT NULL DEFAULT 0,
  exp_gained     INTEGER NOT NULL DEFAULT 0,
  goal_kina      INTEGER,
  notes          TEXT NOT NULL DEFAULT '',
  source         TEXT NOT NULL DEFAULT 'manual',
  created_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX idx_farming_char_started ON farming_sessions(character_id, started_at);

CREATE TABLE farming_loot (
  id          INTEGER PRIMARY KEY,
  session_id  INTEGER NOT NULL REFERENCES farming_sessions(id) ON DELETE CASCADE,
  item_name   TEXT NOT NULL,
  quantity    INTEGER NOT NULL DEFAULT 1,
  unit_value  INTEGER NOT NULL DEFAULT 0,
  sold        INTEGER NOT NULL DEFAULT 0,
  source      TEXT NOT NULL DEFAULT 'manual',
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX idx_farming_loot_session ON farming_loot(session_id);

CREATE TABLE farming_expenses (
  id          INTEGER PRIMARY KEY,
  session_id  INTEGER NOT NULL REFERENCES farming_sessions(id) ON DELETE CASCADE,
  category    TEXT NOT NULL DEFAULT 'other',
  amount      INTEGER NOT NULL,
  notes       TEXT NOT NULL DEFAULT '',
  source      TEXT NOT NULL DEFAULT 'manual',
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX idx_farming_expenses_session ON farming_expenses(session_id);

CREATE TABLE market_items (
  id          INTEGER PRIMARY KEY,
  name        TEXT NOT NULL UNIQUE,
  category    TEXT NOT NULL DEFAULT '',
  watch       INTEGER NOT NULL DEFAULT 1,
  quantity_held INTEGER NOT NULL DEFAULT 0,
  fee_percent REAL NOT NULL DEFAULT 0,
  notes       TEXT NOT NULL DEFAULT '',
  source      TEXT NOT NULL DEFAULT 'manual',
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE market_prices (
  id          INTEGER PRIMARY KEY,
  item_id     INTEGER NOT NULL REFERENCES market_items(id) ON DELETE CASCADE,
  price       INTEGER NOT NULL,
  recorded_at TEXT NOT NULL,
  notes       TEXT NOT NULL DEFAULT '',
  source      TEXT NOT NULL DEFAULT 'manual',
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX idx_market_prices_item ON market_prices(item_id, recorded_at);

CREATE TABLE transactions (
  id           INTEGER PRIMARY KEY,
  character_id INTEGER REFERENCES characters(id) ON DELETE CASCADE,
  item_id      INTEGER REFERENCES market_items(id) ON DELETE SET NULL,
  kind         TEXT NOT NULL,
  item_name    TEXT NOT NULL DEFAULT '',
  quantity     INTEGER NOT NULL DEFAULT 1,
  unit_price   INTEGER NOT NULL DEFAULT 0,
  fee          INTEGER NOT NULL DEFAULT 0,
  occurred_at  TEXT NOT NULL,
  notes        TEXT NOT NULL DEFAULT '',
  source       TEXT NOT NULL DEFAULT 'manual',
  created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX idx_transactions ON transactions(character_id, occurred_at);

-- Daily and weekly tasks --------------------------------------------------

CREATE TABLE daily_tasks (
  id            INTEGER PRIMARY KEY,
  name          TEXT NOT NULL,
  category      TEXT NOT NULL DEFAULT 'personal',
  period        TEXT NOT NULL DEFAULT 'daily',
  interval_days INTEGER NOT NULL DEFAULT 1,
  target_count  INTEGER NOT NULL DEFAULT 1,
  scope         TEXT NOT NULL DEFAULT 'character',
  priority      INTEGER NOT NULL DEFAULT 2,
  est_minutes   INTEGER,
  enabled       INTEGER NOT NULL DEFAULT 1,
  sort_order    INTEGER NOT NULL DEFAULT 0,
  verification  TEXT NOT NULL DEFAULT 'user',
  notes         TEXT NOT NULL DEFAULT '',
  source        TEXT NOT NULL DEFAULT 'manual',
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE task_progress (
  task_id     INTEGER NOT NULL REFERENCES daily_tasks(id) ON DELETE CASCADE,
  scope_key   TEXT NOT NULL,
  period_key  TEXT NOT NULL,
  count       INTEGER NOT NULL DEFAULT 0,
  completed_at TEXT,
  updated_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY (task_id, scope_key, period_key)
);
CREATE INDEX idx_task_progress_period ON task_progress(period_key);

-- Notifications and overlays ----------------------------------------------

CREATE TABLE notifications (
  id          INTEGER PRIMARY KEY,
  category    TEXT NOT NULL,
  title       TEXT NOT NULL,
  body        TEXT NOT NULL DEFAULT '',
  dedupe_key  TEXT NOT NULL UNIQUE,
  delivered   INTEGER NOT NULL DEFAULT 0,
  read        INTEGER NOT NULL DEFAULT 0,
  cleared     INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX idx_notifications_created ON notifications(created_at);

CREATE TABLE overlay_profiles (
  id          INTEGER PRIMARY KEY,
  name        TEXT NOT NULL UNIQUE,
  builtin     INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE overlay_widgets (
  profile_id   INTEGER NOT NULL REFERENCES overlay_profiles(id) ON DELETE CASCADE,
  kind         TEXT NOT NULL,
  visible      INTEGER NOT NULL DEFAULT 0,
  x            REAL,
  y            REAL,
  width        REAL NOT NULL DEFAULT 320,
  height       REAL NOT NULL DEFAULT 240,
  opacity      REAL NOT NULL DEFAULT 0.85,
  click_through INTEGER NOT NULL DEFAULT 0,
  locked       INTEGER NOT NULL DEFAULT 0,
  font_scale   REAL NOT NULL DEFAULT 1.0,
  compact      INTEGER NOT NULL DEFAULT 0,
  accent       TEXT,
  updated_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY (profile_id, kind)
);
