from fastapi import APIRouter, HTTPException, status
from typing import List, Dict, Any
from app.models.game import (
    CreateRoomRequest, RoomSummary, RoomDetailResponse, PlayerRole
)
from app.services.room_manager import room_manager
from app.core.security import generate_player_id

router = APIRouter(prefix="/rooms", tags=["Game Rooms"])


@router.post(
    "",
    response_model=RoomDetailResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a New Game Room",
    description="Initializes a server-authoritative match room with configurable geofence parameters."
)
async def create_room(payload: CreateRoomRequest) -> Dict[str, Any]:
    host_id = generate_player_id()
    room = room_manager.create_room(
        host_id=host_id,
        host_name=payload.host_name,
        host_role=payload.host_role,
        zone_center_lat=payload.zone_center_lat or 40.7829,
        zone_center_lng=payload.zone_center_lng or -73.9654,
        initial_radius_meters=payload.initial_radius_meters or 500.0,
        match_duration_seconds=payload.match_duration_seconds or 900
    )
    return room.to_detail_dict()


@router.get(
    "",
    response_model=List[RoomSummary],
    summary="List Active Public Rooms",
    description="Returns public room summaries for the lobby browser."
)
async def list_rooms() -> List[Dict[str, Any]]:
    rooms = room_manager.list_rooms()
    return [r.to_summary_dict() for r in rooms]


@router.get(
    "/{room_code}",
    response_model=RoomDetailResponse,
    summary="Get Room Details",
    description="Retrieves live room phase, player roster, and geofence state."
)
async def get_room(room_code: str) -> Dict[str, Any]:
    room = room_manager.get_room(room_code.upper())
    if not room:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Room '{room_code}' not found or has been closed"
        )
    return room.to_detail_dict()


@router.post(
    "/{room_code}/start",
    summary="Start Match",
    description="Host starts the manhunt match, locking the lobby and launching the authoritative game tick."
)
async def start_match(room_code: str) -> Dict[str, Any]:
    room = room_manager.get_room(room_code.upper())
    if not room:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Room '{room_code}' not found"
        )

    room.start_match()
    return {"status": "ok", "phase": room.phase.value, "room_code": room.room_code}
