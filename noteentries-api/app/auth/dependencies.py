import logging
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.core.config import settings
from app.auth.supabase_jwks import verify_jwt

logger = logging.getLogger(__name__)

security = HTTPBearer(auto_error=False)


async def get_current_user(
    credentials: HTTPAuthorizationCredentials = Depends(security),
) -> str:
    """
    Validates a Supabase Bearer JWT and returns the user's UUID (payload sub).
    Dev mode: falls back to DEV_DEFAULT_USER_ID when no token is provided,
              so local development works without a live Supabase project.
    Prod mode: strict — 401 if token is missing or invalid.
    """
    if credentials is None:
        if settings.ENV == "dev":
            logger.debug("No Authorization header; using dev default user")
            return settings.DEV_DEFAULT_USER_ID
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing Authorization header",
        )

    try:
        payload = verify_jwt(credentials.credentials)
    except Exception as exc:
        logger.warning("JWT validation failed: %s", exc)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired authentication token",
        )

    if "sub" not in payload:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid token payload",
        )

    return payload["sub"]
