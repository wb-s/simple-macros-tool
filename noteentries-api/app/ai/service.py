import uuid
import logging
import anthropic
import openai
from fastapi import HTTPException
from app.db.pool import get_conn
from app.core.config import settings
from app.ai.encryption import encrypt_key, decrypt_key
from app.ai.schemas import StoreKeyRequest, KeyOut

logger = logging.getLogger(__name__)


async def store_key(user_id: str, body: StoreKeyRequest) -> KeyOut:
    if body.provider == "openai":
        await _validate_openai_key(body.api_key)
    else:
        await _validate_anthropic_key(body.api_key)
    uid = uuid.UUID(user_id)
    encrypted = encrypt_key(body.api_key, settings.AI_KEY_ENCRYPTION_SECRET)
    key_hint = body.api_key[-4:]
    async with get_conn() as conn:
        row = await conn.fetchrow(
            """
            INSERT INTO user_ai_keys (user_id, provider, encrypted_key, key_hint)
            VALUES ($1, $2, $3, $4)
            ON CONFLICT (user_id, provider) DO UPDATE
              SET encrypted_key = EXCLUDED.encrypted_key,
                  key_hint      = EXCLUDED.key_hint,
                  created_at    = NOW()
            RETURNING provider, key_hint, created_at
            """,
            uid, body.provider, encrypted, key_hint,
        )
    return KeyOut(**dict(row))


async def get_keys(user_id: str) -> list[KeyOut]:
    uid = uuid.UUID(user_id)
    async with get_conn() as conn:
        rows = await conn.fetch(
            "SELECT provider, key_hint, created_at FROM user_ai_keys WHERE user_id = $1",
            uid,
        )
    return [KeyOut(**dict(r)) for r in rows]


async def delete_key(user_id: str, provider: str) -> None:
    uid = uuid.UUID(user_id)
    async with get_conn() as conn:
        result = await conn.execute(
            "DELETE FROM user_ai_keys WHERE user_id = $1 AND provider = $2",
            uid, provider,
        )
    if result == "DELETE 0":
        raise HTTPException(status_code=404, detail="Key not found")


async def get_decrypted_key(user_id: str, provider: str) -> str | None:
    uid = uuid.UUID(user_id)
    async with get_conn() as conn:
        row = await conn.fetchrow(
            "SELECT encrypted_key FROM user_ai_keys WHERE user_id = $1 AND provider = $2",
            uid, provider,
        )
    if not row:
        return None
    return decrypt_key(bytes(row["encrypted_key"]), settings.AI_KEY_ENCRYPTION_SECRET)


async def _validate_anthropic_key(api_key: str) -> None:
    try:
        client = anthropic.AsyncAnthropic(api_key=api_key)
        await client.messages.create(
            model="claude-haiku-4-5-20251001",
            max_tokens=1,
            messages=[{"role": "user", "content": "hi"}],
        )
    except anthropic.AuthenticationError:
        raise HTTPException(status_code=400, detail="Invalid API key")
    except Exception as exc:
        logger.warning("Key validation failed: %s", exc)
        raise HTTPException(status_code=400, detail="Could not validate API key")


async def _validate_openai_key(api_key: str) -> None:
    try:
        client = openai.AsyncOpenAI(api_key=api_key)
        await client.chat.completions.create(
            model="gpt-4o-mini",
            max_tokens=1,
            messages=[{"role": "user", "content": "hi"}],
        )
    except openai.AuthenticationError:
        raise HTTPException(status_code=400, detail="Invalid API key")
    except Exception as exc:
        logger.warning("OpenAI key validation failed: %s", exc)
        raise HTTPException(status_code=400, detail="Could not validate API key")
