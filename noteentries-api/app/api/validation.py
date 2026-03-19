from fastapi import APIRouter
from app.validation.rules import SPEC, SPEC_VERSION, validate_text
from app.validation.schemas import (
    ValidationRequest,
    ValidationResponse,
    EntryValidationResult,
    ValidationError,
    SpecResponse,
)

router = APIRouter(prefix="/validation", tags=["validation"])


@router.get("/spec", response_model=SpecResponse)
async def get_spec():
    return SpecResponse(**SPEC)


@router.post("/validate", response_model=ValidationResponse)
async def validate_entries(body: ValidationRequest):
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
