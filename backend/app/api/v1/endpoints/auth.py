from fastapi import APIRouter, HTTPException, Header, Query, status
from typing import Optional
from app.models.session import SignInRequest, SignInResponse, SessionVerifyResponse
from app.core.security import generate_player_id, create_session_token, verify_session_token
from app.services.memory_store import memory_store
from app.core.config import settings

router = APIRouter(prefix="/auth", tags=["Instant Authentication"])


@router.post(
    "/signin",
    response_model=SignInResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Instant Sign-In with Name Only",
    description="No passwords, emails, or DB setup needed. Takes only a display name/callsign and returns an active player session and lightweight signed token."
)
async def instant_sign_in(payload: SignInRequest) -> SignInResponse:
    player_id = generate_player_id()
    token, timestamp = create_session_token(player_id, payload.name)
    
    # Store in memory store
    memory_store.create_session(player_id, payload.name, token)

    return SignInResponse(
        player_id=player_id,
        name=payload.name,
        token=token,
        created_at=timestamp,
        expires_in_seconds=settings.SESSION_TTL_SECONDS
    )


@router.get(
    "/verify",
    response_model=SessionVerifyResponse,
    summary="Verify Active Session",
    description="Verifies an instant session token and returns active player identity."
)
async def verify_session(
    authorization: Optional[str] = Header(None),
    token: Optional[str] = Query(None)
) -> SessionVerifyResponse:
    # Extract token from Bearer header or query param
    auth_token = None
    if authorization and authorization.startswith("Bearer "):
        auth_token = authorization.split(" ")[1].strip()
    elif token:
        auth_token = token.strip()

    if not auth_token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing session token in Authorization header or query parameter"
        )

    session = memory_store.get_session(auth_token)
    if not session:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session not found or expired from memory"
        )

    # Cryptographically verify signature and TTL
    verified_player_id = verify_session_token(auth_token, session["name"])
    if not verified_player_id or verified_player_id != session["player_id"]:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or forged session token"
        )

    return SessionVerifyResponse(
        valid=True,
        player_id=session["player_id"],
        name=session["name"]
    )


@router.post(
    "/signout",
    summary="Instant Sign-Out",
    description="Evicts the player session from server memory."
)
async def instant_sign_out(
    authorization: Optional[str] = Header(None),
    token: Optional[str] = Query(None)
) -> dict:
    auth_token = None
    if authorization and authorization.startswith("Bearer "):
        auth_token = authorization.split(" ")[1].strip()
    elif token:
        auth_token = token.strip()

    if auth_token:
        session = memory_store.get_session(auth_token)
        if session:
            memory_store._sessions.pop(auth_token, None)
            memory_store._player_id_to_session.pop(session["player_id"], None)

    return {"status": "ok", "message": "Signed out successfully"}
