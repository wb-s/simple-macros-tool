import uuid
from app.db.pool import get_conn


async def save_message(user_id: str, role: str, content: str) -> None:
    uid = uuid.UUID(user_id)
    async with get_conn() as conn:
        await conn.execute(
            "INSERT INTO chat_messages (user_id, role, content) VALUES ($1, $2, $3)",
            uid,
            role,
            content,
        )


async def get_history(user_id: str, limit: int = 100) -> list[dict]:
    uid = uuid.UUID(user_id)
    async with get_conn() as conn:
        rows = await conn.fetch(
            """
            SELECT cm.role, cm.content, cm.created_at
            FROM chat_messages cm
            LEFT JOIN user_settings us ON us.user_id = cm.user_id
            WHERE cm.user_id = $1
              AND (us.chat_cleared_at IS NULL OR cm.created_at > us.chat_cleared_at)
            ORDER BY cm.created_at DESC
            LIMIT $2
            """,
            uid,
            limit,
        )
    return [dict(r) for r in reversed(rows)]


async def clear_history(user_id: str) -> None:
    uid = uuid.UUID(user_id)
    async with get_conn() as conn:
        await conn.execute(
            """
            INSERT INTO user_settings (user_id, chat_cleared_at)
            VALUES ($1, NOW())
            ON CONFLICT (user_id) DO UPDATE SET chat_cleared_at = NOW()
            """,
            uid,
        )
