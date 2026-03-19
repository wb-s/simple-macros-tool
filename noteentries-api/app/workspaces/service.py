import uuid
from fastapi import HTTPException
from app.db.pool import get_conn
from app.workspaces.schemas import WorkspaceCreate, WorkspaceUpdate, WorkspaceOut


async def list_workspaces(user_id: str) -> list[WorkspaceOut]:
    async with get_conn() as conn:
        rows = await conn.fetch(
            "SELECT id, user_id, name, created_at, updated_at "
            "FROM workspaces WHERE user_id = $1 ORDER BY created_at ASC",
            uuid.UUID(user_id),
        )
    return [WorkspaceOut(**dict(r)) for r in rows]


async def create_workspace(user_id: str, body: WorkspaceCreate) -> WorkspaceOut:
    async with get_conn() as conn:
        row = await conn.fetchrow(
            "INSERT INTO workspaces (user_id, name) VALUES ($1, $2) "
            "RETURNING id, user_id, name, created_at, updated_at",
            uuid.UUID(user_id),
            body.name,
        )
    return WorkspaceOut(**dict(row))


async def update_workspace(
    user_id: str, workspace_id: str, body: WorkspaceUpdate
) -> WorkspaceOut:
    async with get_conn() as conn:
        row = await conn.fetchrow(
            "UPDATE workspaces SET name = $1, updated_at = NOW() "
            "WHERE id = $2 AND user_id = $3 "
            "RETURNING id, user_id, name, created_at, updated_at",
            body.name,
            uuid.UUID(workspace_id),
            uuid.UUID(user_id),
        )
    if not row:
        raise HTTPException(status_code=404, detail="Workspace not found")
    return WorkspaceOut(**dict(row))


async def delete_workspace(user_id: str, workspace_id: str) -> None:
    async with get_conn() as conn:
        result = await conn.execute(
            "DELETE FROM workspaces WHERE id = $1 AND user_id = $2",
            uuid.UUID(workspace_id),
            uuid.UUID(user_id),
        )
    if result == "DELETE 0":
        raise HTTPException(status_code=404, detail="Workspace not found")
