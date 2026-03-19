from pydantic_settings import BaseSettings
from pydantic import Field
from typing import List


class Settings(BaseSettings):
    # --------------------------------------------------
    # App
    # --------------------------------------------------
    ENV: str = Field(..., description="dev | prod")
    LOG_LEVEL: str = "INFO"

    # --------------------------------------------------
    # Supabase Auth
    # --------------------------------------------------
    SUPABASE_URL: str
    SUPABASE_JWT_ISSUER: str
    SUPABASE_JWT_AUD: str | None = None

    # --------------------------------------------------
    # Database (IMPORTANT: must be str, not AnyUrl)
    # --------------------------------------------------
    DATABASE_URL: str

    # --------------------------------------------------
    # Redis
    # --------------------------------------------------
    REDIS_URL: str

    # --------------------------------------------------
    # CORS
    # --------------------------------------------------
    ALLOWED_ORIGINS: List[str] = []

    class Config:
        env_file = ".env"
        case_sensitive = True


settings = Settings()
