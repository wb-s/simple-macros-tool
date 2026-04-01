import json
import logging
from fastapi import APIRouter, Depends, HTTPException, Request, status
from fastapi.responses import StreamingResponse

from app.auth.dependencies import get_current_user
from app.core.rate_limit import limiter
from app.ai import service
from app.ai.schemas import StoreKeyRequest, KeyOut, ChatRequest
from app.ai.providers import stream_anthropic_chat

router = APIRouter(prefix="/ai", tags=["ai"])
logger = logging.getLogger(__name__)


@router.post("/keys", response_model=KeyOut)
async def store_key(
    body: StoreKeyRequest,
    user_id: str = Depends(get_current_user),
):
    return await service.store_key(user_id, body)


@router.get("/keys", response_model=list[KeyOut])
async def list_keys(
    user_id: str = Depends(get_current_user),
):
    return await service.get_keys(user_id)


@router.delete("/keys/{provider}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_key(
    provider: str,
    user_id: str = Depends(get_current_user),
):
    await service.delete_key(user_id, provider)


@router.post("/chat")
@limiter.limit("20/hour")
async def chat(
    request: Request,
    body: ChatRequest,
    user_id: str = Depends(get_current_user),
):
    api_key = await service.get_decrypted_key(user_id, "anthropic")
    if not api_key:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No Anthropic API key configured.",
        )

    async def event_stream():
        try:
            async for chunk in stream_anthropic_chat(api_key, user_id, body.message):
                yield chunk
        except Exception:
            logger.exception("Chat stream error for user %s", user_id)
            yield f"data: {json.dumps({'type': 'error', 'content': 'Something went wrong'})}\n\n"
            yield "data: [DONE]\n\n"

    return StreamingResponse(
        event_stream(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )
