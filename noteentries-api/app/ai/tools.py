import uuid
from datetime import date as _date
from app.db.pool import get_conn

_ENTRIES_BY_DATE_RANGE_CAP = 500

TOOL_DEFINITIONS = [
    {
        "name": "get_workspaces",
        "description": "List all the user's workspaces (e.g. Meals, Workouts).",
        "input_schema": {"type": "object", "properties": {}, "required": []},
    },
    {
        "name": "get_notes",
        "description": "List all notes in a workspace.",
        "input_schema": {
            "type": "object",
            "properties": {
                "workspace_id": {"type": "string", "description": "UUID of the workspace"},
            },
            "required": ["workspace_id"],
        },
    },
    {
        "name": "get_entries",
        "description": (
            "Get all entries in a specific note, including parsed meal and workout data. "
            "Use this to answer questions about calories, macros, exercises, or body weight "
            "when you already know the note_id. For time-range questions spanning multiple "
            "notes or days, use get_entries_by_date_range instead."
        ),
        "input_schema": {
            "type": "object",
            "properties": {
                "workspace_id": {"type": "string", "description": "UUID of the workspace"},
                "note_id": {"type": "string", "description": "UUID of the note"},
            },
            "required": ["workspace_id", "note_id"],
        },
    },
    {
        "name": "get_entries_by_date_range",
        "description": (
            "Get all entries within a date range. Use this for any question "
            "involving a time period — a day, week, month, or multiple months. "
            "Examples: trends in body weight, bench press progression, meals over February, "
            "how many times an exercise or food appeared, recent workout history. "
            "workspace_id is optional — omit it to search across all workspaces at once. "
            "Capped at 500 entries; narrow the date range if you need a subset. "
            "Returns raw_text alongside structured data so you can read the original log."
        ),
        "input_schema": {
            "type": "object",
            "properties": {
                "workspace_id": {
                    "type": "string",
                    "description": "UUID of the workspace. Optional — omit to search all workspaces.",
                },
                "start_date": {
                    "type": "string",
                    "description": "Start of date range, inclusive. ISO format YYYY-MM-DD.",
                },
                "end_date": {
                    "type": "string",
                    "description": "End of date range, inclusive. ISO format YYYY-MM-DD.",
                },
                "entry_type": {
                    "type": "string",
                    "enum": ["meal", "workout"],
                    "description": "Optional. Filter to only meal or only workout entries.",
                },
            },
            "required": ["start_date", "end_date"],
        },
    },
]


# OpenAI function-calling format derived from TOOL_DEFINITIONS.
# Anthropic uses `input_schema`; OpenAI wraps with `type: function` and uses `parameters`.
OPENAI_TOOL_DEFINITIONS = [
    {
        "type": "function",
        "function": {
            "name": t["name"],
            "description": t["description"],
            "parameters": t["input_schema"],
        },
    }
    for t in TOOL_DEFINITIONS
]


async def execute_tool(user_id: str, tool_name: str, tool_input: dict) -> dict:
    uid = uuid.UUID(user_id)
    if tool_name == "get_workspaces":
        return await _get_workspaces(uid)
    elif tool_name == "get_notes":
        return await _get_notes(uid, tool_input.get("workspace_id", ""))
    elif tool_name == "get_entries":
        return await _get_entries(
            uid,
            tool_input.get("workspace_id", ""),
            tool_input.get("note_id", ""),
        )
    elif tool_name == "get_entries_by_date_range":
        return await _get_entries_by_date_range(
            uid,
            tool_input.get("workspace_id"),
            tool_input.get("start_date", ""),
            tool_input.get("end_date", ""),
            tool_input.get("entry_type"),
        )
    return {"error": f"Unknown tool: {tool_name}"}


async def _get_workspaces(uid: uuid.UUID) -> dict:
    async with get_conn() as conn:
        rows = await conn.fetch(
            "SELECT id, name FROM workspaces WHERE user_id = $1 ORDER BY created_at ASC",
            uid,
        )
    return {"workspaces": [{"id": str(r["id"]), "name": r["name"]} for r in rows]}


async def _get_notes(uid: uuid.UUID, workspace_id_str: str) -> dict:
    try:
        wid = uuid.UUID(workspace_id_str)
    except (ValueError, AttributeError):
        return {"error": "Invalid workspace_id"}
    async with get_conn() as conn:
        ws = await conn.fetchrow(
            "SELECT id FROM workspaces WHERE id = $1 AND user_id = $2", wid, uid
        )
        if not ws:
            return {"error": "Workspace not found"}
        rows = await conn.fetch(
            "SELECT id, name FROM notes WHERE workspace_id = $1 AND user_id = $2 ORDER BY created_at DESC",
            wid,
            uid,
        )
    return {"notes": [{"id": str(r["id"]), "name": r["name"]} for r in rows]}


