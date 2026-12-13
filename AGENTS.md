# Runs — Project Memory & Engineering Rules

## Architecture & Stack
- **Runtime:** Cloudflare Workers with Static Assets (`wrangler.jsonc`, serving `./dist`), TypeScript (`strict: true`).
- **Frontend:** React 19 + TypeScript + Vite 6 + Tailwind CSS v4 + Zustand + MapLibre GL (`react-map-gl/maplibre` + OpenFreeMap custom Nightfall style `web/src/map/runs-dark.json`) in `web/`. Static files in `public/` (`/dashboard/`, `/tracker/`) are copied into `dist/` by Vite.
- **Storage:** Cloudflare D1 (`migrations/0001_init.sql`, `migrations/0002_game_sessions.sql`, `migrations/0003_zone_boundaries.sql`, `migrations/0004_hide_and_seek.sql`, `migrations/0005_detained_spectator.sql`, `migrations/0006_infection_detained.sql`) with `players`, `game_sessions`, `session_players`, and `player_location_history`.
  - Local dev uses Wrangler's built-in SQLite in `.wrangler/state/v3/d1/` (no external SQLite install or Docker required).
- **Real-Time Hub:** `LocationHub` Durable Object (`src/hub.ts`) using WebSocket Hibernation API and Durable Object Alarms:
  - Per-session rooms (`session:<session_id>`) serve `/ws/sessions/:sessionId` (session-isolated roster, state transitions, live map updates, and `IN_GAME` DC expiry).
  - Global dev dashboard (`dashboard`) serves `/ws/dashboard` (all active sessions, states, and live pins across sessions).
- **Archived Reference:** `legacy-frontend/` is a gitignored archive of the old UI. Do not include it in builds, tests, or imports.

## Game States, Identity & GPS Rules
- **No Global `API_TOKEN` Needed for Players:** Players register a callsign via `POST /api/players` and receive a `player_id` (`p_<8-hex>`) + private `player_token` (stored only as a SHA-256 `token_hash` in D1).
- **Composite Identity `(session_id, player_id)`:** Replaces random per-device IDs. GPS endpoints derive `(session_id, player_id)` exclusively from `player_token` and active session membership — never trust a client-supplied `device_id` or `player_id`.
- **Pre-Lobby Test GPS Gate:** Before creating or joining a lobby (`WAITING_LOBBY`), the client must acquire and send at least 1 valid test GPS fix (`POST /tracker/api/gps/test` for web, `POST /api/gps/test` for future APK). Both frontend and backend enforce `gps_verified === true` before entering `WAITING_LOBBY`.
- **Waiting Lobby (`WAITING_LOBBY`):** Zero GPS polling occurs in the waiting lobby; players are not auto-DC'd while waiting. Host configures match duration (`3–120` min, default `15` min), Hide & Seek hide time (`15–600` s, default `120` s), catch mode (`elimination` / `infection`), Infection detained duration (`15–600` s, default `60` s, `infection_detained_sec`), and the circular Play Zone boundary (`100–2000` m radius, default `300` m, centered initially on host's GPS test fix) via a fixed-size interactive map (`POST /api/sessions/:id/config`, plus live ~62-byte WS `zone_preview`); non-hosts see a live read-only view. Host can start with 1+ players (Hunter/Runner role toggles available).
- **In-Game (`IN_GAME`) — Hide & Seek:** Role-filtered server-enforced visibility (`LocationHub` DO): Runners see other Runners live and receive Hunters via `15s` `hunter_pulse`; Hunters see other Hunters live and see Runners via `20m` Search Circles (generated after `HIDING` ends and `40s` after `COLD` by averaging `1s` GPS polling over `5s` + random offset within `15m`). Leaving the `20m` circle compromises the Runner for `clamp(30 + floor(d0 / 10), 30, 120)` seconds (live feed to Hunters), then `COLD` (`40s` with static Last Location Pin). Catching uses a private 4-digit PIN (`POST /api/sessions/:id/catch`), broadcasts the catch event to everyone, and places a Dead/Caught (`✕`) marker at `(caught_lat, caught_lon)` on the board. In **Elimination**, the caught player enters official state **`detained`** for `60s` (`DETAINED_DURATION_MS`) with all map pins stripped (server-enforced anti-ghosting), then auto-transitions via DO alarm to official state **`spectator`** (full live map view). In **Infection**, the caught player flips to `role = 'hunter'` in official state **`detained`** for the host-configured `infection_detained_sec` (all map pins stripped, cannot catch or stream GPS), then auto-transitions via DO alarm to **`active`** Hunter (incrementing Hunter headcount and unlocking the exact same unified Hunter view as all other Hunters). Continuous GPS polling defaults to `2000` ms (`1000` ms during 5s sampling) via `gpsSender.setIntervalMs(ms)`. Yellow Zone (`+25` m) shows amber warning UI; Red Zone starts a `30` s server-authoritative disqualification timer (`RED_ZONE_TIMEOUT_MS`), eliminating BOTH Hunters and Runners in both game modes (`status = 'disqualified'`, `player_disqualified`). Idle players are marked `disconnected` after `DEVICE_TIMEOUT_MS` (`30s`, pin stays grayed out and STILL counts in headcount for `DC_HEADCOUNT_GRACE_MS` = `30s`, i.e., `60s` total silence before dropping from headcount; resuming GPS reinstates them and increments headcount). Win conditions trigger on every Hunter/Runner headcount change (Catch, Leave, Disqualified, 60s DC expiry) and when the match timer hits `00:00` (Runners win).

