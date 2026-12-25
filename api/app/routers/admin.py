import logging
import uuid
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, ConfigDict
from sqlalchemy import desc, func, select
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.core.security import require_admin_role
from app.database.models import Assessment, AuditLog, Chat, Document, EcgResult, User
from app.database.session import check_database_status, get_db

logger = logging.getLogger(__name__)
router = APIRouter(
    prefix="/admin",
    tags=["admin"],
    dependencies=[Depends(require_admin_role)],
)


class RoleUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    role: Literal["user", "manager", "admin"]


@router.get("/overview")
def admin_overview(
    request: Request,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
):
    """Privacy-safe platform KPIs for administrators only (no patient clinical values)."""
    total_users = db.execute(select(func.count(User.id))).scalar() or 0
    total_managers = (
        db.execute(select(func.count(User.id)).where(User.role == "manager")).scalar() or 0
    )
    total_admins = (
        db.execute(select(func.count(User.id)).where(User.role == "admin")).scalar() or 0
    )
    total_assessments = db.execute(select(func.count(Assessment.id))).scalar() or 0
    total_ecgs = db.execute(select(func.count(EcgResult.id))).scalar() or 0
    total_chats = db.execute(select(func.count(Chat.id))).scalar() or 0
    total_docs = db.execute(select(func.count(Document.id))).scalar() or 0

    recent_runs = db.execute(
        select(Assessment.id, Assessment.model_version, Assessment.created_at)
        .order_by(desc(Assessment.created_at))
        .limit(8)
    ).all()

    predictor = getattr(request.app.state, "predictor", None)
    lifestyle_predictor = getattr(request.app.state, "lifestyle_predictor", None)
    ecg_ckpt = settings.model_dir / "ecg_cnn.pt"

    try:
        db_status = check_database_status()
    except Exception:
        db_status = {"connected": False, "pgvector_enabled": False, "tables": []}

    return {
        "counts": {
            "total_users": int(total_users),
            "customers": int(total_users - total_managers - total_admins),
            "managers": int(total_managers),
            "admins": int(total_admins),
            "assessments": int(total_assessments),
            "ecg_results": int(total_ecgs),
            "chats": int(total_chats),
            "documents": int(total_docs),
        },
        "system": {
            "model_version": predictor.version if predictor else None,
            "model_type": predictor.model_type if predictor else None,
            "lifestyle_model_version": lifestyle_predictor.version if lifestyle_predictor else None,
            "lifestyle_model_type": lifestyle_predictor.model_type if lifestyle_predictor else None,
            "ecg_model_ready": ecg_ckpt.is_file(),
            "pgvector_enabled": bool(db_status.get("pgvector_enabled")),
            "db_connected": bool(db_status.get("connected")),
            "tables": db_status.get("tables", []),
        },
        "recent_activity": [
            {
                "id": str(row.id),
                "type": "assessment",
                "model_version": row.model_version,
                "created_at": row.created_at.isoformat(),
            }
            for row in recent_runs
        ],
    }


@router.get("/users")
def admin_list_users(db: Session = Depends(get_db)):
    """List users with role and aggregate counts (never exposes password hashes or medical data)."""
    counts_sub = (
        select(
            Assessment.user_id,
            func.count(Assessment.id).label("assessment_count"),
        )
        .group_by(Assessment.user_id)
        .subquery()
    )

    rows = db.execute(
        select(
            User.id,
            User.email,
            User.role,
            User.created_at,
            func.coalesce(counts_sub.c.assessment_count, 0).label("assessment_count"),
        )
        .outerjoin(counts_sub, User.id == counts_sub.c.user_id)
        .order_by(desc(User.created_at))
        .limit(200)
    ).all()

    return {
        "users": [
            {
                "id": str(r.id),
                "email": r.email,
                "role": r.role,
                "created_at": r.created_at.isoformat(),
                "assessment_count": int(r.assessment_count),
            }
            for r in rows
        ]
    }


@router.patch("/users/{target_user_id}/role")
def admin_update_user_role(
    target_user_id: uuid.UUID,
    payload: RoleUpdateRequest,
    admin_id: uuid.UUID = Depends(require_admin_role),
    db: Session = Depends(get_db),
):
    """Promote a customer to admin or demote another admin (self-demotion blocked)."""
    if target_user_id == admin_id and payload.role != "admin":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="You cannot remove your own admin role.",
        )

    user = db.execute(select(User).where(User.id == target_user_id)).scalar_one_or_none()
    if user is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found.")

    user.role = payload.role
    db.add(AuditLog(user_id=admin_id, action=f"admin_updated_role_to_{user.role}"))
    db.commit()
    db.refresh(user)
    logger.info(
        "Admin updated user role",
        extra={"safe_fields": {"endpoint": "/admin/users/role", "new_role": user.role}},
    )
    return {"id": str(user.id), "email": user.email, "role": user.role}


@router.get("/documents")
def admin_list_documents(db: Session = Depends(get_db)):
    docs = db.execute(select(Document).order_by(Document.title)).scalars().all()
    return {
        "documents": [
            {"id": str(d.id), "title": d.title, "source_url": d.source_url}
            for d in docs
        ]
    }


@router.delete("/documents/{doc_id}")
def admin_delete_document(
    doc_id: uuid.UUID,
    admin_id: uuid.UUID = Depends(require_admin_role),
    db: Session = Depends(get_db),
):
    doc = db.execute(select(Document).where(Document.id == doc_id)).scalar_one_or_none()
    if doc is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found.")
    db.delete(doc)
    db.add(AuditLog(user_id=admin_id, action="admin_deleted_document"))
    db.commit()
    logger.info(
        "Admin deleted guideline document",
        extra={"safe_fields": {"endpoint": "/admin/documents"}},
    )
    return {"deleted": True, "id": str(doc_id)}
