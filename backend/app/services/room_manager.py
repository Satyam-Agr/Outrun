import time
import secrets
import asyncio
from typing import Dict, Optional, Any, List
from app.core.config import settings
from app.models.game import (
    RoomPhase, PlayerRole, GeoPoint, PlayerState
)
from app.models.protocol import WSServerEventType
from app.services.spatial_engine import (
    calculate_haversine_meters, check_geofence, validate_kinetic_movement
)
from app.services.tag_engine import TagEngine
from app.services.memory_store import memory_store


def generate_room_code() -> str:
    """Generate a 4-letter alphanumeric room code prefixed with TAG-."""
    chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
    suffix = "".join(secrets.choice(chars) for _ in range(4))
    return f"TAG-{suffix}"


class GameRoom:
    """
    Server-authoritative game room handling multi-player state,
    geofence shrinking, GPS burst pulses, and tag verification.
    """
    def __init__(
        self,
        room_code: str,
        host_id: str,
        host_name: str,
        host_role: PlayerRole = PlayerRole.RUNNER,
        zone_center_lat: float = 40.7829,
        zone_center_lng: float = -73.9654,
        initial_radius_meters: float = 500.0,
        match_duration_seconds: int = 900
    ):
        self.room_code = room_code
        self.host_id = host_id
        self.phase = RoomPhase.LOBBY
        self.created_at = time.time()
        self.last_activity_at = time.time()
        
        # Geofence configuration
        self.zone_center_lat = zone_center_lat
        self.zone_center_lng = zone_center_lng
        self.zone_radius_meters = initial_radius_meters
        self.initial_radius_meters = initial_radius_meters
        self.min_zone_radius_meters = settings.MIN_ZONE_RADIUS_METERS
        
        # Match Timers
        self.match_duration_seconds = match_duration_seconds
        self.shrink_seconds_left = match_duration_seconds
        
        # Players mapping: player_id -> PlayerState
        self.players: Dict[str, PlayerState] = {}
        self.tag_engine = TagEngine(self)
        self._loop_task: Optional[asyncio.Task] = None

        # Add host immediately
        self.add_player(host_id, host_name, host_role)

    def add_player(self, player_id: str, name: str, role: PlayerRole = PlayerRole.RUNNER) -> PlayerState:
        """Add or update a player in the room."""
        self.last_activity_at = time.time()
        if player_id in self.players:
            player = self.players[player_id]
            player.name = name
            player.is_connected = True
            player.last_seen_at = time.time()
            return player

        player = PlayerState(
            player_id=player_id,
            name=name,
            role=role,
            is_exposed=False,
            out_of_bounds_grace_remaining=settings.OUT_OF_BOUNDS_GRACE_SECONDS
        )
        self.players[player_id] = player
        memory_store.bind_player_to_room(player_id, self.room_code)
        return player

    def remove_player(self, player_id: str) -> None:
        """Remove a player from the room."""
        self.last_activity_at = time.time()
        self.players.pop(player_id, None)
        memory_store.unbind_player_from_room(player_id)

        # If host left, elect new host if players remain
        if self.host_id == player_id and self.players:
            self.host_id = next(iter(self.players.keys()))

    def set_player_role(self, player_id: str, new_role: PlayerRole) -> bool:
        player = self.players.get(player_id)
        if not player:
            return False
        player.role = new_role
        self.last_activity_at = time.time()
        return True

    def start_match(self) -> None:
        """Transitions room from LOBBY to ACTIVE_HUNT and starts match loop."""
        self.phase = RoomPhase.ACTIVE_HUNT
        self.last_activity_at = time.time()
        self.shrink_seconds_left = self.match_duration_seconds
        self.start_game_loop()

    def start_game_loop(self) -> None:
        if self._loop_task and not self._loop_task.done():
            return
        self._loop_task = asyncio.create_task(self._tick_loop())

    def stop_game_loop(self) -> None:
        if self._loop_task and not self._loop_task.done():
            self._loop_task.cancel()

    async def _tick_loop(self) -> None:
        """Authoritative 1-second server tick for zone shrink & countdowns."""
        try:
            while self.phase == RoomPhase.ACTIVE_HUNT:
                await asyncio.sleep(1.0)
                await self.tick()
        except asyncio.CancelledError:
            pass

    async def tick(self) -> None:
        """Process one second of match time."""
        if self.phase != RoomPhase.ACTIVE_HUNT:
            return

        self.last_activity_at = time.time()
        self.shrink_seconds_left -= 1

        # 1. Gradual zone shrink
        if self.shrink_seconds_left > 0 and self.zone_radius_meters > self.min_zone_radius_meters:
            shrink_rate = (self.initial_radius_meters - self.min_zone_radius_meters) / max(1, self.match_duration_seconds)
            self.zone_radius_meters = max(self.min_zone_radius_meters, self.zone_radius_meters - shrink_rate)

        # 2. Check out-of-bounds players
        for player in self.players.values():
            if player.latest_pos:
                geo = check_geofence(
                    player.latest_pos.lat,
                    player.latest_pos.lng,
                    self.zone_center_lat,
                    self.zone_center_lng,
                    self.zone_radius_meters
                )
                if not geo["is_inside"]:
                    player.out_of_bounds_grace_remaining = max(0, player.out_of_bounds_grace_remaining - 1)
                    if player.out_of_bounds_grace_remaining <= 0:
                        player.is_exposed = True
                        await self.broadcast(
                            WSServerEventType.OUT_OF_BOUNDS_WARNING,
                            {"playerId": player.player_id, "callsign": player.name, "isExposed": True}
                        )
                else:
                    # Reset grace if safely returned inside perimeter
                    player.out_of_bounds_grace_remaining = settings.OUT_OF_BOUNDS_GRACE_SECONDS
                    player.is_exposed = False

        # 3. Check auto-confirmed tag challenges
        auto_tagged = self.tag_engine.check_expired_challenges()
        for challenge_id, hunter_id, runner_id in auto_tagged:
            await self.broadcast(
                WSServerEventType.PLAYER_TAGGED,
                {
                    "runnerId": runner_id,
                    "hunterId": hunter_id,
                    "reason": "AUTO_CONFIRM_TIMEOUT"
                }
            )

        # 4. Check win conditions
        runners = [p for p in self.players.values() if p.role == PlayerRole.RUNNER]
        if len(runners) == 0 and len(self.players) > 1:
            self.phase = RoomPhase.GAME_OVER
            await self.broadcast(
                WSServerEventType.ZONE_UPDATE,
                {"phase": self.phase.value, "winner": "HUNTERS", "reason": "ALL_RUNNERS_TAGGED"}
            )
        elif self.shrink_seconds_left <= 0:
            self.phase = RoomPhase.GAME_OVER
            await self.broadcast(
                WSServerEventType.ZONE_UPDATE,
                {"phase": self.phase.value, "winner": "RUNNERS", "reason": "TIME_EXPIRED"}
            )

    async def process_burst_ping(self, player_id: str, coords: Dict[str, Any]) -> Tuple[bool, str]:
        """
        Processes a high-accuracy GPS burst pulse from a player.
        Validates kinetic sprint speed to prevent GPS jumps.
        """
        player = self.players.get(player_id)
        if not player:
            return False, "Player not in room"

        new_point = GeoPoint(
            lat=float(coords["lat"]),
            lng=float(coords["lng"]),
            accuracy=float(coords.get("accuracy", 10.0)),
            heading=float(coords.get("heading", 0.0)),
            speed=float(coords.get("speed", 0.0)),
            timestamp=time.time()
        )

        # Kinetic sanity check
        is_kinetic_valid, calculated_speed = validate_kinetic_movement(player.latest_pos, new_point)
        if not is_kinetic_valid:
            # Reject anomalous GPS jump (>13.5 m/s)
            return False, f"Kinetic anomaly: speed {round(calculated_speed, 1)} m/s exceeds max {settings.MAX_SPRINT_SPEED_MS} m/s"

        player.add_position(new_point)
        self.last_activity_at = time.time()

        # Broadcast radar blip
        await self.broadcast(
            WSServerEventType.RADAR_PULSE,
            {
                "playerId": player.player_id,
                "callsign": player.name,
                "role": player.role.value,
                "coords": new_point.to_dict(),
                "isExposed": player.is_exposed
            }
        )
        return True, "RADAR_PULSE_BROADCAST"

    async def broadcast(self, event_type: WSServerEventType, payload: Dict[str, Any]) -> None:
        """Broadcast message to all connected player WebSockets in this room."""
        message = {
            "type": event_type.value,
            "payload": payload,
            "timestamp": int(time.time() * 1000)
        }
        for player in list(self.players.values()):
            if player.ws and player.is_connected:
                try:
                    await player.ws.send_json(message)
                except Exception:
                    player.is_connected = False

    def to_summary_dict(self) -> Dict[str, Any]:
        runners = sum(1 for p in self.players.values() if p.role == PlayerRole.RUNNER)
        hunters = sum(1 for p in self.players.values() if p.role == PlayerRole.HUNTER)
        return {
            "room_code": self.room_code,
            "phase": self.phase.value,
            "players_count": len(self.players),
            "runners_count": runners,
            "hunters_count": hunters,
            "created_at": int(self.created_at * 1000)
        }

    def to_detail_dict(self) -> Dict[str, Any]:
        return {
            "room_code": self.room_code,
            "phase": self.phase.value,
            "host_id": self.host_id,
            "players_count": len(self.players),
            "players": [p.to_dict() for p in self.players.values()],
            "zone": {
                "center": {"lat": self.zone_center_lat, "lng": self.zone_center_lng},
                "radiusMeters": round(self.zone_radius_meters, 1),
                "shrinkSecondsLeft": self.shrink_seconds_left
            },
            "created_at": int(self.created_at * 1000),
            "last_activity_at": int(self.last_activity_at * 1000)
        }


