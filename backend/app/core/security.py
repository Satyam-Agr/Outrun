import hmac
import hashlib
import time
import secrets
from typing import Optional, Tuple
from app.core.config import settings


def generate_player_id() -> str:
    """Generate a compact unique player identifier."""
    return f"p_{secrets.token_hex(6)}"


def create_session_token(player_id: str, name: str) -> Tuple[str, int]:
    """
    Generate a lightweight signed session token without needing a database.
    Format: {player_id}.{timestamp}.{signature}
    """
    timestamp = int(time.time())
    payload = f"{player_id}:{name}:{timestamp}"
    signature = hmac.new(
        settings.SECRET_KEY.encode(),
        payload.encode(),
        hashlib.sha256
    ).hexdigest()[:16]
    
    token = f"{player_id}.{timestamp}.{signature}"
    return token, timestamp


def verify_session_token(token: str, name: str) -> Optional[str]:
    """
    Verify the signature and TTL of a session token.
    Returns the player_id if valid, or None if invalid/expired.
    """
    try:
        parts = token.split(".")
        if len(parts) != 3:
            return None
        
        player_id, str_ts, signature = parts
        timestamp = int(str_ts)
        
        # Check TTL
        current_time = int(time.time())
        if current_time - timestamp > settings.SESSION_TTL_SECONDS:
            return None
        
        # Verify HMAC signature
        payload = f"{player_id}:{name}:{timestamp}"
        expected_sig = hmac.new(
            settings.SECRET_KEY.encode(),
            payload.encode(),
            hashlib.sha256
        ).hexdigest()[:16]
        
        if hmac.compare_digest(signature, expected_sig):
            return player_id
        return None
    except Exception:
        return None
