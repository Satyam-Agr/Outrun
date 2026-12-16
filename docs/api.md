# HTTP & WebSocket API Reference

All JSON responses include `Cache-Control: no-store`. Authenticated endpoints accept the player's private `player_token` via either:
- `Authorization: Bearer <player_token>`
- `X-Player-Token: <player_token>`

---

## HTTP Endpoints

### Health
| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/health` | None | Returns `{ ok: true, timeout_ms, timestamp }` |

### Players
| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `POST` | `/api/players` | None | Register a player callsign. Body: `{ "name": "Ghost01" }` (1–32 chars). Returns `201`: `{ player_id, player_token, name, gps_verified: false }`. |
| `GET` | `/api/players/me` | Player Token | Returns current `{ player, session }` (where `session` is `null` if not in an active session). |

### Pre-Lobby Test GPS Verification
| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `POST` | `/tracker/api/gps/test` | Player Token | *(Temporary browser route)* Validates & records 1 test GPS fix, setting `gps_verified = true`. |
| `POST` | `/api/gps/test` | Player Token | *(Permanent core route for future APK)* Same handler as above. |

**Request Body (GPS Payload):**
```json
{
  "lat": 20.3555,
  "lon": 85.8189,
  "accuracy_m": 6.5,
  "battery": 84,
  "timestamp": "2026-12-13T02:30:00.000Z"
}
```
- `lat` (`-90..90`) and `lon` (`-180..180`) are required finite numbers.
- `accuracy_m` (`>= 0`), `battery` (`0..100`), and `timestamp` (ISO8601, defaults to server UTC) are optional.

### Game Sessions
| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/sessions` | None | Lists active sessions (`WAITING_LOBBY` and `IN_GAME`). |
| `POST` | `/api/sessions` | Player Token | Creates a new session in `WAITING_LOBBY` (host defaults to `hunter`). Requires `gps_verified === true` (returns `400` with `code: "GPS_NOT_VERIFIED"` otherwise). |
| `GET` | `/api/sessions/:sessionId` | None | Returns the current `SessionSnapshot`. |
| `POST` | `/api/sessions/:sessionId/join` | Player Token | Joins a `WAITING_LOBBY` session as `runner`. Requires `gps_verified === true`. |
| `POST` | `/api/sessions/:sessionId/role` | Player Token | Body: `{ "role": "hunter" | "runner" }`. Allowed only while in `WAITING_LOBBY`. |
| `POST` | `/api/sessions/:sessionId/config` | Player Token (Host) | Updates match duration (`180..7200` s) and circular boundary (`zone_center_lat`, `zone_center_lon`, `zone_radius_m` in `100..2000` m). Allowed only while in `WAITING_LOBBY`; broadcasts `session_updated`. |
| `POST` | `/api/sessions/:sessionId/start` | Player Token (Host) | Transitions `WAITING_LOBBY` → `IN_GAME` (`HIDING` sub-phase, generates private 4-digit catch PINs for Runners) and arms DO timers. |
| `POST` | `/api/sessions/:sessionId/catch` | Player Token (Hunter) | Body: `{ "target_player_id": "p_...", "pin": "4829" }`. Verifies 4-digit Catch PIN during `SEEKING`; applies `elimination` or `infection` and broadcasts `player_caught` / `match_ended`. |
| `POST` | `/api/sessions/:sessionId/leave` | Player Token | Leaves the session. If the host leaves, the session transitions to `ENDED`. |
| `POST` | `/api/sessions/:sessionId/end` | Player Token (Host) | Disbands/ends the session (`ENDED`) and notifies all connected clients. |

### In-Game Continuous GPS Push & Disconnect
| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `POST` | `/tracker/api/location` | Player Token | *(Temporary browser route)* Pushes live GPS while in an `IN_GAME` session. Rejects with `409` if in `WAITING_LOBBY`, `403` if not in a session, `401` if timed out. |
| `POST` | `/api/location` | Player Token | *(Permanent core route for future APK)* Same handler as above. |
| `POST` | `/tracker/api/disconnect` | Player Token | *(Temporary browser route)* Marks active membership disconnected and removes pin immediately. |
| `POST` | `/api/disconnect` | Player Token | *(Permanent core route for future APK)* Same handler as above. |
| `GET` | `/api/sessions/:sessionId/players/:playerId/history?limit=100` | None | Returns recent recorded GPS trail points (max `500`) from D1. |

