from __future__ import annotations

import importlib
import logging
import sys
from pathlib import Path
from typing import Any

import joblib
import numpy as np
import pandas as pd
import pytest
from fastapi.testclient import TestClient
from sklearn.compose import ColumnTransformer
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LogisticRegression
from sklearn.neural_network import MLPClassifier
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler

API_DIR = Path(__file__).resolve().parents[2] / "api"
if str(API_DIR) not in sys.path:
    sys.path.insert(0, str(API_DIR))

TEST_SECRET = "test_internal_secret_value_123456"
FEATURES = [
    "age",
    "trestbps",
    "chol",
    "thalach",
    "oldpeak",
    "ca",
    "sex",
    "cp",
    "fbs",
    "restecg",
    "exang",
    "slope",
    "thal",
]
NUMERIC_FEATURES = ["age", "trestbps", "chol", "thalach", "oldpeak", "ca"]
CATEGORICAL_FEATURES = ["sex", "cp", "fbs", "restecg", "exang", "slope", "thal"]

VALID_PAYLOAD: dict[str, Any] = {
    "age": 58,
    "trestbps": 140,
    "chol": 247,
    "thalach": 148,
    "oldpeak": 1.6,
    "ca": 1,
    "sex": 1,
    "cp": 4,
    "fbs": 0,
    "restecg": 2,
    "exang": 1,
    "slope": 2,
    "thal": 7,
}


def _build_real_artifact(tmp_path: Path, model: Any, version: str) -> Path:
    """Fit a real sklearn Pipeline on small structured data solely to exercise API code."""
    rng = np.random.default_rng(42)
    n = 60
    df = pd.DataFrame(
        {
            "age": rng.integers(30, 76, size=n),
            "trestbps": rng.integers(95, 185, size=n).astype(float),
            "chol": rng.integers(140, 360, size=n).astype(float),
            "thalach": rng.integers(85, 195, size=n).astype(float),
            "oldpeak": np.round(rng.uniform(0.0, 4.5, size=n), 1),
            "ca": rng.choice([0.0, 1.0, 2.0, 3.0, np.nan], size=n),
            "sex": rng.choice([0, 1], size=n),
            "cp": rng.choice([1, 2, 3, 4], size=n),
            "fbs": rng.choice([0, 1], size=n),
            "restecg": rng.choice([0, 1, 2], size=n),
            "exang": rng.choice([0, 1], size=n),
            "slope": rng.choice([1, 2, 3], size=n),
            "thal": rng.choice([3.0, 6.0, 7.0, np.nan], size=n),
        }
    )
    risk_signal = (
        0.05 * (df["age"] - 50)
        + 0.7 * (df["cp"] == 4).astype(float)
        + 0.5 * df["oldpeak"]
        + 0.8 * df["exang"]
        - 0.03 * (df["thalach"] - 140)
    )
    y = (risk_signal > risk_signal.median()).astype(int).to_numpy()

    prep = ColumnTransformer(
        transformers=[
            (
                "num",
                Pipeline(
                    [
                        ("imputer", SimpleImputer(strategy="median")),
                        ("scaler", StandardScaler()),
                    ]
                ),
                NUMERIC_FEATURES,
            ),
            (
                "cat",
                Pipeline(
                    [
                        ("imputer", SimpleImputer(strategy="most_frequent")),
                        ("ohe", OneHotEncoder(handle_unknown="ignore")),
                    ]
                ),
                CATEGORICAL_FEATURES,
            ),
        ]
    )
    pipeline = Pipeline([("prep", prep), ("model", model)])
    pipeline.fit(df, y)

    artifact_path = tmp_path / f"tabular_{version}.joblib"
    joblib.dump(
        {
            "pipeline": pipeline,
            "threshold": 0.5,
            "version": version,
            "features": FEATURES,
        },
        artifact_path,
    )
    return artifact_path


def _create_client(monkeypatch: pytest.MonkeyPatch, model_path: Path):
    monkeypatch.setenv("DATABASE_URL", "postgresql+psycopg://user:pass@localhost:5432/testdb")
    monkeypatch.setenv("INTERNAL_API_SECRET", TEST_SECRET)
    monkeypatch.setenv("TABULAR_MODEL_PATH", str(model_path))
    monkeypatch.setenv("ENVIRONMENT", "test")

    from app.core import config as config_module

    config_module.get_settings.cache_clear()
    import app.main as main_module

    main_module = importlib.reload(main_module)
    return main_module


def _build_model_by_name(model_name: str) -> Any:
    if model_name == "logreg":
        return LogisticRegression(max_iter=500, random_state=42)
    if model_name == "mlp":
        return MLPClassifier(hidden_layer_sizes=(16, 8), max_iter=300, random_state=42)
    if model_name == "xgboost":
        xgboost = pytest.importorskip("xgboost")
        return xgboost.XGBClassifier(
            n_estimators=15,
            max_depth=3,
            learning_rate=0.2,
            eval_metric="logloss",
            random_state=42,
        )
    raise ValueError(f"Unknown model name: {model_name}")


