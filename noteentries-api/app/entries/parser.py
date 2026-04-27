from __future__ import annotations

import re
import logging
from dataclasses import dataclass, field
from datetime import date as _date, datetime
from dateutil import parser as dateutil_parser
from dateutil.relativedelta import relativedelta

logger = logging.getLogger(__name__)

PARSE_VERSION = 3

# ── Date token classifier ─────────────────────────────────────────────────────

_MN = r"(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)"
_ORD = r"(?:st|nd|rd|th)?"

_DATE_TOKEN_RE = re.compile(
    rf"""
    ^\d{{4}}-\d{{2}}-\d{{2}}$                                      # 2024-01-15
    | ^\d{{1,2}}/\d{{1,2}}(/\d{{2,4}})?$                           # 1/26  12/4/2024
    | ^\d{{1,2}}-\d{{1,2}}(-\d{{2,4}})?$                           # 1-5-26  12-4
    | ^{_MN}\.?\s+\d{{1,2}}{_ORD}(,?\s+\d{{2,4}})?$               # Jan 15  January 15, 2024
    | ^\d{{1,2}}{_ORD}\s+{_MN}\.?(,?\s+\d{{2,4}})?$               # 15 Jan  4th January 2024
    | ^(?:today|yesterday|tomorrow)$                                # relative
    """,
    re.VERBOSE | re.IGNORECASE,
)

_ORD_STRIP_RE = re.compile(r"(\d+)(st|nd|rd|th)\b", re.IGNORECASE)

_RELATIVE = {"today": 0, "yesterday": -1, "tomorrow": 1}

_DATE_FORMATS: list[tuple[str, bool]] = [
    ("%Y-%m-%d",  False),
    ("%m/%d/%Y",  False),
    ("%m/%d/%y",  False),
    ("%m/%d",     True),
    ("%m-%d-%Y",  False),
    ("%m-%d-%y",  False),
    ("%m-%d",     True),
    ("%b %d %Y",  False),
    ("%b %d, %Y", False),
    ("%b %d",     True),
    ("%B %d %Y",  False),
    ("%B %d, %Y", False),
    ("%B %d",     True),
    ("%d %b %Y",  False),
    ("%d %b",     True),
    ("%d %B %Y",  False),
    ("%d %B",     True),
]

# ── Compact workout line: "Bench press 3x10 @ 135lb" ─────────────────────────
# Matches: <exercise name> <sets>x<reps> @ <weight><unit>
# Expands into an ExerciseEntry with N identical SetData objects.

_COMPACT_WORKOUT_RE = re.compile(
    r"^(.+?)\s+(\d+)[xX](\d+)\s*@\s*(\d+\.?\d*)\s*(lbs?|kg)\s*$",
    re.IGNORECASE,
)

# ── Meal time labels ──────────────────────────────────────────────────────────

_MEAL_TIME_LABELS = frozenset({
    "morning", "afternoon", "lunch", "dinner", "breakfast",
    "pre workout", "post workout", "pre-workout", "post-workout",
    "preworkout", "postworkout", "evening", "late morning",
    "late afternoon", "late dinner", "midday", "noon",
    "early afternoon", "early evening", "late lunch", "late afternoon lunch",
    "post workout meal", "preworkout meal", "pre workout meal",
    "dessert", "snack", "brunch", "workout",
})

# Body weight header: "Body weight", "Weight", optional pre/post prefix
_BODY_WEIGHT_HEADER_RE = re.compile(
    r"^(?:(?:pre\s*workout|post\s*workout|preworkout|postworkout)\s+)?body\s+weight$"
    r"|^weight$",
    re.IGNORECASE,
)

# Inline body weight on the same line: "Body weight 177 lbs" / "Body weight 177.5"
_BODY_WEIGHT_INLINE_RE = re.compile(
    r"^(?:(?:pre\s*workout|post\s*workout|preworkout|postworkout)\s+)?body\s+weight\s+(\d+\.?\d*)"
    r"|^weight\s+(\d+\.?\d*)",
    re.IGNORECASE,
)

# ── Structured data classes ───────────────────────────────────────────────────


@dataclass
class SetData:
    """Data from a single workout set or measurement line."""
    raw: str = ""
    weight: float | None = None        # weight in lbs
    reps: int | None = None
    duration_text: str | None = None   # "5 min", "30 sec", "2 miles", "160 bpm"
    notes: str | None = None


@dataclass
class ExerciseEntry:
    """One exercise within a workout session."""
    name: str = ""
    inline_note: str | None = None     # text after " - " on the exercise name line
    sets: list[SetData] = field(default_factory=list)


