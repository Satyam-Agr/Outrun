# Game States & Notifications Reference

This document is the complete reference for every **session state**, **player/member state**, **Hide & Seek visibility state**, **boundary zone state**, and **user-facing notification/alert** across the entire Runs lifecycle — both **outside** and **inside** an active game.

---

## Full Lifecycle Overview

```mermaid
stateDiagram-v2
    [*] --> SIGNED_OUT: Open App
    SIGNED_OUT --> PLAYER: POST /api/players (callsign)
    PLAYER --> GPS_CHECK: Create or Join Lobby
    GPS_CHECK --> GPS_CHECK: Retry until 1 valid GPS fix
    GPS_CHECK --> WAITING_LOBBY: Test GPS verified + Create/Join
    WAITING_LOBBY --> PLAYER: Leave Lobby (non-host)
    WAITING_LOBBY --> ENDED: Host leaves or disbands
    WAITING_LOBBY --> IN_GAME: Host starts match (1+ players)
    IN_GAME --> ENDED: Win condition, timer 00:00, or host ends
    ENDED --> PLAYER: Return to Pre-Lobby
```

---

## Part 1 — States Outside an Active Game

### 1.1 Client / Player Pre-Game States

| State | UI View | Trigger | Actions, Permissions & GPS Behavior |
| --- | --- | --- | --- |
| **`SIGNED_OUT`** | `#view-signin` | Initial load or clicking **Sign Out** | No `player_id` or `player_token` in `sessionStorage`. Player enters a callsign (`POST /api/players`) to register. **Zero GPS polling.** |
| **`PLAYER`** *(Pre-Lobby)* | `#view-prelobby` | Callsign registered, or returned after leaving/ending a session | Player has a `player_id` (`p_<8-hex>`) and private `player_token` (stored as SHA-256 `token_hash` in D1). Can browse open `WAITING_LOBBY` rooms (`GET /api/sessions`), create a lobby, or join by 6-char code. **Zero GPS polling.** |
| **`GPS_CHECK`** *(Pre-Lobby Gate)* | `#view-gps-check` | Clicking **Create Lobby** or **Join** | Client repeatedly requests a real device GPS fix and sends it to `POST /tracker/api/gps/test` (web) or `POST /api/gps/test` (APK). Both frontend and backend enforce `gps_verified === true` before allowing entry into `WAITING_LOBBY`. Player can cancel back to `PLAYER`. |

### 1.2 Session States Outside Active Play (`SessionState`)

| State | Stored in `game_sessions.state` | Entry / Exit | Actions, Permissions & GPS Behavior |
| --- | --- | --- | --- |
| **`WAITING_LOBBY`** | `"WAITING_LOBBY"` | Created by host (`POST /api/sessions`); exits on **Start Game** (`IN_GAME`) or host Leave/Disband (`ENDED`). | **Zero GPS polling** and **no inactivity DC alarms**. Players toggle roles (`hunter` / `runner`) via `POST /api/sessions/:id/role`. **Host only** configures Play Zone boundary (`100–2000m`, default `300m`, live ~62-byte WS `zone_preview`), match duration (`3–120 min`, default `15m`), Hide & Seek hide time (`15–600s`, default `120s`), catch mode (`elimination` / `infection`), and Infection detained duration (`15–600s`, default `60s`) via `POST /api/sessions/:id/config`. Non-hosts see a live read-only view. Host can start with `1+` players. |
| **`ENDED`** | `"ENDED"` | Host leaves/disbands lobby, host clicks **End Match**, a team wins (`0` Hunters or `0` Runners), or match timer hits `00:00`. | Terminal session state. DO alarm is cancelled, live pins are removed from `/dashboard/`, `session_ended` or `match_ended` is broadcast, clients stop GPS and return to `PLAYER` (Pre-Lobby). Session cannot be rejoined. |

---

## Part 2 — Active Game (`IN_GAME`) States (Hide & Seek)

### 2.1 Common States (Both Elimination & Infection)

#### A. Match Sub-Phases (`SubPhase`)

