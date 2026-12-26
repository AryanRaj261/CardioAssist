"""Generate styled Excel (.xlsx) workbooks with embedded charts for CardioAssist."""
from __future__ import annotations

import io
from typing import Any


def _safe_cell(value: Any) -> Any:
    """Neutralize Excel formula injection (CWE-1236) on untrusted string cells."""
    if isinstance(value, str) and value[:1] in ("=", "+", "-", "@", "\t", "\r"):
        return "'" + value
    return value


def build_assessment_excel(assessment: dict[str, Any]) -> bytes:
    """Build a 3-sheet .xlsx report (Summary, SHAP_Factors with chart, Clinical_Inputs)."""
    from openpyxl import Workbook
    from openpyxl.chart import BarChart, Reference
    from openpyxl.styles import Alignment, Font, PatternFill

    wb = Workbook()
    forest_fill = PatternFill(start_color="08482D", end_color="08482D", fill_type="solid")
    mint_fill = PatternFill(start_color="DAE7C7", end_color="DAE7C7", fill_type="solid")
    amber_fill = PatternFill(start_color="FEF3C7", end_color="FEF3C7", fill_type="solid")
    white_bold = Font(color="FFFFFF", bold=True)
    dark_bold = Font(color="101410", bold=True)

    # Sheet 1: Summary
    ws = wb.active
    ws.title = "Summary"
    ws.column_dimensions["A"].width = 28
    ws.column_dimensions["B"].width = 50

    ws.merge_cells("A1:B1")
    title = ws["A1"]
    title.value = "CardioAssist — Screening Summary Report"
    title.fill = forest_fill
    title.font = Font(color="FFFFFF", bold=True, size=14)
    title.alignment = Alignment(horizontal="center", vertical="center")
    ws.row_dimensions[1].height = 28

    ws.merge_cells("A2:B2")
    notice = ws["A2"]
    notice.value = (
        "NOT A MEDICAL DIAGNOSIS: Educational screening aid only. "
        "For chest pain or trouble breathing, call 112 (India) immediately."
    )
    notice.fill = amber_fill
    notice.font = Font(color="78350F", bold=True, size=10)
    notice.alignment = Alignment(wrap_text=True, vertical="center")
    ws.row_dimensions[2].height = 30

    explanation = assessment.get("explanation") or {}
    prob = float(assessment["probability"])
    threshold = float(explanation.get("threshold", 0.38))

    rows = [
        ("Assessment ID", str(assessment["id"])),
        ("Date (UTC)", str(assessment["created_at"])),
        ("Model Version", str(assessment["model_version"])),
        ("Model Type", str(explanation.get("model_type", "n/a"))),
        ("Predicted Probability", prob),
        ("Decision Threshold", threshold),
        ("Above Threshold", "Yes" if prob >= threshold else "No"),
        ("SHAP Units", str(explanation.get("shap_units", "n/a"))),
        ("SHAP Baseline Note", str(explanation.get("shap_baseline_note", ""))),
    ]
    for idx, (label, val) in enumerate(rows, start=4):
        c1 = ws.cell(row=idx, column=1, value=label)
        c2 = ws.cell(row=idx, column=2, value=_safe_cell(val))
        c1.fill = mint_fill
        c1.font = dark_bold
        if label in ("Predicted Probability", "Decision Threshold"):
            c2.number_format = "0.0%"
        c2.alignment = Alignment(wrap_text=True)

    # Sheet 2: SHAP_Factors + embedded BarChart
    ws_shap = wb.create_sheet("SHAP_Factors")
    ws_shap.column_dimensions["A"].width = 16
    ws_shap.column_dimensions["B"].width = 32
    ws_shap.column_dimensions["C"].width = 14
    ws_shap.column_dimensions["D"].width = 14
    ws_shap.column_dimensions["E"].width = 18

    headers = ["Feature", "Label", "Input Value", "SHAP Value", "Direction"]
    ws_shap.append(headers)
    for col_idx in range(1, 6):
        cell = ws_shap.cell(row=1, column=col_idx)
        cell.fill = forest_fill
        cell.font = white_bold

    factors = explanation.get("top_factors") or []
    for f in factors:
        ws_shap.append(
            [
                _safe_cell(str(f.get("feature", ""))),
                _safe_cell(str(f.get("label") or f.get("feature", ""))),
                "Not provided" if f.get("value") is None else _safe_cell(f.get("value")),
                float(f.get("shap_value", 0.0)),
                _safe_cell(str(f.get("direction", "")).replace("_", " ")),
            ]
        )

    if factors:
        for r in range(2, 2 + len(factors)):
            ws_shap.cell(row=r, column=4).number_format = "+0.0000;-0.0000;0.0000"

        chart = BarChart()
        chart.type = "bar"
        chart.title = f"Top SHAP Contributions ({explanation.get('shap_units', 'units')})"
        chart.y_axis.title = "Feature"
        chart.x_axis.title = "SHAP Value"
        data_ref = Reference(ws_shap, min_col=4, min_row=1, max_row=1 + len(factors))
        cats_ref = Reference(ws_shap, min_col=1, min_row=2, max_row=1 + len(factors))
        chart.add_data(data_ref, titles_from_data=True)
        chart.set_categories(cats_ref)
        chart.legend = None
        chart.width = 16
        chart.height = 9
        ws_shap.add_chart(chart, "A9")

    # Sheet 3: Clinical_Inputs
    ws_in = wb.create_sheet("Clinical_Inputs")
    ws_in.column_dimensions["A"].width = 24
    ws_in.column_dimensions["B"].width = 22
    ws_in.append(["Field", "Submitted Value"])
    for col_idx in (1, 2):
        cell = ws_in.cell(row=1, column=col_idx)
        cell.fill = forest_fill
        cell.font = white_bold
    inputs = assessment.get("inputs") or {}
    for k, v in sorted(inputs.items()):
        ws_in.append([_safe_cell(str(k)), "Not provided" if v is None else _safe_cell(v)])

    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