@dataclass
class FoodItem:
    """One food item within a meal time block."""
    description: str = ""
    calories: int | None = None


@dataclass
class MealTimeEntry:
    """A meal time block (Morning, Lunch, etc.) with food items."""
    label: str = ""
    foods: list[FoodItem] = field(default_factory=list)


# ── ParsedFields ──────────────────────────────────────────────────────────────


@dataclass
class ParsedFields:
    date: _date | None = None
    tags: list[str] = field(default_factory=list)
    notes: str | None = None           # brief summary
    errors: list[str] = field(default_factory=list)

    entry_type: str | None = None      # "workout" or "meal"
    exercises: list[ExerciseEntry] = field(default_factory=list)
    meal_times: list[MealTimeEntry] = field(default_factory=list)
    health_metrics: dict = field(default_factory=dict)  # e.g. {"body_weight": 177.5, "heart_rate_max": 162}
    general_notes: list[str] = field(default_factory=list)


# ── Date helpers ──────────────────────────────────────────────────────────────


def _looks_like_date(token: str) -> bool:
    return bool(_DATE_TOKEN_RE.match(token.strip()))


def _parse_date(token: str, reference_date: _date | None = None) -> _date | None:
    lower = token.strip().lower()
    if lower in _RELATIVE:
        base = reference_date or datetime.now().date()
        return base + relativedelta(days=_RELATIVE[lower])

    cleaned = _ORD_STRIP_RE.sub(r"\1", token.strip())
    today_year = datetime.now().year

    for fmt, needs_year_fixup in _DATE_FORMATS:
        try:
            if needs_year_fixup:
                parsed = datetime.strptime(f"{cleaned} {today_year}", f"{fmt} %Y")
            else:
                parsed = datetime.strptime(cleaned, fmt)
            return parsed.date()
        except ValueError:
            continue

    try:
        return dateutil_parser.parse(
            cleaned, dayfirst=False, default=datetime(today_year, 1, 1)
        ).date()
    except (ValueError, OverflowError):
        return None


# ── Block parser helpers ──────────────────────────────────────────────────────


def _is_meal_time_label(line: str) -> bool:
    return re.sub(r"\s+", " ", line.strip().lower()) in _MEAL_TIME_LABELS


def _is_set_or_measurement_line(line: str) -> bool:
    s = line.strip()
    if not s:
        return False
    if s.startswith("(") and re.match(r"^\(\d", s):
        return True
    if re.match(r"^\d+\.?\d*\s*(lbs?|kg|min(?:utes?)?|sec(?:onds?)?|miles?|mi\b|bpm)", s, re.I):
        return True
    if re.match(r"^hr\s+\d", s, re.I):
        return True
    if re.match(r"^\d+-\d+\s*(bpm|hr|miles?|mi\b|lbs?|kg)?$", s, re.I):
        return True
    if re.match(r"^\d+\.?\d*(\s+\d+\.?\d*)?(\s+\S.*)?$", s) and re.match(r"^\d", s):
        return True
    return False


def _is_long_narrative(line: str) -> bool:
    return len(line.strip()) > 80


