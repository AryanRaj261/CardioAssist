from __future__ import annotations

from pathlib import Path
from typing import Any, Literal

import joblib
import numpy as np
import pandas as pd
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import Pipeline

from app.schemas.predict import MEDICAL_NOTICE, PredictionResponse, ShapFactor

REQUIRED_ARTIFACT_KEYS = frozenset({"pipeline", "threshold", "version", "features"})

FEATURE_LABELS: dict[str, str] = {
    "age": "Age (years)",
    "sex": "Sex",
    "cp": "Chest pain type",
    "trestbps": "Resting blood pressure (mm Hg)",
    "chol": "Serum cholesterol (mg/dL)",
    "fbs": "Fasting blood sugar > 120 mg/dL",
    "restecg": "Resting ECG result",
    "thalach": "Maximum heart rate achieved (bpm)",
    "exang": "Exercise-induced angina",
    "oldpeak": "ST depression (oldpeak)",
    "slope": "Peak exercise ST slope",
    "ca": "Major vessels colored (0-3)",
    "thal": "Thalassemia test result",
    # 70K Lifestyle & Vitals model labels
    "age_years": "Age (years)",
    "gender": "Sex",
    "height": "Height (cm)",
    "weight": "Weight (kg)",
    "bmi": "BMI (kg/m²)",
    "ap_hi": "Systolic BP (mm Hg)",
    "ap_lo": "Diastolic BP (mm Hg)",
    "pulse_pressure": "Pulse pressure (mm Hg)",
    "cholesterol": "Cholesterol level",
    "gluc": "Blood glucose level",
    "smoke": "Smoker",
    "alco": "Alcohol intake",
    "active": "Physically active",
    # BRFSS 3-Cohort (881K) population survey labels
    "age_category": "Age band (18-24 to 80+)",
    "general_health": "Self-rated general health (1-5)",
    "diabetes": "Diabetes status",
    "smoking": "Smoking history",
    "physical_activity": "Regular physical activity",
    "heavy_alcohol": "Heavy alcohol intake",
}

TREE_CLASSIFIER_NAMES = frozenset(
    {
        "XGBClassifier",
        "LGBMClassifier",
        "CatBoostClassifier",
        "RandomForestClassifier",
        "ExtraTreesClassifier",
        "GradientBoostingClassifier",
        "HistGradientBoostingClassifier",
        "DecisionTreeClassifier",
    }
)

LOG_ODDS_TREE_NAMES = frozenset(
    {
        "XGBClassifier",
        "LGBMClassifier",
        "CatBoostClassifier",
        "GradientBoostingClassifier",
        "HistGradientBoostingClassifier",
    }
)


def _to_dense_float_array(matrix: Any) -> np.ndarray:
    if hasattr(matrix, "toarray"):
        matrix = matrix.toarray()
    return np.asarray(matrix, dtype=float)


def _resolve_columns(cols: Any, feature_names: list[str]) -> list[str]:
    if cols is None:
        return []
    if isinstance(cols, slice):
        return feature_names[cols]
    if isinstance(cols, (np.ndarray, list, tuple)):
        if len(cols) == 0:
            return []
        if isinstance(cols[0], (bool, np.bool_)):
            return [name for name, keep in zip(feature_names, cols, strict=True) if keep]
        if isinstance(cols[0], (int, np.integer)):
            return [feature_names[int(idx)] for idx in cols]
        return [str(col) for col in cols]
    return [str(cols)]


def _match_original_feature(out_name: str, candidate_cols: list[str]) -> str:
    """Map a single transformed feature name back to its original input column."""
    # Match exact column name first (common for numeric scalers/imputers).
    if out_name in candidate_cols:
        return out_name

    # Handle SimpleImputer(add_indicator=True) output names.
    if out_name.startswith("missingindicator_"):
        stripped = out_name.removeprefix("missingindicator_")
        if stripped in candidate_cols:
            return stripped

    # Sort longest-first so e.g. "cp_type_1" matches "cp_type" before "cp".
    for col in sorted(candidate_cols, key=len, reverse=True):
        if out_name.startswith(f"{col}_"):
            return col

    return out_name


