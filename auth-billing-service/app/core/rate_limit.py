from slowapi import Limiter
from slowapi.util import get_remote_address
from app.core.config import settings
import logging

logger = logging.getLogger(__name__)

def get_user_id_or_ip(request):
    """
    Get user_id from JWT if authenticated, otherwise fall back to IP address.
    This allows per-user rate limiting for authenticated requests.
    """
    # Try to get user from request state (set by auth dependency)
    if hasattr(request.state, "user") and request.state.user:
        user_id = request.state.user.get("sub")
        if user_id:
            return f"user:{user_id}"

    # Fall back to IP address for unauthenticated requests
    return get_remote_address(request)

# Use Redis for rate limiting storage
# Falls back to memory:// if REDIS_URL is not available
try:
    storage_uri = settings.REDIS_URL
    logger.info(f"Rate limiter configured with Redis storage")
except Exception as e:
    storage_uri = "memory://"
    logger.warning(f"Rate limiter falling back to memory storage: {e}")

limiter = Limiter(
    key_func=get_user_id_or_ip,
    default_limits=["100/minute"],
    storage_uri=storage_uri,
)
