from fastapi import APIRouter, HTTPException
from sqlalchemy import text
from app.cache.redis import get_redis
from app.db.session import AsyncSessionLocal
from app.core.config import settings
import logging
import time

router = APIRouter()
logger = logging.getLogger(__name__)


@router.get("/health")
async def health():
    # DB check (lightweight)
    db_status = "ok"
    db_error = None
    try:
        async with AsyncSessionLocal() as session:
            await session.execute(text("SELECT 1"))
    except Exception as e:
        db_status = "unavailable"
        db_error = str(e)
        logger.error(f"Database health check failed: {e}")

    # Redis check with actual ping
    redis_client = get_redis()
    redis_status = "unavailable"
    redis_error = None
    redis_url_masked = None

    if redis_client:
        try:
            await redis_client.ping()
            redis_status = "ok"
            # Mask the Redis URL for security (show only scheme and host)
            redis_url = settings.REDIS_URL
            if "://" in redis_url:
                scheme = redis_url.split("://")[0]
                host_part = redis_url.split("://")[1].split("@")[-1].split("/")[0]
                redis_url_masked = f"{scheme}://***@{host_part}"
        except Exception as e:
            redis_status = "error"
            redis_error = str(e)
            logger.error(f"Redis health check failed: {e}")
    else:
        redis_error = "Redis client not initialized"
        logger.warning("Redis client not initialized")

    response = {
        "status": "ok" if db_status == "ok" else "degraded",
        "db": {
            "status": db_status,
        },
        "redis": {
            "status": redis_status,
            "url": redis_url_masked,
        },
    }

    # Add error details if any
    if db_error:
        response["db"]["error"] = db_error
    if redis_error:
        response["redis"]["error"] = redis_error

    return response


@router.get("/redis-test")
async def redis_test():
    """
    Test Redis connectivity by performing actual read/write operations.
    This endpoint helps verify Redis is properly configured and receiving traffic.
    """
    redis_client = get_redis()

    if not redis_client:
        raise HTTPException(
            status_code=503,
            detail="Redis client not initialized. Check REDIS_URL configuration and startup logs."
        )

    test_key = "health:test:timestamp"
    test_value = str(time.time())

    try:
        # Test PING
        ping_result = await redis_client.ping()
        logger.info(f"Redis PING successful: {ping_result}")

        # Test SET
        await redis_client.set(test_key, test_value, ex=60)
        logger.info(f"Redis SET successful: {test_key}={test_value}")

        # Test GET
        retrieved_value = await redis_client.get(test_key)
        logger.info(f"Redis GET successful: {test_key}={retrieved_value}")

        # Test DELETE
        await redis_client.delete(test_key)
        logger.info(f"Redis DELETE successful: {test_key}")

        return {
            "status": "success",
            "message": "Redis is working correctly",
            "operations": {
                "ping": ping_result,
                "set": "ok",
                "get": "ok",
                "delete": "ok",
            },
            "test_value_written": test_value,
            "test_value_read": retrieved_value,
            "values_match": test_value == retrieved_value,
        }

    except Exception as e:
        logger.error(f"Redis test failed: {e}", exc_info=True)
        raise HTTPException(
            status_code=503,
            detail=f"Redis operation failed: {str(e)}"
        )