def _parse_set_line(line: str) -> SetData:
    s = line.strip()
    sd = SetData(raw=s)

    # Duration: "5 min", "40 sec", "3-4 sec each rep"
    if re.match(r"^(\d+\.?\d*(?:-\d+\.?\d*)?)\s*(min(?:utes?)?|sec(?:onds?)?)(.*)$", s, re.I):
        sd.duration_text = s
        return sd

    # Distance: "1.4 miles", "2.35 mi"
    if re.match(r"^(\d+\.?\d*)\s*(miles?|mi)\b(.*)$", s, re.I):
        sd.duration_text = s
        return sd

    # Heart rate: "160 bpm", "110-120 bpm", "HR 110", "110-120 hr"
    if (re.match(r"^[\d][\d-]*\s*bpm", s, re.I) or
            re.match(r"^hr\s+\d", s, re.I) or
            re.match(r"^\d+[\d-]*\s+hr\b", s, re.I)):
        sd.duration_text = s
        return sd

    # Body weight value: "174.9 lbs", "177 lbs"
    m = re.match(r"^(\d+\.?\d*)\s*lbs?$", s, re.I)
    if m:
        sd.weight = float(m.group(1))
        return sd

    # Dumbbell / paired weight: "(25 25) 12 [notes]"
    m = re.match(r"^\((\d+\.?\d*)\s+(\d+\.?\d*)\)\s*(\d+)?(.*)$", s)
    if m:
        sd.weight = float(m.group(1))
        if m.group(3):
            sd.reps = int(m.group(3))
        tail = (m.group(4) or "").strip().lstrip(",").strip()
        if tail:
            sd.notes = tail
        return sd

    # Weight + reps [+ notes]: "185 5", "95 5 quick"
    m = re.match(r"^(\d+\.?\d*)\s+(\d+)(?:\s+(.+))?$", s)
    if m:
        sd.weight = float(m.group(1))
        sd.reps = int(m.group(2))
        if m.group(3):
            sd.notes = m.group(3).strip()
        return sd

    # Weight + text notes: "100 easy", "165 bar speed fine"
    m = re.match(r"^(\d+\.?\d*)\s+([^\d].+)$", s)
    if m:
        sd.weight = float(m.group(1))
        sd.notes = m.group(2).strip()
        return sd

    # Pure integer: >= 30 → weight (lightest bar is 45 lbs), < 30 → reps
    m = re.match(r"^(\d+)$", s)
    if m:
        val = int(m.group(1))
        if val >= 30:
            sd.weight = float(val)
        else:
            sd.reps = val
        return sd

    # Pure decimal → bare weight (e.g. body weight without unit)
    m = re.match(r"^(\d+\.\d+)$", s)
    if m:
        sd.weight = float(m.group(1))
        return sd

    sd.notes = s
    return sd


def _parse_exercise_line(line: str) -> ExerciseEntry:
    """Split exercise name from inline note on ' - ' separator."""
    s = line.strip()
    m = re.match(r"^(.+?)\s+-\s+(.+)$", s)
    if m:
        return ExerciseEntry(name=m.group(1).strip(), inline_note=m.group(2).strip())
    return ExerciseEntry(name=s)


def _extract_body_weight(line: str) -> float | None:
    m = re.match(r"^(\d+\.?\d*)\s*lbs?$", line.strip(), re.I)
    if m:
        return float(m.group(1))
    m = re.match(r"^(\d+\.\d+)$", line.strip())
    if m:
        return float(m.group(1))
    return None


def _extract_calories_mention(line: str) -> int | None:
    m = re.search(r"(\d+)\s*cal(?:ories?)?", line, re.I)
    return int(m.group(1)) if m else None


def _detect_entry_type(lines: list[str]) -> str:
    """Meal if any recognised meal-time label is present; otherwise workout.

    Recognises both standalone labels ("Breakfast") and the inline
    colon format ("Breakfast: 2 eggs, toast").
    """
    for line in lines:
        if _is_meal_time_label(line):
            return "meal"
        # Inline format: "Breakfast: 2 eggs, toast with butter"
        if ":" in line:
            prefix = line.split(":", 1)[0].strip()
            if _is_meal_time_label(prefix):
                return "meal"
    return "workout"


# ── Workout parser ────────────────────────────────────────────────────────────


def _parse_workout_body(lines: list[str], result: ParsedFields) -> None:
    current_exercise: ExerciseEntry | None = None
    pending_body_weight = False

    for line in lines:
        if not line:
            continue

        # Inline body weight on header line: "Body weight 177 lbs"
        m = _BODY_WEIGHT_INLINE_RE.match(line)
        if m:
            val = m.group(1) or m.group(2)
            if val:
                result.health_metrics["body_weight"] = float(val)
            current_exercise = None
            pending_body_weight = False
            continue

        # Standalone body weight header
        if _BODY_WEIGHT_HEADER_RE.match(line):
            if current_exercise is not None and len(current_exercise.sets) == 0:
                # Right after an exercise with no sets yet → bodyweight set indicator
                # (e.g. "Pull ups / Body weight / 8 / 8")
                pass
            else:
                # Exercise already has sets, or no current exercise → measurement
                pending_body_weight = True
                current_exercise = None
            continue

        # Resolve pending body weight with the next value line
        if pending_body_weight:
            bw = _extract_body_weight(line)
            if bw is not None:
                result.health_metrics["body_weight"] = bw
                pending_body_weight = False
                continue
            pending_body_weight = False

        # Long narrative → session-level note
        if _is_long_narrative(line):
            result.general_notes.append(line)
            continue

        # Compact format: "Bench press 3x10 @ 135lb"
        # Expand into an exercise + N identical sets so the full
        # sets/reps/weight data is preserved in structured form.
        m = _COMPACT_WORKOUT_RE.match(line)
        if m:
            exercise = ExerciseEntry(name=m.group(1).strip())
            n_sets = int(m.group(2))
            n_reps = int(m.group(3))
            weight = float(m.group(4))
            for _ in range(n_sets):
                exercise.sets.append(SetData(raw=f"{weight} {n_reps}", weight=weight, reps=n_reps))
            result.exercises.append(exercise)
            current_exercise = exercise
            continue

        # Set / measurement line
        if _is_set_or_measurement_line(line):
            sd = _parse_set_line(line)
            if current_exercise is not None:
                current_exercise.sets.append(sd)
            else:
                result.general_notes.append(line)
            continue

        # Exercise name line
        exercise = _parse_exercise_line(line)
        result.exercises.append(exercise)
        current_exercise = exercise

    if result.exercises:
        names = [e.name for e in result.exercises[:3]]
        result.notes = ", ".join(names)
        if len(result.exercises) > 3:
            result.notes += f" +{len(result.exercises) - 3} more"


