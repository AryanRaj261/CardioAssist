import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from slowapi import Limiter, _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded
from slowapi.middleware import SlowAPIMiddleware
from slowapi.util import get_remote_address

from app.core.config import get_settings
from app.core.logging import configure_logging
from app.routers import admin, assistant, auth, chat, documents, ecg, health, history, pin, predict, rbac, realtime, report_extract, share
from app.services.ecg_service import EcgInferenceService
from app.services.predictor import load_tabular_model

configure_logging()
logger = logging.getLogger(__name__)
settings = get_settings()

def rate_limit_key(request: Request) -> str:
    """Proxy-aware key so users behind Next.js/Caddy don't share one global bucket."""
    real_ip = request.headers.get("X-Real-IP")
    if real_ip:
        return real_ip.split(",")[0].strip()
    user_id = request.headers.get("X-User-Id")
    if user_id:
        return f"user:{user_id}"
    return get_remote_address(request)


limiter = Limiter(
    key_func=rate_limit_key,
    default_limits=[f"{settings.rate_limit_per_minute}/minute"],
)


@asynccontextmanager
async def lifespan(app: FastAPI):
    settings.upload_dir.mkdir(parents=True, exist_ok=True)
    model_path = settings.resolved_tabular_model_path
    predictor = load_tabular_model(model_path)
    app.state.predictor = predictor
    lifestyle_path = settings.model_dir / "cardio70k.joblib"
    app.state.lifestyle_predictor = (
        load_tabular_model(lifestyle_path) if lifestyle_path.is_file() else None
    )
    brfss_path = settings.model_dir / "brfss.joblib"
    app.state.brfss_predictor = (
        load_tabular_model(brfss_path) if brfss_path.is_file() else None
    )
    app.state.ecg_service = EcgInferenceService(settings.model_dir / "ecg_cnn.pt")

    logger.info(
        "CardioAssist API started",
        extra={
            "safe_fields": {
                "version": settings.app_version,
                "environment": settings.environment,
                "model_version": predictor.version,
                "model_type": predictor.model_type,
                "shap_units": predictor.shap_units,
            }
        },
    )
    yield
    logger.info("CardioAssist API shutting down")


app = FastAPI(
    title=settings.app_name,
    version=settings.app_version,
    description=(
        "Internal API for CardioAssist — an educational heart disease risk "
        "screening aid, not a diagnosis tool."
    ),
    docs_url="/docs" if settings.environment == "development" else None,
    redoc_url=None,
    lifespan=lifespan,
)

app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)
app.add_middleware(SlowAPIMiddleware)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "X-Internal-Secret", "X-User-Id"],
)


@app.middleware("http")
async def add_security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "no-referrer"
    response.headers["X-Permitted-Cross-Domain-Policies"] = "none"
    response.headers["Cache-Control"] = "no-store"
    return response


@app.exception_handler(RequestValidationError)
async def safe_validation_exception_handler(
    _: Request, exc: RequestValidationError
) -> JSONResponse:
    # Strip raw input values so invalid patient data is never echoed or logged.
    sanitized = [
        {"loc": err.get("loc"), "msg": err.get("msg"), "type": err.get("type")}
        for err in exc.errors()
    ]
    return JSONResponse(status_code=422, content={"detail": sanitized})


@app.exception_handler(Exception)
async def unhandled_exception_handler(_: Request, exc: Exception) -> JSONResponse:
    logger.error(
        "Unhandled server error",
        extra={"safe_fields": {"error_type": type(exc).__name__}},
    )
    return JSONResponse(
        status_code=500,
        content={"detail": "Internal server error."},
    )


app.include_router(health.router)
app.include_router(auth.router)
app.include_router(pin.router)
app.include_router(admin.router)
app.include_router(rbac.router)
app.include_router(assistant.router)
app.include_router(predict.router)
app.include_router(ecg.router)
app.include_router(report_extract.router)
app.include_router(documents.router)
app.include_router(chat.router)
app.include_router(share.router)
app.include_router(history.router)
app.include_router(realtime.router)
