from fastapi import APIRouter, Depends, status
from app.auth.dependencies import get_current_user
from app.entries import service
from app.entries.schemas import SyncRequest, SyncResponse, EntryOut

router = APIRouter(
    prefix="/workspaces/{workspace_id}/notes/{note_id}/entries", tags=["entries"]
)


@router.get("", response_model=list[EntryOut])
async def list_entries(
    workspace_id: str,
    note_id: str,
    user_id: str = Depends(get_current_user),
):
    return await service.list_entries(user_id, workspace_id, note_id)


@router.post("/sync", response_model=SyncResponse)
async def sync_entries(
    workspace_id: str,
    note_id: str,
    body: SyncRequest,
    user_id: str = Depends(get_current_user),
):
    return await service.sync_entries(user_id, workspace_id, note_id, body)


@router.delete("/{entry_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_entry(
    workspace_id: str,
    note_id: str,
    entry_id: str,
    user_id: str = Depends(get_current_user),
):
    await service.delete_entry(user_id, workspace_id, note_id, entry_id)
