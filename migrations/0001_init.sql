CREATE TABLE IF NOT EXISTS device_sessions (
  session_id      TEXT PRIMARY KEY,
  token_hash      TEXT NOT NULL UNIQUE,
  label           TEXT,
  status          TEXT NOT NULL DEFAULT 'active',
  lat             REAL,
  lon             REAL,
  accuracy_m      REAL,
  battery         REAL,
  recorded_at     TEXT,
  last_seen_ms    INTEGER NOT NULL,
  connected_at    TEXT NOT NULL,
  disconnected_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_device_sessions_status_seen
  ON device_sessions (status, last_seen_ms DESC);

CREATE TABLE IF NOT EXISTS location_history (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id  TEXT NOT NULL,
  lat         REAL NOT NULL,
  lon         REAL NOT NULL,
  accuracy_m  REAL,
  battery     REAL,
  recorded_at TEXT NOT NULL,
  received_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_location_history_session_time
  ON location_history (session_id, received_at DESC);
