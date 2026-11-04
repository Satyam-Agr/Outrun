# 🛰️ RUNS Backend // FastAPI Server

High-performance, server-authoritative backend for **RUNS: Urban GPS Manhunt ("Cat & Mouse")**, built with **Python 3.14+** and **FastAPI**.

Designed from the ground up with **zero database dependencies**, **instant name-only authentication**, and **ultra-low footprint in-memory state storage**.

---

## ⚡ Core Highlights

1. **Instant Sign-Ins (No DB)**:
   - Players enter only their callsign/name.
   - Generates a cryptographically signed HMAC-SHA256 session token (`p_<id>.<ts>.<sig>`).
   - Verifiable in `O(1)` without any database lookup.

2. **Memory-Optimized Game State**:
   - Class models use `__slots__ = True` (eliminating `__dict__` overhead, saving up to ~70% RAM per object).
   - Fixed-size circular deques (`collections.deque(maxlen=5)`) strictly cap position histories to 5 breadcrumbs per player.
   - Background garbage collection scheduler runs every 60 seconds to prune:
     - Inactive sessions older than 24 hours.
     - Abandoned empty rooms after 5 minutes of inactivity.
     - Finished matches after 10 minutes.
   - Real-time memory telemetry endpoint at `GET /api/v1/health` providing live RSS memory usage and tracked object metrics.

3. **Geospatial & Kinetic Authoritative Engine**:
   - **Haversine Distance**: Exact spherical metric calculations.
   - **Kinetic Sprint Filter**: Automatically identifies and rejects GPS multipath teleports or spoofing (speed limit: 13.5 m/s, ~48.6 km/h).
   - **Inverse-Variance Centroid**: Blends GPS burst samples with $1 / \text{accuracy}^2$ weighting.
   - **Geofence Enforcement**: Authoritative boundary calculations with out-of-bounds grace countdown.

4. **Real-time WebSocket Gateway**:
   - Multi-room spatial isolation at `ws://localhost:8000/api/v1/ws` (or root alias `/ws`).
   - Supports role picking, burst radar pulses, tag challenges, and game loop sync.

---

## 🏗️ Directory Structure

```
backend/
├── app/
│   ├── main.py                  # FastAPI application factory, lifespan & CORS
│   ├── core/
│   │   ├── config.py            # Pydantic Settings & environment variables
│   │   └── security.py          # Instant HMAC session tokens & verification
│   ├── models/
│   │   ├── session.py           # Instant sign-in Pydantic schemas
│   │   ├── game.py              # Slotted in-memory state models & response schemas
│   │   └── protocol.py          # WebSocket client & server event schemas
│   ├── services/
│   │   ├── memory_store.py      # Low-footprint in-memory store & TTL pruner
│   │   ├── spatial_engine.py    # Haversine, kinetic filter, weighted centroid
│   │   ├── room_manager.py      # Multi-room concurrency & game loop tick
│   │   └── tag_engine.py        # Proximity catching & 10s challenge verification
│   └── api/
│       └── v1/
│           ├── router.py        # Unified v1 router
│           ├── endpoints/
│           │   ├── auth.py      # POST /signin, GET /verify, POST /signout
│           │   ├── rooms.py     # POST /rooms, GET /rooms, GET /rooms/{code}
│           │   └── health.py    # GET /health, POST /health/prune
│           └── websockets/
│               └── gateway.py   # WebSocket duplex gateway
├── tests/                       # Pytest test suite (19 automated tests)
│   ├── conftest.py
│   ├── test_auth.py
│   ├── test_rooms.py
│   ├── test_spatial.py
│   ├── test_memory_store.py
│   └── test_websockets.py
├── pyproject.toml
├── requirements.txt
└── README.md
```

---

## 🚀 Getting Started

### 1. Environment Setup

```bash
cd backend
python -m venv .venv

# On Windows (PowerShell):
.venv\Scripts\Activate.ps1

# On Linux/macOS:
source .venv/bin/activate

pip install -r requirements.txt
```

### 2. Run Tests

```bash
pytest tests -v
```

### 3. Start Development Server

```bash
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

Interactive OpenAPI Swagger UI is available at:
👉 **`http://localhost:8000/docs`**

WebSocket endpoint:
👉 **`ws://localhost:8000/api/v1/ws`** (or `ws://localhost:8000/ws`)

---

## 📡 REST API Reference

| Method | Endpoint | Description |
|---|---|---|
| `POST` | `/api/v1/auth/signin` | Instant sign-in with display name |
| `GET` | `/api/v1/auth/verify` | Verify session token signature |
| `POST` | `/api/v1/auth/signout` | Evict session from memory |
| `POST` | `/api/v1/rooms` | Create a new match room |
| `GET` | `/api/v1/rooms` | List public room summaries |
| `GET` | `/api/v1/rooms/{code}` | Get live room details & players |
| `POST` | `/api/v1/rooms/{code}/start` | Start match loop |
| `GET` | `/api/v1/health` | Memory footprint and uptime metrics |
| `POST` | `/api/v1/health/prune` | Trigger manual TTL garbage collection |

---

## 🔌 WebSocket Protocol Reference

Clients connect to `ws://localhost:8000/api/v1/ws`.

### Client Events:
- `JOIN_ROOM`: `{ roomCode, callsign, role, playerId }`
- `SET_ROLE`: `{ role: "runner" | "hunter" }`
- `START_MATCH`: `{}`
- `BURST_PING`: `{ coords: { lat, lng, accuracy, speed } }`
- `TAG_ATTEMPT`: `{ targetRunnerId }`
- `TAG_CHALLENGE_RESPONSE`: `{ challengeId, accepted: true/false }`
- `LEAVE_ROOM`: `{}`

### Server Broadcasts:
- `JOINED_SUCCESS`: Room config & assigned player details.
- `ROSTER_UPDATE`: Current player roster in room.
- `MATCH_STARTED`: Shrinking zone and duration.
- `RADAR_PULSE`: High-accuracy location blip broadcasted to the room.
- `TAG_CHALLENGE`: 10-second tag confirmation challenge sent to runner.
- `PLAYER_TAGGED`: Runner converted to hunter upon confirmed tag.
- `OUT_OF_BOUNDS_WARNING`: Grace period countdown for player outside geofence.
