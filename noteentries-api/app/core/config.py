from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict
from typing import List


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")
    ENV: str = "dev"
    LOG_LEVEL: str = "INFO"
    DATABASE_URL: str
    REDIS_URL: str
    ALLOWED_ORIGINS: List[str] = []
    DEV_DEFAULT_USER_ID: str = "00000000-0000-0000-0000-000000000001"
    SUPABASE_URL: str = ""
    SUPABASE_SERVICE_ROLE_KEY: str = ""
    AI_KEY_ENCRYPTION_SECRET: str = ""
    APP_ANTHROPIC_API_KEY: str = ""
    APP_OPENAI_API_KEY: str = ""
    TOS_VERSION: str = "2026-04-27"
    PRIVACY_VERSION: str = "2026-04-27"
    BREVO_API_KEY: str = ""
    FEEDBACK_FROM_EMAIL: str = "noreply@undergroundstudios.io"
    FEEDBACK_TO_EMAIL: str = "feedback@undergroundstudios.io"

    @model_validator(mode="after")
    def check_prod_requirements(self) -> "Settings":
        if self.ENV == "prod":
            if not self.SUPABASE_URL:
                raise ValueError("SUPABASE_URL must be set in prod")
            if not self.SUPABASE_SERVICE_ROLE_KEY:
                raise ValueError("SUPABASE_SERVICE_ROLE_KEY must be set in prod")
            if not self.ALLOWED_ORIGINS:
                raise ValueError("ALLOWED_ORIGINS must be set in prod")
            if not self.AI_KEY_ENCRYPTION_SECRET:
                raise ValueError("AI_KEY_ENCRYPTION_SECRET must be set in prod")
        return self


settings = Settings()
