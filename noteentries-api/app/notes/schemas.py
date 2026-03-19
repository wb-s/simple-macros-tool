from __future__ import annotations
from datetime import datetime
from uuid import UUID
from pydantic import BaseModel


class NoteCreate(BaseModel):
    name: str = "Untitled"


class NoteUpdate(BaseModel):
    name: str


class NoteShareUpdate(BaseModel):
    is_public: bool


class NoteOut(BaseModel):
    id: UUID
    workspace_id: UUID
    user_id: UUID
    name: str
    client_rev: int
    share_token: UUID
    is_public: bool
    created_at: datetime
    updated_at: datetime
