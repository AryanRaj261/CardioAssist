"""Expiring read-only shareable doctor report links (single-assessment PDF only)."""
from __future__ import annotations

import hashlib
import secrets
import uuid
from datetime import datetime, timedelta, timezone
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Response, status
from pydantic import BaseModel, ConfigDict
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.core.security import get_verified_user_id, verify_internal_secret
from app.database.models import Assessment, AuditLog, ReportShareLink
from app.database.session import get_db
from app.services.pdf_service import build_assessment_pdf

router = APIRouter(tags=["report-share"])


class CreateShareLinkRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    ttl_minutes: Literal[15, 60, 1440] = 60


def _hash_share_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


@router.post(
    "/report/{assessment_id}/share",
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(verify_internal_secret)],
)
def create_share_link(
    assessment_id: uuid.UUID,
    payload: CreateShareLinkRequest,
    user_id: uuid.UUID = Depends(get_verified_user_id),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
):
    """Create a time-limited read-only PDF share link for one owned assessment."""
    assessment = db.execute(
        select(Assessment).where(
            Assessment.id == assessment_id,
            Assessment.user_id == user_id,
        )
    ).scalar_one_or_none()
    if assessment is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Assessment not found.")

    raw_token = secrets.token_urlsafe(32)
    expires_at = datetime.now(timezone.utc) + timedelta(minutes=payload.ttl_minutes)
    link = ReportShareLink(
        assessment_id=assessment.id,
        user_id=user_id,
        token_hash=_hash_share_token(raw_token),
        expires_at=expires_at,
    )
    db.add(link)
    db.add(AuditLog(user_id=user_id, action="report_share_link_created"))
    db.commit()
    db.refresh(link)

    base = settings.app_public_url.rstrip("/")
    return {
        "id": str(link.id),
        "share_url": f"{base}/api/report/shared/{raw_token}",
        "expires_at": expires_at.isoformat(),
        "ttl_minutes": payload.ttl_minutes,
    }


@router.get(
    "/report/shared/{raw_token}",
    dependencies=[Depends(verify_internal_secret)],
)
def download_shared_report_pdf(
    raw_token: str,
    db: Session = Depends(get_db),
):
    """Serve a single read-only PDF report via valid, unrevoked, unexpired share token."""
    if len(raw_token) < 20 or len(raw_token) > 256:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Share link not found.")

    token_hash = _hash_share_token(raw_token)
    link = db.execute(
        select(ReportShareLink).where(ReportShareLink.token_hash == token_hash)
    ).scalar_one_or_none()
    if link is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Share link not found.")

    now = datetime.now(timezone.utc)
    if link.revoked_at is not None or link.expires_at < now:
        raise HTTPException(
            status_code=status.HTTP_410_GONE,
            detail="This share link has expired or been revoked by the owner.",
        )

    row = db.execute(
        select(Assessment).where(Assessment.id == link.assessment_id)
    ).scalar_one_or_none()
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Report no longer exists.")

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
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'inline; filename="cardioassist-shared-{row.id}.pdf"',
            "Cache-Control": "no-store",
            "X-Robots-Tag": "noindex, nofollow",
        },
    )


@router.get(
    "/report/shares",
    dependencies=[Depends(verify_internal_secret)],
)
def list_active_share_links(
    user_id: uuid.UUID = Depends(get_verified_user_id),
    db: Session = Depends(get_db),
):
    """Owner-only list of active (unrevoked, unexpired) share links (never returns tokens)."""
    now = datetime.now(timezone.utc)
    rows = (
        db.execute(
            select(ReportShareLink)
            .where(
                ReportShareLink.user_id == user_id,
                ReportShareLink.revoked_at.is_(None),
                ReportShareLink.expires_at > now,
            )
            .order_by(ReportShareLink.created_at.desc())
        )
        .scalars()
        .all()
    )
    return {
        "shares": [
            {
                "id": str(r.id),
                "assessment_id": str(r.assessment_id),
                "expires_at": r.expires_at.isoformat(),
                "created_at": r.created_at.isoformat(),
            }
            for r in rows
        ]
    }


@router.delete(
    "/report/share/{link_id}",
    dependencies=[Depends(verify_internal_secret)],
)
def revoke_share_link(
    link_id: uuid.UUID,
    user_id: uuid.UUID = Depends(get_verified_user_id),
    db: Session = Depends(get_db),
):
    """Owner-only immediate revocation of an active doctor share link."""
    link = db.execute(
        select(ReportShareLink).where(
            ReportShareLink.id == link_id,
            ReportShareLink.user_id == user_id,
        )
    ).scalar_one_or_none()
    if link is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Share link not found.")

    if link.revoked_at is None:
        link.revoked_at = datetime.now(timezone.utc)
        db.add(AuditLog(user_id=user_id, action="report_share_link_revoked"))
        db.commit()
    return {"revoked": True, "id": str(link.id)}
