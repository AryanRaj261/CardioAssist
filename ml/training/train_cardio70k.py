#!/usr/bin/env python3
"""Train and evaluate CardioAssist large-scale lifestyle & vitals model (70,000 rows).

Dataset: Cardiovascular Disease Dataset (cardio_train.csv, 70,000 real records).
Inputs (11 everyday clinical/lifestyle measurements + 2 engineered features):
  age_years, gender, height, weight, ap_hi, ap_lo, cholesterol, gluc,
  smoke, alco, active, bmi (engineered), pulse_pressure (engineered)
Target: cardio (0 = absent, 1 = present)

Saves:
  ml/models/cardio70k.joblib
  ml/models/cardio70k_metrics.json
"""
from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import joblib
import numpy as np
import pandas as pd
import sklearn
from sklearn.calibration import calibration_curve
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import HistGradientBoostingClassifier, RandomForestClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (
    brier_score_loss,
    confusion_matrix,
    f1_score,
    precision_score,
    recall_score,
    roc_auc_score,
    roc_curve,
)
from sklearn.model_selection import StratifiedKFold, cross_val_predict, train_test_split
from sklearn.neural_network import MLPClassifier
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler

ROOT_DIR = Path(__file__).resolve().parents[2]
DEFAULT_DATA_PATH = ROOT_DIR / "ml" / "data" / "raw" / "cardio_train.csv"
DEFAULT_MODEL_PATH = ROOT_DIR / "ml" / "models" / "cardio70k.joblib"
DEFAULT_METRICS_PATH = ROOT_DIR / "ml" / "models" / "cardio70k_metrics.json"

NUMERIC_FEATURES = [
    "age_years",
    "height",
    "weight",
    "ap_hi",
    "ap_lo",
    "bmi",
    "pulse_pressure",
]
CATEGORICAL_FEATURES = ["gender", "cholesterol", "gluc", "smoke", "alco", "active"]
FEATURES = NUMERIC_FEATURES + CATEGORICAL_FEATURES


def load_and_clean(data_path: Path) -> tuple[pd.DataFrame, np.ndarray, dict[str, Any]]:
    if not data_path.is_file():
        raise FileNotFoundError(f"Dataset not found at '{data_path}'.")

    df = pd.read_csv(data_path, sep=";")
    if "id" in df.columns:
        df = df.drop(columns=["id"])
    raw_rows = len(df)

    df = df.drop_duplicates().reset_index(drop=True)
    duplicates_removed = raw_rows - len(df)

    # Filter physiologically impossible sensor/data-entry outliers.
    valid_mask = (
        df["ap_hi"].between(60, 260)
        & df["ap_lo"].between(30, 180)
        & (df["ap_hi"] > df["ap_lo"])
        & df["height"].between(120, 230)
        & df["weight"].between(30, 220)
    )
    outliers_removed = int((~valid_mask).sum())
    df = df.loc[valid_mask].reset_index(drop=True)

    df["age_years"] = np.round(df["age"] / 365.25, 1)
    df["bmi"] = np.round(df["weight"] / np.square(df["height"] / 100.0), 2)
    df["pulse_pressure"] = df["ap_hi"] - df["ap_lo"]

    X = df[FEATURES].copy()
    y = df["cardio"].astype(int).to_numpy()

    stats = {
        "source": "Cardiovascular Disease Dataset (cardio_train.csv)",
        "raw_rows": raw_rows,
        "duplicates_removed": duplicates_removed,
        "outliers_removed": outliers_removed,
        "rows_after_cleaning": len(df),
        "positive_rate": round(float(y.mean()), 4),
    }
    return X, y, stats


def build_preprocessor() -> ColumnTransformer:
    return ColumnTransformer(
        transformers=[
            ("num", StandardScaler(), NUMERIC_FEATURES),
            ("cat", OneHotEncoder(handle_unknown="ignore", sparse_output=False), CATEGORICAL_FEATURES),
        ]
    )


