import uuid
from fastapi import HTTPException
from app.db.pool import get_conn
from app.notes.schemas import NoteCreate, NoteUpdate, NoteShareUpdate, NoteOut

_NOTE_COLS = (
    "id, workspace_id, name, client_rev, "
    "share_token, is_public, created_at, updated_at"
)


def _parse_uuid(value: str, label: str = "id") -> uuid.UUID:
    try:
        return uuid.UUID(value)
    except (ValueError, AttributeError):
        raise HTTPException(status_code=400, detail=f"Invalid {label}")


async def _verify_workspace(conn, workspace_id: uuid.UUID, user_id: uuid.UUID) -> None:
    workspace = await conn.fetchrow(
        "SELECT id FROM workspaces WHERE id = $1 AND user_id = $2",
        workspace_id,
        user_id,
    )
    if not workspace:
        raise HTTPException(status_code=404, detail="Workspace not found")


async def list_notes(user_id: str, workspace_id: str) -> list[NoteOut]:
    uid = uuid.UUID(user_id)
    wid = _parse_uuid(workspace_id, "workspace_id")
    async with get_conn() as conn:
        await _verify_workspace(conn, wid, uid)
        rows = await conn.fetch(
            f"SELECT {_NOTE_COLS} FROM notes "
            "WHERE workspace_id = $1 AND user_id = $2 ORDER BY created_at ASC",
            wid,
            uid,
        )
    return [NoteOut(**dict(r)) for r in rows]


async def create_note(user_id: str, workspace_id: str, body: NoteCreate) -> NoteOut:
    uid = uuid.UUID(user_id)
    wid = _parse_uuid(workspace_id, "workspace_id")
    async with get_conn() as conn:
        await _verify_workspace(conn, wid, uid)
        count = await conn.fetchval(
            "SELECT COUNT(*) FROM notes WHERE workspace_id = $1 AND user_id = $2", wid, uid
        )
        if count >= 100:
            raise HTTPException(status_code=400, detail="Note limit reached (100)")
        row = await conn.fetchrow(
            f"INSERT INTO notes (workspace_id, user_id, name) VALUES ($1, $2, $3) "
            f"RETURNING {_NOTE_COLS}",
            wid,
            uid,
            body.name,
        )
    return NoteOut(**dict(row))


async def update_note(
    user_id: str, workspace_id: str, note_id: str, body: NoteUpdate
) -> NoteOut:
    uid = uuid.UUID(user_id)
    wid = _parse_uuid(workspace_id, "workspace_id")
    nid = _parse_uuid(note_id, "note_id")
    async with get_conn() as conn:
        await _verify_workspace(conn, wid, uid)
        row = await conn.fetchrow(
            f"UPDATE notes SET name = $1, updated_at = NOW() "
            f"WHERE id = $2 AND workspace_id = $3 AND user_id = $4 "
            f"RETURNING {_NOTE_COLS}",
            body.name,
            nid,
            wid,
            uid,
        )
    if not row:
        raise HTTPException(status_code=404, detail="Note not found")
    return NoteOut(**dict(row))


async def update_share(
    user_id: str, workspace_id: str, note_id: str, body: NoteShareUpdate
) -> NoteOut:
    uid = uuid.UUID(user_id)
    wid = _parse_uuid(workspace_id, "workspace_id")
    nid = _parse_uuid(note_id, "note_id")
    async with get_conn() as conn:
        await _verify_workspace(conn, wid, uid)
        if body.is_public:
            row = await conn.fetchrow(
                f"UPDATE notes SET is_public = $1, updated_at = NOW() "
                f"WHERE id = $2 AND workspace_id = $3 AND user_id = $4 "
                f"RETURNING {_NOTE_COLS}",
                body.is_public,
                nid,
                wid,
                uid,
            )
        else:
            row = await conn.fetchrow(
                f"UPDATE notes SET is_public = $1, share_token = gen_random_uuid(), updated_at = NOW() "
                f"WHERE id = $2 AND workspace_id = $3 AND user_id = $4 "
                f"RETURNING {_NOTE_COLS}",
                body.is_public,
                nid,
                wid,
                uid,
            )
    if not row:
        raise HTTPException(status_code=404, detail="Note not found")
    return NoteOut(**dict(row))


async def delete_note(user_id: str, workspace_id: str, note_id: str) -> None:
    uid = uuid.UUID(user_id)
    wid = _parse_uuid(workspace_id, "workspace_id")
    nid = _parse_uuid(note_id, "note_id")
    async with get_conn() as conn:
        await _verify_workspace(conn, wid, uid)
        result = await conn.execute(
            "DELETE FROM notes WHERE id = $1 AND workspace_id = $2 AND user_id = $3",
            nid,
            wid,
            uid,
        )
    if result == "DELETE 0":
        raise HTTPException(status_code=404, detail="Note not found")
