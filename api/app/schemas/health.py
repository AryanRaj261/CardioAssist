from datetime import datetime
from typing import Literal

from pydantic import BaseModel


class DatabaseStatus(BaseModel):
    connected: bool
    pgvector_enabled: bool
    tables: list[str]
    expected_tables_ready: bool


class HealthResponse(BaseModel):
    status: Literal["ok", "degraded"]
    service: str
    version: str
    model_version: str | None = None
    environment: str
    timestamp: datetime
    database: DatabaseStatus
    models_directory_exists: bool
    available_model_files: list[str]
    disclaimer: str
