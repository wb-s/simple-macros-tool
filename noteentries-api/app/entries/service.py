import uuid
import logging
from datetime import date as _date
from fastapi import HTTPException
from app.db.pool import get_conn


def _parse_uuid(value: str, label: str = "id") -> uuid.UUID:
    try:
        return uuid.UUID(value)
    except (ValueError, AttributeError):
        raise HTTPException(status_code=400, detail=f"Invalid {label}")
from app.entries.schemas import (
    SyncRequest, SyncResponse, EntryOut, EntryIn, ParsedFieldsOut,
    ExerciseEntryOut, SetDataOut, MealTimeEntryOut, FoodItemOut,
)
from app.jobs.queue import enqueue_parse

logger = logging.getLogger(__name__)

# Columns fetched from entry_parsed in every query
_PARSED_COLS = (
    "entry_id, date, tags, notes, parse_status, parse_errors, parsed_at, "
    "entry_type, exercises, meal_times, health_metrics, general_notes"
)


async def _verify_workspace(conn, workspace_id: uuid.UUID, user_id: uuid.UUID) -> None:
    workspace = await conn.fetchrow(
        "SELECT id FROM workspaces WHERE id = $1 AND user_id = $2",
        workspace_id,
        user_id,
    )
    if not workspace:
        raise HTTPException(status_code=404, detail="Workspace not found")


async def _verify_note(
    conn, note_id: uuid.UUID, workspace_id: uuid.UUID, user_id: uuid.UUID
) -> None:
    note = await conn.fetchrow(
        "SELECT id FROM notes WHERE id = $1 AND workspace_id = $2 AND user_id = $3",
        note_id,
        workspace_id,
        user_id,
    )
    if not note:
        raise HTTPException(status_code=404, detail="Note not found")


def _build_parsed_out(parsed_row) -> ParsedFieldsOut:
    """Convert a DB row from entry_parsed into a ParsedFieldsOut."""
    exercises = []
    if parsed_row["exercises"]:
        for ex in parsed_row["exercises"]:
            exercises.append(ExerciseEntryOut(
                name=ex.get("name", ""),
                inline_note=ex.get("inline_note"),
                sets=[SetDataOut(**s) for s in ex.get("sets", [])],
            ))

    meal_times = []
    if parsed_row["meal_times"]:
        for mt in parsed_row["meal_times"]:
            meal_times.append(MealTimeEntryOut(
                label=mt.get("label", ""),
                foods=[FoodItemOut(**f) for f in mt.get("foods", [])],
            ))

    return ParsedFieldsOut(
        date=parsed_row["date"],
        tags=list(parsed_row["tags"] or []),
        notes=parsed_row["notes"],
        parse_status=parsed_row["parse_status"],
        parse_errors=parsed_row["parse_errors"],
        parsed_at=parsed_row["parsed_at"],
        entry_type=parsed_row["entry_type"],
        exercises=exercises,
        meal_times=meal_times,
        health_metrics=dict(parsed_row["health_metrics"] or {}),
        general_notes=list(parsed_row["general_notes"] or []),
    )


def _row_to_entry_out(raw_row, parsed_row=None) -> EntryOut:
    return EntryOut(
        id=raw_row["id"],
        note_id=raw_row["note_id"],
        workspace_id=raw_row["workspace_id"],
        raw_text=raw_row["raw_text"],
        position=raw_row["position"],
        collapsed=raw_row["collapsed"],
        created_at=raw_row["created_at"],
        updated_at=raw_row["updated_at"],
        parsed=_build_parsed_out(parsed_row) if parsed_row else None,
    )


async def list_entries(
    user_id: str, workspace_id: str, note_id: str
) -> list[EntryOut]:
    uid = uuid.UUID(user_id)
    wid = _parse_uuid(workspace_id, "workspace_id")
    nid = _parse_uuid(note_id, "note_id")
    async with get_conn() as conn:
        await _verify_workspace(conn, wid, uid)
        await _verify_note(conn, nid, wid, uid)
        raw_rows = await conn.fetch(
            "SELECT id, note_id, workspace_id, user_id, raw_text, position, collapsed, "
            "created_at, updated_at FROM entry_raw "
            "WHERE note_id = $1 ORDER BY position ASC",
            nid,
        )
        if not raw_rows:
            return []
        entry_ids = [r["id"] for r in raw_rows]
        parsed_rows = await conn.fetch(
            f"SELECT {_PARSED_COLS} FROM entry_parsed WHERE entry_id = ANY($1::uuid[])",
            entry_ids,
        )
    parsed_map = {r["entry_id"]: r for r in parsed_rows}
    return [_row_to_entry_out(r, parsed_map.get(r["id"])) for r in raw_rows]


