from __future__ import annotations
from typing import Any
from pydantic import BaseModel


class ValidateEntry(BaseModel):
    id: str
    text: str          # full multi-line workout or meal day block


class ValidationRequest(BaseModel):
    entries: list[ValidateEntry]


class ValidationError(BaseModel):
    field: str
    message: str
    token: str | None = None


class EntryValidationResult(BaseModel):
    id: str
    valid: bool
    errors: list[ValidationError]


class ValidationResponse(BaseModel):
    spec_version: int
    results: list[EntryValidationResult]


class SpecResponse(BaseModel):
    version: int
    rules: dict[str, Any]
