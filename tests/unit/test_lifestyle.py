from __future__ import annotations

import importlib
import logging
import sys
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

ROOT_DIR = Path(__file__).resolve().parents[2]
API_DIR = ROOT_DIR / "api"
if str(API_DIR) not in sys.path:
    sys.path.insert(0, str(API_DIR))

TEST_SECRET = "test_lifestyle_secret_value_987654"
MODEL_DIR = ROOT_DIR / "ml" / "models"
TABULAR_MODEL = MODEL_DIR / "tabular.joblib"
CARDIO70K_MODEL = MODEL_DIR / "cardio70k.joblib"

VALID_LIFESTYLE_PAYLOAD: dict[str, Any] = {
    "age_years": 58,
    "gender": 2,
    "height": 172,
    "weight": 86,
    "ap_hi": 148,
    "ap_lo": 92,
    "cholesterol": 2,
    "gluc": 1,
    "smoke": 1,
    "alco": 0,
    "active": 0,
}

EXPECTED_LIFESTYLE_FEATURES = {
    "age_years",
    "height",
    "weight",
    "ap_hi",
    "ap_lo",
    "bmi",
    "pulse_pressure",
    "gender",
    "cholesterol",
    "gluc",
    "smoke",
    "alco",
    "active",
}


def _create_app(monkeypatch: pytest.MonkeyPatch, model_dir: Path | None = None):
    if not TABULAR_MODEL.is_file() or not CARDIO70K_MODEL.is_file():
        pytest.skip("Trained model artifacts are required for lifestyle integration unit tests.")
    pytest.importorskip("xgboost")
    pytest.importorskip("shap")

    monkeypatch.setenv("DATABASE_URL", "postgresql+psycopg://user:pass@localhost:5432/testdb")
    monkeypatch.setenv("INTERNAL_API_SECRET", TEST_SECRET)
    monkeypatch.setenv("TABULAR_MODEL_PATH", str(TABULAR_MODEL))
    monkeypatch.setenv("MODEL_DIR", str(model_dir or MODEL_DIR))
    monkeypatch.setenv("ENVIRONMENT", "test")

    from app.core import config as config_module

    config_module.get_settings.cache_clear()
    import app.main as main_module

    return importlib.reload(main_module)


def test_lifestyle_valid_prediction_with_treeshap(monkeypatch: pytest.MonkeyPatch) -> None:
    main_module = _create_app(monkeypatch)
    with TestClient(main_module.app) as client:
        assert main_module.app.state.lifestyle_predictor is not None
        resp = client.post(
            "/predict/lifestyle",
            json=VALID_LIFESTYLE_PAYLOAD,
            headers={"X-Internal-Secret": TEST_SECRET},
        )
        assert resp.status_code == 200
        body = resp.json()
        assert body["urgent"] is False
        assert body["model_version"].startswith("cardio70k-")
        assert body["model_type"] == "XGBClassifier"
        assert body["shap_units"] == "log-odds"
        assert 0.0 <= body["probability"] <= 1.0
        assert isinstance(body["above_threshold"], bool)
        assert len(body["top_factors"]) == 5
        assert "not a medical diagnosis" in body["notice"].lower()
        for factor in body["top_factors"]:
            assert factor["feature"] in EXPECTED_LIFESTYLE_FEATURES
            assert factor["direction"] in {"increases_risk", "decreases_risk", "neutral"}


@pytest.mark.parametrize(
    "bad_patch",
    [
        {"ap_hi": 80, "ap_lo": 120},
        {"ap_hi": 110, "ap_lo": 110},
        {"age_years": 12},
        {"height": 90},
        {"weight": 300},
        {"gender": 3},
        {"cholesterol": 4},
        {"gluc": 0},
        {"unexpected": 1},
    ],
)
def test_lifestyle_invalid_input_returns_422_without_echo(
    monkeypatch: pytest.MonkeyPatch, bad_patch: dict[str, Any]
) -> None:
    main_module = _create_app(monkeypatch)
    payload = {**VALID_LIFESTYLE_PAYLOAD, **bad_patch}
    with TestClient(main_module.app) as client:
        resp = client.post(
            "/predict/lifestyle",
            json=payload,
            headers={"X-Internal-Secret": TEST_SECRET},
        )
        assert resp.status_code == 422
        for err in resp.json()["detail"]:
            assert "input" not in err


