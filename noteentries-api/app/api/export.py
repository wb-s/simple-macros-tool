import logging
import uuid
from datetime import datetime, date
from fastapi import APIRouter, Depends, Request
from fastapi.responses import JSONResponse

from app.auth.dependencies import get_current_user
from app.core.rate_limit import limiter
from app.db.pool import get_conn

router = APIRouter(prefix="/export", tags=["export"])
logger = logging.getLogger(__name__)


def _serialize(val):
    if isinstance(val, (datetime, date)):
        return val.isoformat()
    if isinstance(val, uuid.UUID):
        return str(val)
    return val


def _row(record) -> dict:
    return {k: _serialize(v) for k, v in dict(record).items()}


@router.get("")
@limiter.limit("5/minute")
async def export_user_data(
    request: Request,
    user_id: str = Depends(get_current_user),
):
    uid = uuid.UUID(user_id)

    async with get_conn() as conn:
        workspace_rows = await conn.fetch(
            "SELECT id, name, created_at, updated_at FROM workspaces WHERE user_id = $1 ORDER BY created_at ASC",
            uid,
        )

        note_rows = await conn.fetch(
            "SELECT id, workspace_id, name, is_public, created_at, updated_at FROM notes WHERE user_id = $1 ORDER BY created_at ASC",
            uid,
        )

        entry_rows = await conn.fetch(
            """
            SELECT er.id, er.note_id, er.raw_text, er.position, er.collapsed, er.created_at, er.updated_at
            FROM entry_raw er
            JOIN notes n ON n.id = er.note_id
            WHERE n.user_id = $1
            ORDER BY er.note_id, er.position ASC
            """,
            uid,
        )

        message_rows = await conn.fetch(
            """
            SELECT cm.role, cm.content, cm.created_at
            FROM chat_messages cm
            LEFT JOIN user_settings us ON us.user_id = cm.user_id
            WHERE cm.user_id = $1
              AND cm.role IN ('user', 'assistant')
              AND (us.chat_cleared_at IS NULL OR cm.created_at > us.chat_cleared_at)
            ORDER BY cm.created_at ASC
            """,
            uid,
        )

        settings_row = await conn.fetchrow(
            "SELECT panel_title FROM user_settings WHERE user_id = $1",
            uid,
        )

    # Nest entries under notes, notes under workspaces
    entries_by_note: dict[str, list] = {}
    for e in entry_rows:
        r = _row(e)
        entries_by_note.setdefault(r["note_id"], []).append(r)

    notes_by_workspace: dict[str, list] = {}
    for n in note_rows:
        r = _row(n)
        r["entries"] = entries_by_note.get(r["id"], [])
        notes_by_workspace.setdefault(r["workspace_id"], []).append(r)

    workspaces = []
    for w in workspace_rows:
        r = _row(w)
        r["notes"] = notes_by_workspace.get(r["id"], [])
        workspaces.append(r)

    payload = {
        "exported_at": datetime.utcnow().isoformat() + "Z",
        "settings": _row(settings_row) if settings_row else {},
        "workspaces": workspaces,
        "chat_history": [_row(m) for m in message_rows],
    }

    logger.info("Data export generated for user %s", user_id)
    return JSONResponse(content=payload)
