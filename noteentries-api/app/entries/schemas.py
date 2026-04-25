from __future__ import annotations
from datetime import date as _date, datetime
from typing import Any
from uuid import UUID
from pydantic import BaseModel, Field, field_validator


class EntryIn(BaseModel):
    id: UUID
    text: str = Field(max_length=10000)  # full multi-line workout or meal day block
    collapsed: bool = False


class SyncRequest(BaseModel):
    client_rev: int
    entries: list[EntryIn]
    client_date: str | None = Field(default=None, pattern=r'^\d{4}-\d{2}-\d{2}$')

    @field_validator("entries")
    @classmethod
    def validate_ids_unique(cls, entries: list[EntryIn]) -> list[EntryIn]:
        seen: set[UUID] = set()
        for entry in entries:
            if entry.id in seen:
                raise ValueError(f"Duplicate entry id: {entry.id}")
            seen.add(entry.id)
        return entries


# ── Structured output models (workout / meal blocks) ──────────────────────────


class SetDataOut(BaseModel):
    raw: str = ""
    weight: float | None = None
    reps: int | None = None
    duration_text: str | None = None
    notes: str | None = None


class ExerciseEntryOut(BaseModel):
    name: str = ""
    inline_note: str | None = None
    sets: list[SetDataOut] = []


class FoodItemOut(BaseModel):
    description: str = ""
    calories: int | None = None


class MealTimeEntryOut(BaseModel):
    label: str = ""
    foods: list[FoodItemOut] = []


# ── ParsedFieldsOut ───────────────────────────────────────────────────────────


class ParsedFieldsOut(BaseModel):
    date: _date | None = None
    tags: list[str] = []
    notes: str | None = None
    parse_status: str = "pending"
    parse_errors: Any = None
    parsed_at: datetime | None = None

    entry_type: str | None = None      # "workout" or "meal"
    exercises: list[ExerciseEntryOut] = []
    meal_times: list[MealTimeEntryOut] = []
    health_metrics: dict = {}
    general_notes: list[str] = []


class EntryOut(BaseModel):
    id: UUID
    note_id: UUID
    workspace_id: UUID
    raw_text: str
    position: int
    collapsed: bool
    created_at: datetime
    updated_at: datetime
    parsed: ParsedFieldsOut | None = None


class SyncResponse(BaseModel):
    client_rev: int
    entries: list[EntryOut]
