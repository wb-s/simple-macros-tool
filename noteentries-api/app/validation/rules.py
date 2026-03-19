from __future__ import annotations

from dataclasses import dataclass, field

from app.entries.parser import parse_raw_text

SPEC_VERSION = 6

MAX_LENGTH = 10000

SPEC = {
    "version": SPEC_VERSION,
    "rules": {
        "max_length": MAX_LENGTH,
        "entry_model": (
            "Each entry is a complete workout session or meal day — a multi-line block "
            "whose first non-empty line is a date. All subsequent lines belong to that entry."
        ),
        "required": "date on the first line",
        "entry_types": ["workout", "meal"],
        "type_detection": (
            "Presence of any meal-time label (Morning, Lunch, Dinner, etc.) → meal. "
            "All others → workout."
        ),
        "workout_structure": {
            "exercise_line": "Text line — becomes an ExerciseEntry",
            "set_line_patterns": [
                "weight reps          (185 5)",
                "weight reps notes    (185 5 good form)",
                "weight notes         (100 easy)",
                "reps only            (5 — integers < 30 treated as reps)",
                "weight only          (95 — integers >= 30 treated as weight)",
                "dumbbell             ((25 25) 12)",
                "duration             (5 min, 40 sec)",
                "distance             (2 miles, 1.4 mi)",
                "heart rate           (160 bpm, HR 110-120)",
                "body weight value    (177 lbs, 174.9)",
            ],
            "body_weight": (
                "Standalone 'Body weight' or 'Weight' header followed by a value line. "
                "If it appears right after an exercise with no sets yet, "
                "it means bodyweight sets (e.g. Pull ups / Body weight / 8 / 8)."
            ),
            "general_notes": "Lines longer than 80 characters are stored as session-level notes.",
        },
        "meal_structure": {
            "meal_time_labels": [
                "Morning", "Afternoon", "Lunch", "Dinner", "Breakfast",
                "Pre workout", "Post workout", "Preworkout", "Postworkout",
                "Evening", "Late morning", "Late afternoon", "Midday", "Noon",
                "Snack", "Dessert", "Brunch",
            ],
            "food_items": "Any non-label line under a meal-time label is a food item.",
            "calories": "Explicit calorie counts are extracted: '450 calories' → calories=450",
        },
        "date_formats": [
            "YYYY-MM-DD", "MM/DD", "MM/DD/YY", "MM/DD/YYYY",
            "MM-DD", "MM-DD-YY", "MM-DD-YYYY",
            "MMM DD", "MMM DD YYYY", "MMM DD, YYYY",
            "Month DD", "Month DD YYYY", "Month DD, YYYY",
            "DD MMM", "DD MMM YYYY", "DD Month YYYY",
            "today", "yesterday", "tomorrow",
        ],
    },
}


@dataclass
class ValidationError:
    field: str
    message: str
    token: str | None = None


@dataclass
class ValidationResult:
    valid: bool
    errors: list[ValidationError] = field(default_factory=list)


def validate_text(raw_text: str) -> ValidationResult:
    errors: list[ValidationError] = []

    # Blank input is valid — callers may pass empty blocks
    if not raw_text or not raw_text.strip():
        return ValidationResult(valid=True)

    # 1. Length check
    if len(raw_text) > MAX_LENGTH:
        errors.append(
            ValidationError(
                field="text",
                message=f"Entry exceeds maximum length of {MAX_LENGTH} characters",
            )
        )
        return ValidationResult(valid=False, errors=errors)

    # 2. Parse
    parsed = parse_raw_text(raw_text)

    # 3. Surface parser errors (e.g. unrecognisable date token)
    for msg in parsed.errors:
        errors.append(ValidationError(field="date", message=msg))

    # 4. Date is required — it is always the first line of a block
    if parsed.date is None:
        errors.append(
            ValidationError(
                field="date",
                message="Entry must start with a recognisable date (e.g. 3/2, 1-5-26, Mar 2)",
            )
        )

    return ValidationResult(valid=len(errors) == 0, errors=errors)