# ── Meal parser ───────────────────────────────────────────────────────────────


def _parse_meal_body(lines: list[str], result: ParsedFields) -> None:
    current_meal: MealTimeEntry | None = None
    pending_body_weight = False

    for line in lines:
        if not line:
            continue

        # Inline body weight
        m = _BODY_WEIGHT_INLINE_RE.match(line)
        if m:
            val = m.group(1) or m.group(2)
            if val:
                result.health_metrics["body_weight"] = float(val)
            pending_body_weight = False
            continue

        # Standalone body weight header
        if _BODY_WEIGHT_HEADER_RE.match(line):
            pending_body_weight = True
            continue

        # Resolve pending body weight (keep current_meal active)
        if pending_body_weight:
            bw = _extract_body_weight(line)
            if bw is not None:
                result.health_metrics["body_weight"] = bw
                pending_body_weight = False
                continue
            pending_body_weight = False

        # Inline format: "Breakfast: 2 scrambled eggs, toast with butter"
        # Split on the first colon; treat prefix as the label and the
        # remainder as the first food item for that meal time.
        if ":" in line:
            prefix, _, remainder = line.partition(":")
            if _is_meal_time_label(prefix.strip()):
                meal = MealTimeEntry(label=prefix.strip())
                result.meal_times.append(meal)
                current_meal = meal
                if remainder.strip():
                    meal.foods.append(FoodItem(
                        description=remainder.strip(),
                        calories=_extract_calories_mention(remainder.strip()),
                    ))
                continue

        # Standalone meal time label
        if _is_meal_time_label(line):
            meal = MealTimeEntry(label=line.strip())
            result.meal_times.append(meal)
            current_meal = meal
            continue

        # Food item
        food = FoodItem(description=line, calories=_extract_calories_mention(line))
        if current_meal is not None:
            current_meal.foods.append(food)
        else:
            result.general_notes.append(line)

    if result.meal_times:
        labels = [m.label for m in result.meal_times[:3]]
        result.notes = ", ".join(labels)
        if len(result.meal_times) > 3:
            result.notes += f" +{len(result.meal_times) - 3} more"


# ── Public API ────────────────────────────────────────────────────────────────


def parse_raw_text(raw_text: str, reference_date: _date | None = None) -> ParsedFields:
    """
    Parse a workout or meal session block.

    Format:
        First non-empty line  →  date (required)
        Remaining lines       →  exercises + sets  (workout)
                                 meal-time labels + food items  (meal)

    Entry type is detected automatically: any recognised meal-time label
    (Morning, Lunch, Dinner, Pre workout, etc.) makes the block a meal;
    otherwise it is treated as a workout.

    Workout example:
        1/26
        Squat
        185 5
        185 5
        Bench
        175 5

    Meal example:
        1/28
        Morning
        Skyr berries honey
        Two eggs
        Lunch
        Caesar salad
    """
    if not raw_text or not raw_text.strip():
        return ParsedFields()

    content_lines = [line.strip() for line in raw_text.splitlines() if line.strip()]

    if not content_lines:
        return ParsedFields()

    result = ParsedFields()

    # First line: date
    parsed_date = _parse_date(content_lines[0], reference_date)
    if parsed_date is not None:
        result.date = parsed_date
    else:
        result.errors.append(f"Could not parse date '{content_lines[0]}'")

    if len(content_lines) == 1:
        return result

    body = content_lines[1:]
    result.entry_type = _detect_entry_type(body)
    result.tags = [result.entry_type]

    if result.entry_type == "meal":
        _parse_meal_body(body, result)
    else:
        _parse_workout_body(body, result)

    return result
