import pytest
from fastapi.testclient import TestClient
from app.main import app
from app.services.memory_store import memory_store


@pytest.fixture(autouse=True)
def clean_memory_store():
    """Ensure in-memory store is reset before each test."""
    memory_store._sessions.clear()
    memory_store._player_id_to_session.clear()
    memory_store._rooms.clear()
    memory_store._player_room_index.clear()
    yield
    memory_store._sessions.clear()
    memory_store._player_id_to_session.clear()
    memory_store._rooms.clear()
    memory_store._player_room_index.clear()


@pytest.fixture
def client():
    """Synchronous test client."""
    with TestClient(app) as test_client:
        yield test_client
