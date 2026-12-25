import hmac
import uuid

from fastapi import Depends, Header, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.database.session import get_db


def hash_password(plain_password: str) -> str:
    """Hash password with Argon2id via argon2-cffi."""
    from argon2 import PasswordHasher

    return PasswordHasher().hash(plain_password)


def verify_password(plain_password: str, password_hash: str) -> bool:
    """Verify a plain password against an Argon2 hash in constant time."""
    from argon2 import PasswordHasher
    from argon2.exceptions import InvalidHashError, VerificationError, VerifyMismatchError

    try:
        return PasswordHasher().verify(password_hash, plain_password)
    except (VerifyMismatchError, VerificationError, InvalidHashError):
        return False


def verify_internal_secret(
    x_internal_secret: str | None = Header(default=None, alias="X-Internal-Secret"),
    settings: Settings = Depends(get_settings),
) -> None:
    """Verify that the request originated from the trusted Next.js proxy."""
    if not x_internal_secret or not hmac.compare_digest(
        x_internal_secret.encode("utf-8"),
        settings.internal_api_secret.encode("utf-8"),
    ):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or missing internal service credentials.",
        )


def get_verified_user_id(
    _: None = Depends(verify_internal_secret),
    x_user_id: str | None = Header(default=None, alias="X-User-Id"),
) -> uuid.UUID:
    """Extract and validate the authenticated user UUID forwarded by Next.js."""
    if not x_user_id:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing verified user identifier.",
        )
    try:
        return uuid.UUID(x_user_id)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid user identifier format.",
        ) from exc


def get_optional_verified_user_id(
    x_user_id: str | None = Header(default=None, alias="X-User-Id"),
) -> uuid.UUID | None:
    """Return user UUID if forwarded, else None (preserves Phase 3 direct calls)."""
    if not x_user_id:
        return None
    try:
        return uuid.UUID(x_user_id)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid user identifier format.",
        ) from exc


def require_admin_role(
    request: Request,
    x_user_id: str | None = Header(default=None, alias="X-User-Id"),
    x_user_role: str | None = Header(default=None, alias="X-User-Role"),
    x_internal_secret: str | None = Header(default=None, alias="X-Internal-Secret"),
    authorization: str | None = Header(default=None, alias="Authorization"),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> uuid.UUID:
    """Require an ADMIN user verified via Keycloak Bearer JWT OR trusted proxy + DB check."""
    if authorization and authorization.lower().startswith("bearer "):
        from app.core.keycloak import ROLE_PERMISSIONS, sync_keycloak_user, verify_keycloak_jwt

        token = authorization[7:].strip()
        jwks_override = getattr(request.app.state, "jwks_override", None)
        claims = verify_keycloak_jwt(token, settings, jwks_override=jwks_override)
        user = sync_keycloak_user(db, claims, settings.keycloak_audience)
        if user.role != "admin" or user.role not in ROLE_PERMISSIONS:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Administrator role required.",
            )
        return user.id

    verify_internal_secret(x_internal_secret=x_internal_secret, settings=settings)
    verified_uid = get_verified_user_id(_=None, x_user_id=x_user_id)
    if (x_user_role or "").lower() != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Administrator role required.",
        )

    from app.database.models import User

    user = db.execute(select(User).where(User.id == verified_uid)).scalar_one_or_none()
    if user is None or user.role != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Administrator role required.",
        )
    return verified_uid
