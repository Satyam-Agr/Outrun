import time
import uuid
from typing import Optional, Dict, Any, Tuple
from app.core.config import settings
from app.models.game import TagChallenge, PlayerRole
from app.services.spatial_engine import calculate_haversine_meters


class TagEngine:
    """
    Handles server-authoritative catch verification and tag challenges.
    """
    def __init__(self, room: Any):
        self.room = room
        # challenge_id -> TagChallenge
        self.active_challenges: Dict[str, TagChallenge] = {}

    def attempt_tag(self, hunter_id: str, runner_id: str) -> Tuple[bool, str, Optional[str]]:
        """
        Validate if hunter is within physical tag range (10m) of the target runner.
        Returns: (success, reason_or_status, challenge_id)
        """
        hunter = self.room.players.get(hunter_id)
        runner = self.room.players.get(runner_id)

        if not hunter or not runner:
            return False, "Player not found in room", None

        if hunter.role != PlayerRole.HUNTER:
            return False, "Only hunters can initiate a tag", None

        if runner.role != PlayerRole.RUNNER:
            return False, "Target is already a hunter", None

        if not hunter.latest_pos or not runner.latest_pos:
            return False, "Both players must have reported GPS fixes", None

        distance = calculate_haversine_meters(
            hunter.latest_pos.lat,
            hunter.latest_pos.lng,
            runner.latest_pos.lat,
            runner.latest_pos.lng
        )

        if distance > settings.TAG_PROXIMITY_METERS:
            return False, f"Target is too far ({round(distance, 1)}m > {settings.TAG_PROXIMITY_METERS}m)", None

        # Proximity verified: Create challenge with 10s countdown
        challenge_id = f"tag_{uuid.uuid4().hex[:8]}"
        challenge = TagChallenge(
            challenge_id=challenge_id,
            hunter_id=hunter_id,
            runner_id=runner_id,
            expires_at=time.time() + 10.0
        )
        self.active_challenges[challenge_id] = challenge
        return True, "TAG_CHALLENGE_ISSUED", challenge_id

    def resolve_challenge(self, challenge_id: str, accepted: bool) -> Tuple[bool, str]:
        """
        Process runner's challenge response or auto-confirm.
        """
        challenge = self.active_challenges.pop(challenge_id, None)
        if not challenge:
            return False, "Challenge expired or invalid"

        if accepted or time.time() >= challenge.expires_at:
            # Runner tagged! Convert runner to hunter
            runner = self.room.players.get(challenge.runner_id)
            if runner:
                runner.role = PlayerRole.HUNTER
                return True, "PLAYER_TAGGED"

        return False, "TAG_REJECTED"

    def check_expired_challenges(self) -> List[Tuple[str, str, str]]:
        """
        Auto-confirm challenges that have exceeded their 10s grace window.
        Returns list of (challenge_id, hunter_id, runner_id) that auto-confirmed.
        """
        now = time.time()
        expired = []
        for c_id, challenge in list(self.active_challenges.items()):
            if now >= challenge.expires_at:
                expired.append((c_id, challenge.hunter_id, challenge.runner_id))
                self.active_challenges.pop(c_id, None)
                runner = self.room.players.get(challenge.runner_id)
                if runner:
                    runner.role = PlayerRole.HUNTER
        return expired
