import time
import jwt
from jwt import PyJWK
from fastapi import HTTPException
import requests

from app.core.config import settings

_JWKS_CACHE = None
_JWKS_CACHE_EXP = 0


def _get_jwks(force: bool = False):
    global _JWKS_CACHE, _JWKS_CACHE_EXP

    now = time.time()
    if not force and _JWKS_CACHE and now < _JWKS_CACHE_EXP:
        return _JWKS_CACHE

    url = f"{settings.SUPABASE_URL}/auth/v1/.well-known/jwks.json"
    resp = requests.get(url, timeout=5)
    resp.raise_for_status()

    data = resp.json()
    _JWKS_CACHE = data
    _JWKS_CACHE_EXP = now + 3600  # cache 1 hour
    return data


def verify_jwt(token: str) -> dict:
    jwks = _get_jwks()

    unverified_header = jwt.get_unverified_header(token)
    kid = unverified_header["kid"]

    key = next((k for k in jwks["keys"] if k["kid"] == kid), None)
    if key is None:
        # kid not in cache — Supabase may have rotated keys; force refresh once
        jwks = _get_jwks(force=True)
        key = next((k for k in jwks["keys"] if k["kid"] == kid), None)
    if key is None:
        raise HTTPException(status_code=401, detail="Unknown JWT key ID")

    public_key = PyJWK(key).key

    payload = jwt.decode(
        token,
        public_key,
        algorithms=["ES256"],
        audience="authenticated",
        issuer=f"{settings.SUPABASE_URL}/auth/v1",
    )

    return payload