def build_history_excel(assessments: list[dict[str, Any]]) -> bytes:
    """Build an Excel workbook summarizing all saved assessments with a trend chart."""
    from openpyxl import Workbook
    from openpyxl.chart import LineChart, Reference
    from openpyxl.styles import Font, PatternFill

    wb = Workbook()
    ws = wb.active
    ws.title = "Assessment_History"
    forest_fill = PatternFill(start_color="08482D", end_color="08482D", fill_type="solid")
    white_bold = Font(color="FFFFFF", bold=True)

    headers = ["Date (UTC)", "Assessment ID", "Probability", "Threshold", "Above Threshold", "Model Version"]
    ws.append(headers)
    for col_idx in range(1, len(headers) + 1):
        c = ws.cell(row=1, column=col_idx)
        c.fill = forest_fill
        c.font = white_bold
    for col_letter, width in zip("ABCDEF", [24, 38, 14, 12, 16, 36]):
        ws.column_dimensions[col_letter].width = width

    # Chronological order oldest -> newest for trend line chart
    ordered = list(reversed(assessments))
    for item in ordered:
        exp = item.get("explanation") or {}
        prob = float(item["probability"])
        thr = float(exp.get("threshold", 0.38))
        ws.append(
            [
                _safe_cell(str(item["created_at"])),
                _safe_cell(str(item["id"])),
                prob,
                thr,
                "Yes" if prob >= thr else "No",
                _safe_cell(str(item["model_version"])),
            ]
        )

    if ordered:
        for r in range(2, 2 + len(ordered)):
            ws.cell(row=r, column=3).number_format = "0.0%"
            ws.cell(row=r, column=4).number_format = "0.0%"

        if len(ordered) >= 2:
            chart = LineChart()
            chart.title = "Screening Probability Trend"
            chart.y_axis.title = "Probability"
            data_ref = Reference(ws, min_col=3, min_row=1, max_row=1 + len(ordered))
            chart.add_data(data_ref, titles_from_data=True)
            chart.y_axis.scaling.min = 0
            chart.y_axis.scaling.max = 1
            chart.width = 18
            chart.height = 9
            ws.add_chart(chart, "H2")

    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()
