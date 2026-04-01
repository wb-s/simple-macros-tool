import uuid
from app.db.pool import get_conn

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
            "Get all entries in a note, including parsed meal and workout data. "
            "Use this to answer questions about calories, macros, exercises, or body weight."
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
            "SELECT id, name FROM notes WHERE workspace_id = $1 AND user_id = $2 ORDER BY created_at ASC",
            wid,
            uid,
        )
    return {"notes": [{"id": str(r["id"]), "name": r["name"]} for r in rows]}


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
                   ep.entry_type, ep.date, ep.meal_times, ep.exercises,
                   ep.body_weight, ep.general_notes
            FROM entry_raw er
            LEFT JOIN entry_parsed ep ON ep.entry_id = er.id
            WHERE er.note_id = $1
            ORDER BY er.position ASC
            """,
            nid,
        )
    entries = []
    for r in rows:
        entry: dict = {
            "id": str(r["id"]),
            "entry_type": r["entry_type"],
            "date": str(r["date"]) if r["date"] else None,
        }
        if r["entry_type"] == "meal" and r["meal_times"]:
            entry["meal_times"] = r["meal_times"]
        elif r["entry_type"] == "workout" and r["exercises"]:
            entry["exercises"] = r["exercises"]
        if r["body_weight"] is not None:
            entry["body_weight"] = r["body_weight"]
        if r["general_notes"]:
            entry["general_notes"] = r["general_notes"]
        entries.append(entry)
    return {"entries": entries}
