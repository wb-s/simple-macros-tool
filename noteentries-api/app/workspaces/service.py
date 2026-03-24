import uuid
from datetime import datetime
from fastapi import HTTPException
from app.db.pool import get_conn
from app.workspaces.schemas import WorkspaceCreate, WorkspaceUpdate, WorkspaceOut

_WORKSPACE_COLS = "id, name, created_at, updated_at"


def _parse_uuid(value: str, label: str = "id") -> uuid.UUID:
    try:
        return uuid.UUID(value)
    except (ValueError, AttributeError):
        raise HTTPException(status_code=400, detail=f"Invalid {label}")


async def _provision_new_user(conn, uid: uuid.UUID) -> list[WorkspaceOut]:
    note_name = datetime.now().strftime("%B %Y")
    workspaces = []
    for ws_name in ("Meals", "Workouts"):
        ws_row = await conn.fetchrow(
            f"INSERT INTO workspaces (user_id, name) VALUES ($1, $2) RETURNING {_WORKSPACE_COLS}",
            uid,
            ws_name,
        )
        ws = WorkspaceOut(**dict(ws_row))
        await conn.execute(
            "INSERT INTO notes (workspace_id, user_id, name) VALUES ($1, $2, $3)",
            ws.id,
            uid,
            note_name,
        )
        workspaces.append(ws)
    return workspaces


async def list_workspaces(user_id: str) -> list[WorkspaceOut]:
    uid = uuid.UUID(user_id)
    async with get_conn() as conn:
        rows = await conn.fetch(
            f"SELECT {_WORKSPACE_COLS} FROM workspaces WHERE user_id = $1 ORDER BY created_at ASC",
            uid,
        )
        if not rows:
            return await _provision_new_user(conn, uid)
    return [WorkspaceOut(**dict(r)) for r in rows]


async def create_workspace(user_id: str, body: WorkspaceCreate) -> WorkspaceOut:
    uid = uuid.UUID(user_id)
    async with get_conn() as conn:
        count = await conn.fetchval(
            "SELECT COUNT(*) FROM workspaces WHERE user_id = $1", uid
        )
        if count >= 20:
            raise HTTPException(status_code=400, detail="Workspace limit reached (20)")
        row = await conn.fetchrow(
            f"INSERT INTO workspaces (user_id, name) VALUES ($1, $2) "
            f"RETURNING {_WORKSPACE_COLS}",
            uid,
            body.name,
        )
    return WorkspaceOut(**dict(row))


async def update_workspace(
    user_id: str, workspace_id: str, body: WorkspaceUpdate
) -> WorkspaceOut:
    async with get_conn() as conn:
        row = await conn.fetchrow(
            f"UPDATE workspaces SET name = $1, updated_at = NOW() "
            f"WHERE id = $2 AND user_id = $3 "
            f"RETURNING {_WORKSPACE_COLS}",
            body.name,
            _parse_uuid(workspace_id, "workspace_id"),
            uuid.UUID(user_id),
        )
    if not row:
        raise HTTPException(status_code=404, detail="Workspace not found")
    return WorkspaceOut(**dict(row))


async def delete_workspace(user_id: str, workspace_id: str) -> None:
    async with get_conn() as conn:
        result = await conn.execute(
            "DELETE FROM workspaces WHERE id = $1 AND user_id = $2",
            _parse_uuid(workspace_id, "workspace_id"),
            uuid.UUID(user_id),
        )
    if result == "DELETE 0":
        raise HTTPException(status_code=404, detail="Workspace not found")
