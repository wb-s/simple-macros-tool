import logging
from contextlib import asynccontextmanager
from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from slowapi import _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded

from app.core.config import settings
from app.core.cors import setup_cors
from app.core.rate_limit import limiter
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

logging.basicConfig(
    level=getattr(logging, settings.LOG_LEVEL.upper(), logging.INFO),
    format="%(asctime)s %(levelname)s %(name)s: %(message)s",
)
logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Startup
    db_ssl = "disable" if settings.ENV == "dev" else "require"
    await init_db(settings.DATABASE_URL, ssl=db_ssl)  # hard dependency
    await init_redis(settings.REDIS_URL)          # soft dependency
    await init_arq()                              # soft dependency
    logger.info("Application startup complete (ENV=%s)", settings.ENV)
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
        logger.exception("Unhandled exception: %s", exc)
        return JSONResponse(status_code=500, content={"detail": "Internal server error"})

    # Rate limiting
    app.state.limiter = limiter
    app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)

    # CORS (only when origins configured)
    setup_cors(app)

    # Security headers
    app.add_middleware(SecurityHeadersMiddleware)

    # Routers
    app.include_router(health_router)
    app.include_router(settings_router)
    app.include_router(validation_router)
    app.include_router(workspaces_router)
    app.include_router(notes_router)
    app.include_router(entries_router)
    app.include_router(public_router)

    return app


app = create_app()
