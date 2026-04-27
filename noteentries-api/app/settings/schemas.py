from __future__ import annotations
from datetime import datetime
from pydantic import BaseModel, Field


class SettingsUpdate(BaseModel):
    panel_title: str = Field(max_length=100)


class SettingsOut(BaseModel):
    panel_title: str
    updated_at: datetime
    tutorial_completed: bool = True
