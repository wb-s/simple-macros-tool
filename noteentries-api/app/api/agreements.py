import logging
from fastapi import APIRouter, Depends, Request, status

from app.auth.dependencies import get_current_user
from app.core.config import settings
from app.core.rate_limit import limiter
from app.db.pool import get_conn

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/agreements", tags=["agreements"])


@router.get("/status")
@limiter.limit("30/minute")
async def get_agreement_status(
    request: Request,
    user_id: str = Depends(get_current_user),
):
    """
    Returns whether the authenticated user has accepted the current
    TOS and Privacy Policy versions. If either version has been bumped
    since the user last accepted, accepted=false is returned and the
    gate modal re-appears.
    """
    async with get_conn() as conn:
        row = await conn.fetchrow(
            "SELECT tos_version, privacy_version FROM user_agreements WHERE user_id = $1",
            user_id,
        )
    if row is None:
        accepted = False
    else:
        accepted = (
            row["tos_version"] == settings.TOS_VERSION
            and row["privacy_version"] == settings.PRIVACY_VERSION
        )
    return {
        "accepted": accepted,
        "tos_version": settings.TOS_VERSION,
        "privacy_version": settings.PRIVACY_VERSION,
    }


@router.post("/accept", status_code=status.HTTP_204_NO_CONTENT)
@limiter.limit("10/minute")
async def accept_agreements(
    request: Request,
    user_id: str = Depends(get_current_user),
):
    """
    Records that the authenticated user has accepted the current
    TOS and Privacy Policy versions. Upserts so re-acceptance on a
    version bump updates the existing row.
    """
    async with get_conn() as conn:
        await conn.execute(
            """
            INSERT INTO user_agreements (user_id, tos_version, privacy_version, accepted_at)
            VALUES ($1, $2, $3, NOW())
            ON CONFLICT (user_id) DO UPDATE
              SET tos_version     = EXCLUDED.tos_version,
                  privacy_version = EXCLUDED.privacy_version,
                  accepted_at     = EXCLUDED.accepted_at
            """,
            user_id,
            settings.TOS_VERSION,
            settings.PRIVACY_VERSION,
        )
    logger.info(
        "Agreements accepted: user=%s tos=%s privacy=%s",
        user_id, settings.TOS_VERSION, settings.PRIVACY_VERSION,
    )