class RoomManager:
    """Manages active match rooms lifecycle and background garbage collection."""
    def __init__(self):
        self.store = memory_store

    def create_room(
        self,
        host_id: str,
        host_name: str,
        host_role: PlayerRole = PlayerRole.RUNNER,
        zone_center_lat: float = 40.7829,
        zone_center_lng: float = -73.9654,
        initial_radius_meters: float = 500.0,
        match_duration_seconds: int = 900
    ) -> GameRoom:
        # Generate unique room code
        while True:
            code = generate_room_code()
            if not self.store.get_room(code):
                break

        room = GameRoom(
            room_code=code,
            host_id=host_id,
            host_name=host_name,
            host_role=host_role,
            zone_center_lat=zone_center_lat,
            zone_center_lng=zone_center_lng,
            initial_radius_meters=initial_radius_meters,
            match_duration_seconds=match_duration_seconds
        )
        self.store.add_room(room)
        return room

    def get_room(self, room_code: str) -> Optional[GameRoom]:
        return self.store.get_room(room_code)

    def list_rooms(self) -> List[GameRoom]:
        return self.store.list_rooms()

    def get_room_by_player_id(self, player_id: str) -> Optional[GameRoom]:
        return self.store.get_room_by_player_id(player_id)


room_manager = RoomManager()
