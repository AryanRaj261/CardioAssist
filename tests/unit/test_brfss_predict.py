from __future__ import annotations

import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

ROOT_DIR = Path(__file__).resolve().parents[2]
API_DIR = ROOT_DIR / "api"
if str(API_DIR) not in sys.path:
    sys.path.insert(0, str(API_DIR))

TEST_SECRET = "test_brfss_internal_secret_123456"

VALID_PAYLOAD = {
    "bmi": 28.4,
    "age_category": 9,
    "general_health": 3,
    "sex": 1,
    "diabetes": 2,
    "smoking": 1,
    "physical_activity": 0,
    "heavy_alcohol": 0,
    "chest_pain_now": False,
    "trouble_breathing": False,
}


@pytest.fixture()
def brfss_client(monkeypatch: pytest.MonkeyPatch):
    from app.core.config import get_settings
    from app.main import app
    from app.services.predictor import load_tabular_model

    monkeypatch.setenv("INTERNAL_API_SECRET", TEST_SECRET)
    monkeypatch.setenv("DATABASE_URL", "postgresql+psycopg://test:test@127.0.0.1:5432/test")
    get_settings.cache_clear()

    model_path = ROOT_DIR / "ml" / "models" / "brfss.joblib"
    assert model_path.is_file(), f"Missing trained BRFSS model at {model_path}"

    with TestClient(app) as client:
        app.state.brfss_predictor = load_tabular_model(model_path)
        yield client, {"X-Internal-Secret": TEST_SECRET}

    get_settings.cache_clear()


def test_population_predict_valid_and_treeshap(brfss_client):
    client, headers = brfss_client
    res = client.post("/predict/population", json=VALID_PAYLOAD, headers=headers)
    assert res.status_code == 200, res.text
    data = res.json()
    assert data["urgent"] is False
    assert 0.0 <= data["probability"] <= 1.0
    assert data["shap_units"] == "log-odds"
    assert len(data["top_factors"]) == 5
    assert "not a medical diagnosis" in data["notice"].lower()
    assert data["model_version"].startswith("brfss3-")


def test_population_simulate_stateless(brfss_client):
    client, headers = brfss_client
    res = client.post("/predict/population/simulate", json=VALID_PAYLOAD, headers=headers)
    assert res.status_code == 200, res.text
    data = res.json()
    assert data["urgent"] is False
    assert data["assessment_id"] is None


def test_population_predict_urgent_symptom_short_circuit(brfss_client):
    client, headers = brfss_client
    urgent_payload = {**VALID_PAYLOAD, "chest_pain_now": True}
    res = client.post("/predict/population", json=urgent_payload, headers=headers)
    assert res.status_code == 200, res.text
    data = res.json()
    assert data["urgent"] is True
    assert "probability" not in data
    assert "112" in data["message"]


def test_population_predict_invalid_input_422(brfss_client):
    client, headers = brfss_client
    bad_payload = {**VALID_PAYLOAD, "age_category": 99, "bmi": 5.0}
    res = client.post("/predict/population", json=bad_payload, headers=headers)
    assert res.status_code == 422


def test_population_predict_missing_secret_401(brfss_client):
    client, _ = brfss_client
    res = client.post("/predict/population", json=VALID_PAYLOAD)
    assert res.status_code == 401
