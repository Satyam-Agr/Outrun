import pytest
from fastapi.testclient import TestClient
from app.services.room_manager import room_manager
from app.models.game import PlayerRole


def test_websocket_join_room_flow(client: TestClient):
    """Test full WebSocket join room, role change, and burst ping."""
    # 1. Create a room via REST
    room = room_manager.create_room(host_id="p_host", host_name="RoomLeader")
    room_code = room.room_code

    with client.websocket_connect("/ws") as websocket:
        # 2. Send JOIN_ROOM
        websocket.send_json({
            "type": "JOIN_ROOM",
            "payload": {
                "roomCode": room_code,
                "callsign": "ShadowFox",
                "role": "runner"
            }
        })

        # Expect JOINED_SUCCESS
        joined_msg = websocket.receive_json()
        assert joined_msg["type"] == "JOINED_SUCCESS"
        assert joined_msg["payload"]["roomCode"] == room_code
        player_id = joined_msg["payload"]["playerId"]

        # Expect ROSTER_UPDATE
        roster_msg = websocket.receive_json()
        assert roster_msg["type"] == "ROSTER_UPDATE"
        assert any(p["callsign"] == "ShadowFox" for p in roster_msg["payload"]["players"])

        # 3. Change Role to Hunter
        websocket.send_json({
            "type": "SET_ROLE",
            "payload": {"role": "hunter"}
        })

        role_update = websocket.receive_json()
        assert role_update["type"] == "ROSTER_UPDATE"
        hunter_player = next(p for p in role_update["payload"]["players"] if p["playerId"] == player_id)
        assert hunter_player["role"] == "hunter"

        # 4. Send Burst GPS Ping
        websocket.send_json({
            "type": "BURST_PING",
            "payload": {
                "coords": {
                    "lat": 40.7829,
                    "lng": -73.9654,
                    "accuracy": 8.0,
                    "speed": 1.5
                }
            }
        })

        pulse_msg = websocket.receive_json()
        assert pulse_msg["type"] == "RADAR_PULSE"
        assert pulse_msg["payload"]["playerId"] == player_id
        assert pulse_msg["payload"]["coords"]["lat"] == 40.7829


def test_websocket_join_invalid_room_returns_error(client: TestClient):
    """Test WebSocket emits ERROR when joining non-existent room."""
    with client.websocket_connect("/ws") as websocket:
        websocket.send_json({
            "type": "JOIN_ROOM",
            "payload": {
                "roomCode": "TAG-FAKE",
                "callsign": "Nobody"
            }
        })

        err_msg = websocket.receive_json()
        assert err_msg["type"] == "ERROR"
        assert err_msg["payload"]["code"] == "ROOM_NOT_FOUND"
