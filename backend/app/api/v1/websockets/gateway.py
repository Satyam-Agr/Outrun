import time
import logging
from typing import Optional, Dict, Any
from fastapi import APIRouter, WebSocket, WebSocketDisconnect
from app.models.protocol import (
    WSClientEventType, WSServerEventType, ClientMessage
)
from app.models.game import PlayerRole
from app.services.room_manager import room_manager
from app.services.memory_store import memory_store

logger = logging.getLogger("runs.gateway")
router = APIRouter(tags=["WebSocket Gateway"])


@router.websocket("/ws")
async def websocket_gateway(websocket: WebSocket):
    """
    Real-time duplex WebSocket gateway for RUNS GPS Manhunt.
    Maintains client connection, routes burst pings, tags, and roster changes.
    """
    await websocket.accept()

    current_player_id: Optional[str] = None
    current_room_code: Optional[str] = None

    try:
        while True:
            raw_data = await websocket.receive_json()
            try:
                msg = ClientMessage(**raw_data)
            except Exception as ex:
                await websocket.send_json({
                    "type": WSServerEventType.ERROR.value,
                    "payload": {"code": "INVALID_SCHEMA", "detail": str(ex)},
                    "timestamp": int(time.time() * 1000)
                })
                continue

            event_type = msg.type
            payload = msg.payload

            # ==========================
            # 1. JOIN ROOM
            # ==========================
            if event_type == WSClientEventType.JOIN_ROOM:
                room_code = payload.get("roomCode", "").upper()
                callsign = payload.get("callsign", "Player")
                player_id = payload.get("playerId") or f"p_{time.time_ns()}"
                role_str = payload.get("role", "runner").lower()
                role = PlayerRole.HUNTER if role_str == "hunter" else PlayerRole.RUNNER

                room = room_manager.get_room(room_code)
                if not room:
                    await websocket.send_json({
                        "type": WSServerEventType.ERROR.value,
                        "payload": {"code": "ROOM_NOT_FOUND", "message": f"Room '{room_code}' does not exist"},
                        "timestamp": int(time.time() * 1000)
                    })
                    continue

                player = room.add_player(player_id, callsign, role)
                player.ws = websocket
                player.is_connected = True
                
                current_player_id = player_id
                current_room_code = room_code

                # Send success confirmation to joined client
                await websocket.send_json({
                    "type": WSServerEventType.JOINED_SUCCESS.value,
                    "payload": {
                        "playerId": player_id,
                        "roomCode": room.room_code,
                        "phase": room.phase.value,
                        "role": player.role.value,
                        "zone": {
                            "center": {"lat": room.zone_center_lat, "lng": room.zone_center_lng},
                            "radiusMeters": round(room.zone_radius_meters, 1)
                        }
                    },
                    "timestamp": int(time.time() * 1000)
                })

                # Broadcast roster update to everyone in room
                await room.broadcast(
                    WSServerEventType.ROSTER_UPDATE,
                    {"players": [p.to_dict() for p in room.players.values()]}
                )

            # ==========================
            # 2. SET ROLE
            # ==========================
            elif event_type == WSClientEventType.SET_ROLE:
                if not current_room_code or not current_player_id:
                    continue
                room = room_manager.get_room(current_room_code)
                if room:
                    role_str = payload.get("role", "runner").lower()
                    new_role = PlayerRole.HUNTER if role_str == "hunter" else PlayerRole.RUNNER
                    if room.set_player_role(current_player_id, new_role):
                        await room.broadcast(
                            WSServerEventType.ROSTER_UPDATE,
                            {"players": [p.to_dict() for p in room.players.values()]}
                        )

            # ==========================
            # 3. START MATCH
            # ==========================
            elif event_type == WSClientEventType.START_MATCH:
                if not current_room_code:
                    continue
                room = room_manager.get_room(current_room_code)
                if room:
                    room.start_match()
                    await room.broadcast(
                        WSServerEventType.MATCH_STARTED,
                        {
                            "phase": room.phase.value,
                            "durationSeconds": room.match_duration_seconds,
                            "zone": {
                                "center": {"lat": room.zone_center_lat, "lng": room.zone_center_lng},
                                "radiusMeters": round(room.zone_radius_meters, 1)
                            }
                        }
                    )

            # ==========================
            # 4. BURST GPS PING
            # ==========================
            elif event_type == WSClientEventType.BURST_PING:
                if not current_room_code or not current_player_id:
                    continue
                room = room_manager.get_room(current_room_code)
                if room and "coords" in payload:
                    success, reason = await room.process_burst_ping(current_player_id, payload["coords"])
                    if not success:
                        await websocket.send_json({
                            "type": WSServerEventType.ERROR.value,
                            "payload": {"code": "BURST_REJECTED", "reason": reason},
                            "timestamp": int(time.time() * 1000)
                        })

            # ==========================
            # 5. TAG ATTEMPT
            # ==========================
            elif event_type == WSClientEventType.TAG_ATTEMPT:
                if not current_room_code or not current_player_id:
                    continue
                room = room_manager.get_room(current_room_code)
                target_id = payload.get("targetRunnerId")
                if room and target_id:
                    success, reason, challenge_id = room.tag_engine.attempt_tag(current_player_id, target_id)
                    if success and challenge_id:
                        # Notify target runner of incoming tag challenge
                        target_player = room.players.get(target_id)
                        if target_player and target_player.ws and target_player.is_connected:
                            await target_player.ws.send_json({
                                "type": WSServerEventType.TAG_CHALLENGE.value,
                                "payload": {
                                    "challengeId": challenge_id,
                                    "hunterId": current_player_id,
                                    "countdownSeconds": 10
                                },
                                "timestamp": int(time.time() * 1000)
                            })
                    else:
                        await websocket.send_json({
                            "type": WSServerEventType.ERROR.value,
                            "payload": {"code": "TAG_FAILED", "reason": reason},
                            "timestamp": int(time.time() * 1000)
                        })

            # ==========================
            # 6. TAG CHALLENGE RESPONSE
            # ==========================
            elif event_type == WSClientEventType.TAG_CHALLENGE_RESPONSE:
                if not current_room_code:
                    continue
                room = room_manager.get_room(current_room_code)
                challenge_id = payload.get("challengeId")
                accepted = bool(payload.get("accepted", False))
                if room and challenge_id:
                    success, outcome = room.tag_engine.resolve_challenge(challenge_id, accepted)
                    if success and outcome == "PLAYER_TAGGED":
                        await room.broadcast(
                            WSServerEventType.PLAYER_TAGGED,
                            {
                                "runnerId": current_player_id,
                                "reason": "RUNNER_CONFIRMED"
                            }
                        )

            # ==========================
            # 7. LEAVE ROOM
            # ==========================
            elif event_type == WSClientEventType.LEAVE_ROOM:
                if current_room_code and current_player_id:
                    room = room_manager.get_room(current_room_code)
                    if room:
                        room.remove_player(current_player_id)
                        await room.broadcast(
                            WSServerEventType.ROSTER_UPDATE,
                            {"players": [p.to_dict() for p in room.players.values()]}
                        )
                    current_player_id = None
                    current_room_code = None

            # ==========================
            # 8. PONG
            # ==========================
            elif event_type == WSClientEventType.PONG:
                pass

    except WebSocketDisconnect:
        logger.info(f"WebSocket client disconnected: player {current_player_id}")
    except Exception as ex:
        logger.warning(f"WebSocket error: {ex}")
    finally:
        # Cleanup disconnected player
        if current_room_code and current_player_id:
            room = room_manager.get_room(current_room_code)
            if room:
                p = room.players.get(current_player_id)
                if p:
                    p.is_connected = False
                    p.ws = None
                await room.broadcast(
                    WSServerEventType.ROSTER_UPDATE,
                    {"players": [player.to_dict() for player in room.players.values()]}
                )
