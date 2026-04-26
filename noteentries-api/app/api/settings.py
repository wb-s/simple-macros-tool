from fastapi import APIRouter, Depends, status
from app.auth.dependencies import get_current_user
from app.settings import service
from app.settings.schemas import SettingsUpdate, SettingsOut

router = APIRouter(prefix="/settings", tags=["settings"])


@router.get("", response_model=SettingsOut)
async def get_settings(user_id: str = Depends(get_current_user)):
    return await service.get_settings(user_id)


@router.patch("", response_model=SettingsOut)
async def update_settings(
    body: SettingsUpdate,
    user_id: str = Depends(get_current_user),
):
    return await service.update_settings(user_id, body)


@router.post("/tutorial-complete", status_code=status.HTTP_204_NO_CONTENT)
async def complete_tutorial(user_id: str = Depends(get_current_user)):
    await service.complete_tutorial(user_id)