def _build_feature_origin_map(prep: Any, input_features: list[str]) -> list[str]:
    """Return original feature name for each transformed column produced by `prep`."""
    if hasattr(prep, "transformers_"):
        origins: list[str] = []
        for _, transformer, cols in prep.transformers_:
            if transformer == "drop":
                continue
            col_list = _resolve_columns(cols, input_features)
            if not col_list:
                continue
            if transformer == "passthrough":
                origins.extend(col_list)
                continue
            if hasattr(transformer, "get_feature_names_out"):
                try:
                    out_names = list(transformer.get_feature_names_out(col_list))
                except Exception:
                    out_names = list(transformer.get_feature_names_out())
                for raw_name in out_names:
                    origins.append(_match_original_feature(str(raw_name), col_list))
            else:
                origins.extend(col_list)
        if origins:
            return origins

    if hasattr(prep, "get_feature_names_out"):
        raw_names = list(prep.get_feature_names_out())
        cleaned: list[str] = []
        for raw_name in raw_names:
            name = str(raw_name)
            if "__" in name:
                name = name.split("__", 1)[1]
            cleaned.append(_match_original_feature(name, input_features))
        return cleaned

    return list(input_features)


def _extract_positive_class_shap(raw_values: Any, n_features: int) -> np.ndarray:
    """Normalize SHAP output shapes across LinearExplainer, TreeExplainer, and KernelExplainer."""
    if hasattr(raw_values, "values"):
        raw_values = raw_values.values

    if isinstance(raw_values, list):
        arr = np.asarray(raw_values[1] if len(raw_values) == 2 else raw_values[0], dtype=float)
    else:
        arr = np.asarray(raw_values, dtype=float)

    if arr.ndim == 3:
        # Shape: (n_samples, n_features, n_classes)
        class_idx = 1 if arr.shape[2] >= 2 else 0
        arr = arr[0, :, class_idx]
    elif arr.ndim == 2:
        if arr.shape[0] == 1 and arr.shape[1] == n_features:
            arr = arr[0, :]
        elif arr.shape[0] == n_features and arr.shape[1] == 2:
            arr = arr[:, 1]
        else:
            arr = arr[0, :]
    elif arr.ndim == 1:
        pass
    else:
        raise ValueError(f"Unexpected SHAP array shape: {arr.shape}")

    if arr.shape[0] != n_features:
        raise ValueError(
            f"SHAP output length ({arr.shape[0]}) does not match transformed features ({n_features})."
        )
    return arr


