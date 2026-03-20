from __future__ import annotations
from datetime import datetime
from uuid import UUID
from pydantic import BaseModel, Field


class WorkspaceCreate(BaseModel):
    name: str = Field(max_length=100)


class WorkspaceUpdate(BaseModel):
    name: str = Field(max_length=100)


class WorkspaceOut(BaseModel):
    id: UUID
    name: str
    created_at: datetime
    updated_at: datetime
