from fastapi import APIRouter
from app.models.game import HealthResponse, MemoryMetrics
from app.services.memory_store import memory_store
from app.core.config import settings

router = APIRouter(prefix="/health", tags=["Health & Memory Diagnostics"])


@router.get(
    "",
    response_model=HealthResponse,
    summary="System Health & Memory Telemetry",
    description="Returns live system health and in-memory footprint metrics (RSS MB, active rooms, players, sessions)."
)
async def health_check() -> HealthResponse:
    metrics = memory_store.get_memory_metrics()
    return HealthResponse(
        status="healthy",
        version=settings.VERSION,
        memory=MemoryMetrics(**metrics)
    )


@router.post(
    "/prune",
    summary="Trigger In-Memory Garbage Collection",
    description="Manually triggers TTL pruning of abandoned rooms and idle sessions to release memory."
)
async def trigger_pruning() -> dict:
    prune_result = memory_store.prune_stale_data()
    metrics = memory_store.get_memory_metrics()
    return {
        "status": "pruning_complete",
        "pruned": prune_result,
        "current_metrics": metrics
    }
