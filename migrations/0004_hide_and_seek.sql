ALTER TABLE game_sessions ADD COLUMN game_mode TEXT NOT NULL DEFAULT 'hide_and_seek';
ALTER TABLE game_sessions ADD COLUMN catch_mode TEXT NOT NULL DEFAULT 'elimination';
ALTER TABLE game_sessions ADD COLUMN hide_time_sec INTEGER NOT NULL DEFAULT 120;
ALTER TABLE game_sessions ADD COLUMN sub_phase TEXT NOT NULL DEFAULT 'HIDING';
ALTER TABLE game_sessions ADD COLUMN hide_ends_at_ms INTEGER;

ALTER TABLE session_players ADD COLUMN catch_pin TEXT;
ALTER TABLE session_players ADD COLUMN runner_vis_state TEXT NOT NULL DEFAULT 'HIDDEN';
ALTER TABLE session_players ADD COLUMN circle_lat REAL;
ALTER TABLE session_players ADD COLUMN circle_lon REAL;
ALTER TABLE session_players ADD COLUMN circle_radius_m REAL NOT NULL DEFAULT 20;
ALTER TABLE session_players ADD COLUMN compromised_until_ms INTEGER;
ALTER TABLE session_players ADD COLUMN cold_until_ms INTEGER;
ALTER TABLE session_players ADD COLUMN last_known_lat REAL;
ALTER TABLE session_players ADD COLUMN last_known_lon REAL;