class TabularPredictor:
    """Wraps the trained tabular pipeline and computes model-appropriate SHAP values."""

    def __init__(self, artifact: dict[str, Any], model_path: Path) -> None:
        self.model_path = model_path
        self.pipeline: Pipeline = artifact["pipeline"]
        self.prep = self.pipeline.named_steps["prep"]
        self.model = self.pipeline.named_steps["model"]
        self.threshold = float(artifact["threshold"])
        self.version = str(artifact["version"])
        self.features: list[str] = [str(f) for f in artifact["features"]]

        if not (0.0 <= self.threshold <= 1.0):
            raise ValueError(f"Model threshold must be in [0, 1], got {self.threshold}")

        self.model_type = type(self.model).__name__
        self.feature_origins = _build_feature_origin_map(self.prep, self.features)

        # Optional background sample saved by training for more faithful baselines.
        raw_bg = artifact.get("background")
        if raw_bg is not None:
            if isinstance(raw_bg, pd.DataFrame):
                bg_df = raw_bg[self.features]
                bg_transformed = _to_dense_float_array(self.prep.transform(bg_df))
            else:
                bg_arr = np.asarray(raw_bg, dtype=float)
                if bg_arr.shape[1] == len(self.feature_origins):
                    bg_transformed = bg_arr
                else:
                    bg_df = pd.DataFrame(bg_arr, columns=self.features)
                    bg_transformed = _to_dense_float_array(self.prep.transform(bg_df))
            self._has_saved_background = True
            self._background = bg_transformed
        else:
            self._has_saved_background = False
            self._background = np.zeros((1, len(self.feature_origins)), dtype=float)

        self._explainer: Any = None
        self._use_xgb_native_shap = False
        self.shap_units: Literal["log-odds", "probability"]
        self.shap_baseline_note: str
        self._init_explainer()

    def _init_explainer(self) -> None:
        import shap

        if isinstance(self.model, LogisticRegression):
            self._explainer = shap.LinearExplainer(self.model, self._background)
            self.shap_units = "log-odds"
            if self._has_saved_background:
                self.shap_baseline_note = (
                    f"SHAP values are in log-odds (logit) units relative to the saved "
                    f"training background sample (n={len(self._background)})."
                )
            else:
                self.shap_baseline_note = (
                    "SHAP values are in log-odds (logit) units relative to a zero baseline "
                    "in preprocessed space (training mean for scaled numeric features and 0 "
                    "for one-hot indicators)."
                )
            return

        if self.model_type in TREE_CLASSIFIER_NAMES:
            try:
                self._explainer = shap.TreeExplainer(self.model)
                self.shap_units = (
                    "log-odds" if self.model_type in LOG_ODDS_TREE_NAMES else "probability"
                )
                self.shap_baseline_note = (
                    f"SHAP values are in {self.shap_units} units computed via TreeSHAP "
                    f"relative to the training-set tree expectation."
                )
            except ValueError as exc:
                # XGBoost 3.x stores base_score as '[5E-1]' which breaks shap<=0.49's parser.
                # Fall back to XGBoost's native C++ exact TreeSHAP (pred_contribs=True).
                if self.model_type == "XGBClassifier" and hasattr(self.model, "get_booster"):
                    self._use_xgb_native_shap = True
                    self.shap_units = "log-odds"
                    self.shap_baseline_note = (
                        "SHAP values are in log-odds (margin) units computed via XGBoost "
                        "native exact TreeSHAP (pred_contribs=True)."
                    )
                else:
                    raise exc
            return

        # Neural networks (MLPClassifier) and any other probabilistic sklearn classifier.
        bg_for_kernel = self._background
        if len(bg_for_kernel) > 25:
            bg_for_kernel = shap.kmeans(bg_for_kernel, 25)

        def _predict_positive(matrix: np.ndarray) -> np.ndarray:
            return self.model.predict_proba(matrix)[:, 1]

        self._explainer = shap.KernelExplainer(_predict_positive, bg_for_kernel)
        self.shap_units = "probability"
        if self._has_saved_background:
            self.shap_baseline_note = (
                f"SHAP values are in probability units (0.0-1.0) computed via KernelSHAP "
                f"relative to the saved training background sample (n={len(self._background)})."
            )
        else:
            self.shap_baseline_note = (
                "SHAP values are in probability units (0.0-1.0) computed via KernelSHAP "
                "relative to a zero baseline in preprocessed space (training mean for "
                "scaled numeric features and 0 for one-hot indicators)."
            )

    def _compute_aggregated_shap(self, x_transformed: np.ndarray) -> dict[str, float]:
        n_transformed = x_transformed.shape[1]
        if n_transformed != len(self.feature_origins):
            raise ValueError(
                f"Transformed width ({n_transformed}) does not match mapped feature origins "
                f"({len(self.feature_origins)})."
            )

        if self._use_xgb_native_shap:
            import xgboost as xgb

            dmatrix = xgb.DMatrix(x_transformed)
            contribs = self.model.get_booster().predict(dmatrix, pred_contribs=True)
            # Last column is the bias/baseline term; drop it to keep per-feature contributions.
            raw_vals = contribs[:, :-1]
        elif isinstance(self.model, LogisticRegression) or self.model_type in TREE_CLASSIFIER_NAMES:
            raw_vals = self._explainer.shap_values(x_transformed)
        else:
            try:
                raw_vals = self._explainer.shap_values(
                    x_transformed, nsamples="auto", silent=True
                )
            except TypeError:
                raw_vals = self._explainer.shap_values(x_transformed, nsamples="auto")

        flat_vals = _extract_positive_class_shap(raw_vals, n_transformed)

        aggregated: dict[str, float] = {feat: 0.0 for feat in self.features}
        for origin, val in zip(self.feature_origins, flat_vals, strict=True):
            aggregated[origin] = aggregated.get(origin, 0.0) + float(val)
        return aggregated

    def predict(self, values: dict[str, int | float | None]) -> PredictionResponse:
        # Build a single-row DataFrame preserving training feature order.
        row = {
            feat: (np.nan if values.get(feat) is None else values[feat])
            for feat in self.features
        }
        input_df = pd.DataFrame([row], columns=self.features)

        probability = float(self.pipeline.predict_proba(input_df)[0, 1])
        probability = min(max(probability, 0.0), 1.0)

        x_transformed = _to_dense_float_array(self.prep.transform(input_df))
        aggregated = self._compute_aggregated_shap(x_transformed)

        ranked = sorted(
            aggregated.items(),
            key=lambda item: abs(item[1]),
            reverse=True,
        )[:5]

        top_factors: list[ShapFactor] = []
        for feat, shap_val in ranked:
            rounded = round(shap_val, 6)
            if rounded > 0:
                direction: Literal["increases_risk", "decreases_risk", "neutral"] = (
                    "increases_risk"
                )
            elif rounded < 0:
                direction = "decreases_risk"
            else:
                direction = "neutral"
            top_factors.append(
                ShapFactor(
                    feature=feat,
                    label=FEATURE_LABELS.get(feat, feat),
                    value=values.get(feat),
                    shap_value=rounded,
                    direction=direction,
                )
            )

        return PredictionResponse(
            urgent=False,
            probability=round(probability, 6),
            above_threshold=probability >= self.threshold,
            threshold=round(self.threshold, 6),
            top_factors=top_factors,
            shap_units=self.shap_units,
            shap_baseline_note=self.shap_baseline_note,
            model_type=self.model_type,
            model_version=self.version,
            notice=MEDICAL_NOTICE,
        )


