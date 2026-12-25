from __future__ import annotations

import io
import sys
from pathlib import Path

from openpyxl import load_workbook

API_DIR = Path(__file__).resolve().parents[2] / "api"
if str(API_DIR) not in sys.path:
    sys.path.insert(0, str(API_DIR))

from app.services.excel_service import build_assessment_excel, build_history_excel


def test_build_assessment_excel_has_three_sheets_and_chart() -> None:
    raw = build_assessment_excel(
        {
            "id": "00000000-0000-0000-0000-000000000001",
            "created_at": "2026-12-25T12:00:00+00:00",
            "model_version": "tabular-logistic_regression-20261225",
            "probability": 0.78,
            "explanation": {
                "threshold": 0.48,
                "model_type": "LogisticRegression",
                "shap_units": "log-odds",
                "shap_baseline_note": "Relative to saved training background.",
                "top_factors": [
                    {"feature": "cp", "label": "Chest pain type", "value": 4, "shap_value": 0.55, "direction": "increases_risk"},
                    {"feature": "ca", "label": "Major vessels", "value": 0, "shap_value": -0.45, "direction": "decreases_risk"},
                ],
            },
            "inputs": {"age": 58, "cp": 4, "ca": None},
        }
    )
    assert raw[:2] == b"PK"  # genuine OOXML .xlsx ZIP signature
    wb = load_workbook(io.BytesIO(raw))
    assert wb.sheetnames == ["Summary", "SHAP_Factors", "Clinical_Inputs"]
    assert len(wb["SHAP_Factors"]._charts) == 1
    assert "NOT A MEDICAL DIAGNOSIS" in str(wb["Summary"]["A2"].value)


def test_build_history_excel_includes_trend_chart() -> None:
    raw = build_history_excel(
        [
            {"id": "a2", "created_at": "2026-12-25", "model_version": "v1", "probability": 0.62, "explanation": {"threshold": 0.48}},
            {"id": "a1", "created_at": "2026-12-24", "model_version": "v1", "probability": 0.41, "explanation": {"threshold": 0.48}},
        ]
    )
    wb = load_workbook(io.BytesIO(raw))
    assert wb.sheetnames == ["Assessment_History"]
    assert len(wb["Assessment_History"]._charts) == 1


def test_excel_neutralizes_formula_injection() -> None:
    raw = build_assessment_excel(
        {
            "id": "=CMD|' /C calc'!A0",
            "created_at": "2026-12-25",
            "model_version": "+SUM(1,2)",
            "probability": 0.5,
            "explanation": {"threshold": 0.5, "top_factors": []},
            "inputs": {"note": "=1+1"},
        }
    )
    wb = load_workbook(io.BytesIO(raw))
    assert str(wb["Summary"]["B4"].value).startswith("'")
    assert str(wb["Summary"]["B6"].value).startswith("'")
    assert str(wb["Clinical_Inputs"]["B2"].value).startswith("'")
