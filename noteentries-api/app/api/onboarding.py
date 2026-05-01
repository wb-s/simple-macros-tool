"""
POST /onboarding/setup

Idempotent endpoint that ensures the user has sample entries in their
Meals and Workouts workspaces so the tutorial has real content to show.
Returns workspace/note/entry IDs needed for tutorial navigation.
"""
import uuid
from datetime import datetime, timezone
from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, Field
from app.auth.dependencies import get_current_user
from app.core.rate_limit import limiter
from app.db.pool import get_conn
from app.jobs.queue import enqueue_parse

router = APIRouter(prefix="/onboarding", tags=["onboarding"])


class OnboardingSetupBody(BaseModel):
    client_date: str | None = Field(default=None, pattern=r'^\d{4}-\d{2}-\d{2}$')


async def _ensure_workspace_and_note(conn, user_id: uuid.UUID, ws_name: str) -> tuple[uuid.UUID, uuid.UUID]:
    """Return (workspace_id, note_id) for workspace named ws_name, creating if needed."""
    ws_row = await conn.fetchrow(
        "SELECT id FROM workspaces WHERE user_id = $1 AND name = $2",
        user_id, ws_name,
    )
    if ws_row:
        ws_id = ws_row["id"]
    else:
        ws_row = await conn.fetchrow(
            "INSERT INTO workspaces (user_id, name) VALUES ($1, $2) RETURNING id",
            user_id, ws_name,
        )
        ws_id = ws_row["id"]

    note_name = datetime.now(timezone.utc).strftime("%B %Y")
    note_row = await conn.fetchrow(
        "SELECT id FROM notes WHERE workspace_id = $1 AND user_id = $2 AND name = $3",
        ws_id, user_id, note_name,
    )
    if note_row:
        note_id = note_row["id"]
    else:
        note_row = await conn.fetchrow(
            "INSERT INTO notes (workspace_id, user_id, name) VALUES ($1, $2, $3) RETURNING id",
            ws_id, user_id, note_name,
        )
        note_id = note_row["id"]

    return ws_id, note_id


async def _ensure_sample_entry(
    conn, user_id: uuid.UUID, ws_id: uuid.UUID, note_id: uuid.UUID,
    sample_text: str, client_date,
) -> uuid.UUID:
    """Insert the sample entry if the note has no entries yet. Returns entry_id.

    Idempotency is note-level: any existing entry means setup already ran.
    In normal operation onboarding_setup is called exactly once per user
    (AppShell mounts once; loadAll runs once), so this guard is a safety
    net rather than a routine code path.
    """
    existing = await conn.fetchrow(
        "SELECT id FROM entry_raw WHERE note_id = $1 LIMIT 1",
        note_id,
    )
    if existing:
        return existing["id"]

    entry_id = uuid.uuid4()
    await conn.execute(
        """
        INSERT INTO entry_raw
            (id, note_id, workspace_id, user_id, raw_text, position, collapsed, client_date)
        VALUES ($1, $2, $3, $4, $5, 0, FALSE, $6)
        """,
        entry_id, note_id, ws_id, user_id, sample_text, client_date,
    )
    await conn.execute(
        """
        INSERT INTO entry_parsed (entry_id, note_id, workspace_id, parse_status)
        VALUES ($1, $2, $3, 'pending')
        ON CONFLICT (entry_id) DO NOTHING
        """,
        entry_id, note_id, ws_id,
    )
    return entry_id


@router.post("/setup")
@limiter.limit("5/minute")
async def onboarding_setup(
    request: Request,
    body: OnboardingSetupBody,
    user_id: str = Depends(get_current_user),
):
    uid = uuid.UUID(user_id)

    date_str = body.client_date or datetime.now(timezone.utc).strftime("%Y-%m-%d")
    client_date = datetime.strptime(date_str, "%Y-%m-%d").date()

    meal_sample = (
        f"{date_str}\n"
        "Breakfast: 2 scrambled eggs, toast with butter, black coffee\n"
        "Lunch\n"
        "Peanut butter and jelly sandwich: 300 calories"
    )
    workout_sample = (
        f"{date_str}\n"
        "Bench press 3x10 @ 135lb\n"
        "Squat 3x8 @ 185lb\n"
        "Deadlift 1x5 @ 225lb"
    )

    # Derive a stable 64-bit lock key from the user UUID. The lower 64 bits of
    # the 128-bit UUID give a well-distributed positive integer. Collision
    # probability between any two users is ~1 in 2^63 — negligible, and the
    # only effect of a collision would be unnecessary serialization, not
    # incorrect data. The lock is transaction-scoped and releases automatically.
    lock_key = uid.int & 0x7FFFFFFFFFFFFFFF

    async with get_conn() as conn:
        async with conn.transaction():
            await conn.execute("SELECT pg_advisory_xact_lock($1)", lock_key)

            meals_ws_id, meals_note_id = await _ensure_workspace_and_note(conn, uid, "Meals")
            workouts_ws_id, workouts_note_id = await _ensure_workspace_and_note(conn, uid, "Workouts")

            meal_entry_id = await _ensure_sample_entry(
                conn, uid, meals_ws_id, meals_note_id, meal_sample, client_date
            )
            workout_entry_id = await _ensure_sample_entry(
                conn, uid, workouts_ws_id, workouts_note_id, workout_sample, client_date
            )

    # Enqueue parsing for sample entries (best-effort)
    try:
        await enqueue_parse(str(meal_entry_id))
        await enqueue_parse(str(workout_entry_id))
    except Exception:
        pass

    return {
        "meals_workspace_id": str(meals_ws_id),
        "meals_note_id": str(meals_note_id),
        "meal_entry_id": str(meal_entry_id),
        "workouts_workspace_id": str(workouts_ws_id),
        "workouts_note_id": str(workouts_note_id),
        "workout_entry_id": str(workout_entry_id),
    }
