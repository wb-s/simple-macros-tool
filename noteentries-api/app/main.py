import logging
from contextlib import asynccontextmanager
from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from slowapi.errors import RateLimitExceeded

from app.core.config import settings
from app.core.cors import setup_cors
from app.core.logging_config import configure_logging
from app.core.rate_limit import limiter
from app.core.request_logging import RequestLoggingMiddleware
from app.core.security_headers import SecurityHeadersMiddleware
from app.db.pool import init_db, close_db
from app.cache.redis import init_redis, close_redis
from app.jobs.queue import init_arq, close_arq
from app.api.health import router as health_router
from app.api.settings import router as settings_router
from app.api.validation import router as validation_router
from app.api.workspaces import router as workspaces_router
from app.api.notes import router as notes_router
from app.api.entries import router as entries_router
from app.api.public import router as public_router
from app.api.account import router as account_router
from app.api.ai import router as ai_router
from app.api.agreements import router as agreements_router
from app.api.export import router as export_router
from app.api.onboarding import router as onboarding_router
from app.api.feedback import router as feedback_router

configure_logging(settings.ENV, settings.LOG_LEVEL)
logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Startup
    db_ssl = "disable" if settings.ENV == "dev" else "require"
    await init_db(settings.DATABASE_URL, ssl=db_ssl)  # hard dependency
    await init_redis(settings.REDIS_URL)          # soft dependency
    await init_arq()                              # soft dependency
    logger.info("Application startup complete", extra={"env": settings.ENV})
    yield
    # Shutdown
    await close_arq()
    await close_redis()
    await close_db()
    logger.info("Application shutdown complete")


def create_app() -> FastAPI:
    docs_url = "/docs" if settings.ENV != "prod" else None
    redoc_url = "/redoc" if settings.ENV != "prod" else None

    app = FastAPI(
        title="noteentries-api",
        version="0.1.0",
        lifespan=lifespan,
        docs_url=docs_url,
        redoc_url=redoc_url,
    )

    # Global exception handler — ensures unhandled errors return JSON and
    # flow through the CORS middleware (exceptions that propagate uncaught
    # bypass CORS middleware and the browser sees a CORS error instead of 500)
    @app.exception_handler(Exception)
    async def unhandled_exception_handler(request: Request, exc: Exception):
        logger.exception("Unhandled exception", exc_info=exc)
        return JSONResponse(status_code=500, content={"detail": "Internal server error"})

    # Rate limiting — custom handler logs abuse before returning 429
    app.state.limiter = limiter

    @app.exception_handler(RateLimitExceeded)
    async def rate_limit_handler(request: Request, exc: RateLimitExceeded):
        logger.warning(
            "Rate limit exceeded",
            extra={
                "path": request.url.path,
                "remote_addr": request.client.host if request.client else None,
                "limit": str(exc.limit),
            },
        )
        return JSONResponse(
            status_code=429,
            content={"detail": f"Rate limit exceeded: {exc.limit}"},
        )

    # CORS (only when origins configured)
    setup_cors(app)

    # Security headers
    app.add_middleware(SecurityHeadersMiddleware)

    # Request logging — outermost so it times the full request including all middleware
    app.add_middleware(RequestLoggingMiddleware)

    # Routers
    app.include_router(health_router)
    app.include_router(settings_router)
    app.include_router(validation_router)
    app.include_router(workspaces_router)
    app.include_router(notes_router)
    app.include_router(entries_router)
    app.include_router(public_router)
    app.include_router(account_router)
    app.include_router(ai_router)
    app.include_router(agreements_router)
    app.include_router(export_router)
    app.include_router(onboarding_router)
    app.include_router(feedback_router)

    return app


app = create_app()
