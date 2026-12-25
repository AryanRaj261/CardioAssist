from __future__ import annotations

import sys
from pathlib import Path

API_DIR = Path(__file__).resolve().parents[2] / "api"
if str(API_DIR) not in sys.path:
    sys.path.insert(0, str(API_DIR))

from app.services.report_extractor import extract_text_from_pdf, parse_clinical_fields


def test_parse_clinical_fields_from_sample_lab_text() -> None:
    sample_text = """
    Patient Age: 61 yrs
    Sex: Male
    Resting Blood Pressure: 148/92 mm Hg
    Total Cholesterol: 264 mg/dL
    Fasting Blood Glucose: 132 mg/dL
    Max Heart Rate: 142 bpm
    ST Depression: 1.8 mm
    Major Vessels: 2
    """
    fields = parse_clinical_fields(sample_text)
    assert fields["age"]["value"] == 61
    assert fields["sex"]["value"] == 1
    assert fields["trestbps"]["value"] == 148.0
    assert fields["ap_lo"]["value"] == 92.0
    assert fields["chol"]["value"] == 264.0
    assert fields["fbs"]["value"] == 1
    assert fields["thalach"]["value"] == 142.0
    assert fields["oldpeak"]["value"] == 1.8
    assert fields["ca"]["value"] == 2


def test_pdf_extraction_roundtrip() -> None:
    import pymupdf

    doc = pymupdf.open()
    page = doc.new_page()
    page.insert_text((72, 72), "Age: 54\nSex: Female\nBP: 122/78 mm Hg\nCholesterol: 198 mg/dL")
    pdf_bytes = doc.tobytes()
    doc.close()

    text, page_count = extract_text_from_pdf(pdf_bytes)
    assert page_count == 1
    fields = parse_clinical_fields(text)
    assert fields["age"]["value"] == 54
    assert fields["sex"]["value"] == 0
    assert fields["trestbps"]["value"] == 122.0
    assert fields["chol"]["value"] == 198.0
