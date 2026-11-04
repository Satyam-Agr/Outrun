import re
from typing import Optional
from pydantic import BaseModel, Field, field_validator


class SignInRequest(BaseModel):
    """
    Instant sign-in request schema with name only.
    No passwords, emails, or credentials required.
    """
    name: str = Field(
        ...,
        min_length=1,
        max_length=24,
        description="Player callsign or display name",
        examples=["ShadowRunner", "ApexHunter", "Neo"]
    )

    @field_validator("name")
    @classmethod
    def sanitize_and_validate_name(cls, v: str) -> str:
        clean = v.strip()
        if not clean:
            raise ValueError("Player name cannot be empty or whitespace only")
        # Restrict to safe display characters (alphanumeric, spaces, underscores, hyphens)
        if not re.match(r"^[\w\s\-]{1,24}$", clean, re.UNICODE):
            raise ValueError("Player name can only contain letters, numbers, spaces, underscores, and hyphens")
        return clean


class SignInResponse(BaseModel):
    """
    Instant sign-in response with player identity and session token.
    """
    player_id: str
    name: str
    token: str
    created_at: int
    expires_in_seconds: int


class SessionVerifyResponse(BaseModel):
    """
    Session verification response.
    """
    valid: bool
    player_id: Optional[str] = None
    name: Optional[str] = None
