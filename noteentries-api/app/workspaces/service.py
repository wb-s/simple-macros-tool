import uuid
from fastapi import HTTPException
from app.db.pool import get_conn
from app.workspaces.schemas import WorkspaceCreate, WorkspaceUpdate, WorkspaceOut

_WORKSPACE_COLS = "id, name, created_at, updated_at"


def _parse_uuid(value: str, label: str = "id") -> uuid.UUID:
    try:
        return uuid.UUID(value)
    except (ValueError, AttributeError):
        raise HTTPException(status_code=400, detail=f"Invalid {label}")


async def list_workspaces(user_id: str) -> list[WorkspaceOut]:
    async with get_conn() as conn:
        rows = await conn.fetch(
            f"SELECT {_WORKSPACE_COLS} FROM workspaces WHERE user_id = $1 ORDER BY created_at ASC",
            uuid.UUID(user_id),
        )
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
