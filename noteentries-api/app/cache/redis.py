import logging
import redis.asyncio as aioredis
from redis.asyncio import Redis

logger = logging.getLogger(__name__)

_redis: Redis | None = None


async def init_redis(redis_url: str) -> None:
    global _redis
    try:
        _redis = aioredis.from_url(
            redis_url,
            socket_connect_timeout=5,
            socket_timeout=5,
            decode_responses=True,
        )
        await _redis.ping()
        logger.info("Redis connection established")
    except Exception as exc:
        logger.warning("Redis unavailable (soft dependency): %s", exc)
        _redis = None


async def close_redis() -> None:
    global _redis
    if _redis:
        await _redis.aclose()
        _redis = None
        logger.info("Redis connection closed")


def get_redis() -> Redis | None:
    return _redis
