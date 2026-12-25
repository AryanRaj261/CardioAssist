#!/usr/bin/env python3
"""Train and evaluate CardioAssist tabular heart disease screening models.

Multi-center dataset: ALL 4 official UCI Heart Disease cohorts (920 raw rows):
  - Cleveland Clinic Foundation (303 rows)
  - Hungarian Institute of Cardiology, Budapest (294 rows)
  - University Hospital, Zurich & Basel, Switzerland (123 rows)
  - V.A. Medical Center, Long Beach, CA (200 rows)

Data hygiene:
  - Converts '?' and physiologically impossible zero sentinels (chol <= 0, trestbps <= 0) to NaN
  - Deduplicates on clinical columns
  - Keeps ALL imputation, scaling, and one-hot encoding inside the sklearn Pipeline
  - Stratifies train/test split by (cohort, target) for balanced hospital representation
  - Compares 8 diverse models via 5-fold stratified CV strictly on training data
  - Evaluates ONCE on the held-out test set with 95% bootstrap CIs, ROC curve,
    calibration curve, confusion matrix, and per-cohort test breakdown.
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
from sklearn.ensemble import (
    ExtraTreesClassifier,
    GradientBoostingClassifier,
    RandomForestClassifier,
    VotingClassifier,
)
from sklearn.impute import SimpleImputer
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
from sklearn.svm import SVC

ROOT_DIR = Path(__file__).resolve().parents[1]
DEFAULT_RAW_DIR = ROOT_DIR / "ml" / "data" / "raw"
DEFAULT_MODEL_PATH = ROOT_DIR / "ml" / "models" / "tabular.joblib"
DEFAULT_METRICS_PATH = ROOT_DIR / "ml" / "models" / "tabular_metrics.json"
DEFAULT_PLOT_PATH = ROOT_DIR / "ml" / "evaluation" / "tabular_calibration.png"

COHORT_FILES = {
    "cleveland": "processed.cleveland.data",
    "hungarian": "processed.hungarian.data",
    "switzerland": "processed.switzerland.data",
    "va": "processed.va.data",
}

RAW_COLUMNS = [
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
    "num",
]

NUMERIC_FEATURES = ["age", "trestbps", "chol", "thalach", "oldpeak", "ca"]
CATEGORICAL_FEATURES = ["sex", "cp", "fbs", "restecg", "exang", "slope", "thal"]
FEATURES = NUMERIC_FEATURES + CATEGORICAL_FEATURES


def load_uci_multicenter(
    raw_dir: Path, cohorts: list[str]
) -> tuple[pd.DataFrame, np.ndarray, np.ndarray, dict[str, Any]]:
    frames: list[pd.DataFrame] = []
    cohort_raw_counts: dict[str, int] = {}

    for cohort in cohorts:
        path = raw_dir / COHORT_FILES[cohort]
        if not path.is_file():
            raise FileNotFoundError(
                f"UCI cohort '{cohort}' not found at '{path}'. Download it from "
                f"https://archive.ics.uci.edu/ml/machine-learning-databases/heart-disease/{COHORT_FILES[cohort]}"
            )
        part = pd.read_csv(path, header=None, names=RAW_COLUMNS, na_values=["?"])
        for col in RAW_COLUMNS:
            part[col] = pd.to_numeric(part[col], errors="coerce")
        part["cohort"] = cohort
        cohort_raw_counts[cohort] = len(part)
        frames.append(part)

    df = pd.concat(frames, ignore_index=True)
    raw_rows = len(df)

    # Switzerland & VA encode missing cholesterol / resting BP as 0.
    zero_chol = int((df["chol"] <= 0).sum())
    zero_bp = int((df["trestbps"] <= 0).sum())
    df.loc[df["chol"] <= 0, "chol"] = np.nan
    df.loc[df["trestbps"] <= 0, "trestbps"] = np.nan

    # Drop exact duplicate clinical records across/within cohorts.
    df = df.drop_duplicates(subset=RAW_COLUMNS).reset_index(drop=True)
    duplicates_removed = raw_rows - len(df)

    missing_counts = {
        col: int(df[col].isna().sum()) for col in FEATURES if df[col].isna().sum() > 0
    }
    y = (df["num"] > 0).astype(int).to_numpy()
    cohort_arr = df["cohort"].to_numpy()
    X = df[FEATURES].copy()

    stats = {
        "source": (
            f"UCI Heart Disease Multi-Center ({', '.join(c.title() for c in cohorts)})"
        ),
        "cohorts_raw_rows": cohort_raw_counts,
        "raw_rows": raw_rows,
        "duplicates_removed": duplicates_removed,
        "rows_after_dedup": len(df),
        "zero_sentinels_cleaned": {"chol_le_0": zero_chol, "trestbps_le_0": zero_bp},
        "positive_rate": round(float(y.mean()), 4),
        "missing_values_by_feature": missing_counts,
    }
    return X, y, cohort_arr, stats


def build_preprocessor() -> ColumnTransformer:
    numeric_pipe = Pipeline(
        steps=[
            ("imputer", SimpleImputer(strategy="median")),
            ("scaler", StandardScaler()),
        ]
    )
    categorical_pipe = Pipeline(
        steps=[
            ("imputer", SimpleImputer(strategy="most_frequent")),
            ("ohe", OneHotEncoder(handle_unknown="ignore", sparse_output=False)),
        ]
    )
    return ColumnTransformer(
        transformers=[
            ("num", numeric_pipe, NUMERIC_FEATURES),
            ("cat", categorical_pipe, CATEGORICAL_FEATURES),
        ]
    )


def build_candidates(random_state: int) -> tuple[dict[str, Any], list[str]]:
    lr = LogisticRegression(
        C=0.1,
        max_iter=2000,
        class_weight="balanced",
        random_state=random_state,
    )
    svm = SVC(
        C=0.5,
        gamma=0.03,
        kernel="rbf",
        probability=True,
        class_weight="balanced",
        random_state=random_state,
    )
    rf = RandomForestClassifier(
        n_estimators=400,
        max_depth=7,
        min_samples_leaf=3,
        class_weight="balanced",
        random_state=random_state,
    )
    et = ExtraTreesClassifier(
        n_estimators=400,
        max_depth=8,
        min_samples_leaf=2,
        class_weight="balanced",
        random_state=random_state,
    )
    gb = GradientBoostingClassifier(
        n_estimators=140,
        learning_rate=0.04,
        max_depth=2,
        subsample=0.8,
        random_state=random_state,
    )
    mlp = MLPClassifier(
        hidden_layer_sizes=(24, 12),
        alpha=1.5,
        max_iter=1500,
        early_stopping=False,
        random_state=random_state,
    )

    candidates: dict[str, Any] = {
        "logistic_regression": lr,
        "svm_rbf": svm,
        "random_forest": rf,
        "extra_trees": et,
        "gradient_boosting": gb,
        "mlp_neural_net": mlp,
    }
    skipped: list[str] = []

    try:
        from xgboost import XGBClassifier

        candidates["xgboost"] = XGBClassifier(
            n_estimators=160,
            max_depth=3,
            learning_rate=0.03,
            subsample=0.8,
            colsample_bytree=0.8,
            reg_lambda=5.0,
            eval_metric="logloss",
            random_state=random_state,
        )
    except ImportError:
        skipped.append("xgboost (package not installed in this Python environment)")

    ensemble_members = [
        ("lr", LogisticRegression(C=0.1, max_iter=2000, class_weight="balanced", random_state=random_state)),
        ("svm", SVC(C=0.5, gamma=0.03, kernel="rbf", probability=True, class_weight="balanced", random_state=random_state)),
        ("rf", RandomForestClassifier(n_estimators=400, max_depth=7, min_samples_leaf=3, class_weight="balanced", random_state=random_state)),
        ("mlp", MLPClassifier(hidden_layer_sizes=(24, 12), alpha=1.5, max_iter=1500, early_stopping=False, random_state=random_state)),
    ]
    if "xgboost" in candidates:
        from xgboost import XGBClassifier

        ensemble_members.append(
            (
                "xgb",
                XGBClassifier(
                    n_estimators=160,
                    max_depth=3,
                    learning_rate=0.03,
                    subsample=0.8,
                    colsample_bytree=0.8,
                    reg_lambda=5.0,
                    eval_metric="logloss",
                    random_state=random_state,
                ),
            )
        )
    weights = [2, 2, 2, 1, 2] if len(ensemble_members) == 5 else [2, 2, 2, 1]
    candidates["soft_voting_ensemble"] = VotingClassifier(
        estimators=ensemble_members, voting="soft", weights=weights
    )
    return candidates, skipped


def select_threshold_oof(
    y_true: np.ndarray, y_prob: np.ndarray
) -> tuple[float, dict[str, float]]:
    best_thresh = 0.5
    best_f1 = -1.0
    for thresh in np.linspace(0.25, 0.75, 101):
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


def bootstrap_ci(
    y_true: np.ndarray,
    y_prob: np.ndarray,
    threshold: float,
    n_boot: int = 1000,
    seed: int = 42,
) -> dict[str, list[float]]:
    rng = np.random.default_rng(seed)
    n = len(y_true)
    aucs, recalls, precisions, f1s = [], [], [], []
    for _ in range(n_boot):
        idx = rng.integers(0, n, size=n)
        yt = y_true[idx]
        yp = y_prob[idx]
        if len(np.unique(yt)) < 2:
            continue
        preds = (yp >= threshold).astype(int)
        aucs.append(roc_auc_score(yt, yp))
        recalls.append(recall_score(yt, preds, zero_division=0))
        precisions.append(precision_score(yt, preds, zero_division=0))
        f1s.append(f1_score(yt, preds, zero_division=0))

    def interval(vals: list[float]) -> list[float]:
        return [
            round(float(np.percentile(vals, 2.5)), 4),
            round(float(np.percentile(vals, 97.5)), 4),
        ]

    return {
        "roc_auc": interval(aucs),
        "recall": interval(recalls),
        "precision": interval(precisions),
        "f1": interval(f1s),
    }


def evaluate_predictions(
    y_true: np.ndarray,
    y_prob: np.ndarray,
    cohort_test: np.ndarray,
    threshold: float,
    seed: int,
) -> dict[str, Any]:
    preds = (y_prob >= threshold).astype(int)
    cm = confusion_matrix(y_true, preds).tolist()
    prob_true, prob_pred = calibration_curve(y_true, y_prob, n_bins=8, strategy="quantile")
    fpr, tpr, _ = roc_curve(y_true, y_prob)

    per_cohort: dict[str, Any] = {}
    for c in sorted(set(cohort_test)):
        mask = cohort_test == c
        yt = y_true[mask]
        yp = y_prob[mask]
        pr = preds[mask]
        auc_val = float(roc_auc_score(yt, yp)) if len(np.unique(yt)) > 1 else None
        per_cohort[str(c)] = {
            "test_rows": int(mask.sum()),
            "positive_rate": round(float(yt.mean()), 4),
            "roc_auc": round(auc_val, 4) if auc_val is not None else None,
            "recall": round(float(recall_score(yt, pr, zero_division=0)), 4),
            "precision": round(float(precision_score(yt, pr, zero_division=0)), 4),
            "f1": round(float(f1_score(yt, pr, zero_division=0)), 4),
        }

    return {
        "threshold": round(float(threshold), 4),
        "recall": round(float(recall_score(y_true, preds, zero_division=0)), 4),
        "precision": round(float(precision_score(y_true, preds, zero_division=0)), 4),
        "f1": round(float(f1_score(y_true, preds, zero_division=0)), 4),
        "roc_auc": round(float(roc_auc_score(y_true, y_prob)), 4),
        "brier_score": round(float(brier_score_loss(y_true, y_prob)), 4),
        "bootstrap_95_ci": bootstrap_ci(y_true, y_prob, threshold, seed=seed),
        "per_cohort": per_cohort,
        "roc_curve": {
            "fpr": [round(float(x), 4) for x in fpr],
            "tpr": [round(float(x), 4) for x in tpr],
        },
        "confusion_matrix": {
            "labels": ["no_disease (0)", "disease (1)"],
            "matrix": cm,
        },
        "calibration_curve": {
            "mean_predicted_probability": [round(float(x), 4) for x in prob_pred],
            "fraction_of_positives": [round(float(x), 4) for x in prob_true],
        },
    }


def maybe_save_calibration_plot(
    plot_path: Path, model_name: str, eval_metrics: dict[str, Any]
) -> None:
    try:
        import matplotlib

        matplotlib.use("Agg")
        import matplotlib.pyplot as plt
    except ImportError:
        return

    plot_path.parent.mkdir(parents=True, exist_ok=True)
    cal = eval_metrics["calibration_curve"]
    fig, ax = plt.subplots(figsize=(6, 5))
    ax.plot([0, 1], [0, 1], "k--", label="Perfect calibration")
    ax.plot(
        cal["mean_predicted_probability"],
        cal["fraction_of_positives"],
        "o-",
        color="#08482D",
        label=f"{model_name} (Brier={eval_metrics['brier_score']:.3f})",
    )
    ax.set_xlabel("Mean predicted probability")
    ax.set_ylabel("Observed positive fraction")
    ax.set_title("Multi-Center UCI Calibration (Held-Out Test Set)")
    ax.legend(loc="best")
    ax.grid(True, alpha=0.3)
    fig.tight_layout()
    fig.savefig(plot_path, dpi=140)
    plt.close(fig)


def main() -> int:
    parser = argparse.ArgumentParser(description="Train CardioAssist multi-center tabular model.")
    parser.add_argument("--raw-dir", type=Path, default=DEFAULT_RAW_DIR)
    parser.add_argument(
        "--cohorts",
        default="all",
        help="Comma-separated cohorts (cleveland,hungarian,switzerland,va) or 'all'",
    )
    parser.add_argument("--model-out", type=Path, default=DEFAULT_MODEL_PATH)
    parser.add_argument("--metrics-out", type=Path, default=DEFAULT_METRICS_PATH)
    parser.add_argument("--plot-out", type=Path, default=DEFAULT_PLOT_PATH)
    parser.add_argument("--seed", type=int, default=42)
    args = parser.parse_args()

    selected_cohorts = (
        list(COHORT_FILES.keys())
        if args.cohorts == "all"
        else [c.strip().lower() for c in args.cohorts.split(",") if c.strip()]
    )
    X, y, cohorts, dataset_stats = load_uci_multicenter(args.raw_dir, selected_cohorts)
    print(
        f"Loaded {dataset_stats['raw_rows']} raw rows -> {dataset_stats['rows_after_dedup']} deduplicated "
        f"({dataset_stats['duplicates_removed']} dupes removed, "
        f"zero sentinels cleaned: {dataset_stats['zero_sentinels_cleaned']})"
    )

    # Stratify split by (cohort, target) so every hospital is fairly represented in test.
    strat_key = np.array([f"{c}_{lbl}" for c, lbl in zip(cohorts, y, strict=True)])
    X_train, X_test, y_train, y_test, c_train, c_test = train_test_split(
        X, y, cohorts, test_size=0.2, stratify=strat_key, random_state=args.seed
    )

    cv = StratifiedKFold(n_splits=5, shuffle=True, random_state=args.seed)
    candidates, skipped_models = build_candidates(args.seed)

    cv_results: dict[str, dict[str, Any]] = {}
    best_name = ""
    best_auc = -1.0
    best_threshold = 0.5

    for name, estimator in candidates.items():
        pipe = Pipeline([("prep", build_preprocessor()), ("model", estimator)])
        oof_probs = cross_val_predict(
            pipe, X_train, y_train, cv=cv, method="predict_proba"
        )[:, 1]
        threshold, metrics = select_threshold_oof(y_train, oof_probs)
        cv_results[name] = {
            "threshold": threshold,
            "oof_metrics": metrics,
        }
        print(
            f"  CV {name:<22} | AUC={metrics['roc_auc']:.4f} | F1={metrics['f1']:.4f} "
            f"| Rec={metrics['recall']:.4f} | Prec={metrics['precision']:.4f} "
            f"| Brier={metrics['brier']:.4f} | thr={threshold:.2f}"
        )
        if metrics["roc_auc"] > best_auc:
            best_auc = metrics["roc_auc"]
            best_name = name
            best_threshold = threshold

    best_estimator = candidates[best_name]
    final_pipeline = Pipeline([("prep", build_preprocessor()), ("model", best_estimator)])
    final_pipeline.fit(X_train, y_train)

    test_probs = final_pipeline.predict_proba(X_test)[:, 1]
    test_metrics = evaluate_predictions(y_test, test_probs, c_test, best_threshold, seed=args.seed)

    timestamp = datetime.now(timezone.utc).strftime("%Y%m%d")
    version = f"tabular-uci4-{best_name}-{timestamp}"

    # Representative training background sample (n=50) for SHAP baselines.
    bg_size = min(50, len(X_train))
    background = X_train.sample(n=bg_size, random_state=args.seed).reset_index(drop=True)

    args.model_out.parent.mkdir(parents=True, exist_ok=True)
    artifact = {
        "pipeline": final_pipeline,
        "threshold": best_threshold,
        "version": version,
        "features": FEATURES,
        "background": background,
        "sklearn_version": sklearn.__version__,
    }
    joblib.dump(artifact, args.model_out)

    report = {
        "model_version": version,
        "selected_model": best_name,
        "selected_model_class": type(best_estimator).__name__,
        "trained_at": datetime.now(timezone.utc).isoformat(),
        "sklearn_version": sklearn.__version__,
        "random_seed": args.seed,
        "dataset": dataset_stats,
        "split": {
            "train_rows": len(X_train),
            "test_rows": len(X_test),
            "cv_folds": 5,
            "stratification": "Stratified by (cohort, target) for balanced hospital evaluation.",
            "selection_criterion": "Out-of-fold ROC-AUC on training split; threshold maximizes out-of-fold F1.",
        },
        "features": FEATURES,
        "skipped_models": skipped_models,
        "cv_comparison": cv_results,
        "held_out_test": test_metrics,
        "disclaimer": (
            "Metrics come from the combined 4-cohort public UCI Heart Disease benchmark "
            "(Cleveland, Hungarian, Switzerland, VA) and are for educational screening "
            "research only — not clinical validation."
        ),
    }

    args.metrics_out.parent.mkdir(parents=True, exist_ok=True)
    args.metrics_out.write_text(json.dumps(report, indent=2), encoding="utf-8")
    maybe_save_calibration_plot(args.plot_out, best_name, test_metrics)

    print(f"\nSaved model:   {args.model_out} ({version})")
    print(f"Saved metrics: {args.metrics_out}")
    print(
        f"WINNER: {best_name} | thr={best_threshold} | test AUC={test_metrics['roc_auc']} "
        f"(95% CI {test_metrics['bootstrap_95_ci']['roc_auc']}) | test F1={test_metrics['f1']} "
        f"| test Brier={test_metrics['brier_score']}"
    )
    print("Per-cohort test breakdown:")
    for c_name, c_m in test_metrics["per_cohort"].items():
        print(f"  {c_name:<12} n={c_m['test_rows']:>2} | AUC={c_m['roc_auc']} | F1={c_m['f1']} | Rec={c_m['recall']} | Prec={c_m['precision']}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