| State | Entry / Duration | Actions & Behavior |
| --- | --- | --- |
| **`HIDING`** | Starts on `POST /api/sessions/:id/start`; lasts `hide_time_sec` (`15–600s`, default `120s`). | Server generates a private 4-digit `catch_pin` for every Runner. Catching is blocked (`409`). Runners see other Runners live; Hunters see other Hunters live and cannot see Runners. Continuous GPS runs at `2000ms`. |
| **`SEEKING`** | Triggered automatically by DO alarm at `hide_ends_at_ms`. | Starts the `5s` `SAMPLING` phase for every active Runner, starts the periodic `15s` `hunter_pulse` to Runners, enables `POST /api/sessions/:id/catch`, and runs the match duration timer (`00:00` → Runners win if `runners > 0`). |

#### B. Runner Visibility Loop (`RunnerVisState` — active Runners during `SEEKING`)

```mermaid
stateDiagram-v2
    [*] --> HIDDEN: Match starts (HIDING)
    HIDDEN --> SAMPLING: HIDING ends (SEEKING starts)
    SAMPLING --> IN_CIRCLE: 5s average + random 15m offset -> 20m circle
    IN_CIRCLE --> COMPROMISED: Runner leaves 20m circle
    COMPROMISED --> COLD: Compromised timer expires
    COLD --> SAMPLING: 40s cold cooldown ends
```

| State | Entry / Duration | Actions & Map Behavior |
| --- | --- | --- |
| **`HIDDEN`** | Default during `HIDING`. | Runner's exact GPS is hidden from Hunters; no search circle exists. |
| **`SAMPLING`** | Entered at `SEEKING` start and `40s` after `COLD`; lasts `5s` (`SAMPLING_DURATION_MS`). | Server commands the Runner's GPS sender to `1000ms` (`poll_interval`) and buffers incoming fixes. Runner sees `LOCKING <N>s` in their HUD. |
| **`IN_CIRCLE`** | Entered after `5s` `SAMPLING`. | Server averages the samples, picks a uniformly random point within `15m`, and creates a **`20m` Search Circle** centered there. Restores `2000ms` GPS polling. **Hunters** see the `20m` circle (exact Runner coords stripped); **the Runner** sees their own green `20m` circle + `IN CIRCLE (20m)` HUD badge; **other Runners** do **not** see this circle (only the live pin). |
| **`COMPROMISED`** | Entered immediately if Runner moves `> 20m` from their circle center. | Duration scales with initial nearest-Hunter distance $d_0$: $$T_{\text{compromised}}(d_0) = \text{clamp}\!\left(30 + \left\lfloor \frac{d_0}{10} \right\rfloor,\ 30,\ 120\right)\text{s}$$ **Hunters** receive the Runner's live GPS feed; **the Runner** sees `COMPROMISED <N>s` in their HUD. |
| **`COLD`** | Entered via DO alarm when `compromised_until_ms` expires; lasts `40s` (`COLD_COOLDOWN_MS`). | Live feed to Hunters stops. Hunters see a static **Last Location Pin (`❄️`)** where the Runner was last seen. **The Runner** sees `COLD <N>s` in their HUD. After `40s`, DO alarm transitions back to `SAMPLING`. |

#### C. Boundary Zone States (`ZoneStatus` — all active players)

| State | Distance from Zone Center | Actions & Behavior |
| --- | --- | --- |
| **`PLAY_ZONE`** | `d <= zone_radius_m` | Normal gameplay. Clears `red_zone_entered_at_ms`. |
| **`YELLOW_ZONE`** | `zone_radius_m < d <= zone_radius_m + 25m` | GPS-error buffer zone. Clears `red_zone_entered_at_ms`. Displays persistent amber warning banner + pulsing amber border on client UI. |
| **`RED_ZONE`** | `d > zone_radius_m + 25m` | Starts server-authoritative `30s` disqualification timer (`RED_ZONE_TIMEOUT_MS`) if `red_zone_entered_at_ms == null`; subsequent pushes preserve remaining time. Reaching `0s` transitions the player to **`disqualified`**. |

#### D. Common Player Membership States (`MemberStatus`)

