from __future__ import annotations

import json
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from sklearn.pipeline import Pipeline

ROOT_DIR = Path(__file__).resolve().parents[2]
MODEL_PATH = ROOT_DIR / "ml" / "models" / "tabular.joblib"
METRICS_PATH = ROOT_DIR / "ml" / "models" / "tabular_metrics.json"


def test_real_tabular_artifact_contract_and_inference() -> None:
    assert MODEL_PATH.is_file(), "Run python3 ml/train.py first."
    artifact = joblib.load(MODEL_PATH)

    for key in ("pipeline", "threshold", "version", "features", "background"):
        assert key in artifact, f"Missing key: {key}"

    pipe = artifact["pipeline"]
    assert isinstance(pipe, Pipeline)
    assert "prep" in pipe.named_steps and "model" in pipe.named_steps
    assert 0.0 <= float(artifact["threshold"]) <= 1.0

    # Test real prediction with ca and thal missing (NaN) to verify in-pipeline imputation.
    sample = pd.DataFrame(
        [
            {
                "age": 58,
                "trestbps": 140.0,
                "chol": 247.0,
                "thalach": 148.0,
                "oldpeak": 1.6,
                "ca": np.nan,
                "sex": 1,
                "cp": 4,
                "fbs": 0,
                "restecg": 2,
                "exang": 1,
                "slope": 2,
                "thal": np.nan,
            }
        ],
        columns=artifact["features"],
    )
    prob = float(pipe.predict_proba(sample)[0, 1])
    assert 0.0 <= prob <= 1.0


def test_real_tabular_metrics_json_integrity() -> None:
    assert METRICS_PATH.is_file(), "Run python3 ml/train.py first."
    metrics = json.loads(METRICS_PATH.read_text(encoding="utf-8"))

    assert metrics["dataset"]["rows_after_dedup"] > 0
    assert metrics["split"]["train_rows"] + metrics["split"]["test_rows"] == metrics["dataset"]["rows_after_dedup"]
    test = metrics["held_out_test"]
    for field in ("recall", "precision", "f1", "roc_auc", "brier_score"):
        assert 0.0 <= float(test[field]) <= 1.0
    cm = test["confusion_matrix"]["matrix"]
    assert len(cm) == 2 and len(cm[0]) == 2 and len(cm[1]) == 2
    assert sum(cm[0]) + sum(cm[1]) == metrics["split"]["test_rows"]
