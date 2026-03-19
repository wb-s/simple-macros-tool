from typing import Annotated
from fastapi import APIRouter, Depends, HTTPException, Path, Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.dependencies import get_current_user
from app.core.rate_limit import limiter
from app.db.session import get_db
from app.cache.redis import get_redis
from app.entitlements.cache import get_cached, set_cached
from app.entitlements.schemas import EntitlementResponse
from app.entitlements.service import get_entitlements_for_user

router = APIRouter(prefix="/entitlements", tags=["entitlements"])

@router.get("/{app_key}", response_model=EntitlementResponse)
@limiter.limit("60/minute")
async def read_entitlements(
    request: Request,
    app_key: Annotated[str, Path(
        pattern=r"^[a-z0-9_]+$",
        min_length=1,
        max_length=50,
        description="Application key (lowercase alphanumeric and underscores only)"
    )],
    user=Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
    redis=Depends(get_redis),
):
    user_id = user["sub"]  # Supabase JWT subject (uuid)

    cached = await get_cached(redis, user_id, app_key)
    if cached:
        return cached

    payload = await get_entitlements_for_user(db, user_id, app_key)
    await set_cached(redis, user_id, app_key, payload)
    return payload