def build_candidates(random_state: int) -> dict[str, Any]:
    candidates: dict[str, Any] = {
        "logistic_regression": LogisticRegression(C=1.0, max_iter=1000, random_state=random_state),
        "hist_gradient_boosting": HistGradientBoostingClassifier(
            max_iter=250,
            max_depth=5,
            learning_rate=0.05,
            min_samples_leaf=40,
            l2_regularization=1.0,
            random_state=random_state,
        ),
        "random_forest": RandomForestClassifier(
            n_estimators=200,
            max_depth=12,
            min_samples_leaf=15,
            n_jobs=-1,
            random_state=random_state,
        ),
        "mlp_neural_net": MLPClassifier(
            hidden_layer_sizes=(64, 32),
            alpha=1e-2,
            max_iter=60,
            early_stopping=True,
            n_iter_no_change=8,
            random_state=random_state,
        ),
    }
    try:
        from xgboost import XGBClassifier

        candidates["xgboost"] = XGBClassifier(
            n_estimators=300,
            max_depth=4,
            learning_rate=0.05,
            subsample=0.85,
            colsample_bytree=0.85,
            reg_lambda=2.0,
            eval_metric="logloss",
            n_jobs=-1,
            random_state=random_state,
        )
    except ImportError:
        pass
    return candidates


def select_threshold_oof(y_true: np.ndarray, y_prob: np.ndarray) -> tuple[float, dict[str, float]]:
    best_thresh, best_f1 = 0.5, -1.0
    for thresh in np.linspace(0.30, 0.70, 81):
        preds = (y_prob >= thresh).astype(int)
        score = f1_score(y_true, preds, zero_division=0)
        if score > best_f1:
            best_f1 = score
            best_thresh = float(thresh)

    preds = (y_prob >= best_thresh).astype(int)
    return round(best_thresh, 4), {
        "recall": round(float(recall_score(y_true, preds, zero_division=0)), 4),
        "precision": round(float(precision_score(y_true, preds, zero_division=0)), 4),
        "f1": round(float(f1_score(y_true, preds, zero_division=0)), 4),
        "roc_auc": round(float(roc_auc_score(y_true, y_prob)), 4),
        "brier": round(float(brier_score_loss(y_true, y_prob)), 4),
    }


def bootstrap_ci(y_true: np.ndarray, y_prob: np.ndarray, threshold: float, n_boot: int = 300, seed: int = 42):
    rng = np.random.default_rng(seed)
    n = len(y_true)
    aucs, f1s, recs, precs = [], [], [], []
    for _ in range(n_boot):
        idx = rng.integers(0, n, size=n)
        yt, yp = y_true[idx], y_prob[idx]
        pr = (yp >= threshold).astype(int)
        aucs.append(roc_auc_score(yt, yp))
        f1s.append(f1_score(yt, pr, zero_division=0))
        recs.append(recall_score(yt, pr, zero_division=0))
        precs.append(precision_score(yt, pr, zero_division=0))

    def ci(vals: list[float]) -> list[float]:
        return [round(float(np.percentile(vals, 2.5)), 4), round(float(np.percentile(vals, 97.5)), 4)]

    return {"roc_auc": ci(aucs), "f1": ci(f1s), "recall": ci(recs), "precision": ci(precs)}


