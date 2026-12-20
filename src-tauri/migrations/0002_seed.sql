-- Default content. Task templates come from fan guides and are marked
-- verification = 'community' so the UI shows an "Unverified" badge.
-- Every row can be edited or deleted by the user.

INSERT INTO daily_tasks (name, category, period, target_count, scope, priority, est_minutes, sort_order, verification, notes, source) VALUES
 ('Duty Missions',        'daily_quest', 'daily',  5, 'server',    1, 15, 10, 'community', 'Fan guides say these are shared by every character on the same server.', 'manual'),
 ('Nightmare',            'dungeon',     'daily',  2, 'character', 2, 20, 20, 'community', 'Fan guides say unused entries bank up (reported cap 14).', 'manual'),
 ('Shugo Festival',       'event',       'daily',  3, 'character', 3, 10, 30, 'community', 'Fan guides report 3 keys a day.', 'manual'),
 ('Daily Dungeon',        'dungeon',     'weekly', 7, 'character', 2, 15, 40, 'community', 'Sources disagree (7 or 14 a week). Edit to match your game.', 'manual'),
 ('Ascension Trial',      'dungeon',     'weekly', 3, 'character', 2, 20, 50, 'community', '', 'manual'),
 ('Exploration: Krao Cave','gathering',  'weekly', 7, 'character', 3, 10, 60, 'community', '', 'manual'),
 ('Exploration: Draupnir','gathering',   'weekly', 7, 'character', 3, 10, 70, 'community', '', 'manual');


INSERT INTO overlay_profiles (name, builtin) VALUES
 ('PvE', 1), ('Dungeon', 1), ('Boss farming', 1), ('Questing', 1),
 ('Resource farming', 1), ('Minimal', 1), ('Custom', 1);

INSERT INTO map_regions (name, image_file, width, height, notes, source) VALUES
 ('Demo grid', NULL, 1000, 1000, 'A blank grid for trying the map. Import your own map screenshot to replace it.', 'demo');

INSERT INTO data_sources (id, name, enabled) VALUES
 ('manual', 'Manual entry', 1),
 ('demo', 'Demonstration data', 1),
 ('import-json', 'AION Nexus JSON import', 1),
 ('import-csv', 'AION Nexus CSV import', 1);
