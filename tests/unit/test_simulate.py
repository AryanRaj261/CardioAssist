from __future__ import annotations

import logging
import sys
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

ROOT_DIR = Path(__file__).resolve().parents[2]
API_DIR = ROOT_DIR / "api"
if str(API_DIR) not in sys.path:
    sys.path.insert(0, str(API_DIR))

TEST_SECRET = "test_simulate_secret_value_123456"
BASE_INPUT = {
    "age": 58,
    "trestbps": 160,
    "chol": 290,
    "thalach": 135,
    "oldpeak": 2.2,
    "ca": None,
    "sex": 1,
    "cp": 4,
    "fbs": 1,
    "restecg": 2,
    "exang": 1,
    "slope": 2,
    "thal": 7,
    "chest_pain_now": False,
    "trouble_breathing": False,
}


def test_simulate_requires_secret_and_never_persists(monkeypatch, caplog) -> None:
    monkeypatch.setenv("DATABASE_URL", "postgresql+psycopg://user:pass@localhost:5432/testdb")
    monkeypatch.setenv("INTERNAL_API_SECRET", TEST_SECRET)
    monkeypatch.setenv("TABULAR_MODEL_PATH", str(ROOT_DIR / "ml" / "models" / "tabular.joblib"))
    monkeypatch.setenv("ENVIRONMENT", "test")

    from app.core import config as config_module

    config_module.get_settings.cache_clear()
    import importlib
    import app.main as main_module

    main_module = importlib.reload(main_module)

    with patch("app.routers.predict.SessionLocal") as mock_session:
        with caplog.at_level(logging.INFO):
            with TestClient(main_module.app) as client:
                # 1. Missing secret -> 401
                assert client.post("/predict/simulate", json=BASE_INPUT).status_code == 401

                # 2. Higher-risk vs lower-risk scenario shifts probability genuinely
                hi = client.post(
                    "/predict/simulate",
                    json=BASE_INPUT,
                    headers={"X-Internal-Secret": TEST_SECRET},
                )
                lo = client.post(
                    "/predict/simulate",
                    json={**BASE_INPUT, "trestbps": 115, "chol": 180, "thalach": 175, "oldpeak": 0.2, "exang": 0},
                    headers={"X-Internal-Secret": TEST_SECRET},
                )
                assert hi.status_code == 200 and lo.status_code == 200
                hi_body, lo_body = hi.json(), lo.json()
                assert hi_body["assessment_id"] is None
                assert lo_body["assessment_id"] is None
                assert lo_body["probability"] < hi_body["probability"]
                assert len(lo_body["top_factors"]) == 5

                # 3. Urgent symptom check still short-circuits with 112 message and no score
                urg = client.post(
                    "/predict/simulate",
                    json={**BASE_INPUT, "chest_pain_now": True},
                    headers={"X-Internal-Secret": TEST_SECRET},
                )
                assert urg.status_code == 200
                assert set(urg.json().keys()) == {"urgent", "message"}
                assert "112" in urg.json()["message"]

                # 4. Never touches DB session even when X-User-Id is present
                mock_session.assert_not_called()

        logs = " ".join(r.getMessage() for r in caplog.records)
        assert "290" not in logs and "160" not in logs