async def sync_entries(
    user_id: str, workspace_id: str, note_id: str, body: SyncRequest,
) -> SyncResponse:
    if len(body.entries) > 500:
        raise HTTPException(status_code=400, detail="Entry limit reached (500)")

    uid = uuid.UUID(user_id)
    wid = _parse_uuid(workspace_id, "workspace_id")
    nid = _parse_uuid(note_id, "note_id")

    client_date = _date.fromisoformat(body.client_date) if body.client_date else None

    async with get_conn() as conn:
        await _verify_workspace(conn, wid, uid)
        await _verify_note(conn, nid, wid, uid)

        async with conn.transaction():
            incoming_ids = [uuid.UUID(str(e.id)) for e in body.entries]

            existing_rows = await conn.fetch(
                "SELECT id, raw_text FROM entry_raw WHERE note_id = $1",
                nid,
            )
            existing_text_map = {r["id"]: r["raw_text"] for r in existing_rows}

            # Delete entries not in the incoming set
            if incoming_ids:
                await conn.execute(
                    "DELETE FROM entry_raw WHERE note_id = $1 AND id != ALL($2::uuid[])",
                    nid,
                    incoming_ids,
                )
            else:
                await conn.execute("DELETE FROM entry_raw WHERE note_id = $1", nid)

            entries_to_parse: list[uuid.UUID] = []

            for position, entry in enumerate(body.entries):
                entry_id = uuid.UUID(str(entry.id))
                old_text = existing_text_map.get(entry_id)
                text_changed = old_text != entry.text

                await conn.execute(
                    """
                    INSERT INTO entry_raw
                        (id, note_id, workspace_id, user_id, raw_text, position, collapsed, client_date)
                    VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
                    ON CONFLICT (id) DO UPDATE SET
                        raw_text    = EXCLUDED.raw_text,
                        position    = EXCLUDED.position,
                        collapsed   = EXCLUDED.collapsed,
                        client_date = COALESCE(EXCLUDED.client_date, entry_raw.client_date),
                        updated_at  = CASE
                            WHEN entry_raw.raw_text IS DISTINCT FROM EXCLUDED.raw_text
                            THEN NOW()
                            ELSE entry_raw.updated_at
                        END
                    """,
                    entry_id, nid, wid, uid, entry.text, position, entry.collapsed,
                    client_date,
                )

                if old_text is None:
                    await conn.execute(
                        """
                        INSERT INTO entry_parsed (entry_id, note_id, workspace_id, parse_status)
                        VALUES ($1, $2, $3, 'pending')
                        ON CONFLICT (entry_id) DO NOTHING
                        """,
                        entry_id, nid, wid,
                    )

                if text_changed:
                    entries_to_parse.append(entry_id)

            updated_note = await conn.fetchrow(
                "UPDATE notes SET client_rev = client_rev + 1, updated_at = NOW() "
                "WHERE id = $1 AND client_rev = $2 RETURNING client_rev",
                nid,
                body.client_rev,
            )
            if updated_note is None:
                raise HTTPException(
                    status_code=409,
                    detail="Conflict: note was modified by another session",
                )

            raw_rows = await conn.fetch(
                "SELECT id, note_id, workspace_id, user_id, raw_text, position, collapsed, "
                "created_at, updated_at FROM entry_raw "
                "WHERE note_id = $1 ORDER BY position ASC",
                nid,
            )
            result_ids = [r["id"] for r in raw_rows]
            parsed_rows = await conn.fetch(
                f"SELECT {_PARSED_COLS} FROM entry_parsed WHERE entry_id = ANY($1::uuid[])",
                result_ids,
            ) if result_ids else []

    parsed_map = {r["entry_id"]: r for r in parsed_rows}
    entries_out = [_row_to_entry_out(r, parsed_map.get(r["id"])) for r in raw_rows]

    for entry_id in entries_to_parse:
        try:
            await enqueue_parse(str(entry_id))
        except Exception as exc:
            logger.warning("Failed to enqueue parse for %s: %s", entry_id, exc)

    return SyncResponse(
        client_rev=updated_note["client_rev"],
        entries=entries_out,
    )


async def delete_entry(
    user_id: str, workspace_id: str, note_id: str, entry_id: str
) -> None:
    uid = uuid.UUID(user_id)
    wid = _parse_uuid(workspace_id, "workspace_id")
    nid = _parse_uuid(note_id, "note_id")
    eid = _parse_uuid(entry_id, "entry_id")
    async with get_conn() as conn:
        await _verify_workspace(conn, wid, uid)
        await _verify_note(conn, nid, wid, uid)
        result = await conn.execute(
            "DELETE FROM entry_raw WHERE id = $1 AND note_id = $2 AND user_id = $3",
            eid, nid, uid,
        )
    if result == "DELETE 0":
        raise HTTPException(status_code=404, detail="Entry not found")
