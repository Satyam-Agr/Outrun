import asyncio
import logging
from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.core.config import settings
from app.api.v1.router import api_v1_router
from app.api.v1.websockets.gateway import websocket_gateway
from app.services.memory_store import memory_store

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s"
)
logger = logging.getLogger("runs.server")


async def periodic_memory_pruner():
    """
    Background worker that runs every 60 seconds to prune stale/abandoned
    in-memory sessions and rooms, keeping memory footprint tightly bounded.
    """
    logger.info("⚡ In-memory garbage collection scheduler started.")
    try:
        while True:
            await asyncio.sleep(settings.PRUNING_INTERVAL_SECONDS)
            result = memory_store.prune_stale_data()
            if result["pruned_sessions"] > 0 or result["pruned_rooms"] > 0:
                logger.info(
                    f"🧹 Memory pruned: {result['pruned_sessions']} sessions, "
                    f"{result['pruned_rooms']} rooms freed."
                )
    except asyncio.CancelledError:
        logger.info("Memory pruner stopped.")


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Lifespan event handler for startup & shutdown."""
    pruner_task = asyncio.create_task(periodic_memory_pruner())
    logger.info(f"🚀 {settings.PROJECT_NAME} v{settings.VERSION} online.")
    yield
    pruner_task.cancel()
    # Stop any active room loops
    for room in memory_store.list_rooms():
        room.stop_game_loop()
    logger.info("💤 Server shutdown completed.")


def create_application() -> FastAPI:
    """FastAPI Application Factory."""
    app = FastAPI(
        title=settings.PROJECT_NAME,
        version=settings.VERSION,
        description=(
            "Server-authoritative in-memory game server for RUNS Urban GPS Manhunt. "
            "Features instant name-only sign-ins, zero database dependencies, "
            "memory-efficient state pruning, and real-time WebSocket communication."
        ),
        lifespan=lifespan,
        docs_url="/docs",
        redoc_url="/redoc"
    )

    # Configure CORS
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.CORS_ORIGINS,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    # Mount API v1 router
    app.include_router(api_v1_router, prefix=settings.API_V1_STR)

    # Root WebSocket alias for convenience (ws://localhost:8000/ws)
    app.add_api_websocket_route("/ws", websocket_gateway)

    @app.get("/", tags=["Root"])
    async def root_status():
        return {
            "name": settings.PROJECT_NAME,
            "version": settings.VERSION,
            "status": "online",
            "docs": "/docs",
            "api_v1": settings.API_V1_STR,
            "memory_metrics": f"{settings.API_V1_STR}/health"
        }

    return app


app = create_application()


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(
        "app.main:app",
        host=settings.HOST,
        port=settings.PORT,
        reload=True
    )
