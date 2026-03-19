import json
from typing import Optional

CACHE_TTL_SECONDS = 60

def cache_key(user_id: str, app_key: str) -> str:
    return f"entitlements:{app_key}:{user_id}"

async def get_cached(redis, user_id: str, app_key: str) -> Optional[dict]:
    if not redis:
        return None
    raw = await redis.get(cache_key(user_id, app_key))
    if not raw:
        return None
    return json.loads(raw)

async def set_cached(redis, user_id: str, app_key: str, payload: dict) -> None:
    if not redis:
        return
    await redis.set(cache_key(user_id, app_key), json.dumps(payload), ex=CACHE_TTL_SECONDS)
