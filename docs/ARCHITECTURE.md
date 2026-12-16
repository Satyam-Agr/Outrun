# Architecture & Game State Machine

## System Overview

Runs uses a **push-based HTTPS GPS ingestion** architecture so mobile clients initiate outbound requests (avoiding cellular CGNAT/firewall issues) while map views receive real-time broadcasts over **WebSockets**.

```mermaid
flowchart LR
    Browser["Web Game UI (/) + /tracker/js/gps-sender.js"] -->|"POST /api/* & /tracker/api/*"| Worker["Cloudflare Worker (src/index.ts)"]
    APK["Future Native APK"] -->|"POST /api/*"| Worker
    Worker -->|"D1 Queries (SQLite)"| D1[("Cloudflare D1")]
    Worker -->|"Session Updates + GPS"| SessionDO["LocationHub DO (session:<id>)"]
    Worker -->|"Global Sync + Pins"| DashDO["LocationHub DO (dashboard)"]
    SessionDO -->|"DO Alarm: IN_GAME DC expiry"| SessionDO
    SessionDO <-->|"WS /ws/sessions/:id"| Browser
    DashDO <-->|"WS /ws/dashboard"| Dashboard["Global Dev Dashboard (/dashboard/)"]
```

---

## Game State Machine

```mermaid
stateDiagram-v2
    [*] --> PLAYER: POST /api/players (callsign)
    PLAYER --> GPS_CHECK: Create or Join Session
    GPS_CHECK --> GPS_CHECK: Retry until 1 valid GPS fix
    GPS_CHECK --> WAITING_LOBBY: POST /tracker/api/gps/test succeeds\n+ Create/Join Session
    WAITING_LOBBY --> WAITING_LOBBY: Role toggles (Hunter/Runner)\nZero GPS polling
    WAITING_LOBBY --> IN_GAME: Host starts match (1+ players)
    IN_GAME --> IN_GAME: Continuous GPS push (2000ms mutable)\nCommon session live map\nDO Alarm DC expiry (30s)
    WAITING_LOBBY --> ENDED: Host leaves or disbands
    IN_GAME --> ENDED: Host leaves or ends match
    ENDED --> PLAYER: Return to Pre-Lobby
```

### State Rules & Invariants

1. **`PLAYER` (Signed In, No Session)**
   - Players register a callsign via `POST /api/players` and receive a `player_id` (`p_<8-hex>`) plus a private `player_token` (stored only as a SHA-256 hash in D1).
   - **No global `API_TOKEN` is required.**

2. **`GPS_CHECK` (Pre-Lobby Test GPS Gate)**
   - Triggered whenever a player attempts to **create** or **join** a lobby.
   - The client acquires a real device GPS fix (retrying until at least 1 succeeds) and sends it to `POST /tracker/api/gps/test` (web) or `POST /api/gps/test` (future APK).
   - Both frontend and backend enforce `gps_verified === true` before allowing entry into `WAITING_LOBBY`.

3. **`WAITING_LOBBY`**
   - **Zero GPS polling** occurs in this state.
   - Players are **not** auto-disconnected by inactivity alarms while waiting.
   - **Interactive Boundary & Duration Setup:** Every player sees a fixed-size map (`260px` tall) with centered Play Zone + Yellow Zone rings, initialized to the host's GPS test fix (`300m` default radius, `100m–2000m` limits, `+25m` Yellow Zone buffer) and `15m` default match duration. **Only the host** can pan/zoom the map or change duration (`POST /api/sessions/:id/config`); non-hosts see a live-synced read-only view.
   - Players can toggle roles (`hunter` / `runner`), view the live roster via `/ws/sessions/:sessionId`, and leave.
   - The host can start the match with **1+ players** (any role) or disband the lobby.

