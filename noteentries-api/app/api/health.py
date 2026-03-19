from fastapi import APIRouter
from app.db.pool import get_pool
from app.cache.redis import get_redis

router = APIRouter()


@router.get("/health")
async def health_check():
    status = {"status": "ok", "db": "ok", "redis": "ok"}

    # Check DB
    try:
        pool = get_pool()
        async with pool.acquire() as conn:
            await conn.fetchval("SELECT 1")
    except Exception as exc:
        status["status"] = "degraded"
        status["db"] = f"error: {exc}"

    # Check Redis (soft dependency)
    redis = get_redis()
    if redis is None:
        status["redis"] = "unavailable"
    else:
        try:
            await redis.ping()
        except Exception as exc:
            status["redis"] = f"error: {exc}"

    return status
