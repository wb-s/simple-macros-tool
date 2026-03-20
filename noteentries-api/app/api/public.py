from fastapi import APIRouter, HTTPException, Request
from uuid import UUID
from datetime import date
from pydantic import BaseModel
from app.db.pool import get_conn
from app.core.rate_limit import limiter

router = APIRouter(prefix="/public", tags=["public"])


class PublicEntryOut(BaseModel):
    id: UUID
    raw_text: str
    position: int
    collapsed: bool


class PublicNoteOut(BaseModel):
    name: str
    entries: list[PublicEntryOut]


@router.get("/{share_token}", response_model=PublicNoteOut)
@limiter.limit("30/minute")
async def get_public_note(request: Request, share_token: UUID):
    async with get_conn() as conn:
        note = await conn.fetchrow(
            "SELECT id, name, is_public FROM notes WHERE share_token = $1",
            share_token,
        )
        if not note or not note["is_public"]:
            raise HTTPException(status_code=404, detail="Not found")

        rows = await conn.fetch(
            "SELECT id, raw_text, position, collapsed FROM entry_raw "
            "WHERE note_id = $1 ORDER BY position ASC",
            note["id"],
        )

    return PublicNoteOut(
        name=note["name"],
        entries=[PublicEntryOut(**dict(r)) for r in rows],
    )
