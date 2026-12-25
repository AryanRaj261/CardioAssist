import json
import logging
import sys
from datetime import datetime, timezone

SENSITIVE_KEYS = frozenset(
    {
        "password",
        "password_hash",
        "new_password",
        "pin",
        "new_pin",
        "current_pin",
        "pin_hash",
        "secret",
        "token",
        "token_hash",
        "raw_token",
        "share_url",
        "code",
        "dev_code",
        "magic_url",
        "dev_magic_url",
        "reset_url",
        "dev_reset_url",
        "email",
        "x-internal-secret",
        "authorization",
        "inputs",
        "explanation",
        "probabilities",
        "labels",
        "question",
        "answer",
        "citations",
        "age",
        "sex",
        "cp",
        "trestbps",
        "chol",
        "fbs",
        "restecg",
        "thalach",
        "exang",
        "oldpeak",
        "slope",
        "ca",
        "thal",
        # Cardio 70K vitals & lifestyle fields
        "age_years",
        "gender",
        "height",
        "weight",
        "bmi",
        "ap_hi",
        "ap_lo",
        "pulse_pressure",
        "cholesterol",
        "gluc",
        "smoke",
        "alco",
        "active",
        # BRFSS 3-cohort population survey fields
        "age_category",
        "general_health",
        "diabetes",
        "smoking",
        "physical_activity",
        "heavy_alcohol",
        "ecg",
        "report",
        "chest_pain_now",
        "trouble_breathing",
        "probability",
        "top_factors",
        "shap_value",
        "shap_values",
    }
)


class SafeJsonFormatter(logging.Formatter):
    """JSON formatter that omits sensitive credentials and medical fields."""

    def format(self, record: logging.LogRecord) -> str:
        payload: dict[str, object] = {
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "level": record.levelname,
            "logger": record.name,
            "message": record.getMessage(),
        }
        extra = getattr(record, "safe_fields", None)
        if isinstance(extra, dict):
            for key, value in extra.items():
                if key.lower() in SENSITIVE_KEYS:
                    payload[key] = "[REDACTED]"
                else:
                    payload[key] = value
        return json.dumps(payload)


def configure_logging() -> None:
    handler = logging.StreamHandler(sys.stdout)
    handler.setFormatter(SafeJsonFormatter())
    root = logging.getLogger()
    root.handlers.clear()
    root.addHandler(handler)
    root.setLevel(logging.INFO)
    # Prevent verbose query/header logging from leaking medical values.
    logging.getLogger("uvicorn.access").setLevel(logging.WARNING)
    logging.getLogger("sqlalchemy.engine").setLevel(logging.WARNING)
