from fastapi import APIRouter, Depends, status
from app.auth.dependencies import get_current_user
from app.notes import service
from app.notes.schemas import NoteCreate, NoteUpdate, NoteShareUpdate, NoteOut

router = APIRouter(
    prefix="/workspaces/{workspace_id}/notes", tags=["notes"]
)


@router.get("", response_model=list[NoteOut])
async def list_notes(
    workspace_id: str, user_id: str = Depends(get_current_user)
):
    return await service.list_notes(user_id, workspace_id)


@router.post("", response_model=NoteOut, status_code=status.HTTP_201_CREATED)
async def create_note(
    workspace_id: str,
    body: NoteCreate,
    user_id: str = Depends(get_current_user),
):
    return await service.create_note(user_id, workspace_id, body)


@router.patch("/{note_id}", response_model=NoteOut)
async def update_note(
    workspace_id: str,
    note_id: str,
    body: NoteUpdate,
    user_id: str = Depends(get_current_user),
):
    return await service.update_note(user_id, workspace_id, note_id, body)


@router.patch("/{note_id}/share", response_model=NoteOut)
async def update_share(
    workspace_id: str,
    note_id: str,
    body: NoteShareUpdate,
    user_id: str = Depends(get_current_user),
):
    return await service.update_share(user_id, workspace_id, note_id, body)


@router.delete("/{note_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_note(
    workspace_id: str,
    note_id: str,
    user_id: str = Depends(get_current_user),
):
    await service.delete_note(user_id, workspace_id, note_id)
