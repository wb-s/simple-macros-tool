from slowapi import Limiter
from slowapi.util import get_remote_address
from starlette.requests import Request


def _get_user_key(request: Request) -> str:
    uid = request.headers.get("X-User-ID")
    return uid if uid else get_remote_address(request)


limiter = Limiter(key_func=_get_user_key, default_limits=["100/minute"])
