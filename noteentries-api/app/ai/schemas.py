from __future__ import annotations
from datetime import datetime
from typing import Literal
from pydantic import BaseModel, Field


class StoreKeyRequest(BaseModel):
    provider: Literal["anthropic", "openai"]
    api_key: str = Field(min_length=10, max_length=500)


class KeyOut(BaseModel):
    provider: str
    key_hint: str
    created_at: datetime


class ChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=4000)
    provider: Literal["anthropic", "openai"] = "anthropic"
    client_date: str | None = Field(default=None, pattern=r'^\d{4}-\d{2}-\d{2}$')
