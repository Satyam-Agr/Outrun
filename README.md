# Runs — Real-Time GPS Game Backend & Web Client

A push-based GPS tracking backend and live web game built on **Cloudflare Workers with Static Assets**, **Cloudflare D1 (SQLite)**, and **Durable Objects (WebSocket Hibernation API + Alarms)**.

## Documentation Index

- [Game States & Notifications Reference](docs/game-states-and-notifications.md) — complete guide to all pre-game, lobby, active-game (Common / Elimination / Infection) states, visibility matrix, and every notification/banner/HUD badge
- [Architecture & Game State Machine](docs/architecture.md) — system design, state lifecycle, GPS rules, and `/tracker/*` APK cutover guide
- [HTTP & WebSocket API Reference](docs/api.md) — endpoints, payloads, status codes, and WebSocket events
- [Database Schema & Local D1 Guide](docs/database.md) — D1 tables, ER diagram, migrations, and local query commands

---

## Project Structure

```text
runs game/
├── migrations/                  # Cloudflare D1 SQL migrations
│   ├── 0001_init.sql            # Initial legacy device_sessions schema
│   └── 0002_game_sessions.sql   # Players, game sessions, membership & location history
├── src/                         # Cloudflare Worker (TypeScript, strict)
│   ├── index.ts                 # HTTP & WebSocket router + Static Assets fallback
│   ├── game-service.ts          # Player, session lifecycle, GPS & dashboard handlers
│   ├── hub.ts                   # LocationHub Durable Object (per-session + dashboard WS + DC alarms)
│   ├── db.ts                    # D1 SQLite queries
│   ├── auth.ts                  # Player token generation, SHA-256 hashing & header extraction
│   ├── validation.ts            # Payload & session code validation
│   ├── types.ts                 # Shared TypeScript interfaces & WS message types
│   └── tracker/
│       └── router.ts            # Isolated temporary `/tracker/api/*` namespace (removable for APK)
├── public/                      # Static Assets served by the Worker
│   ├── index.html               # Runs Game UI (`/`)
│   ├── styles.css
│   ├── js/                      # Game UI modules (api.js, map.js, main.js)
│   ├── dashboard/               # Standalone dev/test global live map (`/dashboard/`)
│   └── tracker/                 # Temporary browser GPS sender (`/tracker/*`, removable for APK)
├── scripts/
│   └── simulate-devices.mjs     # 3-player game session simulator (including auto-DC demo)
├── test/                        # Vitest suite (Workers runtime + D1 + DO WS/Alarms)
├── docs/                        # Structured project documentation
├── AGENTS.md                    # Project memory & engineering rules
└── wrangler.jsonc               # Worker, D1, Durable Object & Static Assets config
```

---

## Local Development Quickstart

No external SQLite installation or Docker container is required — Wrangler emulates D1 locally using SQLite inside `.wrangler/state/v3/d1/`.

### 1. Install Dependencies & Apply Local D1 Migrations
```powershell
npm install
npm run db:migrate:local
```

### 2. Start the Local Server
```powershell
npm run dev
```
- **Game UI:** `http://127.0.0.1:8787/`
- **Global Dev Dashboard:** `http://127.0.0.1:8787/dashboard/`

*(Use `npm run dev:verbose` if you want per-request `[wrangler:info]` access logs in the terminal.)*

### 3. Simulate a 3-Player Game Session
In a second terminal:
```powershell
npm run simulate
```
Creates a 3-player match (`Alice`, `Bob`, `Charlie`), streams GPS every 2 seconds, and stops `Charlie` after 5 ticks to demonstrate automatic disconnect (DC) removal on `/dashboard/`.

### 4. Test on a Real Phone via Cloudflare Tunnel
Mobile browsers require HTTPS for Geolocation and Wake Lock. Expose your local Worker over HTTPS with a free quick tunnel:
```powershell
cloudflared tunnel --url http://127.0.0.1:8787
```
Open the printed `https://<random>.trycloudflare.com/` URL on your phone.

---

## Environment Variables

Frontend Vite variables are read from the repository root `.env` (see [`.env.example`](.env.example)):

| Variable | Default | Description |
| --- | --- | --- |
| `VITE_SHOW_CENTER_CIRCLE_BORDER` | `false` | Toggles the thin border component around the screen-center GPS deadzone circle on the in-game map (`true` / `1` / `yes` / `on` to mount it; any other value or unset completely omits the component from the DOM rather than hiding it via CSS). |

---

## Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Run local Worker + Static Assets (`--log-level warn`) |
| `npm run dev:verbose` | Run local Worker with full request access logs |
| `npm run db:migrate:local` | Apply pending D1 migrations to local SQLite |
| `npm run typecheck` | Run strict TypeScript check (`tsc --noEmit`) |
| `npm test` | Run Vitest suite inside Cloudflare Workers runtime |
| `npm run simulate` | Simulate a 3-player live match with DC expiry |
