from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application settings loaded from environment variables."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "CardioAssist API"
    app_version: str = "0.1.0"
    environment: Literal["development", "production", "test"] = "development"

    database_url: str = Field(..., min_length=10)
    internal_api_secret: str = Field(..., min_length=16)

    admin_emails: str = ""
    model_dir: Path = Path("/app/models")
    tabular_model_path: Path | None = None
    upload_dir: Path = Path("/app/uploads")

    max_upload_mb: int = Field(default=10, ge=1, le=50)
    rate_limit_per_minute: int = Field(default=60, ge=1, le=1000)

    llm_base_url: str = "https://api.openai.com/v1"
    llm_api_key: str = ""
    llm_model: str = "gpt-4o-mini"

    app_public_url: str = "http://localhost:3000"
    emergency_number: str = "112"
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_user: str = ""
    smtp_password: str = ""
    smtp_from: str = "no-reply@cardioassist.local"

    # Auth mode: "local" | "keycloak" | "hybrid"
    auth_mode: Literal["local", "keycloak", "hybrid"] = "hybrid"
    keycloak_issuer: str = "http://localhost:8080/realms/cardioassist"
    keycloak_jwks_url: str = ""
    keycloak_audience: str = "cardioassist-api"
    cors_allowed_origins: str = "http://localhost:3000,http://localhost"

    @property
    def resolved_jwks_url(self) -> str:
        if self.keycloak_jwks_url:
            return self.keycloak_jwks_url
        return f"{self.keycloak_issuer.rstrip('/')}/protocol/openid-connect/certs"

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_allowed_origins.split(",") if o.strip()]

    @field_validator("database_url", mode="before")
    @classmethod
    def _normalize_database_url(cls, value: str) -> str:
        if not isinstance(value, str):
            return value
        url = value.strip()
        # Managed Postgres providers (Neon, Supabase, Render, Railway, Prisma) often
        # emit postgres:// or postgresql:// — normalize for SQLAlchemy + psycopg 3.
        if url.startswith("postgres://"):
            return "postgresql+psycopg://" + url[len("postgres://") :]
        if url.startswith("postgresql://"):
            return "postgresql+psycopg://" + url[len("postgresql://") :]
        return url

    @field_validator("model_dir", "upload_dir", mode="before")
    @classmethod
    def _coerce_path(cls, value: str | Path) -> Path:
        return Path(value)

    @field_validator("tabular_model_path", mode="before")
    @classmethod
    def _coerce_optional_path(cls, value: str | Path | None) -> Path | None:
        if value is None or value == "":
            return None
        return Path(value)

    @property
    def resolved_tabular_model_path(self) -> Path:
        return self.tabular_model_path or (self.model_dir / "tabular.joblib")

    @property
    def max_upload_bytes(self) -> int:
        return self.max_upload_mb * 1024 * 1024

    @property
    def admin_email_set(self) -> set[str]:
        return {
            email.strip().lower()
            for email in self.admin_emails.split(",")
            if email.strip()
        }


@lru_cache
def get_settings() -> Settings:
    return Settings()
