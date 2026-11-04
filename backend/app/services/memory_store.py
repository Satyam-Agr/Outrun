import time
import os
import psutil
from typing import Dict, Optional, Any, List
from collections import deque
from app.core.config import settings


class InMemoryStore:
    """
    Ultra-low footprint in-memory state store for RUNS game rooms & sessions.
    
    Memory Optimization Strategies:
    - Bounded deques for player position breadcrumbs (max 5 samples).
    - Periodic pruning of abandoned rooms, finished games, and idle sessions.
    - O(1) indexing with compact strings and slotted objects.
    - Zero external DB overhead; fast GC collection.
    """
    def __init__(self):
        # session_token -> session_dict
        self._sessions: Dict[str, Dict[str, Any]] = {}
        # player_id -> session_token
        self._player_id_to_session: Dict[str, str] = {}
        # room_code -> GameRoom object (managed by RoomManager)
        self._rooms: Dict[str, Any] = {}
        # player_id -> room_code
        self._player_room_index: Dict[str, str] = {}
        
        self.start_time = time.time()
        self._process = psutil.Process(os.getpid())

    # ==========================
    # Instant Session Management
    # ==========================

    def create_session(self, player_id: str, name: str, token: str) -> Dict[str, Any]:
        """Store instant player session."""
        now = time.time()
        session_data = {
            "player_id": player_id,
            "name": name,
            "token": token,
            "created_at": now,
            "last_active": now
        }
        self._sessions[token] = session_data
        self._player_id_to_session[player_id] = token
        return session_data

    def get_session(self, token: str) -> Optional[Dict[str, Any]]:
        """Retrieve active session by token."""
        session = self._sessions.get(token)
        if session:
            session["last_active"] = time.time()
        return session

    def get_session_by_player_id(self, player_id: str) -> Optional[Dict[str, Any]]:
        token = self._player_id_to_session.get(player_id)
        if token:
            return self.get_session(token)
        return None

    # ==========================
    # Room Registry
    # ==========================

    def add_room(self, room: Any) -> None:
        self._rooms[room.room_code] = room

    def get_room(self, room_code: str) -> Optional[Any]:
        return self._rooms.get(room_code)

    def remove_room(self, room_code: str) -> Optional[Any]:
        room = self._rooms.pop(room_code, None)
        if room:
            # Clean reverse player index
            for p_id in list(room.players.keys()):
                self._player_room_index.pop(p_id, None)
        return room

    def list_rooms(self) -> List[Any]:
        return list(self._rooms.values())

    def bind_player_to_room(self, player_id: str, room_code: str) -> None:
        self._player_room_index[player_id] = room_code

    def unbind_player_from_room(self, player_id: str) -> None:
        self._player_room_index.pop(player_id, None)

    def get_room_by_player_id(self, player_id: str) -> Optional[Any]:
        code = self._player_room_index.get(player_id)
        if code:
            return self.get_room(code)
        return None

    # ==========================
    # Garbage Collection / Pruning
    # ==========================

    def prune_stale_data(self) -> Dict[str, int]:
        """
        Garbage collection to keep RAM footprint minimal.
        Prunes idle sessions, empty rooms, and expired matches.
        """
        now = time.time()
        pruned_sessions = 0
        pruned_rooms = 0

        # 1. Prune expired sessions (> 24 hours inactive)
        stale_tokens = [
            token for token, sess in self._sessions.items()
            if now - sess["last_active"] > settings.SESSION_TTL_SECONDS
        ]
        for token in stale_tokens:
            sess = self._sessions.pop(token, None)
            if sess:
                self._player_id_to_session.pop(sess["player_id"], None)
            pruned_sessions += 1

        # 2. Prune abandoned or expired rooms
        stale_room_codes = []
        for code, room in self._rooms.items():
            # Check empty room TTL (5 minutes empty)
            if len(room.players) == 0 and (now - room.last_activity_at > settings.ROOM_EMPTY_TTL_SECONDS):
                stale_room_codes.append(code)
            # Check completed match TTL (10 minutes after game over)
            elif room.phase.value == "GAME_OVER" and (now - room.last_activity_at > settings.ROOM_GAMEOVER_TTL_SECONDS):
                stale_room_codes.append(code)

        for code in stale_room_codes:
            room = self.remove_room(code)
            if room:
                room.stop_game_loop()
            pruned_rooms += 1

        return {
            "pruned_sessions": pruned_sessions,
            "pruned_rooms": pruned_rooms
        }

    # ==========================
    # Memory Metrics & Diagnostics
    # ==========================

    def get_memory_metrics(self) -> Dict[str, Any]:
        """
        Calculates active system memory usage and object counts.
        """
        try:
            mem_info = self._process.memory_info()
            rss_mb = mem_info.rss / (1024 * 1024)
            vms_mb = mem_info.vms / (1024 * 1024)
        except Exception:
            rss_mb = 0.0
            vms_mb = 0.0

        total_players = sum(len(room.players) for room in self._rooms.values())
        total_tracked_positions = sum(
            sum(len(p.positions) for p in room.players.values())
            for room in self._rooms.values()
        )

        return {
            "active_rooms": len(self._rooms),
            "active_players": total_players,
            "active_sessions": len(self._sessions),
            "tracked_positions_count": total_tracked_positions,
            "process_memory_rss_mb": round(rss_mb, 2),
            "process_memory_vms_mb": round(vms_mb, 2),
            "uptime_seconds": round(time.time() - self.start_time, 1)
        }


# Global memory store singleton
memory_store = InMemoryStore()
