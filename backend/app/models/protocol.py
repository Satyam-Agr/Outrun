from enum import Enum
from typing import Optional, Dict, Any
from pydantic import BaseModel, Field


class WSClientEventType(str, Enum):
    JOIN_ROOM = "JOIN_ROOM"
    LEAVE_ROOM = "LEAVE_ROOM"
    SET_ROLE = "SET_ROLE"
    START_MATCH = "START_MATCH"
    BURST_PING = "BURST_PING"
    TAG_ATTEMPT = "TAG_ATTEMPT"
    TAG_CHALLENGE_RESPONSE = "TAG_CHALLENGE_RESPONSE"
    PONG = "PONG"


class WSServerEventType(str, Enum):
    JOINED_SUCCESS = "JOINED_SUCCESS"
    ROSTER_UPDATE = "ROSTER_UPDATE"
    MATCH_STARTED = "MATCH_STARTED"
    RADAR_PULSE = "RADAR_PULSE"
    TAG_CHALLENGE = "TAG_CHALLENGE"
    PLAYER_TAGGED = "PLAYER_TAGGED"
    ZONE_UPDATE = "ZONE_UPDATE"
    OUT_OF_BOUNDS_WARNING = "OUT_OF_BOUNDS_WARNING"
    ERROR = "ERROR"
    PING = "PING"


class ClientMessage(BaseModel):
    """Incoming WebSocket message payload from clients."""
    type: WSClientEventType
    payload: Dict[str, Any] = Field(default_factory=dict)


class ServerMessage(BaseModel):
    """Outgoing WebSocket message payload sent to clients."""
    type: WSServerEventType
    payload: Dict[str, Any] = Field(default_factory=dict)
    timestamp: int