def test_startup_fails_clearly_when_model_missing(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    missing = tmp_path / "does_not_exist.joblib"
    main_module = _create_client(monkeypatch, missing)
    with pytest.raises(RuntimeError, match="Tabular model file not found"):
        with TestClient(main_module.app):
            pass


@pytest.mark.parametrize("model_name", ["logreg", "mlp", "xgboost"])
def test_predict_valid_input_and_shap_units(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, model_name: str
) -> None:
    pytest.importorskip("shap")
    model = _build_model_by_name(model_name)
    version = f"test-{model_name}-1.0"
    artifact_path = _build_real_artifact(tmp_path, model, version)
    main_module = _create_client(monkeypatch, artifact_path)

    with TestClient(main_module.app) as client:
        resp = client.post(
            "/predict",
            json=VALID_PAYLOAD,
            headers={"X-Internal-Secret": TEST_SECRET},
        )
        assert resp.status_code == 200
        body = resp.json()
        assert body["urgent"] is False
        assert 0.0 <= body["probability"] <= 1.0
        assert isinstance(body["above_threshold"], bool)
        assert body["model_version"] == version
        assert len(body["top_factors"]) == 5
        assert body["shap_units"] in {"log-odds", "probability"}
        assert body["shap_baseline_note"]
        assert "not a medical diagnosis" in body["notice"].lower()
        for factor in body["top_factors"]:
            assert factor["feature"] in FEATURES
            assert factor["direction"] in {"increases_risk", "decreases_risk", "neutral"}

        health = client.get("/health")
        assert health.json()["model_version"] == version


def test_predict_allows_empty_ca_and_thal(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    pytest.importorskip("shap")
    artifact_path = _build_real_artifact(
        tmp_path, LogisticRegression(max_iter=500, random_state=42), "test-missing-1.0"
    )
    main_module = _create_client(monkeypatch, artifact_path)

    payload = {**VALID_PAYLOAD, "ca": None, "thal": ""}
    with TestClient(main_module.app) as client:
        resp = client.post(
            "/predict",
            json=payload,
            headers={"X-Internal-Secret": TEST_SECRET},
        )
        assert resp.status_code == 200
        assert 0.0 <= resp.json()["probability"] <= 1.0


@pytest.mark.parametrize(
    "bad_patch",
    [
        {"age": 5},
        {"trestbps": 500},
        {"oldpeak": -1.0},
        {"sex": 2},
        {"cp": 0},
        {"cp": 5},
        {"restecg": 3},
        {"slope": 0},
        {"ca": 4},
        {"thal": 5},
        {"unexpected_field": 123},
    ],
)
def test_predict_invalid_input_returns_422_without_echoing_value(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, bad_patch: dict[str, Any]
) -> None:
    pytest.importorskip("shap")
    artifact_path = _build_real_artifact(
        tmp_path, LogisticRegression(max_iter=500, random_state=42), "test-invalid-1.0"
    )
    main_module = _create_client(monkeypatch, artifact_path)

    payload = {**VALID_PAYLOAD, **bad_patch}
    with TestClient(main_module.app) as client:
        resp = client.post(
            "/predict",
            json=payload,
            headers={"X-Internal-Secret": TEST_SECRET},
        )
        assert resp.status_code == 422
        for err in resp.json()["detail"]:
            assert "input" not in err


def test_predict_missing_or_wrong_secret_returns_401(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    pytest.importorskip("shap")
    artifact_path = _build_real_artifact(
        tmp_path, LogisticRegression(max_iter=500, random_state=42), "test-auth-1.0"
    )
    main_module = _create_client(monkeypatch, artifact_path)

    with TestClient(main_module.app) as client:
        no_header = client.post("/predict", json=VALID_PAYLOAD)
        assert no_header.status_code == 401

        wrong_header = client.post(
            "/predict",
            json=VALID_PAYLOAD,
            headers={"X-Internal-Secret": "wrong_secret"},
        )
        assert wrong_header.status_code == 401


@pytest.mark.parametrize(
    "symptom_patch",
    [
        {"chest_pain_now": True},
        {"trouble_breathing": True},
        {"chest_pain_now": True, "trouble_breathing": True},
    ],
)
def test_predict_urgent_symptoms_return_only_emergency_message(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, symptom_patch: dict[str, bool]
) -> None:
    pytest.importorskip("shap")
    artifact_path = _build_real_artifact(
        tmp_path, LogisticRegression(max_iter=500, random_state=42), "test-urgent-1.0"
    )
    main_module = _create_client(monkeypatch, artifact_path)

    payload = {**VALID_PAYLOAD, **symptom_patch}
    with TestClient(main_module.app) as client:
        resp = client.post(
            "/predict",
            json=payload,
            headers={"X-Internal-Secret": TEST_SECRET},
        )
        assert resp.status_code == 200
        body = resp.json()
        assert set(body.keys()) == {"urgent", "message"}
        assert body["urgent"] is True
        assert "emergency" in body["message"].lower()


def test_predict_does_not_log_patient_inputs(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    pytest.importorskip("shap")
    artifact_path = _build_real_artifact(
        tmp_path, LogisticRegression(max_iter=500, random_state=42), "test-log-1.0"
    )
    main_module = _create_client(monkeypatch, artifact_path)

    # Distinctive sentinel values to detect any leakage in logs.
    sentinel_payload = {**VALID_PAYLOAD, "chol": 389, "trestbps": 173, "age": 71}
    with caplog.at_level(logging.INFO):
        with TestClient(main_module.app) as client:
            resp = client.post(
                "/predict",
                json=sentinel_payload,
                headers={"X-Internal-Secret": TEST_SECRET},
            )
            assert resp.status_code == 200

    combined_logs = " ".join(record.getMessage() for record in caplog.records)
    assert "389" not in combined_logs
    assert "173" not in combined_logs
    assert "chol" not in combined_logs
    assert "trestbps" not in combined_logs
