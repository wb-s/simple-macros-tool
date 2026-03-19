from fastapi import FastAPI
from slowapi import _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded
from app.api.health import router as health_router
from app.core.config import settings
from app.core.cors import setup_cors
from app.core.rate_limit import limiter
from app.cache.redis import init_redis
from app.db.session import init_db
import logging
from app.api.entitlements import router as entitlements_router


logger = logging.getLogger(__name__)


def create_app() -> FastAPI:
    # Disable API docs in production
    docs_url = "/docs" if settings.ENV == "dev" else None
    redoc_url = "/redoc" if settings.ENV == "dev" else None

    app = FastAPI(
        title="Auth Billing Service",
        version="0.1.0",
        docs_url=docs_url,
        redoc_url=redoc_url,
    )

    # Add rate limiter
    app.state.limiter = limiter
    app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)

    # Setup CORS
    setup_cors(app)

    # Force config validation
    _ = settings

    @app.on_event("startup")
    async def startup():
        logger.info("Starting auth-billing service")

        # Hard dependency
        await init_db()

        # Soft dependency (Phase 1)
        await init_redis()

    app.include_router(health_router, tags=["health"])
    app.include_router(entitlements_router, tags=["entitlements"])

    return app


app = create_app()
