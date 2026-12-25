import logging
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, Request, Response, status

from app.core.config import Settings, get_settings
from app.database.session import check_database_status
from app.schemas.health import DatabaseStatus, HealthResponse
from app.services.predictor import TabularPredictor

logger = logging.getLogger(__name__)
router = APIRouter(tags=["health"])

EXPECTED_TABLES = frozenset(
    {
        "users",
        "assessments",
        "ecg_results",
        "documents",
        "chunks",
        "chats",
        "password_reset_tokens",
        "audit_logs",
    }
)

DISCLAIMER = (
    "Educational screening aid only — not a medical diagnosis tool. "
    "For chest pain or trouble breathing, seek emergency care immediately (112 in India)."
)


@router.get("/health", response_model=HealthResponse)
def health_check(
    request: Request,
    response: Response,
    settings: Settings = Depends(get_settings),
) -> HealthResponse:
    """Report live API, model version, PostgreSQL/pgvector, and schema status."""
    predictor: TabularPredictor | None = getattr(request.app.state, "predictor", None)
    model_version = predictor.version if predictor is not None else None

    try:
        db_info = check_database_status()
        tables = list(db_info["tables"])
        db_status = DatabaseStatus(
            connected=bool(db_info["connected"]),
            pgvector_enabled=bool(db_info["pgvector_enabled"]),
            tables=tables,
            expected_tables_ready=EXPECTED_TABLES.issubset(set(tables)),
        )
    except Exception:
        logger.error(
            "Database health check failed",
            extra={"safe_fields": {"component": "database"}},
        )
        db_status = DatabaseStatus(
            connected=False,
            pgvector_enabled=False,
            tables=[],
            expected_tables_ready=False,
        )

    models_exists = settings.model_dir.exists() and settings.model_dir.is_dir()
    model_files: list[str] = []
    if models_exists:
        model_files = sorted(
            p.name
            for p in settings.model_dir.iterdir()
            if p.is_file() and not p.name.startswith(".")
        )

    is_healthy = (
        predictor is not None
        and db_status.connected
        and db_status.pgvector_enabled
        and db_status.expected_tables_ready
    )
    if not is_healthy:
        response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE

    return HealthResponse(
        status="ok" if is_healthy else "degraded",
        service=settings.app_name,
        version=settings.app_version,
        model_version=model_version,
        environment=settings.environment,
        timestamp=datetime.now(timezone.utc),
        database=db_status,
        models_directory_exists=models_exists,
        available_model_files=model_files,
        disclaimer=DISCLAIMER,
    )
