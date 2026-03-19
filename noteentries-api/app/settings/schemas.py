from __future__ import annotations
from datetime import datetime
from pydantic import BaseModel


class SettingsUpdate(BaseModel):
    panel_title: str


class SettingsOut(BaseModel):
    panel_title: str
    updated_at: datetime