@pytest.mark.parametrize(
    "symptom_patch",
    [
        {"chest_pain_now": True},
        {"trouble_breathing": True},
        {"chest_pain_now": True, "trouble_breathing": True},
    ],
)
def test_lifestyle_urgent_symptoms_return_112_without_score(
    monkeypatch: pytest.MonkeyPatch, symptom_patch: dict[str, bool]
) -> None:
    main_module = _create_app(monkeypatch)
    payload = {**VALID_LIFESTYLE_PAYLOAD, **symptom_patch}
    with TestClient(main_module.app) as client:
        resp = client.post(
            "/predict/lifestyle",
            json=payload,
            headers={"X-Internal-Secret": TEST_SECRET},
        )
        assert resp.status_code == 200
        body = resp.json()
        assert set(body.keys()) == {"urgent", "message"}
        assert body["urgent"] is True
        assert "112" in body["message"]
        assert "emergency" in body["message"].lower()


def test_lifestyle_requires_internal_secret(monkeypatch: pytest.MonkeyPatch) -> None:
    main_module = _create_app(monkeypatch)
    with TestClient(main_module.app) as client:
        assert client.post("/predict/lifestyle", json=VALID_LIFESTYLE_PAYLOAD).status_code == 401
        assert (
            client.post(
                "/predict/lifestyle",
                json=VALID_LIFESTYLE_PAYLOAD,
                headers={"X-Internal-Secret": "wrong-secret"},
            ).status_code
            == 401
        )


def test_lifestyle_missing_model_returns_503(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    main_module = _create_app(monkeypatch, model_dir=tmp_path)
    with TestClient(main_module.app) as client:
        assert main_module.app.state.lifestyle_predictor is None
        resp = client.post(
            "/predict/lifestyle",
            json=VALID_LIFESTYLE_PAYLOAD,
            headers={"X-Internal-Secret": TEST_SECRET},
        )
        assert resp.status_code == 503


def test_lifestyle_does_not_log_patient_inputs(
    monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    main_module = _create_app(monkeypatch)
    sentinel_payload = {
        **VALID_LIFESTYLE_PAYLOAD,
        "ap_hi": 177,
        "ap_lo": 103,
        "weight": 93.5,
        "age_years": 63,
    }
    with caplog.at_level(logging.INFO):
        with TestClient(main_module.app) as client:
            resp = client.post(
                "/predict/lifestyle",
                json=sentinel_payload,
                headers={"X-Internal-Secret": TEST_SECRET},
            )
            assert resp.status_code == 200

    combined_logs = " ".join(record.getMessage() for record in caplog.records)
    for forbidden in ("177", "103", "93.5", "ap_hi", "ap_lo", "weight"):
        assert forbidden not in combined_logs


def test_lifestyle_simulate_is_stateless_and_guards_urgent(monkeypatch: pytest.MonkeyPatch) -> None:
    main_module = _create_app(monkeypatch)
    with TestClient(main_module.app) as client:
        resp = client.post(
            "/predict/lifestyle/simulate",
            json=VALID_LIFESTYLE_PAYLOAD,
            headers={"X-Internal-Secret": TEST_SECRET},
        )
        assert resp.status_code == 200
        body = resp.json()
        assert body["urgent"] is False
        assert body["assessment_id"] is None
        assert body["model_type"] == "XGBClassifier"
        assert body["shap_units"] == "log-odds"
        assert len(body["top_factors"]) == 5

        urg = client.post(
            "/predict/lifestyle/simulate",
            json={**VALID_LIFESTYLE_PAYLOAD, "trouble_breathing": True},
            headers={"X-Internal-Secret": TEST_SECRET},
        )
        assert urg.status_code == 200
        assert urg.json()["urgent"] is True
        assert "112" in urg.json()["message"]
