import json
import uuid
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy import desc, func, select
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.core.security import get_verified_user_id, verify_internal_secret
from app.database.models import Assessment, Chat, Document, EcgResult
from app.database.session import get_db
from app.schemas.predict import MEDICAL_NOTICE
from app.services.excel_service import build_assessment_excel, build_history_excel
from app.services.pdf_service import build_assessment_pdf

router = APIRouter(tags=["history"])


@router.get("/history")
def get_user_history(
    user_id: uuid.UUID = Depends(get_verified_user_id),
    db: Session = Depends(get_db),
):
    """Return the authenticated user's saved assessments, ECG results, and chats."""
    assessments = (
        db.execute(
            select(Assessment)
            .where(Assessment.user_id == user_id)
            .order_by(desc(Assessment.created_at))
            .limit(50)
        )
        .scalars()
        .all()
    )
    ecg_results = (
        db.execute(
            select(EcgResult)
            .where(EcgResult.user_id == user_id)
            .order_by(desc(EcgResult.created_at))
            .limit(50)
        )
        .scalars()
        .all()
    )
    chats = (
        db.execute(
            select(Chat)
            .where(Chat.user_id == user_id)
            .order_by(desc(Chat.created_at))
            .limit(50)
        )
        .scalars()
        .all()
    )

    total_assessments = (
        db.execute(select(func.count(Assessment.id)).where(Assessment.user_id == user_id)).scalar() or 0
    )
    total_ecgs = (
        db.execute(select(func.count(EcgResult.id)).where(EcgResult.user_id == user_id)).scalar() or 0
    )
    total_chats = (
        db.execute(select(func.count(Chat.id)).where(Chat.user_id == user_id)).scalar() or 0
    )

    return {
        "counts": {
            "assessments": int(total_assessments),
            "ecg_results": int(total_ecgs),
            "chats": int(total_chats),
        },
        "assessments": [
            {
                "id": str(a.id),
                "probability": a.probability,
                "model_version": a.model_version,
                "explanation": a.explanation,
                "inputs": a.inputs,
                "created_at": a.created_at.isoformat(),
            }
            for a in assessments
        ],
        "ecg_results": [
            {
                "id": str(e.id),
                "labels": e.labels,
                "probabilities": e.probabilities,
                "created_at": e.created_at.isoformat(),
            }
            for e in ecg_results
        ],
        "chats": [
            {
                "id": str(c.id),
                "question": c.question,
                "answer": c.answer,
                "citations": c.citations,
                "created_at": c.created_at.isoformat(),
            }
            for c in chats
        ],
        "notice": MEDICAL_NOTICE,
    }


@router.get("/report/{assessment_id}")
def download_assessment_pdf(
    assessment_id: uuid.UUID,
    user_id: uuid.UUID = Depends(get_verified_user_id),
    db: Session = Depends(get_db),
):
    """Generate and return a PDF screening summary (owner only)."""
    row = db.execute(
        select(Assessment).where(
            Assessment.id == assessment_id,
            Assessment.user_id == user_id,
        )
    ).scalar_one_or_none()
    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Assessment not found.",
        )

    try:
        pdf_bytes = build_assessment_pdf(
            {
                "id": str(row.id),
                "created_at": row.created_at.isoformat(),
                "model_version": row.model_version,
                "probability": row.probability,
                "explanation": row.explanation,
                "inputs": row.inputs,
            }
        )
    except ImportError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="PDF export requires reportlab installed in the API environment.",
        ) from exc

    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="cardioassist-{row.id}.pdf"',
            "Cache-Control": "no-store",
        },
    )


@router.get("/report/{assessment_id}/excel")
def download_assessment_excel(
    assessment_id: uuid.UUID,
    user_id: uuid.UUID = Depends(get_verified_user_id),
    db: Session = Depends(get_db),
):
    """Generate and return a multi-sheet .xlsx report with SHAP chart (owner only)."""
    row = db.execute(
        select(Assessment).where(
            Assessment.id == assessment_id,
            Assessment.user_id == user_id,
        )
    ).scalar_one_or_none()
    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Assessment not found.",
        )

    try:
        xlsx_bytes = build_assessment_excel(
            {
                "id": str(row.id),
                "created_at": row.created_at.isoformat(),
                "model_version": row.model_version,
                "probability": row.probability,
                "explanation": row.explanation,
                "inputs": row.inputs,
            }
        )
    except ImportError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Excel export requires openpyxl installed in the API environment.",
        ) from exc

    return Response(
        content=xlsx_bytes,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={
            "Content-Disposition": f'attachment; filename="cardioassist-{row.id}.xlsx"',
            "Cache-Control": "no-store",
        },
    )


@router.get("/history/excel")
def download_history_excel(
    user_id: uuid.UUID = Depends(get_verified_user_id),
    db: Session = Depends(get_db),
):
    """Export all saved assessments for the owner as an .xlsx workbook with trend chart."""
    rows = (
        db.execute(
            select(Assessment)
            .where(Assessment.user_id == user_id)
            .order_by(desc(Assessment.created_at))
            .limit(500)
        )
        .scalars()
        .all()
    )
    payload = [
        {
            "id": str(a.id),
            "created_at": a.created_at.isoformat(),
            "model_version": a.model_version,
            "probability": a.probability,
            "explanation": a.explanation,
        }
        for a in rows
    ]
    try:
        xlsx_bytes = build_history_excel(payload)
    except ImportError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Excel export requires openpyxl installed in the API environment.",
        ) from exc

    return Response(
        content=xlsx_bytes,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={
            "Content-Disposition": 'attachment; filename="cardioassist-history.xlsx"',
            "Cache-Control": "no-store",
        },
    )


@router.get("/metrics", dependencies=[Depends(verify_internal_secret)])
def get_model_metrics(settings: Settings = Depends(get_settings)):
    """Return real saved evaluation metrics for tabular (UCI), 70K lifestyle, 881K BRFSS, and ECG models."""
    tabular_path = settings.model_dir / "tabular_metrics.json"
    cardio70k_path = settings.model_dir / "cardio70k_metrics.json"
    brfss_path = settings.model_dir / "brfss_metrics.json"
    ecg_path = settings.model_dir / "ecg_metrics.json"

    tabular = json.loads(tabular_path.read_text(encoding="utf-8")) if tabular_path.is_file() else None
    cardio70k = json.loads(cardio70k_path.read_text(encoding="utf-8")) if cardio70k_path.is_file() else None
    brfss = json.loads(brfss_path.read_text(encoding="utf-8")) if brfss_path.is_file() else None
    ecg = json.loads(ecg_path.read_text(encoding="utf-8")) if ecg_path.is_file() else None

    return {
        "tabular": tabular,
        "cardio70k": cardio70k,
        "brfss": brfss,
        "ecg": ecg,
        "notice": MEDICAL_NOTICE,
    }


@router.get("/documents", dependencies=[Depends(verify_internal_secret)])
def list_documents(db: Session = Depends(get_db)):
    docs = db.execute(select(Document)).scalars().all()
    return {
        "documents": [
            {"id": str(d.id), "title": d.title, "source_url": d.source_url}
            for d in docs
        ]
    }