4. **`IN_GAME`**
   - Every active player in the session sees the **same session-scoped live map** (irrespective of role) showing the Play Zone ring and outer Yellow Zone ring. Players from other sessions never appear.
   - **Zone Enforcement & Red Zone 30s Disqualification Timer:**
     - `PLAY_ZONE` (`distance <= zone_radius_m`): normal gameplay.
     - `YELLOW_ZONE` (`zone_radius_m < distance <= zone_radius_m + 25m`): buffer for typical smartphone GPS error; displays a persistent amber warning banner + pulsing screen border.
     - `RED_ZONE` (`distance > zone_radius_m + 25m`): starts a server-authoritative `30s` countdown (`red_zone_entered_at_ms`, configurable via `RED_ZONE_TIMEOUT_MS`). Subsequent pushes preserve the remaining time; returning to Play/Yellow Zone clears the timer; exceeding the countdown **disqualifies** the player (`status = 'disqualified'`, timer cleared, `player_disqualified` WS event with `{ name, role, lat, lon }`), leaving a persistent **Disqualified Marker (`🚫`)** on the board and eliminating **both Hunters and Runners** in both Elimination and Infection modes with no exceptions.
   - **DC Headcount Grace & Win Conditions:**
     - After `30s` of silence (`DEVICE_TIMEOUT_MS`), a player becomes `disconnected` (pin grayed out) but **stays in headcount for an additional `30s`** (`DC_HEADCOUNT_GRACE_MS` → `60s` total silence). At `60s`, they drop out of headcount; if they later resume GPS while the match is active, they are reinstated and headcount increments back up.
     - Catching, Leaving, Disqualification, and 60s DC expiry all decrement headcount and immediately trigger win-condition checks: **0 Runners → Hunters win**; **0 Hunters → Runners win**; **Match timer `00:00` with >= 1 Runner → Runners win**.
   - **Hide & Seek Mode Rules (`game_mode = 'hide_and_seek'`):**
     - **Host Lobby Options:** `catch_mode` (`elimination` or `infection`), `hide_time_sec` (`15–600s`, default `120s`), and `infection_detained_sec` (`15–600s`, default `60s`, shown when `catch_mode === 'infection'`).
     - **Role-Filtered Visibility & 4 Role × Screen Pin Models:**
       - **Runners** see fellow Runners live (`FriendlyRunnerPin` teardrop) and receive Hunter positions via a pulsating broadcast every **`15s`** (`HUNTER_PULSE_MS`, `RadarHunterPin` warning diamond — no live Hunter stream).
       - **Hunters** see fellow Hunters live (`AlliedHunterPin` seeker medallion) and see Runners strictly through the Search Circle state machine (`HIDDEN` → `SAMPLING` → `IN_CIRCLE` → `COMPROMISED` → `COLD`). A Runner's live player pin (`HotTargetRunnerPin` target-lock reticle) appears on a Hunter's screen **only while `COMPROMISED` (hot trail)** and is cleared immediately when the trail cools down.
       - **Initials + Tap-to-Reveal & Deadzone Camera:** Every pin (including Cold `❄️`, Caught `✕`, Disqualified `🚫`, and 20m search-circle chips) shows up to 2 uppercase initials by default and reveals the full callsign on tap/click. The in-game camera starts centered on the current player at `DEFAULT_MAP_ZOOM` (`17`) with a `40px`-radius GPS deadzone ring (`VITE_SHOW_CENTER_CIRCLE_BORDER` toggles the thin visual ring component on/off in the DOM) and shows a **Recenter on me** button only after the user pans or zooms away.
     - **Search Circle Generation:** Right after `HIDING` ends (and `40s` after a Runner's trail goes cold), the Runner switches to **`1s` GPS polling for `5s`** (`SAMPLING`). The server averages the samples, picks a uniformly random point inside a **`15m` radius** disk around that average (`r = 15 * sqrt(U1)`), and creates a **`20m` radius** search circle centered at that point (mathematically guaranteeing the averaged position lies inside the 20m circle).
     - **Compromised Live-Feed Duration Equation:** If a Runner leaves their `20m` search circle (`distance > 20m`), they are notified (`location_compromised`) and Hunters receive their live GPS feed for:
       $$T_{\text{compromised}}(d_0) = \text{clamp}\!\left(30 + \left\lfloor \frac{d_0}{10} \right\rfloor,\ 30,\ 120\right) \text{ seconds}$$
       where $d_0$ is the initial Haversine distance (meters) between the Runner and the nearest active Hunter at the moment of compromise (`min = 30s`, `+1s` per `10m` separation, capped at `120s`).
     - **Trail Cold & Circle Recreation:** If uncaught when $T_{\text{compromised}}$ expires, both sides are notified (`trail_cold`), Hunters see a static **Last Location Pin**, and after **`40s`** (`COLD_COOLDOWN_MS`) the server re-runs the 5s `SAMPLING` window to create a new `20m` search circle.
     - **4-Digit Catch PIN (`POST /api/sessions/:id/catch`), Dead Marker, `detained` & `spectator` States:** Each Runner receives a private random 4-digit PIN on match start. Hunters submit `{ target_player_id, pin }` during `SEEKING`. Catching broadcasts the event to everyone and places a persistent **Dead / Caught Marker (`✕`)** at `(caught_lat, caught_lon)` on the board.
       - **Elimination mode:** Caught Runner enters official state **`detained`** for **1 minute** (`DETAINED_DURATION_MS = 60000` ms) — GPS polling stops and the server strips **all** pins, circles, and markers from their map (anti-ghosting). After 1 minute, the DO alarm promotes them to official state **`spectator`**, unlocking the full live map view.
       - **Infection mode:** Caught Runner flips to `role = 'hunter'` and enters official state **`detained`** for the host-configured `infection_detained_sec` (default `60s`) — GPS polling stops, catching is blocked, and all map pins/circles/markers are stripped. When the detained timer expires, the DO alarm promotes them to **`active` Hunter**, increments Hunter headcount, and sends them the exact same unified Hunter view as every other Hunter (live Hunters + Runner `20m` Search Circles / Compromised live feeds / Cold Last Location Pins / Dead Markers).
       - When 0 active Runners remain, `match_ended` (`winner: 'hunters'`) is broadcast.
   - Identity for every GPS push is `(session_id, player_id)`, derived exclusively from `player_token` and active session membership — client-supplied `device_id` or `player_id` fields are ignored.
   - **Mutable Polling Interval:** `public/tracker/js/gps-sender.js` defaults to `2000` ms (`DEFAULT_GPS_POLL_INTERVAL_MS`) and exposes `setIntervalMs(ms)` / `getIntervalMs()` (mounted on `window.__runsGpsSender`) so future mechanics can vary the interval at runtime without breaking timers or leaking intervals.
   - **DC Gray-Out & Auto-Reinstatement:** `LocationHub` schedules a Durable Object `alarm()` for `DEVICE_TIMEOUT_MS` (default `30000` ms). Silent in-game players are marked `disconnected` in D1 and broadcast as `player_disconnected` / `device_status (disconnected)` — their pin **stays on the map grayed out** at their last-known location. If the same player resumes sending GPS, they are **automatically reinstated** (`status = 'active'`) with the exact same `session_id`, `player_id`, `name`, and `role`, restoring their pin color. Pins are removed from the map **only** when the player explicitly clicks **Leave** (`status = 'left'` → `player_left` / `device_removed`) or the host ends the session.

---

## Isolation Boundaries & Future Cleanup

### Temporary `/tracker/*` Browser-to-APK Boundary
All temporary browser GPS sender code is isolated so replacing it with a native APK leaves zero dead code:
- **Frontend:** `public/tracker/` (including `public/tracker/js/gps-sender.js`)
- **Backend:** `src/tracker/router.ts` (mounted via a single `pathname.startsWith("/tracker/api/")` block in `src/index.ts`)
- **Tests:** `test/tracker.test.ts`

**Cutover Checklist (when switching to native APK):**
1. Delete `public/tracker/`, `src/tracker/`, and `test/tracker.test.ts`.
2. Remove the `handleTrackerApi` import and 3-line mount block from `src/index.ts`.
3. Point the native APK to the permanent core endpoints (`/api/gps/test`, `/api/location`, `/api/disconnect`).

### Standalone Dev/Test Global Dashboard (`/dashboard/`)
- Lives in `public/dashboard/` (served at `/dashboard/`), powered by `/ws/dashboard` and `GET /api/dashboard`.
- Unauthenticated during dev/test, excluded from the future APK, and independently removable.