def load_tabular_model(model_path: Path) -> TabularPredictor:
    """Load and validate ml/models/tabular.joblib once at API startup."""
    resolved = model_path.expanduser().resolve()
    if not resolved.is_file():
        raise RuntimeError(
            f"Tabular model file not found at '{resolved}'. "
            "Run Phase 2 training (python ml/train.py) to generate ml/models/tabular.joblib, "
            "or set TABULAR_MODEL_PATH to a valid artifact."
        )

    artifact = joblib.load(resolved)
    if not isinstance(artifact, dict):
        raise RuntimeError(
            f"Invalid model artifact at '{resolved}': expected a dict with keys "
            f"{sorted(REQUIRED_ARTIFACT_KEYS)}."
        )

    missing_keys = REQUIRED_ARTIFACT_KEYS.difference(artifact.keys())
    if missing_keys:
        raise RuntimeError(
            f"Invalid model artifact at '{resolved}': missing required keys {sorted(missing_keys)}."
        )

    pipeline = artifact["pipeline"]
    if not isinstance(pipeline, Pipeline):
        raise RuntimeError(
            f"Invalid model artifact at '{resolved}': 'pipeline' must be a scikit-learn Pipeline."
        )

    for step in ("prep", "model"):
        if step not in pipeline.named_steps:
            raise RuntimeError(
                f"Invalid model artifact at '{resolved}': pipeline is missing required step '{step}'."
            )

    return TabularPredictor(artifact=artifact, model_path=resolved)