## Temporary `/tracker/*` & Dev `/dashboard/` Isolation Rules
- **Temporary Browser-to-APK Boundary (`/tracker/*`):**
  - **Frontend:** `public/tracker/` (includes `public/tracker/js/gps-sender.js`) and `web/src/gps/webTrackerSource.ts` (runtime bridge used by the React web client).
  - **Backend HTTP API:** `src/tracker/router.ts` (`/tracker/api/gps/test`, `/tracker/api/location`, `/tracker/api/disconnect`, delegating to `src/game-service.ts`, mounted via a single `pathname.startsWith("/tracker/api/")` block in `src/index.ts`).
  - **Tests:** `test/tracker.test.ts`.
  - **Hard Rule:** Never import `src/tracker/` inside core backend modules. Deleting `public/tracker/`, `web/src/gps/webTrackerSource.ts`, `src/tracker/`, `test/tracker.test.ts`, and the single mount in `src/index.ts` cleanly removes all temporary web GPS sender code when switching to the native APK.
- **Standalone Dev/Test Global Dashboard (`/dashboard/`):**
  - Lives in `public/dashboard/` (served at `/dashboard/`, connected to `/ws/dashboard` & `GET /api/dashboard`). Unauthenticated during dev/test, excluded from the future APK, and independently removable.

## Commands & Workflow
- `npm run dev` — starts local Worker serving `dist/` (`--log-level warn`; use `npm run dev:verbose` for request logs)
- `npm run web:dev` — starts Vite dev server on `:5173` with HMR and API/WS proxy to `:8787` (use `HTTPS=1 npm run web:dev -- --host` for LAN phone GPS testing)
- `npm run build` — builds React app + copies `public/` into `dist/`
- `npm run db:migrate:local` — applies D1 migrations to local SQLite
- `npm run typecheck` — runs Worker `tsc --noEmit`
- `npm run web:typecheck` — runs React `tsc -p web/tsconfig.json --noEmit`
- `npm test` — runs Worker Vitest suite (Workers runtime + D1 + DO WebSocket/Alarm tests)
- `npm run test:web` — runs frontend unit tests (state derivation, WS reducer, sanitizer, geo)
- `npm run simulate` — simulates a 3-player game session (including DC expiry)
- Never run `git commit`, `git push`, or any deployment command without explicit user permission.