async def _get_entries_by_date_range(
    uid: uuid.UUID,
    workspace_id_str: str | None,
    start_date_str: str,
    end_date_str: str,
    entry_type: str | None,
) -> dict:
    wid: uuid.UUID | None = None
    if workspace_id_str:
        try:
            wid = uuid.UUID(workspace_id_str)
        except (ValueError, AttributeError):
            return {"error": "Invalid workspace_id"}
    try:
        start_date = _date.fromisoformat(start_date_str)
        end_date = _date.fromisoformat(end_date_str)
    except (ValueError, AttributeError):
        return {"error": "Invalid date format. Use YYYY-MM-DD."}
    if end_date < start_date:
        return {"error": "end_date must be on or after start_date"}
    if entry_type is not None and entry_type not in ("meal", "workout"):
        return {"error": "entry_type must be 'meal' or 'workout'"}

    async with get_conn() as conn:
        if wid is not None:
            ws = await conn.fetchrow(
                "SELECT id FROM workspaces WHERE id = $1 AND user_id = $2", wid, uid
            )
            if not ws:
                return {"error": "Workspace not found"}

        # Build query — workspace filter is optional.
        # Use LEFT JOIN so entries whose parse job hasn't completed yet (ep.date IS NULL)
        # are still returned, falling back to er.created_at::date for the date filter.
        params: list = [uid, start_date, end_date]
        extra_conditions: list[str] = []

        if wid is not None:
            params.append(wid)
            extra_conditions.append(f"er.workspace_id = ${len(params)}")

        if entry_type is not None:
            params.append(entry_type)
            # OR ep.date IS NULL so unparsed entries aren't excluded by a NULL entry_type
            extra_conditions.append(f"(ep.entry_type = ${len(params)} OR ep.date IS NULL)")

        extra_where = f"AND {' AND '.join(extra_conditions)}" if extra_conditions else ""

        params.append(_ENTRIES_BY_DATE_RANGE_CAP)
        rows = await conn.fetch(
            f"""
            SELECT er.id, er.note_id, er.raw_text,
                   ep.entry_type, ep.date, ep.meal_times, ep.exercises,
                   ep.health_metrics, ep.general_notes
            FROM entry_raw er
            LEFT JOIN entry_parsed ep ON ep.entry_id = er.id
            WHERE er.user_id = $1
              AND (
                    (ep.date IS NOT NULL AND ep.date >= $2 AND ep.date <= $3)
                 OR (ep.date IS NULL AND er.created_at::date >= $2 AND er.created_at::date <= $3)
              )
              {extra_where}
            ORDER BY COALESCE(ep.date, er.created_at::date) ASC, er.position ASC
            LIMIT ${len(params)}
            """,
            *params,
        )

    entries = []
    for r in rows:
        entry: dict = {
            "id": str(r["id"]),
            "note_id": str(r["note_id"]),
            "date": str(r["date"]),
            "entry_type": r["entry_type"],
            "raw_text": r["raw_text"],
        }
        if r["entry_type"] == "meal" and r["meal_times"]:
            entry["meal_times"] = r["meal_times"]
        elif r["entry_type"] == "workout" and r["exercises"]:
            entry["exercises"] = r["exercises"]
        if r["health_metrics"]:
            entry["health_metrics"] = r["health_metrics"]
        if r["general_notes"]:
            entry["general_notes"] = r["general_notes"]
        entries.append(entry)

    result: dict = {"entries": entries, "count": len(entries)}
    if len(entries) == _ENTRIES_BY_DATE_RANGE_CAP:
        result["capped"] = True
        result["cap_note"] = (
            f"Results limited to {_ENTRIES_BY_DATE_RANGE_CAP} entries. "
            "Narrow the date range to retrieve a specific subset."
        )
    return result


async def _get_entries(uid: uuid.UUID, workspace_id_str: str, note_id_str: str) -> dict:
    try:
        wid = uuid.UUID(workspace_id_str)
        nid = uuid.UUID(note_id_str)
    except (ValueError, AttributeError):
        return {"error": "Invalid workspace_id or note_id"}
    async with get_conn() as conn:
        ws = await conn.fetchrow(
            "SELECT id FROM workspaces WHERE id = $1 AND user_id = $2", wid, uid
        )
        if not ws:
            return {"error": "Workspace not found"}
        note = await conn.fetchrow(
            "SELECT id FROM notes WHERE id = $1 AND workspace_id = $2 AND user_id = $3",
            nid,
            wid,
            uid,
        )
        if not note:
            return {"error": "Note not found"}
        rows = await conn.fetch(
            """
            SELECT er.id, er.raw_text,
                   ep.entry_type, ep.date, ep.parse_status, ep.meal_times, ep.exercises,
                   ep.health_metrics, ep.general_notes
            FROM entry_raw er
            LEFT JOIN entry_parsed ep ON ep.entry_id = er.id
            WHERE er.note_id = $1 AND er.user_id = $2
            ORDER BY er.position ASC
            """,
            nid,
            uid,
        )
    entries = []
    for r in rows:
        entry: dict = {
            "id": str(r["id"]),
            "raw_text": r["raw_text"],
            "entry_type": r["entry_type"],
            "date": str(r["date"]) if r["date"] else None,
            "parse_status": r["parse_status"],
        }
        if r["entry_type"] == "meal" and r["meal_times"]:
            entry["meal_times"] = r["meal_times"]
        elif r["entry_type"] == "workout" and r["exercises"]:
            entry["exercises"] = r["exercises"]
        if r["health_metrics"]:
            entry["health_metrics"] = r["health_metrics"]
        if r["general_notes"]:
            entry["general_notes"] = r["general_notes"]
        entries.append(entry)
    return {"entries": entries}