| State | Stored in `session_players.status` | Headcount | Actions & Behavior |
| --- | --- | --- | --- |
| **`active`** | `"active"` | Counted (`+1`) | Actively playing, pushing GPS (`2s` / `1s`), receives role-filtered live map. |
| **`disconnected`** | `"disconnected"` | Counted for `30s` grace (`60s` total silence), then dropped | Triggered after `30s` of GPS silence (`DEVICE_TIMEOUT_MS`). Pin stays on map **grayed out** (`(DC)`). At `60s` total silence (`30s + 30s` `DC_HEADCOUNT_GRACE_MS`), player drops from headcount and triggers win-condition checks. Resuming GPS at any time reinstates them to **`active`** (re-incrementing headcount and resuming their existing circle/compromised rules). |
| **`left`** | `"left"` | Removed immediately | Player clicked **Leave** (`POST /api/sessions/:id/leave`). Pin removed immediately, headcount decremented, win conditions checked. |
| **`disqualified`** | `"disqualified"` | Removed immediately | Player exceeded the `30s` `RED_ZONE` countdown. **Eliminates both Hunters and Runners in both Elimination and Infection modes with no exception.** Pin removed, `player_disqualified` broadcast, headcount decremented, win conditions checked. |
| **`detained`** *(official state)* | `"detained"` | Removed immediately | Entered immediately on a valid 4-digit Catch PIN (`POST /api/sessions/:id/catch`) in **both** modes. Drops a persistent **Dead / Caught (`✕`) Marker** at `(caught_lat, caught_lon)` on the board. GPS stops (`403` if pushed), catching is blocked (`403`), live pin is removed from map/dashboard, and **all map pins, circles, and markers are stripped server-side** (anti-ghosting) until the DO alarm expires. |

#### E. Win-Condition Triggers (Checked on Every Headcount Change & Timer Expiry)

| Trigger | Condition | Winner |
| --- | --- | --- |
| Catch, Leave, Disqualification, or `60s` DC expiry | `runners === 0` and `hunters > 0` | **`hunters`** |
| Leave, Disqualification, or `60s` DC expiry | `hunters === 0` and `runners > 0` | **`runners`** |
| Leave, Disqualification, or `60s` DC expiry | `hunters === 0` and `runners === 0` | **`none`** |
| Match duration timer reaches `00:00` | `runners > 0` | **`runners`** |
| Match duration timer reaches `00:00` | `runners === 0` | **`hunters`** |

---

### 2.2 Elimination-Exclusive States (`catch_mode = "elimination"`)

| State / Transition | Duration | Actions & Behavior |
| --- | --- | --- |
| **`detained` (Elimination)** | Fixed `60s` (`DETAINED_DURATION_MS`) | Caught Runner stays `role = 'runner'`, `status = 'detained'`. Runner headcount drops `-1` immediately (if `0`, Hunters win immediately). Zero pins shown on map; HUD displays `DETAINED <N>s` and banner `Spectating unlocks in <N>s`. |
| **`spectator`** *(official state)* | Until match ends | Triggered automatically by DO alarm via `promoteDetainedToSpectatorBatch`. Broadcasts `player_status_changed (spectator)` and sends an unfiltered `session_updated` snapshot: **full live map view** of all active Hunters, active Runners, search circles, cold pins, and dead markers (without private Catch PINs). GPS stays off and player is not counted in headcount. |

---

### 2.3 Infection-Exclusive States (`catch_mode = "infection"`)

| State / Transition | Duration | Actions & Behavior |
| --- | --- | --- |
| **`detained` (Infection)** | Host-customizable `infection_detained_sec` (`15–600s`, default `60s`) | Caught Runner immediately flips to `role = 'hunter'` with `status = 'detained'`. Runner headcount drops `-1` immediately (if `0`, Hunters win immediately); Hunter headcount does **not** increase yet. Excluded from `hunter_pulse`, nearest-Hunter distance, and live Hunter pins; blocked from catching (`403`) and GPS pushing (`403`); sees **0 pins** with banner `INFECTED (DETAINED) — Hunter view unlocks in <N>s`. |
| **`detained` → `active` Hunter Promotion** | Immediate on DO alarm expiry | DO alarm runs `promoteDetainedToActiveHunterBatch` (`status = 'active'`, refreshes `last_seen_ms`). Broadcasts `headcount_update` (`hunters + 1`), `player_status_changed (active)`, `hunter_unlocked` event, and sends a Hunter-filtered `session_updated`. Unlocks GPS polling, Catch PIN button, and the **exact same unified Hunter view** as every other Hunter. |

