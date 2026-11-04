# 🏃 RUNS // Urban GPS Manhunt ("Cat & Mouse")

A real-time, city-wide multiplayer tag and stealth survival game built for mobile devices. Features an energy-efficient **Burst-and-Silent GPS Architecture** paired with a server-authoritative **Python FastAPI** in-memory backend and a modern **React 18** tactical mobile client.

---

## 🏗️ Architecture & Industry Standard Layout

The repository maintains strict separation of concerns across distinct, decoupled top-level folders. **The frontend and backend communicate exclusively via REST APIs and WebSockets.**

```
runs game/
├── backend/                      # Python 3.14+ FastAPI Server
│   ├── app/
│   │   ├── main.py               # Application factory, lifespan & CORS
│   │   ├── core/                 # Pydantic Settings & HMAC instant session tokens
│   │   ├── models/               # Schemas & slotted low-memory domain models
│   │   ├── services/             # In-memory store, spatial engine, room manager, tag engine
│   │   └── api/v1/               # REST endpoints (/auth, /rooms, /health) & WebSocket (/ws)
│   ├── tests/                    # Pytest test suite (19 passing automated tests)
│   ├── requirements.txt
│   ├── pyproject.toml
│   └── README.md
│
├── frontend/                     # React 18 + TypeScript + Vite Client (Mobile-First)
│   ├── src/
│   │   ├── components/           # Tactical Radar, BurstHUD, ProximityHUD, RoomLobby, InstantSignIn
│   │   ├── hooks/                # useAuth, useGameRoom, useGpsBurst, useAudioHaptics
│   │   ├── services/             # Decoupled platform abstractions (GPS, Haptics, WakeLock, Audio, API, WS)
│   │   ├── types/                # Strongly-typed models and protocol events
│   │   ├── App.tsx               # Primary orchestrator
│   │   └── index.css             # 100dvh mobile viewports & safe-area insets
│   ├── tests/                    # Vitest automated test suite (7 passing tests)
│   ├── vite.config.ts
│   ├── package.json
│   └── README.md
│
├── docs/                         # Comprehensive Engineering Documentation
│   ├── ARCHITECTURE.md           # System design & in-memory footprint analysis
│   ├── API_SPECIFICATION.md      # REST and WebSocket protocols
│   └── MOBILE_ROADMAP.md         # iOS & Android native deployment blueprint (Capacitor / React Native)
│
└── README.md                     # Root project documentation
```

---

## ⚡ Quick Start & Development

### 1. Run Automated Tests
Execute both backend and frontend test suites with a single command:
```bash
npm test
```
- **Backend**: 19 automated unit & integration tests covering instant sign-in, room lifecycle, spatial validation, memory pruning, and WebSockets.
- **Frontend**: 7 automated unit tests covering API services and inverse-variance weighted centroid math.

### 2. Start Full Stack (Backend + Frontend)
```bash
npm run dev:all
```
This concurrently starts:
- **FastAPI Server**: `http://localhost:8000` (OpenAPI Swagger docs at `http://localhost:8000/docs`, WebSocket at `ws://localhost:8000/api/v1/ws`)
- **React Mobile Client**: `http://localhost:3000`

Or start them individually:
```bash
# Start backend only
npm run dev:backend

# Start frontend only
npm run dev:frontend
```

---

## 📱 Playing On Mobile Devices (iOS & Android)

1. Connect your phone and development computer to the same Wi-Fi network.
2. Find your computer's local IP address (`ipconfig` on Windows or `ifconfig` on macOS/Linux, e.g. `192.168.1.15`).
3. Open mobile Safari (iOS) or Chrome (Android) and browse to `http://<your-ip>:3000`.
4. Tap **"Share" -> "Add to Home Screen"** for standalone full-screen mobile app mode.
5. Tap **"Allow Location"** when prompted for precision GPS tracking.

---

## 🛰️ Key System Mechanics

1. **Zero Database Instant Sign-In**:
   - Players enter only their callsign or display name.
   - Generates an HMAC-SHA256 cryptographically verifiable session token without any database or email required.
2. **Ultra-Low Memory Footprint**:
   - In-memory domain models use Python `__slots__ = True` to eliminate per-object `__dict__` overhead (saving up to ~70% RAM).
   - Position history uses fixed-size circular deques (`collections.deque(maxlen=5)`), preventing unbounded memory growth.
   - Automated background garbage collection wakes every 60 seconds to prune inactive sessions (>24h), empty rooms (>5 mins), and completed matches.
   - Real-time memory telemetry is visible in the in-app **Memory Telemetry Dialog** via `GET /api/v1/health`.
3. **Burst-and-Silent GPS Architecture**:
   - 25 seconds in Silent Stealth Phase (0% battery drain, GPS radio asleep).
   - 4 seconds in Active Burst Phase (high-frequency sample buffer, inverse-variance weighted centroid calculation).
4. **Server-Authoritative Kinetic Verification**:
   - Discards multipath jumps exceeding $13.5\text{ m/s}$ (~$48.6\text{ km/h}$).
   - Hunters can only execute a tag when physical distance is verified to be $\le 10\text{ meters}$.
   - Automatic 10-second tag challenge countdown sent to the runner's device.

---

## 📚 Technical Documentation

- 🏛️ **[System Architecture & Memory Analysis](docs/ARCHITECTURE.md)**
- 📋 **[REST & WebSocket API Specification](docs/API_SPECIFICATION.md)**
- 📱 **[iOS & Android Native App Roadmap](docs/MOBILE_ROADMAP.md)**
