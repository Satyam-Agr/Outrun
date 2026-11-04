import pytest
from fastapi.testclient import TestClient


def test_create_and_query_room(client: TestClient):
    """Test room creation and inspection."""
    create_res = client.post(
        "/api/v1/rooms",
        json={
            "host_name": "Commander",
            "host_role": "runner",
            "initial_radius_meters": 600.0,
            "match_duration_seconds": 1200
        }
    )
    assert create_res.status_code == 201
    room_data = create_res.json()
    room_code = room_data["room_code"]
    assert room_code.startswith("TAG-")
    assert room_data["phase"] == "LOBBY"
    assert room_data["players_count"] == 1
    assert room_data["zone"]["radiusMeters"] == 600.0

    # Query room by code
    get_res = client.get(f"/api/v1/rooms/{room_code}")
    assert get_res.status_code == 200
    assert get_res.json()["room_code"] == room_code

    # Query all rooms
    list_res = client.get("/api/v1/rooms")
    assert list_res.status_code == 200
    rooms = list_res.json()
    assert len(rooms) >= 1
    assert any(r["room_code"] == room_code for r in rooms)


def test_get_nonexistent_room_returns_404(client: TestClient):
    """Test non-existent room code returns 404."""
    response = client.get("/api/v1/rooms/TAG-NONEXISTENT")
    assert response.status_code == 404
    assert "not found" in response.json()["detail"].lower()


def test_start_match_endpoint(client: TestClient):
    """Test starting the match shifts room phase from LOBBY to ACTIVE_HUNT."""
    create_res = client.post("/api/v1/rooms", json={"host_name": "HostAlpha"})
    room_code = create_res.json()["room_code"]

    start_res = client.post(f"/api/v1/rooms/{room_code}/start")
    assert start_res.status_code == 200
    assert start_res.json()["phase"] == "ACTIVE_HUNT"

    # Verify updated detail
    detail = client.get(f"/api/v1/rooms/{room_code}").json()
    assert detail["phase"] == "ACTIVE_HUNT"
