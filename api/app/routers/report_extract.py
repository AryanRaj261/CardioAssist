import logging

from fastapi import APIRouter, Depends, File, HTTPException, Response, UploadFile, status

from app.core.config import Settings, get_settings
from app.core.security import verify_internal_secret
from app.schemas.predict import MEDICAL_NOTICE
from app.services.report_extractor import (
    extract_text_from_image,
    extract_text_from_pdf,
    parse_clinical_fields,
)

logger = logging.getLogger(__name__)
router = APIRouter(tags=["report-extract"])

ALLOWED_IMAGE_TYPES = frozenset({"image/png", "image/jpeg", "image/jpg"})
ALLOWED_PDF_TYPES = frozenset({"application/pdf"})


@router.get("/report/sample-pdf", dependencies=[Depends(verify_internal_secret)])
def download_sample_lab_pdf():
    """Generate a synthetic demo PDF for testing /report/extract (clearly stamped demo-only)."""
    import pymupdf

    doc = pymupdf.open()
    page = doc.new_page()
    sample = (
        "CARDIOASSIST SAMPLE DEMO LAB REPORT\n"
        "NOTICE: SYNTHETIC EDUCATIONAL SAMPLE — NOT REAL PATIENT DATA\n\n"
        "Age: 58 years\n"
        "Sex: Male\n"
        "Resting Blood Pressure: 146/90 mm Hg\n"
        "Total Cholesterol: 254 mg/dL\n"
        "Fasting Blood Glucose: 128 mg/dL\n"
        "Max Heart Rate: 144 bpm\n"
        "ST Depression: 1.5 mm\n"
        "Major Vessels: 1\n"
    )
    page.insert_text((64, 72), sample, fontsize=12)
    pdf_bytes = doc.tobytes()
    doc.close()
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": 'inline; filename="sample-demo-lab-report.pdf"',
            "Cache-Control": "no-store",
        },
    )


@router.post("/report/extract", dependencies=[Depends(verify_internal_secret)])
async def extract_report_values(
    file: UploadFile = File(..., description="PDF or PNG/JPEG lab report"),
    settings: Settings = Depends(get_settings),
):
    """Extract candidate clinical values from a lab report for user confirmation."""
    content = await file.read(settings.max_upload_bytes + 1)
    if not content:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")
    if len(content) > settings.max_upload_bytes:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"File exceeds maximum allowed size ({settings.max_upload_mb} MB).",
        )

    # Authoritative magic-byte inspection prevents spoofed extensions/Content-Type headers.
    is_pdf = content[:4] == b"%PDF"
    is_png = content[:8] == b"\x89PNG\r\n\x1a\n"
    is_jpeg = content[:3] == b"\xff\xd8\xff"
    is_image = is_png or is_jpeg

    if not is_pdf and not is_image:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unsupported or invalid file content. Upload a genuine PDF, PNG, or JPEG report.",
        )

    pages = 1
    try:
        if is_pdf:
            text, pages = extract_text_from_pdf(content)
            source_type = "pdf"
        else:
            text = extract_text_from_image(content)
            source_type = "image"
    except RuntimeError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=400,
            detail="Could not read text from the uploaded file.",
        ) from exc

    extracted_fields = parse_clinical_fields(text)
    logger.info(
        "Report extraction completed",
        extra={
            "safe_fields": {
                "endpoint": "/report/extract",
                "source_type": source_type,
                "pages": pages,
                "fields_found": len(extracted_fields),
            }
        },
    )
    return {
        "source_type": source_type,
        "pages": pages,
        "fields": extracted_fields,
        "characters_read": len(text),
        "requires_confirmation": True,
        "notice": (
            "Please carefully verify every extracted value against your original report "
            "before running a screening. " + MEDICAL_NOTICE
        ),
    }
