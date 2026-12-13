# Database Schema & Local D1 Guide

Runs uses **Cloudflare D1** (SQLite). Local development runs against Wrangler's built-in SQLite file in `.wrangler/state/v3/d1/` — no external SQLite install or Docker container is required.

## Entity Relationship Diagram

```mermaid
erDiagram
    players ||--o{ session_players : "joins"
    game_sessions ||--o{ session_players : "contains"
    game_sessions ||--o{ player_location_history : "logs"
    players ||--o{ player_location_history : "produces"

    players {
        TEXT player_id PK
        TEXT token_hash UK
        TEXT name
        INTEGER gps_verified
        REAL last_test_lat
        REAL last_test_lon
        REAL last_test_accuracy
        TEXT last_test_at
        TEXT created_at
    }

    game_sessions {
        TEXT session_id PK
        TEXT host_player_id
        TEXT state
        TEXT game_mode
        TEXT catch_mode
        INTEGER hide_time_sec
        INTEGER infection_detained_sec
        TEXT sub_phase
        INTEGER hide_ends_at_ms
        INTEGER duration_sec
        REAL zone_center_lat
        REAL zone_center_lon
        REAL zone_radius_m
        REAL yellow_zone_m
        TEXT created_at
        TEXT started_at
        TEXT ended_at
    }

    session_players {
        TEXT session_id PK
        TEXT player_id PK
        TEXT role
        TEXT status
        TEXT zone_status
        INTEGER red_zone_entered_at_ms
        TEXT catch_pin
        TEXT runner_vis_state
        REAL circle_lat
        REAL circle_lon
        REAL circle_radius_m
        INTEGER compromised_until_ms
        INTEGER cold_until_ms
        REAL last_known_lat
        REAL last_known_lon
        INTEGER detained_until_ms
        REAL caught_lat
        REAL caught_lon
        REAL lat
        REAL lon
        REAL accuracy_m
        REAL battery
        TEXT recorded_at
        INTEGER last_seen_ms
        TEXT joined_at
        TEXT disconnected_at
    }

    player_location_history {
        INTEGER id PK
        TEXT session_id
        TEXT player_id
        REAL lat
        REAL lon
        REAL accuracy_m
        REAL battery
        TEXT recorded_at
        TEXT received_at
    }
```

---

## Tables (`migrations/0002_game_sessions.sql`)

| Table | Purpose |
| --- | --- |
| `players` | Stores player identity (`p_<8-hex>`), SHA-256 `token_hash` (never raw token), callsign `name`, and pre-lobby `gps_verified` status + last test fix. |
| `game_sessions` | Tracks each room (`session_id` 6-char code), `host_player_id`, and lifecycle `state` (`WAITING_LOBBY`, `IN_GAME`, `ENDED`). |
| `session_players` | Composite key `(session_id, player_id)` storing role (`hunter`/`runner`), `status` (`active`/`disconnected`/`left`), latest GPS telemetry, and `last_seen_ms` for `IN_GAME` DC timeout checks. |
| `player_location_history` | Append-only GPS breadcrumb trail indexed on `(session_id, player_id, received_at DESC)`. |

*(Note: `migrations/0001_init.sql` contains the earlier pre-game `device_sessions` / `location_history` tables and is kept for migration history continuity.)*

---

## Local D1 Operations

### Apply Migrations Locally
```powershell
npm run db:migrate:local
```

### Inspect Local Tables
```powershell
npx wrangler d1 execute runs-gps-db --local --command "SELECT session_id, host_player_id, state, created_at FROM game_sessions ORDER BY created_at DESC LIMIT 10;"
npx wrangler d1 execute runs-gps-db --local --command "SELECT session_id, player_id, role, status, lat, lon, last_seen_ms FROM session_players;"
npx wrangler d1 execute runs-gps-db --local --command "SELECT id, session_id, player_id, lat, lon, received_at FROM player_location_history ORDER BY id DESC LIMIT 10;"
```

### Reset Local Database
Delete `.wrangler/state` and re-apply migrations:
```powershell
Remove-Item -Recurse -Force .wrangler\state
npm run db:migrate:local
```
