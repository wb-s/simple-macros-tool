import redis.asyncio as redis
from typing import Optional
from app.core.config import settings
import logging

logger = logging.getLogger(__name__)

_redis: Optional[redis.Redis] = None


async def init_redis() -> None:
    """
    Initialize Redis connection.
    Called once at app startup.
    """
    global _redis

    # Mask the URL for logging (hide password)
    redis_url = settings.REDIS_URL
    if "://" in redis_url and "@" in redis_url:
        scheme = redis_url.split("://")[0]
        host_part = redis_url.split("@")[-1]
        masked_url = f"{scheme}://***@{host_part}"
    else:
        masked_url = "***"

    logger.info(f"Initializing Redis connection to {masked_url}")

    try:
        _redis = redis.from_url(
            settings.REDIS_URL,
            decode_responses=True,
            socket_connect_timeout=5,
            socket_timeout=5,
            retry_on_timeout=True,
        )

        # Test connectivity
        ping_result = await _redis.ping()
        logger.info(f"✓ Redis connected successfully (ping={ping_result})")
        logger.info(f"✓ Redis will be used for: entitlements cache, rate limiting")

    except Exception as e:
        _redis = None
        logger.error(
            f"✗ Redis connection failed to {masked_url}",
            exc_info=True,
        )
        logger.warning(
            "⚠ Continuing without Redis cache. Check REDIS_URL environment variable."
        )


def get_redis() -> Optional[redis.Redis]:
    """
    Returns Redis client if available, else None.
    Callers must handle None safely.
    """
    return _redis
