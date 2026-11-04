# 📋 RUNS API & Protocol Specification

This document details the interface contracts between the **React Mobile Client** and the **FastAPI Server**.

- Base REST URL: `http://localhost:8000/api/v1`
- Base WebSocket URL: `ws://localhost:8000/api/v1/ws` (or root alias `/ws`)

---

## 1. REST Endpoints

### 1.1 Authentication (`/auth`)

#### `POST /auth/signin`
Instantly creates a session with display name only. No database or passwords required.

- **Request Body**:
  ```json
  {
    "name": "GhostRunner"
  }
  ```
- **Response (201 Created)**:
  ```json
  {
    "player_id": "p_a8b9f123c4d5",
    "name": "GhostRunner",
    "token": "p_a8b9f123c4d5.1762254000.7f8e9a1b2c3d4e5f",
    "created_at": 1762254000,
    "expires_in_seconds": 86400
  }
  ```

#### `GET /auth/verify`
Validates an existing session token.

- **Headers**: `Authorization: Bearer <token>` (or query `?token=<token>`)
- **Response (200 OK)**:
  ```json
  {
    "valid": true,
    "player_id": "p_a8b9f123c4d5",
    "name": "GhostRunner"
  }
  ```

#### `POST /auth/signout`
Evicts the active session from server RAM.

---

### 1.2 Match Rooms (`/rooms`)

#### `POST /rooms`
Creates a new game room with custom geofence radius.

- **Request Body**:
  ```json
  {
    "host_name": "CommanderFox",
    "host_role": "runner",
    "zone_center_lat": 40.7829,
    "zone_center_lng": -73.9654,
    "initial_radius_meters": 500.0,
    "match_duration_seconds": 900
  }
  ```
- **Response (201 Created)**:
  ```json
  {
    "room_code": "TAG-8921",
    "phase": "LOBBY",
    "host_id": "p_host123",
    "players_count": 1,
    "players": [...],
    "zone": {
      "center": { "lat": 40.7829, "lng": -73.9654 },
      "radiusMeters": 500.0,
      "shrinkSecondsLeft": 900
    },
    "created_at": 1762254000,
    "last_activity_at": 1762254000
  }
  ```

#### `GET /rooms`
Returns a list of all active room summaries for the lobby browser.

#### `GET /rooms/{room_code}`
Retrieves real-time phase, player roster, and geofence state for a specific room.

#### `POST /rooms/{room_code}/start`
Initiates the match loop, advancing phase from `LOBBY` to `ACTIVE_HUNT`.

---

### 1.3 Health & Diagnostics (`/health`)

#### `GET /health`
Returns process memory diagnostics:
```json
{
  "status": "healthy",
  "version": "1.0.0",
  "memory": {
    "active_rooms": 2,
    "active_players": 4,
    "active_sessions": 6,
    "tracked_positions_count": 18,
    "process_memory_rss_mb": 42.15,
    "process_memory_vms_mb": 115.4,
    "uptime_seconds": 1284.5
  }
}
```

#### `POST /health/prune`
Manually triggers the garbage collector to prune idle sessions and rooms immediately.

---

## 2. WebSocket Protocol (`/api/v1/ws`)

Clients maintain a bidirectional duplex connection for real-time game interactions.

### 2.1 Client-to-Server Messages

| Type | Payload Example | Description |
|---|---|---|
| `JOIN_ROOM` | `{"roomCode": "TAG-8921", "callsign": "Viper", "role": "runner", "playerId": "p_..."}` | Connects player to room and registers active WebSocket |
| `SET_ROLE` | `{"role": "hunter"}` | Switches player role |
| `START_MATCH` | `{}` | Host begins match |
| `BURST_PING` | `{"coords": {"lat": 40.78, "lng": -73.96, "accuracy": 5.2, "speed": 2.1}}` | Transmits high-accuracy GPS fix |
| `TAG_ATTEMPT` | `{"targetRunnerId": "p_target123"}` | Hunter attempts physical catch (<10m) |
| `TAG_CHALLENGE_RESPONSE` | `{"challengeId": "tag_...", "accepted": true}` | Runner confirms or disputes tag |
| `LEAVE_ROOM` | `{}` | Disconnects from current room |

### 2.2 Server-to-Client Broadcasts

| Type | Payload Example | Description |
|---|---|---|
| `JOINED_SUCCESS` | `{"roomCode": "...", "phase": "...", "role": "..."}` | Acknowledges successful room join |
| `ROSTER_UPDATE` | `{"players": [...]}` | Broadcasted to room on any player join, leave, or role change |
| `MATCH_STARTED` | `{"phase": "ACTIVE_HUNT", "durationSeconds": 900}` | Notifies room players that hunt has started |
| `RADAR_PULSE` | `{"playerId": "...", "callsign": "...", "role": "...", "coords": {...}}` | Broadcasts fresh location blip |
| `TAG_CHALLENGE` | `{"challengeId": "...", "hunterId": "...", "countdownSeconds": 10}` | Sent directly to runner phone when hunter tags them |
| `PLAYER_TAGGED` | `{"runnerId": "...", "reason": "RUNNER_CONFIRMED"}` | Broadcasted when a runner becomes a hunter |
| `OUT_OF_BOUNDS_WARNING`| `{"playerId": "...", "callsign": "...", "isExposed": true}` | Sent when player exceeds boundary grace period |
| `ZONE_UPDATE` | `{"phase": "GAME_OVER", "winner": "HUNTERS"}` | Final victory/defeat broadcast |
| `ERROR` | `{"code": "ROOM_NOT_FOUND", "message": "..."}` | Error alert sent to client |
