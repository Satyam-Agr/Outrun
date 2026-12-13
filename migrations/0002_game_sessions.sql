CREATE TABLE IF NOT EXISTS players (
  player_id           TEXT PRIMARY KEY,
  token_hash          TEXT NOT NULL UNIQUE,
  name                TEXT NOT NULL,
  gps_verified        INTEGER NOT NULL DEFAULT 0,
  last_test_lat       REAL,
  last_test_lon       REAL,
  last_test_accuracy  REAL,
  last_test_at        TEXT,
  created_at          TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS game_sessions (
  session_id      TEXT PRIMARY KEY,
  host_player_id  TEXT NOT NULL,
  state           TEXT NOT NULL DEFAULT 'WAITING_LOBBY',
  created_at      TEXT NOT NULL,
  started_at      TEXT,
  ended_at        TEXT
);

CREATE INDEX IF NOT EXISTS idx_game_sessions_state
  ON game_sessions (state, created_at DESC);

CREATE TABLE IF NOT EXISTS session_players (
  session_id      TEXT NOT NULL,
  player_id       TEXT NOT NULL,
  role            TEXT NOT NULL DEFAULT 'runner',
  status          TEXT NOT NULL DEFAULT 'active',
  lat             REAL,
  lon             REAL,
  accuracy_m      REAL,
  battery         REAL,
  recorded_at     TEXT,
  last_seen_ms    INTEGER NOT NULL,
  joined_at       TEXT NOT NULL,
  disconnected_at TEXT,
  PRIMARY KEY (session_id, player_id)
);

CREATE INDEX IF NOT EXISTS idx_session_players_active
  ON session_players (session_id, status, last_seen_ms DESC);

CREATE INDEX IF NOT EXISTS idx_session_players_player
  ON session_players (player_id, status);

CREATE TABLE IF NOT EXISTS player_location_history (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id  TEXT NOT NULL,
  player_id   TEXT NOT NULL,
  lat         REAL NOT NULL,
  lon         REAL NOT NULL,
  accuracy_m  REAL,
  battery     REAL,
  recorded_at TEXT NOT NULL,
  received_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_player_location_history_lookup
  ON player_location_history (session_id, player_id, received_at DESC);