---

### 2.4 Map Visibility Matrix (Server-Enforced in `LocationHub`)

| Viewer Role & Status | Active Hunters | Active Runners (Live Pin) | Runner `20m` Circles | Cold Last-Seen Pins (`❄️`) | Downed Markers (`✕` Caught / `🚫` DQ) | Own Timers & PIN |
| --- | --- | --- | --- | --- | --- | --- |
| **Active Hunter** | Live (`AlliedHunterPin`) | **Only while `COMPROMISED`** (`HotTargetRunnerPin`) | All `IN_CIRCLE` Runners | All `COLD` Runners | Yes | Match & Hide timers |
| **Active Runner** | `15s` `hunter_pulse` only (`RadarHunterPin`) | All Runners live (`FriendlyRunnerPin`) | **Own circle only** (never other Runners') | None | Yes | Own 4-digit PIN + `LOCKING` / `IN CIRCLE` / `COMPROMISED` / `COLD` timers |
| **Detained** *(both modes)* | None | None | None | None | None | Detained countdown only |
| **Spectator** *(Elimination)* | Live (`AlliedHunterPin`) | Live (`HotTargetRunnerPin` when hot, `FriendlyRunnerPin` otherwise) | All `IN_CIRCLE` Runners | All `COLD` Runners | Yes | Match timer (no private PINs) |

---

### 2.5 Map Pin Models, Initials & Camera Follow (`web/src/map/`)

All map markers display **up to 2 uppercase initials** by default (e.g. `QF` for *Quiet Fox*, `R` for *Rex*) to avoid overlapping text clutter, and reveal an anchored floating callout with the player's **full name and role/status** when tapped or clicked (dismissed by tapping again, clicking the map, or pressing `Escape`).

| Pin / Marker Model | Screen(s) | Condition | Silhouette & Styling |
| --- | --- | --- | --- |
| **1. `AlliedHunterPin`** (`hunter-on-hunter`) | Hunter & Spectator | Active / DC Hunters | Circular `--hunter` (`#FF5F45`) seeker medallion with 4 N/E/S/W crosshair ticks (`isSelf` adds outer breathing halo + white ring). |
| **2. `HotTargetRunnerPin`** (`runner-on-hunter`) | Hunter & Spectator | Runners **only while `COMPROMISED` (hot trail)** | Emerald `--runner` (`#34E0A1`) core locked inside 4 crimson target-reticle corner brackets + pulsing hot halo. Never shown while a Runner is hiding (`HIDDEN`, `SAMPLING`, `IN_CIRCLE`, or `COLD`). |
| **3. `FriendlyRunnerPin`** (`runner-on-runner`) | Runner (& Spectator when non-hot) | Active / DC Runners | Tactical teardrop shield pin in `--runner` (`#34E0A1`) (`isSelf` adds outer breathing halo + white stroke). |
| **4. `RadarHunterPin`** (`hunter-on-runner`) | Runner | Periodic `15s` `hunter_pulse` pings | `45°` rotated `--hunter` warning diamond with expanding radar ring and `{ageSec}s` pulse-age tag. |
| **`ColdRunnerPin`** (`cold-runner`) | Hunter & Spectator | `COLD` (`40s` static last-known position) | Radial frost countdown ring (`#8CCBFF`) with initials + corner `❄️` badge. |
| **`DownedPin`** (`downed-caught` / `downed-disqualified`) | Hunter, Runner & Spectator | Caught (`✕`) or Red-Zone Disqualified (`🚫`) | Muted slate badge (`✕` Caught) or hazard-bordered badge (`🚫` Disqualified) with initials at `(caught_lat, caught_lon)` or disqualification `(lat, lon)`. |

- **Default Player-Centered Deadzone Camera (`web/src/map/camera.ts`):** Starts centered on the current player at `DEFAULT_MAP_ZOOM` (`17`) inside a `40px`-radius screen-center GPS deadzone circle (`FOLLOW_DEADZONE_RADIUS_PX`). GPS jitter inside the circle leaves the camera still; leaving the circle shifts the camera just enough to keep the player inside it. Any user pan or zoom disables auto-follow and reveals the **Recenter on me** button to return to default zoom and centering. Set `VITE_SHOW_CENTER_CIRCLE_BORDER=true` in `.env` to mount the thin visual border around the deadzone circle (completely unmounted from the DOM when `false` or unset).

---

## Part 3 — Complete Notification, Alert & HUD Reference

### 3.1 Server `game_event` Alerts (`#event-banner`)

Runner visibility transitions use **two dedicated dispatch functions** in `src/hub.ts`:
- `sendHunterAlert(...)` — sends `severity: "crucial"` (`[HUNTER ALERT] ...`, amber border highlight, `6.5s` display) to Hunters, Spectators, and Observers because it is actionable tactical intel.
- `sendRunnerAlert(...)` — sends `severity: "crucial"` to the affected Runner and `severity: "update"` (`ℹ️ Update: ...`, subtle border, `4.5s` display) to teammate Runners and Detained players.

| `event_type` | `severity` | Recipients | Trigger | Purpose |
| --- | --- | --- | --- | --- |
| **`hiding_started`** | default (`crucial`) | All players | Host starts match (`HIDING` begins) | Announces match start and how many seconds Runners have to hide. |
| **`seeking_started`** | default (`crucial`) | All players | `HIDING` timer expires (`SEEKING` begins) | Announces that hiding is over, `5s` search-circle lock has started, and Hunters are actively hunting. |
| **`search_circle_ready`** | `crucial` (Hunters & target Runner) / `update` (teammate Runners) | Hunters (`[HUNTER ALERT]`), target Runner (`Your 20m hiding circle is active…`), other Runners (`Update: … reinstated`) | `5s` `SAMPLING` finishes → `IN_CIRCLE` | Alerts Hunters that a new `20m` search area is on the map; tells the Runner their hiding circle is active so they stay inside; updates teammates. |
| **`location_compromised`** | `crucial` | Compromised Runner only | Runner leaves their `20m` circle → `COMPROMISED` | Urgent self-warning that Hunters now have their live GPS feed and for how many seconds. |
| **`runner_compromised`** | `crucial` (Hunters) / `update` (teammate Runners) | Hunters (`[HUNTER ALERT]`), Spectators, other Runners (`Update: …`) | Runner leaves their `20m` circle → `COMPROMISED` | Crucial tactical alert for Hunters to pursue the live feed; informational update for other Runners. |
| **`trail_cold`** | `crucial` (Hunters & target Runner) / `update` (teammate Runners) | Hunters (`[HUNTER ALERT]`), target Runner, other Runners (`Update: …`) | `COMPROMISED` timer expires → `COLD` | Tells Hunters the live feed stopped and a static Last Location Pin is up for `40s`; tells the Runner they are off live tracking and when their next circle locks; updates teammates. |
| **`circle_resampling`** | `crucial` (Hunters & target Runner) / `update` (teammate Runners) | Hunters (`[HUNTER ALERT]`), target Runner, other Runners (`Update: …`) | `40s` `COLD` cooldown ends → `SAMPLING` | Alerts Hunters that the cooldown is over and a new `20m` search circle is locking (`5s`); warns the Runner to settle in place while their new circle locks; updates teammates. |
| **`player_caught`** | default (`crucial`) | All players | Valid 4-digit PIN catch (`POST /api/sessions/:id/catch`) | Broadcasts who caught whom, whether they are Detained for 1 min (Elimination) or Infected & Detained before joining Hunters (Infection). |
| **`spectator_unlocked`** | default (`crucial`) | Promoted Runner only (Elimination) | `60s` `detained` timer expires → `spectator` | Notifies the eliminated player that their detained period ended and full live Spectator map view is now unlocked. |
| **`hunter_unlocked`** | default (`crucial`) | All players (Infection) | `infection_detained_sec` expires → `active` Hunter | Announces to everyone that the infected player has been released from detention and is now an active Hunter. |
| **`player_disqualified`** | default (`crucial`) | All players | Player stays in `RED_ZONE` past `30s` | Announces which player (and role) was disqualified for staying outside the boundary. |
| **`dc_headcount_expired`** | default (`crucial`) | All players | Disconnected player reaches `60s` total GPS silence | Notifies the session that a DC'd player has been dropped from active headcount. |
| **`player_reinstated`** | default (`crucial`) | All players | Dropped DC player sends a new GPS fix | Notifies the session that the player reconnected and rejoined active headcount. |

---

### 3.2 Persistent In-Game Warning & Status Banners (`#zone-warning-banner`)

| Banner Style | Condition | Display Text | Purpose |
| --- | --- | --- | --- |
| **Yellow Zone** (`.zone-warning-yellow` + pulsing border) | Active player in `YELLOW_ZONE` | `⚠️ YELLOW ZONE — You are outside the play zone! Move back inside before entering the Red Zone.` | Constant visual warning that the player drifted past the play boundary into the `25m` GPS error buffer. |
| **Red Zone** (`.zone-warning-red` + pulsing red border) | Active player in `RED_ZONE` | `🚨 RED ZONE — Return inside the boundary immediately or be disqualified in <N>s!` | Live second-by-second countdown before automatic server disqualification. |
| **Detained — Elimination** (`.zone-warning-yellow`) | `status === "detained"` & `catch_mode === "elimination"` | `🔒 DETAINED — All map pins hidden. Spectating unlocks in <N>s.` | Explains why all map pins are stripped (anti-ghosting) and counts down to Spectator unlock. |
| **Detained — Infection** (`.zone-warning-yellow`) | `status === "detained"` & `catch_mode === "infection"` | `🔒 INFECTED (DETAINED) — All map pins hidden. Hunter view unlocks in <N>s.` | Explains why all map pins are stripped and counts down to active Hunter release. |

---

### 3.3 Live HUD Status & Timer Badges (`#view-game`)

| Element | Visible To | Values | Purpose |
| --- | --- | --- | --- |
| `#game-ws-badge` | Everyone | `Connecting…`, `Live WS`, `Reconnecting…` | WebSocket connection health indicator. |
| `#game-phase-badge` | Everyone | `HIDING MM:SS`, `SEEKING`, `DETAINED <N>s`, `SPECTATOR` | Current match phase or viewer's personal post-catch state. |
| `#game-vis-badge` | Active Runners during `SEEKING` | `LOCKING <N>s`, `IN CIRCLE (20m)`, `COMPROMISED <N>s`, `COLD <N>s` | Live readout of all of the Runner's own Hide & Seek visibility timers. |
| `#game-pin-badge` | Active Runners | `PIN: 4829` | Private 4-digit Catch PIN to give a Hunter when tagged. |
| `#game-gps-badge` | Active players | `GPS: 2s`, `GPS: 1s`, `GPS: Retry` | Shows current GPS polling cadence (`1s` during `SAMPLING`, `2s` normal) or retry status. |
| `#game-timer-badge` | Everyone | `MM:SS` | Remaining match duration until `00:00` (Runners win). |
| `#game-player-count` | Everyone | `H:<hunters> R:<runners>` | Live active role headcount (updated on every `headcount_update`). |

---

### 3.4 Lifecycle Toasts, Modals & Pre-Lobby Notices

| UI Surface | Trigger | Purpose |
| --- | --- | --- |
| **`#gps-check-status`** | During `GPS_CHECK` gate | Reports geolocation permission requests, retry attempts, and confirmation (`GPS verified! Creating/Joining session…`) before entering `WAITING_LOBBY`. |
| **`#error-toast`** *(5s auto-dismiss)* | API errors (`400`/`401`/`403`/`409`), GPS errors, `player_disqualified` (self), `match_ended`, `session_ended`, or `onDisconnected` | Surfaces actionable errors (e.g., invalid Catch PIN, GPS permission denied) and final match/session end reasons when returning to Pre-Lobby. |
| **Map Pin & Marker Callouts** | Tap / click any pin (`PlayerMarkers`, `HunterPulse`, `ColdPins`, `CaughtMarkers`, `SearchCircles`) | Pins display up to 2 initials by default (plus `(DC)` dashed/Wi-Fi-slash indicator when disconnected) and reveal a floating callout with the full player name and status (`You`, `Hunter`, `Runner`, `Hot trail`, `Cold trail`, `Search zone`, `Caught`, `Disqualified`) when clicked. |
