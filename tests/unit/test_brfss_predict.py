from pathlib import Path

from fastapi.testclient import TestClient

from app.core.config import get_settings
from app.main import app
from app.services.predictor import load_tabular_model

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


def _headers() -> dict[str, str]:
    return {"X-Internal-Secret": get_settings().internal_api_secret}


def _ensure_brfss_loaded() -> None:
    model_path = Path(__file__).resolve().parents[2] / "ml" / "models" / "brfss.joblib"
    assert model_path.is_file(), f"Missing trained BRFSS model at {model_path}"
    app.state.brfss_predictor = load_tabular_model(model_path)


def test_population_predict_valid_and_treeshap():
    _ensure_brfss_loaded()
    with TestClient(app) as client:
        res = client.post("/predict/population", json=VALID_PAYLOAD, headers=_headers())
    assert res.status_code == 200, res.text
    data = res.json()
    assert data["urgent"] is False
    assert 0.0 <= data["probability"] <= 1.0
    assert data["shap_units"] == "log-odds"
    assert len(data["top_factors"]) == 5
    assert "not a medical diagnosis" in data["notice"].lower()
    assert data["model_version"].startswith("brfss3-")


def test_population_simulate_stateless():
    _ensure_brfss_loaded()
    with TestClient(app) as client:
        res = client.post("/predict/population/simulate", json=VALID_PAYLOAD, headers=_headers())
    assert res.status_code == 200, res.text
    data = res.json()
    assert data["urgent"] is False
    assert data["assessment_id"] is None


def test_population_predict_urgent_symptom_short_circuit():
    _ensure_brfss_loaded()
    urgent_payload = {**VALID_PAYLOAD, "chest_pain_now": True}
    with TestClient(app) as client:
        res = client.post("/predict/population", json=urgent_payload, headers=_headers())
    assert res.status_code == 200, res.text
    data = res.json()
    assert data["urgent"] is True
    assert "probability" not in data
    assert "112" in data["message"]


def test_population_predict_invalid_input_422():
    _ensure_brfss_loaded()
    bad_payload = {**VALID_PAYLOAD, "age_category": 99, "bmi": 5.0}
    with TestClient(app) as client:
        res = client.post("/predict/population", json=bad_payload, headers=_headers())
    assert res.status_code == 422


def test_population_predict_missing_secret_401():
    _ensure_brfss_loaded()
    with TestClient(app) as client:
        res = client.post("/predict/population", json=VALID_PAYLOAD)
    assert res.status_code == 401
