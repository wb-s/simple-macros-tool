import logging
from arq import create_pool
from arq.connections import RedisSettings, ArqRedis
from app.core.config import settings

logger = logging.getLogger(__name__)

_arq_pool: ArqRedis | None = None


async def init_arq() -> None:
    global _arq_pool
    try:
        redis_settings = RedisSettings.from_dsn(settings.REDIS_URL)
        _arq_pool = await create_pool(redis_settings)
        logger.info("ARQ pool initialized")
    except Exception as exc:
        logger.warning("ARQ unavailable (soft dependency): %s", exc)
        _arq_pool = None


async def close_arq() -> None:
    global _arq_pool
    if _arq_pool:
        await _arq_pool.aclose()
        _arq_pool = None
        logger.info("ARQ pool closed")


async def enqueue_parse(entry_id: str) -> None:
    if _arq_pool is None:
        logger.warning("ARQ pool not available; skipping parse enqueue for %s", entry_id)
        return
    await _arq_pool.enqueue_job("parse_entry", entry_id)
