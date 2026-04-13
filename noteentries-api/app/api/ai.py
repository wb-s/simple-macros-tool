import json
import logging
from typing import Literal
from fastapi import APIRouter, Depends, HTTPException, Request, status
from fastapi.responses import StreamingResponse

from app.auth.dependencies import get_current_user
from app.core.rate_limit import limiter
from app.ai import service
from app.ai.schemas import StoreKeyRequest, KeyOut, ChatRequest
from app.ai.providers import stream_anthropic_chat, stream_openai_chat
from app.ai import history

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
    provider: Literal["anthropic", "openai"],
    user_id: str = Depends(get_current_user),
):
    await service.delete_key(user_id, provider)


@router.get("/messages")
@limiter.limit("60/minute")
async def get_messages(
    request: Request,
    user_id: str = Depends(get_current_user),
):
    return await history.get_history(user_id)


@router.post("/messages/clear", status_code=status.HTTP_204_NO_CONTENT)
@limiter.limit("20/minute")
async def clear_messages(
    request: Request,
    user_id: str = Depends(get_current_user),
):
    await history.clear_history(user_id)


@router.post("/chat")
@limiter.limit("20/hour")
async def chat(
    request: Request,
    body: ChatRequest,
    user_id: str = Depends(get_current_user),
):
    api_key = await service.get_decrypted_key(user_id, body.provider)
    if not api_key:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"No {body.provider} API key configured.",
        )

    stream_fn = stream_anthropic_chat if body.provider == "anthropic" else stream_openai_chat

    await history.save_message(user_id, "user", body.message)

    async def event_stream():
        assistant_text = []
        try:
            async for chunk in stream_fn(api_key, user_id, body.message):
                # Parse the SSE line to extract the event payload for saving
                if chunk.startswith("data: ") and chunk.strip() != "data: [DONE]":
                    try:
                        event = json.loads(chunk[6:])
                        if event.get("type") == "text":
                            assistant_text.append(event["content"])
                        elif event.get("type") == "tool_call":
                            await history.save_message(user_id, "tool_call", event["tool"])
                    except (json.JSONDecodeError, KeyError):
                        pass
                yield chunk
        except Exception:
            logger.exception("Chat stream error for user %s", user_id)
            yield f"data: {json.dumps({'type': 'error', 'content': 'Something went wrong'})}\n\n"
            yield "data: [DONE]\n\n"
            return

        if assistant_text:
            await history.save_message(user_id, "assistant", "".join(assistant_text))

    return StreamingResponse(
        event_stream(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )
