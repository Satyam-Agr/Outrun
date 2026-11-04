import time
from enum import Enum
from typing import Optional, List, Dict, Any
from dataclasses import dataclass, field
from collections import deque
from pydantic import BaseModel, Field


class RoomPhase(str, Enum):
    LOBBY = "LOBBY"
    HEAD_START = "HEAD_START"
    ACTIVE_HUNT = "ACTIVE_HUNT"
    GAME_OVER = "GAME_OVER"


class PlayerRole(str, Enum):
    RUNNER = "runner"
    HUNTER = "hunter"


@dataclass(slots=True)
class GeoPoint:
    """
    Lightweight, memory-efficient geospatial point.
    Slots avoid dict overhead in Python runtime.
    """
    lat: float
    lng: float
    accuracy: float = 0.0
    heading: float = 0.0
    speed: float = 0.0
    timestamp: float = field(default_factory=time.time)

    def to_dict(self) -> Dict[str, Any]:
        return {
            "lat": round(self.lat, 6),
            "lng": round(self.lng, 6),
            "accuracy": round(self.accuracy, 1),
            "heading": round(self.heading, 1),
            "speed": round(self.speed, 2),
            "timestamp": int(self.timestamp * 1000)
        }


@dataclass(slots=True)
class PlayerState:
    """
    In-memory player state within a room.
    Uses slots=True and a fixed-length deque to prevent unbounded memory growth.
    """
    player_id: str
    name: str
    role: PlayerRole = PlayerRole.RUNNER
    is_exposed: bool = False
    out_of_bounds_grace_remaining: int = 30
    positions: deque = field(default_factory=lambda: deque(maxlen=5))
    joined_at: float = field(default_factory=time.time)
    last_seen_at: float = field(default_factory=time.time)
    is_connected: bool = True
    ws: Any = None  # Holds FastAPI WebSocket reference

    @property
    def latest_pos(self) -> Optional[GeoPoint]:
        return self.positions[-1] if self.positions else None

    def add_position(self, point: GeoPoint) -> None:
        self.positions.append(point)
        self.last_seen_at = time.time()

    def to_dict(self, include_pos: bool = True) -> Dict[str, Any]:
        data: Dict[str, Any] = {
            "playerId": self.player_id,
            "callsign": self.name,
            "role": self.role.value,
            "isExposed": self.is_exposed,
            "isConnected": self.is_connected,
            "outOfBoundsGraceRemaining": self.out_of_bounds_grace_remaining,
            "joinedAt": int(self.joined_at * 1000)
        }
        if include_pos and self.latest_pos:
            data["lastPos"] = self.latest_pos.to_dict()
        else:
            data["lastPos"] = None
        return data


@dataclass(slots=True)
class TagChallenge:
    """Active tag challenge countdown."""
    challenge_id: str
    hunter_id: str
    runner_id: str
    expires_at: float
    confirmed: bool = False


# ==========================================
# REST API Pydantic Request / Response Schemas
# ==========================================

class CreateRoomRequest(BaseModel):
    """Payload to create a new game room."""
    host_name: str = Field(..., min_length=1, max_length=24, description="Host callsign")
    host_role: PlayerRole = Field(default=PlayerRole.RUNNER, description="Host initial role")
    zone_center_lat: Optional[float] = Field(default=40.7829, description="Center latitude")
    zone_center_lng: Optional[float] = Field(default=-73.9654, description="Center longitude")
    initial_radius_meters: Optional[float] = Field(default=500.0, ge=50.0, le=5000.0)
    match_duration_seconds: Optional[int] = Field(default=900, ge=60, le=3600)


class RoomSummary(BaseModel):
    """Public room summary for lobby listing."""
    room_code: str
    phase: RoomPhase
    players_count: int
    runners_count: int
    hunters_count: int
    created_at: int


class RoomDetailResponse(BaseModel):
    """Detailed room inspection response."""
    room_code: str
    phase: RoomPhase
    host_id: str
    players_count: int
    players: List[Dict[str, Any]]
    zone: Dict[str, Any]
    created_at: int
    last_activity_at: int


class MemoryMetrics(BaseModel):
    """In-memory footprint and performance metrics."""
    active_rooms: int
    active_players: int
    active_sessions: int
    tracked_positions_count: int
    process_memory_rss_mb: float
    process_memory_vms_mb: float
    uptime_seconds: float


class HealthResponse(BaseModel):
    """System health check and memory diagnostics."""
    status: str
    version: str
    memory: MemoryMetrics
