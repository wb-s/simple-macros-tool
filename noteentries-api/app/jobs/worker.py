import dataclasses
import json
import logging
from arq.connections import RedisSettings
from app.core.config import settings
from app.db.pool import init_db, close_db, get_conn
from app.entries.parser import parse_raw_text, PARSE_VERSION

logger = logging.getLogger(__name__)


async def parse_entry(ctx: dict, entry_id: str) -> None:
    """
    ARQ job: fetch entry_raw, parse raw_text, upsert entry_parsed.
    Retried up to max_tries on failure.
    """
    import uuid

    eid = uuid.UUID(entry_id)

    async with get_conn() as conn:
        row = await conn.fetchrow(
            "SELECT id, note_id, workspace_id, raw_text, client_date FROM entry_raw WHERE id = $1",
            eid,
        )

    if not row:
        logger.warning("parse_entry: entry %s not found, skipping", entry_id)
        return

    parsed = parse_raw_text(row["raw_text"], reference_date=row["client_date"])

    parse_status = "ok" if not parsed.errors else "failed"
    parse_errors = [{"message": e} for e in parsed.errors] if parsed.errors else None

    # Convert dataclasses to plain dicts for JSONB storage
    exercises_data = (
        [dataclasses.asdict(e) for e in parsed.exercises] if parsed.exercises else None
    )
    meal_times_data = (
        [dataclasses.asdict(m) for m in parsed.meal_times] if parsed.meal_times else None
    )

    health_metrics_data = parsed.health_metrics if parsed.health_metrics else None

    async with get_conn() as conn:
        await conn.execute(
            """
            INSERT INTO entry_parsed
                (entry_id, note_id, workspace_id,
                 date, tags, notes,
                 entry_type, exercises, meal_times, health_metrics, general_notes,
                 parse_version, parsed_at, parse_status, parse_errors)
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, NOW(), $13, $14)
            ON CONFLICT (entry_id) DO UPDATE SET
                date           = EXCLUDED.date,
                tags           = EXCLUDED.tags,
                notes          = EXCLUDED.notes,
                entry_type     = EXCLUDED.entry_type,
                exercises      = EXCLUDED.exercises,
                meal_times     = EXCLUDED.meal_times,
                health_metrics = EXCLUDED.health_metrics,
                general_notes  = EXCLUDED.general_notes,
                parse_version  = EXCLUDED.parse_version,
                parsed_at      = EXCLUDED.parsed_at,
                parse_status   = EXCLUDED.parse_status,
                parse_errors   = EXCLUDED.parse_errors
            """,
            eid,
            row["note_id"],
            row["workspace_id"],
            parsed.date,
            json.dumps(parsed.tags or []),
            parsed.notes,
            parsed.entry_type,
            json.dumps(exercises_data),
            json.dumps(meal_times_data),
            json.dumps(health_metrics_data),
            json.dumps(parsed.general_notes or []),
            PARSE_VERSION,
            parse_status,
            json.dumps(parse_errors),
        )

    logger.info(
        "Parsed entry %s: status=%s type=%s date=%s",
        entry_id, parse_status, parsed.entry_type, parsed.date,
    )


async def startup(ctx: dict) -> None:
    db_ssl = "disable" if settings.ENV == "dev" else "require"
    await init_db(settings.DATABASE_URL, ssl=db_ssl)
    logger.info("Worker DB pool ready")


async def shutdown(ctx: dict) -> None:
    await close_db()
    logger.info("Worker DB pool closed")


def _redis_settings() -> RedisSettings:
    s = RedisSettings.from_dsn(settings.REDIS_URL)
    s.conn_timeout = 10
    s.conn_retries = 10
    s.conn_retry_delay = 2
    return s


class WorkerSettings:
    functions = [parse_entry]
    on_startup = startup
    on_shutdown = shutdown
    redis_settings = _redis_settings()
    max_jobs = 10
    job_timeout = 30
    max_tries = 3
    retry_on_exception = True
    health_check_interval = 30
