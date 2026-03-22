from __future__ import annotations
from datetime import datetime
from uuid import UUID
from pydantic import BaseModel, Field


class NoteCreate(BaseModel):
    name: str = Field(default="Untitled", max_length=200)


class NoteUpdate(BaseModel):
    name: str = Field(max_length=200)


class NoteShareUpdate(BaseModel):
    is_public: bool


class NoteOut(BaseModel):
    id: UUID
    workspace_id: UUID
    name: str
    client_rev: int
    share_token: UUID
    is_public: bool
    created_at: datetime
    updated_at: datetime
