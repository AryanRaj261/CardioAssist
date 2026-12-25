#!/usr/bin/env python3
"""Train and evaluate CardioAssist large-scale BRFSS Population Heart Risk model.

Combines 3 public CDC BRFSS cohorts (~882,329 raw records):
  1. BRFSS 2015 Heart Disease Health Indicators (heart_disease_health_indicators_BRFSS2015.csv)
  2. BRFSS 2020 Personal Key Indicators of Heart Disease (heart_2020_cleaned.csv)
  3. BRFSS 2021 Cardiovascular Diseases Risk Prediction (CVD_cleaned.csv)

Harmonized universal features (8 features, 100% populated across all 3 cohorts):
  - age_category (1..13: CDC 5-year bands 18-24 .. 80+)
  - bmi (kg/m^2, cleaned to 12..70)
  - general_health (1=Excellent, 2=Very good, 3=Good, 4=Fair, 5=Poor)
  - diabetes (0=No/pregnancy-only, 1=Pre-diabetes/borderline, 2=Yes)
  - sex (0=Female, 1=Male)
  - smoking (0=No, 1=Yes)
  - physical_activity (0=No, 1=Yes)
  - heavy_alcohol (0=No, 1=Yes; >=28 days/mo in BRFSS 2021 aligns ~5.9% prevalence)

Saves:
  ml/models/brfss.joblib
  ml/models/brfss_metrics.json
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
from sklearn.ensemble import HistGradientBoostingClassifier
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
RAW_DIR = ROOT_DIR / "ml" / "data" / "raw"
DEFAULT_MODEL_PATH = ROOT_DIR / "ml" / "models" / "brfss.joblib"
DEFAULT_METRICS_PATH = ROOT_DIR / "ml" / "models" / "brfss_metrics.json"

NUMERIC_FEATURES = ["bmi", "age_category", "general_health"]
CATEGORICAL_FEATURES = ["sex", "diabetes", "smoking", "physical_activity", "heavy_alcohol"]
FEATURES = NUMERIC_FEATURES + CATEGORICAL_FEATURES

AGE_MAP = {
    "18-24": 1,
    "25-29": 2,
    "30-34": 3,
    "35-39": 4,
    "40-44": 5,
    "45-49": 6,
    "50-54": 7,
    "55-59": 8,
    "60-64": 9,
    "65-69": 10,
    "70-74": 11,
    "75-79": 12,
    "80 or older": 13,
    "80+": 13,
}

GEN_HEALTH_MAP = {
    "Excellent": 1,
    "Very good": 2,
    "Very Good": 2,
    "Good": 3,
    "Fair": 4,
    "Poor": 5,
}

DIABETES_MAP = {
    "No": 0,
    "Yes (during pregnancy)": 0,
    "Yes, but female told only during pregnancy": 0,
    "No, borderline diabetes": 1,
    "No, pre-diabetes or borderline diabetes": 1,
    "Yes": 2,
}


def load_harmonized_cohorts(raw_dir: Path) -> tuple[pd.DataFrame, np.ndarray, np.ndarray, dict[str, Any]]:
    frames: list[pd.DataFrame] = []
    cohort_raw_counts: dict[str, int] = {}

    p15 = raw_dir / "heart_disease_health_indicators_BRFSS2015.csv"
    if not p15.is_file():
        raise FileNotFoundError(f"Missing {p15}")
    d15 = pd.read_csv(p15)
    cohort_raw_counts["BRFSS_2015"] = int(len(d15))
    frames.append(
        pd.DataFrame(
            {
                "cohort": "BRFSS_2015",
                "bmi": d15["BMI"].astype(float),
                "age_category": d15["Age"].astype(int),
                "general_health": d15["GenHlth"].astype(int),
                "sex": d15["Sex"].astype(int),
                "diabetes": d15["Diabetes"].astype(int),
                "smoking": d15["Smoker"].astype(int),
                "physical_activity": d15["PhysActivity"].astype(int),
                "heavy_alcohol": d15["HvyAlcoholConsump"].astype(int),
                "target": d15["HeartDiseaseorAttack"].astype(int),
            }
        )
    )

    p20 = raw_dir / "heart_2020_cleaned.csv"
    if not p20.is_file():
        raise FileNotFoundError(f"Missing {p20}")
    d20 = pd.read_csv(p20)
    cohort_raw_counts["BRFSS_2020"] = int(len(d20))
    frames.append(
        pd.DataFrame(
            {
                "cohort": "BRFSS_2020",
                "bmi": d20["BMI"].astype(float),
                "age_category": d20["AgeCategory"].map(AGE_MAP),
                "general_health": d20["GenHealth"].map(GEN_HEALTH_MAP),
                "sex": (d20["Sex"] == "Male").astype(int),
                "diabetes": d20["Diabetic"].map(DIABETES_MAP),
                "smoking": (d20["Smoking"] == "Yes").astype(int),
                "physical_activity": (d20["PhysicalActivity"] == "Yes").astype(int),
                "heavy_alcohol": (d20["AlcoholDrinking"] == "Yes").astype(int),
                "target": (d20["HeartDisease"] == "Yes").astype(int),
            }
        )
    )

    p21 = raw_dir / "CVD_cleaned.csv"
    if not p21.is_file():
        raise FileNotFoundError(f"Missing {p21}")
    d21 = pd.read_csv(p21)
    cohort_raw_counts["BRFSS_2021"] = int(len(d21))
    frames.append(
        pd.DataFrame(
            {
                "cohort": "BRFSS_2021",
                "bmi": d21["BMI"].astype(float),
                "age_category": d21["Age_Category"].map(AGE_MAP),
                "general_health": d21["General_Health"].map(GEN_HEALTH_MAP),
                "sex": (d21["Sex"] == "Male").astype(int),
                "diabetes": d21["Diabetes"].map(DIABETES_MAP),
                "smoking": (d21["Smoking_History"] == "Yes").astype(int),
                "physical_activity": (d21["Exercise"] == "Yes").astype(int),
                "heavy_alcohol": (d21["Alcohol_Consumption"].astype(float) >= 28.0).astype(int),
                "target": (d21["Heart_Disease"] == "Yes").astype(int),
            }
        )
    )

    df = pd.concat(frames, ignore_index=True)
    raw_rows = int(len(df))

    # Drop any rows with unmapped categories or impossible BMI values.
    df = df.dropna(subset=FEATURES + ["target"]).reset_index(drop=True)
    valid_mask = df["bmi"].between(12.0, 70.0) & df["age_category"].between(1, 13) & df["general_health"].between(1, 5)
    outliers_removed = int((~valid_mask).sum())
    df = df.loc[valid_mask].reset_index(drop=True)

    # Do NOT deduplicate survey respondents on a reduced discrete feature subset:
    # distinct BRFSS respondents share rounded BMI/age/binary tuples, and dropping
    # them disproportionately removes healthy rows (distorting class priors and calibration).
    duplicates_removed = 0

    # Clean integer dtypes
    for col in ["age_category", "general_health"] + CATEGORICAL_FEATURES + ["target"]:
        df[col] = df[col].astype(int)

    cohort_clean_counts = {k: int((df["cohort"] == k).sum()) for k in sorted(cohort_raw_counts)}
    cohort_pos_rates = {
        k: round(float(df.loc[df["cohort"] == k, "target"].mean()), 4)
        for k in sorted(cohort_raw_counts)
    }

    stats: dict[str, Any] = {
        "source": "CDC BRFSS Combined 3-Cohort (2015 + 2020 + 2021)",
        "raw_rows": raw_rows,
        "cohort_raw_counts": cohort_raw_counts,
        "cohort_cleaned_counts": cohort_clean_counts,
        "cohort_positive_rates": cohort_pos_rates,
        "outliers_removed": outliers_removed,
        "duplicates_removed": duplicates_removed,
        "rows_after_cleaning": int(len(df)),
        "positive_rate": round(float(df["target"].mean()), 4),
    }
    return df[FEATURES].copy(), df["target"].to_numpy(), df["cohort"].to_numpy(), stats


def build_preprocessor() -> ColumnTransformer:
    return ColumnTransformer(
        transformers=[
            ("num", StandardScaler(), NUMERIC_FEATURES),
            ("cat", OneHotEncoder(handle_unknown="ignore", sparse_output=False), CATEGORICAL_FEATURES),
        ]
    )


def build_candidates(random_state: int) -> dict[str, Any]:
    candidates: dict[str, Any] = {
        "logistic_regression": LogisticRegression(C=0.5, max_iter=500, random_state=random_state),
        "hist_gradient_boosting": HistGradientBoostingClassifier(
            max_iter=200,
            max_depth=5,
            learning_rate=0.06,
            min_samples_leaf=80,
            l2_regularization=2.0,
            random_state=random_state,
        ),
        "mlp_neural_net": MLPClassifier(
            hidden_layer_sizes=(64, 32),
            alpha=1e-2,
            max_iter=25,
            batch_size=512,
            early_stopping=True,
            n_iter_no_change=4,
            random_state=random_state,
        ),
    }
    try:
        from xgboost import XGBClassifier

        candidates["xgboost"] = XGBClassifier(
            n_estimators=260,
            max_depth=4,
            learning_rate=0.06,
            subsample=0.85,
            colsample_bytree=0.85,
            reg_lambda=2.0,
            eval_metric="logloss",
            tree_method="hist",
            n_jobs=-1,
            random_state=random_state,
        )
    except ImportError:
        pass
    return candidates


def select_threshold_oof(y_true: np.ndarray, y_prob: np.ndarray) -> tuple[float, dict[str, float]]:
    best_thresh, best_f1 = 0.5, -1.0
    for thresh in np.linspace(0.05, 0.50, 91):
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


def bootstrap_ci(y_true: np.ndarray, y_prob: np.ndarray, threshold: float, n_boot: int = 200, seed: int = 42):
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
    parser = argparse.ArgumentParser(description="Train combined BRFSS 3-cohort population model.")
    parser.add_argument("--raw-dir", type=Path, default=RAW_DIR)
    parser.add_argument("--model-out", type=Path, default=DEFAULT_MODEL_PATH)
    parser.add_argument("--metrics-out", type=Path, default=DEFAULT_METRICS_PATH)
    parser.add_argument("--seed", type=int, default=42)
    args = parser.parse_args()

    X, y, cohorts, stats = load_harmonized_cohorts(args.raw_dir)
    print(
        f"Loaded {stats['raw_rows']:,} raw -> {stats['rows_after_cleaning']:,} cleaned "
        f"(outliers={stats['outliers_removed']:,}, dupes={stats['duplicates_removed']:,}, pos_rate={stats['positive_rate']})"
    )
    for k in sorted(stats["cohort_cleaned_counts"]):
        print(
            f"  {k}: {stats['cohort_raw_counts'][k]:,} raw -> {stats['cohort_cleaned_counts'][k]:,} clean "
            f"(pos_rate={stats['cohort_positive_rates'][k]})"
        )

    strat_key = np.array([f"{c}_{t}" for c, t in zip(cohorts, y)])
    X_train, X_test, y_train, y_test, _, c_test = train_test_split(
        X, y, cohorts, test_size=0.2, stratify=strat_key, random_state=args.seed
    )

    cv = StratifiedKFold(n_splits=5, shuffle=True, random_state=args.seed)
    candidates = build_candidates(args.seed)

    cv_results: dict[str, dict[str, Any]] = {}
    best_name, best_auc, best_thresh = "", -1.0, 0.2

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
    step = max(len(fpr) // 40, 1)

    per_cohort_test: dict[str, dict[str, Any]] = {}
    for c_name in sorted(np.unique(c_test)):
        mask = c_test == c_name
        yt_c, yp_c = y_test[mask], test_probs[mask]
        pr_c = (yp_c >= best_thresh).astype(int)
        per_cohort_test[str(c_name)] = {
            "n": int(mask.sum()),
            "positive_rate": round(float(yt_c.mean()), 4),
            "roc_auc": round(float(roc_auc_score(yt_c, yp_c)), 4),
            "f1": round(float(f1_score(yt_c, pr_c, zero_division=0)), 4),
            "recall": round(float(recall_score(yt_c, pr_c, zero_division=0)), 4),
            "precision": round(float(precision_score(yt_c, pr_c, zero_division=0)), 4),
            "brier_score": round(float(brier_score_loss(yt_c, yp_c)), 4),
        }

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
        "per_cohort": per_cohort_test,
    }

    version = f"brfss3-{best_name}-{datetime.now(timezone.utc).strftime('%Y%m%d')}"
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
            "stratification": "cohort + target",
            "selection_criterion": "Out-of-fold ROC-AUC on training split; threshold maximizes out-of-fold F1.",
        },
        "features": FEATURES,
        "cv_comparison": cv_results,
        "held_out_test": test_metrics,
        "disclaimer": (
            "Educational screening aid trained on combined public CDC BRFSS cohorts "
            "(2015, 2020, 2021) — not a medical diagnosis tool."
        ),
    }
    args.metrics_out.write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(f"\nSaved: {args.model_out} ({version})")
    print(
        f"WINNER: {best_name} | test AUC={test_metrics['roc_auc']} "
        f"(95% CI {test_metrics['bootstrap_95_ci']['roc_auc']}) | "
        f"F1={test_metrics['f1']} | Recall={test_metrics['recall']} | "
        f"Precision={test_metrics['precision']} | Brier={test_metrics['brier_score']}"
    )
    for c_name, cm in per_cohort_test.items():
        print(f"  Test {c_name}: n={cm['n']:,} AUC={cm['roc_auc']} F1={cm['f1']} Rec={cm['recall']} Brier={cm['brier_score']}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