def main() -> int:
    parser = argparse.ArgumentParser(description="Train 70K cardiovascular lifestyle model.")
    parser.add_argument("--data", type=Path, default=DEFAULT_DATA_PATH)
    parser.add_argument("--model-out", type=Path, default=DEFAULT_MODEL_PATH)
    parser.add_argument("--metrics-out", type=Path, default=DEFAULT_METRICS_PATH)
    parser.add_argument("--seed", type=int, default=42)
    args = parser.parse_args()

    X, y, stats = load_and_clean(args.data)
    print(
        f"Loaded {stats['raw_rows']:,} raw -> {stats['rows_after_cleaning']:,} cleaned "
        f"(dupes={stats['duplicates_removed']}, outliers={stats['outliers_removed']:,})"
    )

    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=0.2, stratify=y, random_state=args.seed
    )
    cv = StratifiedKFold(n_splits=5, shuffle=True, random_state=args.seed)
    candidates = build_candidates(args.seed)

    cv_results: dict[str, dict[str, Any]] = {}
    best_name, best_auc, best_thresh = "", -1.0, 0.5

    for name, est in candidates.items():
        pipe = Pipeline([("prep", build_preprocessor()), ("model", est)])
        oof_probs = cross_val_predict(pipe, X_train, y_train, cv=cv, method="predict_proba")[:, 1]
        thr, m = select_threshold_oof(y_train, oof_probs)
        cv_results[name] = {"threshold": thr, "oof_metrics": m}
        print(
            f"  CV {name:<24} | AUC={m['roc_auc']:.4f} | F1={m['f1']:.4f} "
            f"| Rec={m['recall']:.4f} | Prec={m['precision']:.4f} | Brier={m['brier']:.4f} | thr={thr:.2f}"
        )
        if m["roc_auc"] > best_auc:
            best_auc, best_name, best_thresh = m["roc_auc"], name, thr

    best_est = candidates[best_name]
    final_pipe = Pipeline([("prep", build_preprocessor()), ("model", best_est)])
    final_pipe.fit(X_train, y_train)

    test_probs = final_pipe.predict_proba(X_test)[:, 1]
    preds = (test_probs >= best_thresh).astype(int)
    prob_true, prob_pred = calibration_curve(y_test, test_probs, n_bins=10, strategy="quantile")
    fpr, tpr, _ = roc_curve(y_test, test_probs)
    # Downsample ROC curve cleanly to ~40 points for lightweight UI JSON
    step = max(len(fpr) // 40, 1)

    test_metrics = {
        "threshold": best_thresh,
        "recall": round(float(recall_score(y_test, preds, zero_division=0)), 4),
        "precision": round(float(precision_score(y_test, preds, zero_division=0)), 4),
        "f1": round(float(f1_score(y_test, preds, zero_division=0)), 4),
        "roc_auc": round(float(roc_auc_score(y_test, test_probs)), 4),
        "brier_score": round(float(brier_score_loss(y_test, test_probs)), 4),
        "bootstrap_95_ci": bootstrap_ci(y_test, test_probs, best_thresh, seed=args.seed),
        "confusion_matrix": {"labels": ["no_disease (0)", "disease (1)"], "matrix": confusion_matrix(y_test, preds).tolist()},
        "roc_curve": {
            "fpr": [round(float(x), 4) for x in fpr[::step]] + [1.0],
            "tpr": [round(float(x), 4) for x in tpr[::step]] + [1.0],
        },
        "calibration_curve": {
            "mean_predicted_probability": [round(float(x), 4) for x in prob_pred],
            "fraction_of_positives": [round(float(x), 4) for x in prob_true],
        },
    }

    version = f"cardio70k-{best_name}-{datetime.now(timezone.utc).strftime('%Y%m%d')}"
    bg = X_train.sample(n=min(100, len(X_train)), random_state=args.seed).reset_index(drop=True)

    args.model_out.parent.mkdir(parents=True, exist_ok=True)
    joblib.dump(
        {
            "pipeline": final_pipe,
            "threshold": best_thresh,
            "version": version,
            "features": FEATURES,
            "background": bg,
            "sklearn_version": sklearn.__version__,
        },
        args.model_out,
    )

    report = {
        "model_version": version,
        "selected_model": best_name,
        "selected_model_class": type(best_est).__name__,
        "trained_at": datetime.now(timezone.utc).isoformat(),
        "sklearn_version": sklearn.__version__,
        "random_seed": args.seed,
        "dataset": stats,
        "split": {
            "train_rows": int(len(X_train)),
            "test_rows": int(len(X_test)),
            "cv_folds": 5,
            "selection_criterion": "Out-of-fold ROC-AUC on training split; threshold maximizes out-of-fold F1.",
        },
        "features": FEATURES,
        "cv_comparison": cv_results,
        "held_out_test": test_metrics,
        "disclaimer": (
            "Educational screening aid trained on the public 70,000-row Cardiovascular Disease "
            "dataset — not a medical diagnosis tool."
        ),
    }
    args.metrics_out.write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(f"\nSaved: {args.model_out} ({version})")
    print(
        f"WINNER: {best_name} | test AUC={test_metrics['roc_auc']} "
        f"(95% CI {test_metrics['bootstrap_95_ci']['roc_auc']}) | "
        f"F1={test_metrics['f1']} | Recall={test_metrics['recall']} | Brier={test_metrics['brier_score']}"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
