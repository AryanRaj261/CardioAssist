"""RBAC profile, permission matrix, and Manager dashboard endpoints."""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import desc, func, select
from sqlalchemy.orm import Session

from app.core.keycloak import (
    ROLE_PERMISSIONS,
    AuthenticatedPrincipal,
    require_auth,
    require_permission,
    require_role,
)
from app.database.models import Assessment, AuditLog, Document, EcgResult, User
from app.database.session import get_db

router = APIRouter(tags=["rbac"])


class ProfileUpdateRequest(BaseModel):
    # extra="forbid" ensures callers can NEVER sneak role="admin" into profile updates.
    model_config = ConfigDict(extra="forbid")
    full_name: str = Field(..., min_length=1, max_length=120)


@router.get("/auth/me-profile")
def get_me_profile(principal: AuthenticatedPrincipal = Depends(require_auth)):
    """Return the synchronized PostgreSQL profile, trusted role, and permissions."""
    return {
        "id": str(principal.user_id),
        "keycloak_sub": principal.keycloak_sub,
        "email": principal.email,
        "full_name": principal.full_name,
        "email_verified": principal.email_verified,
        "role": principal.role,
        "permissions": sorted(principal.permissions),
        "auth_source": principal.auth_source,
    }


@router.patch("/auth/profile")
def update_own_profile(
    payload: ProfileUpdateRequest,
    principal: AuthenticatedPrincipal = Depends(require_permission("update:own_profile")),
    db: Session = Depends(get_db),
):
    """Update caller's own display name only; role elevation is strictly impossible here."""
    user = db.execute(select(User).where(User.id == principal.user_id)).scalar_one_or_none()
    if user is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Account not found.")
    user.full_name = payload.full_name.strip()
    db.add(AuditLog(user_id=user.id, action="profile_updated"))
    db.commit()
    db.refresh(user)
    return {
        "id": str(user.id),
        "email": user.email,
        "full_name": user.full_name,
        "role": user.role,
    }


@router.get("/rbac/matrix")
def get_rbac_matrix(principal: AuthenticatedPrincipal = Depends(require_auth)):
    """Expose caller's resolved role & permission matrix for UI gating."""
    return {
        "role": principal.role,
        "permissions": sorted(principal.permissions),
        "roles_overview": {r: sorted(perms) for r, perms in ROLE_PERMISSIONS.items()},
    }


@router.get("/manager/overview")
def manager_overview(
    request: Request,
    principal: AuthenticatedPrincipal = Depends(require_role("manager", "admin")),
    _perm: AuthenticatedPrincipal = Depends(require_permission("view:management_dashboard")),
    db: Session = Depends(get_db),
):
    """Management dashboard (MANAGER & ADMIN only; read-only aggregate view, no role edits)."""
    total_users = db.execute(select(func.count(User.id))).scalar() or 0
    total_managers = (
        db.execute(select(func.count(User.id)).where(User.role == "manager")).scalar() or 0
    )
    total_admins = (
        db.execute(select(func.count(User.id)).where(User.role == "admin")).scalar() or 0
    )
    total_assessments = db.execute(select(func.count(Assessment.id))).scalar() or 0
    total_ecgs = db.execute(select(func.count(EcgResult.id))).scalar() or 0
    total_docs = db.execute(select(func.count(Document.id))).scalar() or 0

    recent_runs = db.execute(
        select(Assessment.id, Assessment.model_version, Assessment.created_at)
        .order_by(desc(Assessment.created_at))
        .limit(10)
    ).all()

    predictor = getattr(request.app.state, "predictor", None)
    lifestyle = getattr(request.app.state, "lifestyle_predictor", None)

    return {
        "viewer_role": principal.role,
        "can_assign_admin": "assign:roles" in principal.permissions,
        "counts": {
            "total_users": int(total_users),
            "customers": int(total_users - total_managers - total_admins),
            "managers": int(total_managers),
            "admins": int(total_admins),
            "assessments": int(total_assessments),
            "ecg_results": int(total_ecgs),
            "documents": int(total_docs),
        },
        "models": {
            "clinical_version": predictor.version if predictor else None,
            "lifestyle_version": lifestyle.version if lifestyle else None,
        },
        "recent_activity": [
            {
                "id": str(r.id),
                "model_version": r.model_version,
                "created_at": r.created_at.isoformat(),
            }
            for r in recent_runs
        ],
    }
