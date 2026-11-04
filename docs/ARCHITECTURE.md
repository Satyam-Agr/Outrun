# 🏛️ RUNS System Architecture & Engineering Principles

A high-performance, real-time multiplayer GPS tag and stealth survival system for mobile devices. Built using **Python FastAPI** (server-authoritative backend) and **React 18 TypeScript** (tactical mobile HUD).

---

## 1. High-Level System Overview

```
+-------------------------------------------------------------+
|                  MOBILE CLIENTS (React / PWA)               |
|  - Geolocation Provider (25s silent / 4s burst cycle)       |
|  - Tactical SVG Radar & Range Rings                         |
|  - Haptics, Audio Synthesizer, Wake Lock                    |
+------------------------------+------------------------------+
                               |
              HTTP / REST API  |  WebSocket (Duplex)
              [JSON Payloads]  |  [Real-Time Events]
                               |
+------------------------------v------------------------------+
|                 FASTAPI SERVER (Python 3.14+)               |
|  - app/api/v1/endpoints/auth.py   (Instant Sign-in / HMAC)  |
|  - app/api/v1/endpoints/rooms.py  (Lobbies / Match Admin)   |
|  - app/api/v1/websockets/gateway  (Burst Pings & Tags)      |
+------------------------------+------------------------------+
                               |
+------------------------------v------------------------------+
|            SERVER-AUTHORITATIVE IN-MEMORY ENGINE            |
|  - Spatial Engine: Haversine distance, kinetic sprint filter |
|  - Tag Engine: 10m physical catch verification & challenges  |
|  - Room Manager: Authoritative 1s tick, geofence shrinking  |
|  - Memory Store: __slots__ models, bounded 5-item deques,    |
|    and 60s periodic TTL garbage collection                   |
+-------------------------------------------------------------+
```

---

## 2. Low-Footprint In-Memory Architecture

### The Problem
Traditional in-memory game servers suffer from rapid RAM bloat caused by:
1. Leaked sessions from disconnected or abandoned players.
2. Unbounded location history arrays appending coordinates every few seconds.
3. Python `__dict__` overhead on every object (allocating 150-300 bytes of hash table per instance).
4. Zombie match rooms that never terminate.

### The Solution in RUNS

1. **Slotted Dataclasses (`__slots__ = True`)**:
   By using `__slots__` across all in-memory domain models (`GeoPoint`, `PlayerState`, `TagChallenge`), Python eliminates the per-instance `__dict__`. Memory per player/point is reduced by ~70%, and attribute lookup speeds increase by ~20%.

2. **Bounded History Deques (`collections.deque(maxlen=5)`)**:
   Instead of appending location breadcrumbs into unbounded lists, each player holds a fixed-length circular deque of size 5:
   ```python
   positions: deque = field(default_factory=lambda: deque(maxlen=5))
   ```
   When the 6th position fix arrives, the oldest is discarded instantly in `O(1)`. Memory usage per player remains constant regardless of match duration.

3. **Background TTL Garbage Collection**:
   A lightweight async background worker wakes every 60 seconds to prune:
   - Sessions older than 24 hours without activity.
   - Rooms with 0 active players after 5 minutes.
   - Finished games (`GAME_OVER`) after 10 minutes.

4. **Live Memory Telemetry**:
   Exposed via `GET /api/v1/health` and the client's **Memory Modal**:
   - Process RSS (MB)
   - Process VMS (MB)
   - Active rooms count
   - Active player count
   - Tracked breadcrumbs count

---

## 3. Geospatial & Kinetic Rules

1. **Haversine Distance**:
   Calculates exact spherical great-circle distance between two GPS fixes:
   $$\Delta\sigma = 2 \arcsin\left(\sqrt{\sin^2\left(\frac{\Delta\phi}{2}\right) + \cos\phi_1\cos\phi_2\sin^2\left(\frac{\Delta\lambda}{2}\right)}\right)$$
   $$d = R \cdot \Delta\sigma \quad (R \approx 6,371,000\text{ m})$$

2. **Kinetic Sprint Filter**:
   GPS receivers frequently produce multipath jumps due to tall buildings. If a player appears to travel faster than Usain Bolt's maximum sprint speed ($13.5\text{ m/s} \approx 48.6\text{ km/h}$), the packet is rejected as anomalous.

3. **Inverse-Variance Weighted Centroid**:
   During the 4-second burst phase, multiple fixes are sampled. Each fix is weighted by:
   $$w_i = \frac{1}{\max(1, \text{accuracy}_i^2)}$$
   $$\text{Centroid} = \left(\frac{\sum w_i \cdot \text{lat}_i}{\sum w_i}, \frac{\sum w_i \cdot \text{lng}_i}{\sum w_i}\right)$$
   Fixes with accuracy $> 25\text{m}$ are automatically discarded.

4. **Physical Tag Threshold**:
   Hunters can only execute a tag when the server calculates physical distance $\le 10\text{m}$.
