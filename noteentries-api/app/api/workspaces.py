from fastapi import APIRouter, Depends, status
from app.auth.dependencies import get_current_user
from app.workspaces import service
from app.workspaces.schemas import WorkspaceCreate, WorkspaceUpdate, WorkspaceOut

router = APIRouter(prefix="/workspaces", tags=["workspaces"])


@router.get("", response_model=list[WorkspaceOut])
async def list_workspaces(user_id: str = Depends(get_current_user)):
    return await service.list_workspaces(user_id)


@router.post("", response_model=WorkspaceOut, status_code=status.HTTP_201_CREATED)
async def create_workspace(
    body: WorkspaceCreate, user_id: str = Depends(get_current_user)
):
    return await service.create_workspace(user_id, body)


@router.patch("/{workspace_id}", response_model=WorkspaceOut)
async def update_workspace(
    workspace_id: str,
    body: WorkspaceUpdate,
    user_id: str = Depends(get_current_user),
):
    return await service.update_workspace(user_id, workspace_id, body)


@router.delete("/{workspace_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_workspace(
    workspace_id: str, user_id: str = Depends(get_current_user)
):
    await service.delete_workspace(user_id, workspace_id)
