# 🏃 RUNS Frontend // Tactical Mobile Client

Cyberpunk-inspired, mobile-first Tactical HUD client for **RUNS: Urban GPS Manhunt ("Cat & Mouse")**, built with **React 18**, **TypeScript**, and **Vite**.

Designed specifically for cross-platform portability across mobile browsers (iOS Safari, Android Chrome) and direct compilation to native iOS and Android apps via **Capacitor** or **React Native**.

---

## ⚡ Key Highlights

1. **Strict Decoupled Architecture**:
   - Backend and frontend reside in separate folders.
   - All communication is strictly over REST API (`http://localhost:8000/api/v1`) and WebSockets (`ws://localhost:8000/api/v1/ws`).
   - Hardware services (`geolocation.ts`, `haptics.ts`, `wakeLock.ts`, `audio.ts`) are completely abstracted, ready for native mobile bridges.

2. **Instant Name-Only Sign-In**:
   - No passwords, emails, or user accounts.
   - Quick callsign entry with localStorage session persistence and automatic verification.

3. **Tactical Radar & Battery-Saving Engine**:
   - **Burst-and-Silent GPS**: Alternates between 25-second silent stealth phase (0% battery drain) and 4-second active burst phase.
   - **Inverse-Variance Centroid**: Eliminates urban multipath GPS jitter by weighting fixes by $1 / \text{accuracy}^2$.
   - **Tactical Canvas Radar**: Real-time rotating radar beam, range rings, center geofence boundary, and opponent blips.
   - **Proximity Tagging**: 10-meter physical tag unlock button for Hunters; early threat alert (<55m) for Runners.

---

## 🏗️ Directory Structure

```
frontend/
├── src/
│   ├── components/
│   │   ├── auth/
│   │   │   └── InstantSignIn.tsx    # Callsign entry modal
│   │   ├── common/
│   │   │   ├── Header.tsx           # Cyberpunk HUD top bar
│   │   │   └── MemoryModal.tsx      # Real-time backend RAM telemetry modal
│   │   ├── game/
│   │   │   ├── BurstHUD.tsx         # GPS silent vs burst cycle indicator
│   │   │   ├── GameOverModal.tsx    # Victory / Defeat screen
│   │   │   ├── ProximityHUD.tsx     # Distance meter & 10m tag catch button
│   │   │   ├── TacticalRadar.tsx    # Concentric SVG radar display
│   │   │   └── TagChallengeModal.tsx# 10s urgent catch challenge alert
│   │   └── lobby/
│   │       └── RoomLobby.tsx        # Room creation, code sharing & team picker
│   ├── hooks/
│   │   ├── useAuth.ts               # Session token storage & validation
│   │   ├── useGameRoom.ts           # Room state, WebSocket events & match loop
│   │   └── useGpsBurst.ts           # 25s silent / 4s burst cycle hook
│   ├── services/
│   │   ├── api.ts                   # REST API client (fetch)
│   │   ├── ws.ts                    # Resilient WebSocket client
│   │   ├── geolocation.ts           # GPS provider & weighted centroid math
│   │   ├── haptics.ts               # Mobile vibration feedback
│   │   ├── wakeLock.ts              # Screen wake lock prevents dimming
│   │   └── audio.ts                 # Synthesized Web Audio sound effects
│   ├── types/
│   │   ├── auth.ts
│   │   ├── game.ts
│   │   └── protocol.ts
│   ├── App.tsx                      # App orchestrator
│   ├── main.tsx                     # React entrypoint
│   └── index.css                    # Mobile-first 100dvh & safe-area insets
├── tests/                           # Vitest automated tests
│   ├── api.test.ts
│   └── geolocation.test.ts
├── vite.config.ts
├── tsconfig.json
├── package.json
└── README.md
```

---

## 🚀 Development Setup

### 1. Install Dependencies

```bash
cd frontend
npm install
```

### 2. Run Tests

```bash
npm run test
```

### 3. Start Development Server

```bash
npm run dev
```

Visit: 👉 **`http://localhost:3000`**

To test on your mobile device (iOS/Android):
1. Connect your phone to the same Wi-Fi network as your computer.
2. Visit `http://<your-computer-ip>:3000`.

---

## 📱 Mobile App Deployment (iOS & Android)

For detailed step-by-step instructions on packaging this React frontend into native iOS (Xcode) and Android (Android Studio) applications, refer to:
👉 **[MOBILE_ROADMAP.md](../docs/MOBILE_ROADMAP.md)**
