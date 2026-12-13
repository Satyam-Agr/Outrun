ALTER TABLE game_sessions ADD COLUMN duration_sec INTEGER NOT NULL DEFAULT 900;
ALTER TABLE game_sessions ADD COLUMN zone_center_lat REAL;
ALTER TABLE game_sessions ADD COLUMN zone_center_lon REAL;
ALTER TABLE game_sessions ADD COLUMN zone_radius_m REAL NOT NULL DEFAULT 300;
ALTER TABLE game_sessions ADD COLUMN yellow_zone_m REAL NOT NULL DEFAULT 25;

ALTER TABLE session_players ADD COLUMN zone_status TEXT NOT NULL DEFAULT 'PLAY_ZONE';
ALTER TABLE session_players ADD COLUMN red_zone_entered_at_ms INTEGER;
