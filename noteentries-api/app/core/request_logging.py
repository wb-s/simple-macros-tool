import logging
import time
import uuid

from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request

logger = logging.getLogger("app.requests")

# Requests slower than this threshold emit a WARNING instead of INFO
SLOW_REQUEST_THRESHOLD_MS = 2000


class RequestLoggingMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next):
        # Honour an incoming X-Request-ID (e.g. from a load balancer) or generate one
        request_id = request.headers.get("X-Request-ID") or str(uuid.uuid4())
        start = time.monotonic()

        response = await call_next(request)

        duration_ms = round((time.monotonic() - start) * 1000)

        log_data = {
            "request_id": request_id,
            "method": request.method,
            "path": request.url.path,
            "status_code": response.status_code,
            "duration_ms": duration_ms,
            "remote_addr": request.client.host if request.client else None,
        }

        if duration_ms > SLOW_REQUEST_THRESHOLD_MS:
            log_data["slow_request"] = True
            logger.warning("slow request", extra=log_data)
        elif response.status_code >= 500:
            logger.error("request", extra=log_data)
        elif response.status_code >= 400:
            logger.warning("request", extra=log_data)
        else:
            logger.info("request", extra=log_data)

        # Return the request ID to the client for correlation
        response.headers["X-Request-ID"] = request_id
        return response
