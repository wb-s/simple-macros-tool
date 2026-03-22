from fastapi import APIRouter, Depends, Request
from app.validation.rules import SPEC, SPEC_VERSION, validate_text
from app.validation.schemas import (
    ValidationRequest,
    ValidationResponse,
    EntryValidationResult,
    ValidationError,
    SpecResponse,
)
from app.auth.dependencies import get_current_user
from app.core.rate_limit import limiter

router = APIRouter(prefix="/validation", tags=["validation"])


@router.get("/spec", response_model=SpecResponse)
async def get_spec():
    return SpecResponse(**SPEC)


@router.post("/validate", response_model=ValidationResponse)
@limiter.limit("60/minute")
async def validate_entries(
    request: Request,
    body: ValidationRequest,
    _user: str = Depends(get_current_user),
):
    results = []
    for entry in body.entries:
        result = validate_text(entry.text)
        results.append(
            EntryValidationResult(
                id=entry.id,
                valid=result.valid,
                errors=[
                    ValidationError(field=e.field, message=e.message, token=e.token)
                    for e in result.errors
                ],
            )
        )
    return ValidationResponse(spec_version=SPEC_VERSION, results=results)
