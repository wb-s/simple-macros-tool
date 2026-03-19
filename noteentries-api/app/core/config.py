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


settings = Settings()
