from slowapi import Limiter
from slowapi.util import get_remote_address
from starlette.requests import Request
import jwt as _jwt
from app.core.config import settings


def _get_user_key(request: Request) -> str:
    auth = request.headers.get("Authorization", "")
    if auth.startswith("Bearer "):
        token = auth[7:]
        try:
            payload = _jwt.decode(token, options={"verify_signature": False})
            sub = payload.get("sub")
            if sub:
                return sub
        except Exception:
            pass
    return get_remote_address(request)


limiter = Limiter(
    key_func=_get_user_key,
    default_limits=["100/minute"],
    storage_uri=settings.REDIS_URL,
)
