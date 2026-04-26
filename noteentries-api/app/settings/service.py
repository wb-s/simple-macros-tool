import uuid
from datetime import datetime, timezone
from app.db.pool import get_conn
from app.settings.schemas import SettingsUpdate, SettingsOut

_DEFAULT_PANEL_TITLE = "MACROS"
_DEFAULT_WORKSPACES = ["Workouts", "Meals"]


async def get_settings(user_id: str) -> SettingsOut:
    uid = uuid.UUID(user_id)
    async with get_conn() as conn:
        row = await conn.fetchrow(
            "SELECT panel_title, updated_at, tutorial_completed FROM user_settings WHERE user_id = $1",
            uid,
        )
        if not row:
            # First load — seed default workspaces and notes if the user has none
            ws_count = await conn.fetchval(
                "SELECT COUNT(*) FROM workspaces WHERE user_id = $1", uid
            )
            is_new_user = ws_count == 0
            if is_new_user:
                note_name = datetime.now(timezone.utc).strftime("%B %Y")
                for ws_name in _DEFAULT_WORKSPACES:
                    ws_row = await conn.fetchrow(
                        "INSERT INTO workspaces (user_id, name) VALUES ($1, $2) "
                        "RETURNING id",
                        uid, ws_name,
                    )
                    await conn.execute(
                        "INSERT INTO notes (workspace_id, user_id, name) VALUES ($1, $2, $3)",
                        ws_row["id"], uid, note_name,
                    )
                # Persist tutorial_completed=false so subsequent calls return the
                # correct value even if this function is called again before the
                # tutorial completes (e.g. if AppShell remounts mid-session).
                await conn.execute(
                    "INSERT INTO user_settings (user_id, tutorial_completed) "
                    "VALUES ($1, FALSE) ON CONFLICT (user_id) DO NOTHING",
                    uid,
                )
            return SettingsOut(
                panel_title=_DEFAULT_PANEL_TITLE,
                updated_at=datetime.now(timezone.utc),
                tutorial_completed=not is_new_user,
            )
    return SettingsOut(**dict(row))


async def complete_tutorial(user_id: str) -> None:
    uid = uuid.UUID(user_id)
    async with get_conn() as conn:
        await conn.execute(
            """
            INSERT INTO user_settings (user_id, tutorial_completed)
            VALUES ($1, TRUE)
            ON CONFLICT (user_id) DO UPDATE
              SET tutorial_completed = TRUE,
                  updated_at = NOW()
            """,
            uid,
        )


async def update_settings(user_id: str, body: SettingsUpdate) -> SettingsOut:
    uid = uuid.UUID(user_id)
    async with get_conn() as conn:
        row = await conn.fetchrow(
            """
            INSERT INTO user_settings (user_id, panel_title)
            VALUES ($1, $2)
            ON CONFLICT (user_id) DO UPDATE
              SET panel_title = EXCLUDED.panel_title,
                  updated_at  = NOW()
            RETURNING panel_title, updated_at, tutorial_completed
            """,
            uid,
            body.panel_title,
        )
    return SettingsOut(**dict(row))
