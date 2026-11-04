from fastapi import APIRouter
from app.api.v1.endpoints import auth, rooms, health
from app.api.v1.websockets import gateway

api_v1_router = APIRouter()

# Include REST Routers
api_v1_router.include_router(auth.router)
api_v1_router.include_router(rooms.router)
api_v1_router.include_router(health.router)

# Include WebSocket Gateway Router
api_v1_router.include_router(gateway.router)
