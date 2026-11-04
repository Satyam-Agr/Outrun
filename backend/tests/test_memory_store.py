import time
import pytest
from app.services.memory_store import memory_store
from app.services.room_manager import room_manager
from app.models.game import GeoPoint, PlayerRole, RoomPhase


def test_player_position_deque_bounded_memory():
    """Verify player position history does not grow unbounded in memory."""
    room = room_manager.create_room(host_id="p_test1", host_name="Tracker")
    player = room.players["p_test1"]

    # Append 20 coordinates
    now = time.time()
    for i in range(20):
        player.add_position(GeoPoint(
            lat=40.78 + (i * 0.0001),
            lng=-73.96,
            accuracy=5.0,
            timestamp=now + i
        ))

    # Length must be strictly capped at 5 to conserve RAM
    assert len(player.positions) == 5
    # Latest item is the 19th point
    assert player.latest_pos.lat == pytest.approx(40.78 + (19 * 0.0001))


def test_pruning_cleans_stale_sessions():
    """Verify pruning removes sessions that exceeded TTL."""
    # Create fresh session
    memory_store.create_session("p_fresh", "FreshPlayer", "tok_fresh")
    
    # Create stale session artificially backdated
    stale_session = memory_store.create_session("p_old", "OldPlayer", "tok_old")
    stale_session["last_active"] = time.time() - 90000  # > 24 hours ago

    prune_res = memory_store.prune_stale_data()
    assert prune_res["pruned_sessions"] >= 1
    assert memory_store.get_session("tok_old") is None
    assert memory_store.get_session("tok_fresh") is not None


def test_pruning_cleans_empty_rooms():
    """Verify empty rooms are purged after inactivity to avoid RAM leaks."""
    room = room_manager.create_room(host_id="p_leaver", host_name="Leaver")
    room_code = room.room_code
    
    # Remove player so room is empty
    room.remove_player("p_leaver")
    assert len(room.players) == 0

    # Backdate last activity beyond 5 minutes
    room.last_activity_at = time.time() - 400

    prune_res = memory_store.prune_stale_data()
    assert prune_res["pruned_rooms"] >= 1
    assert memory_store.get_room(room_code) is None


def test_memory_metrics_telemetry():
    """Verify memory metrics returns valid process telemetry."""
    metrics = memory_store.get_memory_metrics()
    assert "process_memory_rss_mb" in metrics
    assert metrics["process_memory_rss_mb"] > 0
    assert "active_rooms" in metrics
    assert "active_players" in metrics
