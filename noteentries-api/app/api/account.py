import logging
import httpx
from fastapi import APIRouter, Depends, HTTPException, Request, status

from app.auth.dependencies import get_current_user
from app.core.config import settings
from app.core.rate_limit import limiter

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/account", tags=["account"])


@router.delete("", status_code=status.HTTP_204_NO_CONTENT)
@limiter.limit("5/minute")
async def delete_account(
    request: Request,
    user_id: str = Depends(get_current_user),
):
    """
    Permanently deletes the authenticated user's account.

    Security:
    - user_id is derived exclusively from the verified JWT (get_current_user),
      never from request body — prevents IDOR.
    - Deletion is performed server-side using the Supabase service role key,
      which never leaves the backend.
    - Rate limited to 5/minute per user.
    - The cascade FK (migration 007) handles wiping all user data automatically.
    """
    if not settings.SUPABASE_URL or not settings.SUPABASE_SERVICE_ROLE_KEY:
        if settings.ENV == "dev":
            logger.info("Dev mode: skipping Supabase account deletion for user %s", user_id)
            return
        raise HTTPException(
            status_code=status.HTTP_501_NOT_IMPLEMENTED,
            detail="Account deletion is not configured",
        )

    url = f"{settings.SUPABASE_URL}/auth/v1/admin/users/{user_id}"
    headers = {
        "apikey": settings.SUPABASE_SERVICE_ROLE_KEY,
        "Authorization": f"Bearer {settings.SUPABASE_SERVICE_ROLE_KEY}",
    }

    async with httpx.AsyncClient() as client:
        response = await client.delete(url, headers=headers)

    if response.status_code not in (200, 204):
        logger.error(
            "Supabase admin delete failed for user %s: %s %s",
            user_id, response.status_code, response.text,
        )
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to delete account",
        )

    logger.info("Account deleted: %s", user_id)
