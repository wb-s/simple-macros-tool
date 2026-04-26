"""
POST /onboarding/setup

Idempotent endpoint that ensures the user has sample entries in their
Meals and Workouts workspaces so the tutorial has real content to show.
Returns workspace/note/entry IDs needed for tutorial navigation.
"""
import uuid
from datetime import datetime, timezone
from fastapi import APIRouter, Depends
from app.auth.dependencies import get_current_user
from app.db.pool import get_conn
from app.jobs.queue import enqueue_parse

router = APIRouter(prefix="/onboarding", tags=["onboarding"])

_WORKOUT_SAMPLE = "Bench press 3x10 @ 135lb, squat 3x8 @ 185lb, deadlift 1x5 @ 225lb"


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
    conn, user_id: uuid.UUID, ws_id: uuid.UUID, note_id: uuid.UUID, sample_text: str
) -> uuid.UUID:
    """Insert sample entry if the note has no entries yet. Returns entry_id.

    Idempotency is note-level (any existing entry = already set up) rather than
    text-level, so a date header in the sample text doesn't break re-runs.
    """
    today = datetime.now(timezone.utc).date()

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
        entry_id, note_id, ws_id, user_id, sample_text, today,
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
async def onboarding_setup(user_id: str = Depends(get_current_user)):
    uid = uuid.UUID(user_id)

    today_str = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    meal_sample = (
        f"{today_str}\n"
        "Breakfast: 2 scrambled eggs, toast with butter, black coffee\n"
        "Lunch: Peanut butter and jelly sandwich"
    )

    async with get_conn() as conn:
        meals_ws_id, meals_note_id = await _ensure_workspace_and_note(conn, uid, "Meals")
        workouts_ws_id, workouts_note_id = await _ensure_workspace_and_note(conn, uid, "Workouts")

        meal_entry_id = await _ensure_sample_entry(
            conn, uid, meals_ws_id, meals_note_id, meal_sample
        )
        workout_entry_id = await _ensure_sample_entry(
            conn, uid, workouts_ws_id, workouts_note_id, _WORKOUT_SAMPLE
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
