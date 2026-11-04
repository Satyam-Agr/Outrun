import pytest
from fastapi.testclient import TestClient


def test_instant_signin_success(client: TestClient):
    """Test instantaneous player sign-in using display name only."""
    response = client.post("/api/v1/auth/signin", json={"name": "GhostRunner"})
    assert response.status_code == 201
    data = response.json()
    assert data["name"] == "GhostRunner"
    assert data["player_id"].startswith("p_")
    assert "token" in data
    assert data["expires_in_seconds"] == 86400


def test_instant_signin_whitespace_trim(client: TestClient):
    """Test leading/trailing whitespace is sanitized."""
    response = client.post("/api/v1/auth/signin", json={"name": "  CyberFox  "})
    assert response.status_code == 201
    data = response.json()
    assert data["name"] == "CyberFox"


def test_instant_signin_empty_name_rejected(client: TestClient):
    """Test empty or whitespace-only name is rejected."""
    response = client.post("/api/v1/auth/signin", json={"name": "   "})
    assert response.status_code == 422


def test_session_verification_flow(client: TestClient):
    """Test full sign-in -> verify -> sign-out cycle."""
    # 1. Sign in
    signin_res = client.post("/api/v1/auth/signin", json={"name": "Viper"})
    assert signin_res.status_code == 201
    auth_data = signin_res.json()
    token = auth_data["token"]
    player_id = auth_data["player_id"]

    # 2. Verify with Bearer Header
    verify_res = client.get(
        "/api/v1/auth/verify",
        headers={"Authorization": f"Bearer {token}"}
    )
    assert verify_res.status_code == 200
    assert verify_res.json() == {
        "valid": True,
        "player_id": player_id,
        "name": "Viper"
    }

    # 3. Verify with Query Param
    verify_query_res = client.get(f"/api/v1/auth/verify?token={token}")
    assert verify_query_res.status_code == 200
    assert verify_query_res.json()["player_id"] == player_id

    # 4. Sign out
    signout_res = client.post(
        "/api/v1/auth/signout",
        headers={"Authorization": f"Bearer {token}"}
    )
    assert signout_res.status_code == 200

    # 5. Verify fails after signout
    failed_verify = client.get(
        "/api/v1/auth/verify",
        headers={"Authorization": f"Bearer {token}"}
    )
    assert failed_verify.status_code == 401