### Global Dev Dashboard (Dev/Test Only — Unauthenticated)
| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/dashboard` | None | Returns `{ sessions, devices, timeout_ms }` across all active sessions. |

---

## WebSocket Protocol

### 1. Per-Session Room: `GET /ws/sessions/:sessionId`
Isolated to a single game session (`LocationHub` DO instance `session:<sessionId>`).

**Client → Server:**
- `{ "type": "ping" }`
- `{ "type": "zone_preview", "lat": number, "lon": number, "r": number }` *(host-only, `WAITING_LOBBY`, ~62 bytes — live pan/zoom stream forwarded in-memory with zero D1 writes)*

**Server → Client:**
- `{ "type": "session_snapshot", "session": SessionSnapshot }` — sent immediately on connect
- `{ "type": "session_updated", "session": SessionSnapshot }` — roster, role, or `WAITING_LOBBY` → `IN_GAME` change
- `{ "type": "zone_preview", "lat": number, "lon": number, "r": number }` — compact (~62-byte) live map pan/zoom feed broadcast from host to non-host lobby clients
- `{ "type": "zone_updated", "lat": number | null, "lon": number | null, "r": number, "y": number, "d": number, "h"?: number, "cm"?: "elimination" | "infection", "id_sec"?: number }` — compact (~105-byte) committed boundary/duration/mode update after `POST /api/sessions/:id/config`
- `{ "type": "location_update", "player": SessionPlayerView }` — live GPS update for a player in this session
- `{ "type": "player_disconnected", "session_id": string, "player_id": string }` — player hit DC alarm timeout (map grays out pin and keeps it visible until GPS resumes)
- `{ "type": "player_left", "session_id": string, "player_id": string }` — player explicitly clicked Leave (map removes pin)
- `{ "type": "player_disqualified", "session_id": string, "player_id": string, "reason": string, "name"?: string, "role"?: "hunter" | "runner", "lat"?: number | null, "lon"?: number | null }` — player (Hunter or Runner, either mode) exceeded the 30s Red Zone countdown and was disqualified (replaces live pin with a persistent Disqualified `🚫` marker at `(lat, lon)`, decrements headcount, triggers win check)
- `{ "type": "headcount_update", "hunters": number, "runners": number }` — broadcast whenever active role headcount changes (catch, leave, disqualification, 60s DC expiry, or DC reinstatement)
- `{ "type": "hunter_pulse", "hunters": HunterPulsePin[], "pulse_ms": number }` — pulsating Hunter positions sent to Runners every `15s`
- `{ "type": "runner_vis_update", "player_id": string, "vis_state": "HIDDEN" | "SAMPLING" | "IN_CIRCLE" | "COMPROMISED" | "COLD", "circle_lat": number | null, "circle_lon": number | null, "circle_radius_m": number, "last_known_lat": number | null, "last_known_lon": number | null }` — Hide & Seek Search Circle / Compromised / Cold state transitions
- `{ "type": "poll_interval", "interval_ms": number, "reason": string }` — instructs a Runner's GPS sender to switch polling interval (`1000` ms during 5s sampling, `2000` ms normal)
- `{ "type": "game_event", "event_type": string, "message": string, "timestamp": string }` — live match event broadcast banner
- `{ "type": "player_caught", "session_id": string, "catcher_id": string, "target_id": string, "catch_mode": "elimination" | "infection", "caught_lat": number | null, "caught_lon": number | null, "detained_until_ms": number | null }` — broadcast to everyone when a Runner is caught via 4-digit PIN; includes Dead/Caught marker coords
- `{ "type": "player_status_changed", "session_id": string, "player_id": string, "status": MemberStatus }` — broadcast when a `detained` player is promoted to `spectator` (Elimination) or `active` Hunter (Infection) after their detained timer expires
- `{ "type": "match_ended", "session_id": string, "winner": "hunters" | "runners" | "none", "reason": string }` — broadcast when win condition is reached
- `{ "type": "session_ended", "session_id": string, "reason": string }` — host ended or left the session
- `{ "type": "pong" }`

### 2. Global Dev Dashboard: `GET /ws/dashboard`
Receives live state across all active sessions (`LocationHub` DO instance `dashboard`).

**Server → Client:**
- `{ "type": "dashboard_snapshot", "sessions": DashboardSessionSummary[], "devices": DashboardDevicePin[], "timeout_ms": number }`
- `{ "type": "session_changed", "session": DashboardSessionSummary }`
- `{ "type": "session_removed", "session_id": string }`
- `{ "type": "device_update", "device": DashboardDevicePin }`
- `{ "type": "device_status", "key": "<session_id>:<player_id>", "session_id": string, "player_id": string, "status": "active" | "disconnected" | "left" }` — updates pin visual state (e.g. grays out on `disconnected`)
- `{ "type": "device_removed", "key": "<session_id>:<player_id>", "session_id": string, "player_id": string }` — removes pin on explicit Leave or session end
- `{ "type": "pong" }`
