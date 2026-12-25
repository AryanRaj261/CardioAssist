"""Extract candidate clinical values from uploaded lab report PDFs or images.

Values are always returned with matched source text and confidence so the user
can review and confirm them before submitting to /predict.
"""
from __future__ import annotations

import io
import re
from typing import Any


def extract_text_from_pdf(data: bytes) -> tuple[str, int]:
    import pymupdf

    pages_text: list[str] = []
    with pymupdf.open(stream=data, filetype="pdf") as doc:
        for page in doc:
            pages_text.append(page.get_text("text"))
        page_count = len(doc)
    return "\n".join(pages_text), page_count


def extract_text_from_image(data: bytes) -> str:
    try:
        import pytesseract
        from PIL import Image
    except ImportError as exc:
        raise RuntimeError(
            "Image OCR requires pytesseract and Tesseract installed on the system. "
            "Upload a text-based PDF instead or install pytesseract + tesseract-ocr."
        ) from exc

    image = Image.open(io.BytesIO(data))
    return pytesseract.image_to_string(image)


def _match_field(
    text: str,
    patterns: list[tuple[str, str]],
    cast_fn: Any,
    valid_range: tuple[float, float] | None = None,
) -> dict[str, Any] | None:
    for regex, confidence in patterns:
        match = re.search(regex, text, flags=re.IGNORECASE)
        if not match:
            continue
        raw_val = match.group(1)
        try:
            value = cast_fn(raw_val)
        except (ValueError, TypeError):
            continue
        if valid_range is not None and not (valid_range[0] <= float(value) <= valid_range[1]):
            continue
        snippet = match.group(0).strip()
        return {"value": value, "raw_match": snippet, "confidence": confidence}
    return None


def parse_clinical_fields(text: str) -> dict[str, dict[str, Any]]:
    """Parse candidate UCI Heart Disease fields from unstructured clinical text."""
    extracted: dict[str, dict[str, Any]] = {}

    age = _match_field(
        text,
        [
            (r"\bage\s*[:=\-]?\s*(\d{2,3})\s*(?:yrs?|years?)?\b", "high"),
            (r"\b(\d{2,3})\s*(?:yo|y/o|years?\s+old)\b", "medium"),
        ],
        int,
        (18, 120),
    )
    if age:
        extracted["age"] = {**age, "unit": "years"}

    sex_match = re.search(r"\b(?:sex|gender)\s*[:=\-]?\s*(male|female|m|f)\b", text, flags=re.IGNORECASE)
    if sex_match:
        token = sex_match.group(1).lower()
        extracted["sex"] = {
            "value": 1 if token in {"male", "m"} else 0,
            "raw_match": sex_match.group(0).strip(),
            "confidence": "high",
            "unit": "0=female, 1=male",
        }

    # Resting blood pressure (systolic / diastolic mm Hg)
    bp_pair = re.search(
        r"(?:resting\s*)?(?:bp|blood\s*pressure|trestbps)\s*[:=\-]?\s*(\d{2,3})\s*/\s*(\d{2,3})\s*(?:mm\s*hg)?",
        text,
        flags=re.IGNORECASE,
    )
    if bp_pair:
        sys_val = float(bp_pair.group(1))
        dia_val = float(bp_pair.group(2))
        if 50 <= sys_val <= 300:
            extracted["trestbps"] = {
                "value": sys_val,
                "raw_match": bp_pair.group(0).strip(),
                "confidence": "high",
                "unit": "mm Hg (systolic)",
            }
        if 30 <= dia_val <= 180 and dia_val < sys_val:
            extracted["ap_lo"] = {
                "value": dia_val,
                "raw_match": bp_pair.group(0).strip(),
                "confidence": "high",
                "unit": "mm Hg (diastolic)",
            }
    else:
        bp = _match_field(
            text,
            [
                (r"(?:resting\s*)?(?:bp|blood\s*pressure|trestbps)\s*[:=\-]?\s*(\d{2,3})\s*(?:mm\s*hg)?", "high"),
            ],
            float,
            (50, 300),
        )
        if bp:
            extracted["trestbps"] = {**bp, "unit": "mm Hg (systolic)"}

    height = _match_field(
        text,
        [(r"\bheight\s*[:=\-]?\s*(\d{3}(?:\.\d+)?)\s*cm\b", "high")],
        float,
        (120, 230),
    )
    if height:
        extracted["height"] = {**height, "unit": "cm"}

    weight = _match_field(
        text,
        [(r"\bweight\s*[:=\-]?\s*(\d{2,3}(?:\.\d+)?)\s*kg\b", "high")],
        float,
        (30, 220),
    )
    if weight:
        extracted["weight"] = {**weight, "unit": "kg"}

    # Total serum cholesterol
    chol = _match_field(
        text,
        [
            (r"(?:total\s*)?(?:cholesterol|chol)\s*[:=\-]?\s*(\d{2,3}(?:\.\d+)?)\s*(?:mg/d[lL])?", "high"),
        ],
        float,
        (50, 700),
    )
    if chol:
        extracted["chol"] = {**chol, "unit": "mg/dL"}

    # Fasting blood sugar -> UCI binary fbs (>120 mg/dL)
    fbs_match = re.search(
        r"(?:fasting\s*(?:blood\s*)?(?:sugar|glucose)|fbs)\s*[:=\-]?\s*(\d{2,3}(?:\.\d+)?)\s*(?:mg/d[lL])?",
        text,
        flags=re.IGNORECASE,
    )
    if fbs_match:
        glucose = float(fbs_match.group(1))
        if 30 <= glucose <= 600:
            extracted["fbs"] = {
                "value": 1 if glucose > 120 else 0,
                "raw_match": fbs_match.group(0).strip(),
                "confidence": "medium",
                "unit": f"derived from {glucose} mg/dL (>120 -> 1)",
            }

    # Max heart rate achieved
    hr = _match_field(
        text,
        [
            (r"(?:max(?:imum)?\s*heart\s*rate|thalach|peak\s*hr)\s*[:=\-]?\s*(\d{2,3})\s*(?:bpm)?", "high"),
            (r"\b(?:heart\s*rate|hr)\s*[:=\-]?\s*(\d{2,3})\s*bpm\b", "low"),
        ],
        float,
        (40, 250),
    )
    if hr:
        extracted["thalach"] = {**hr, "unit": "bpm"}

    # ST depression (oldpeak)
    oldpeak = _match_field(
        text,
        [
            (r"(?:st\s*depression|oldpeak)\s*[:=\-]?\s*(\d+(?:\.\d+)?)\s*(?:mm)?", "high"),
        ],
        float,
        (0.0, 10.0),
    )
    if oldpeak:
        extracted["oldpeak"] = {**oldpeak, "unit": "mm"}

    # Major vessels colored (ca)
    ca = _match_field(
        text,
        [
            (r"(?:major\s*vessels|fluoroscopy|\bca\b)\s*[:=\-]?\s*([0-3])\b", "medium"),
        ],
        int,
        (0, 3),
    )
    if ca:
        extracted["ca"] = {**ca, "unit": "vessels (0-3)"}

    return extracted
