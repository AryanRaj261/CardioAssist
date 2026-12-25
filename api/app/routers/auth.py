import hashlib
import hmac
import secrets
import shutil
import uuid
from datetime import datetime, timedelta, timezone
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, ConfigDict, EmailStr, Field
from sqlalchemy import desc, select, update
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.core.security import (
    get_verified_user_id,
    hash_password,
    verify_internal_secret,
    verify_password,
)
from app.database.models import AuditLog, AuthChallenge, PasswordResetToken, User
from app.database.session import get_db
from app.services.email_service import (
    send_magic_link_email,
    send_otp_email,
    send_password_reset_email,
)

router = APIRouter(prefix="/auth", tags=["auth"], dependencies=[Depends(verify_internal_secret)])

RESET_TOKEN_TTL_MINUTES = 30
OTP_TTL_MINUTES = 10
OTP_MAX_ATTEMPTS = 5
MAGIC_LINK_TTL_MINUTES = 15


class AuthCredentials(BaseModel):
    model_config = ConfigDict(extra="forbid")
    email: EmailStr
    password: str = Field(..., min_length=8, max_length=128)


class ForgotPasswordRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    email: EmailStr


class ResetPasswordRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    token: str = Field(..., min_length=20, max_length=256)
    new_password: str = Field(..., min_length=8, max_length=128)


class DeleteAccountRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    password: str = Field(..., min_length=8, max_length=128)


class UserPublic(BaseModel):
    id: str
    email: str
    role: str


def _hash_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def _record_audit(db: Session, user_id: uuid.UUID | None, action: str) -> None:
    db.add(AuditLog(user_id=user_id, action=action))


@router.post("/register", response_model=UserPublic, status_code=status.HTTP_201_CREATED)
def register_user(
    payload: AuthCredentials,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> UserPublic:
    email_norm = payload.email.strip().lower()
    existing = db.execute(select(User).where(User.email == email_norm)).scalar_one_or_none()
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists.",
        )
    role = "admin" if email_norm in settings.admin_email_set else "user"
    user = User(
        email=email_norm,
        password_hash=hash_password(payload.password),
        role=role,
    )
    db.add(user)
    db.flush()
    _record_audit(db, user.id, "user_registered")
    db.commit()
    db.refresh(user)
    return UserPublic(id=str(user.id), email=user.email, role=user.role)


@router.post("/login", response_model=UserPublic)
def login_user(
    payload: AuthCredentials,
    db: Session = Depends(get_db),
) -> UserPublic:
    email_norm = payload.email.strip().lower()
    user = db.execute(select(User).where(User.email == email_norm)).scalar_one_or_none()
    if user is None or not verify_password(payload.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )
    _record_audit(db, user.id, "user_login")
    db.commit()
    return UserPublic(id=str(user.id), email=user.email, role=user.role)


@router.post("/forgot-password")
def forgot_password(
    payload: ForgotPasswordRequest,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
):
    """Issue a single-use SHA-256-hashed reset token without leaking whether email exists."""
    email_norm = payload.email.strip().lower()
    user = db.execute(select(User).where(User.email == email_norm)).scalar_one_or_none()

    dev_reset_url: str | None = None
    if user is not None:
        raw_token = secrets.token_urlsafe(32)
        expires = datetime.now(timezone.utc) + timedelta(minutes=RESET_TOKEN_TTL_MINUTES)
        db.add(
            PasswordResetToken(
                user_id=user.id,
                token_hash=_hash_token(raw_token),
                expires_at=expires,
            )
        )
        _record_audit(db, user.id, "password_reset_requested")
        db.commit()

        reset_url = f"{settings.app_public_url.rstrip('/')}/reset-password?token={raw_token}"
        sent = send_password_reset_email(
            recipient_email=user.email,
            reset_url=reset_url,
            smtp_host=settings.smtp_host,
            smtp_port=settings.smtp_port,
            smtp_user=settings.smtp_user,
            smtp_password=settings.smtp_password,
            smtp_from=settings.smtp_from,
        )
        if not sent and settings.environment == "development":
            dev_reset_url = reset_url

    resp: dict[str, str | bool] = {
        "ok": True,
        "message": "If an account exists for that email, a password reset link has been generated.",
    }
    if dev_reset_url is not None:
        resp["dev_reset_url"] = dev_reset_url
    return resp


@router.post("/reset-password")
def reset_password(
    payload: ResetPasswordRequest,
    db: Session = Depends(get_db),
):
    """Validate token hash, expiry, and single-use status, then update Argon2 password hash."""
    now = datetime.now(timezone.utc)
    token_hash = _hash_token(payload.token)
    record = db.execute(
        select(PasswordResetToken).where(PasswordResetToken.token_hash == token_hash)
    ).scalar_one_or_none()

    if record is None or record.used_at is not None or record.expires_at < now:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid or expired password reset token.",
        )

    user = db.execute(select(User).where(User.id == record.user_id)).scalar_one_or_none()
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Account no longer exists.",
        )

    user.password_hash = hash_password(payload.new_password)
    # Invalidate every unused reset token for this user, not just the redeemed one.
    db.execute(
        update(PasswordResetToken)
        .where(
            PasswordResetToken.user_id == user.id,
            PasswordResetToken.used_at.is_(None),
        )
        .values(used_at=now)
    )
    _record_audit(db, user.id, "password_reset_completed")
    db.commit()
    return {"ok": True, "message": "Password updated. Please log in with your new password."}


@router.delete("/account")
def delete_account(
    payload: DeleteAccountRequest,
    user_id: uuid.UUID = Depends(get_verified_user_id),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
):
    """Re-verify password, record anonymized deletion event, and cascade-delete all user data."""
    user = db.execute(select(User).where(User.id == user_id)).scalar_one_or_none()
    if user is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Account not found.")
    if not verify_password(payload.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect password. Account was not deleted.",
        )

    _record_audit(db, None, "account_deleted")
    db.delete(user)
    db.commit()
    # Remove any private ECG uploads stored on disk for this user.
    shutil.rmtree(settings.upload_dir / "ecg" / str(user_id), ignore_errors=True)
    return {"deleted": True, "message": "Your account and private records have been deleted."}


class EmailRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    email: EmailStr


class OtpVerifyRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    email: EmailStr
    code: str = Field(..., min_length=6, max_length=6, pattern=r"^\d{6}$")


class MagicLinkVerifyRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    token: str = Field(..., min_length=20, max_length=256)


class OAuthExchangeRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    email: EmailStr
    provider: Literal["google", "github"]


def _hash_challenge(email_norm: str, secret_value: str) -> str:
    return hashlib.sha256(f"{email_norm}:{secret_value}".encode("utf-8")).hexdigest()


def _find_or_create_user(
    db: Session,
    email_norm: str,
    settings: Settings,
    audit_action: str,
) -> User:
    user = db.execute(select(User).where(User.email == email_norm)).scalar_one_or_none()
    if user is None:
        role = "admin" if email_norm in settings.admin_email_set else "user"
        user = User(
            email=email_norm,
            # Random unguessable hash so passwordless/OAuth accounts cannot be entered with blank password.
            password_hash=hash_password(secrets.token_urlsafe(32)),
            role=role,
        )
        db.add(user)
        db.flush()
        _record_audit(db, user.id, "user_registered_passwordless")
    _record_audit(db, user.id, audit_action)
    db.commit()
    db.refresh(user)
    return user


@router.post("/otp/request")
def request_email_otp(
    payload: EmailRequest,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
):
    """Issue a 6-digit single-use sign-in/sign-up code (10 min TTL, hashed in PostgreSQL)."""
    email_norm = payload.email.strip().lower()
    now = datetime.now(timezone.utc)
    # Invalidate prior unconsumed OTPs for this email.
    db.execute(
        update(AuthChallenge)
        .where(
            AuthChallenge.email == email_norm,
            AuthChallenge.purpose == "email_otp",
            AuthChallenge.used_at.is_(None),
        )
        .values(used_at=now)
    )
    code = f"{secrets.randbelow(1_000_000):06d}"
    db.add(
        AuthChallenge(
            email=email_norm,
            purpose="email_otp",
            token_hash=_hash_challenge(email_norm, code),
            expires_at=now + timedelta(minutes=OTP_TTL_MINUTES),
        )
    )
    _record_audit(db, None, "email_otp_requested")
    db.commit()

    sent = send_otp_email(
        recipient_email=email_norm,
        code=code,
        ttl_minutes=OTP_TTL_MINUTES,
        smtp_host=settings.smtp_host,
        smtp_port=settings.smtp_port,
        smtp_user=settings.smtp_user,
        smtp_password=settings.smtp_password,
        smtp_from=settings.smtp_from,
    )
    resp: dict[str, str | bool] = {
        "ok": True,
        "email": email_norm,
        "message": (
            "A 6-digit sign-in code has been sent to your email."
            if sent
            else "SMTP is not configured; a development-only sign-in code was generated below."
        ),
    }
    if not sent and settings.environment == "development":
        resp["dev_code"] = code
    return resp


@router.post("/otp/verify", response_model=UserPublic)
def verify_email_otp(
    payload: OtpVerifyRequest,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> UserPublic:
    """Verify a 6-digit OTP code (constant-time hash compare + 5-attempt lockout)."""
    email_norm = payload.email.strip().lower()
    now = datetime.now(timezone.utc)
    challenge = db.execute(
        select(AuthChallenge)
        .where(
            AuthChallenge.email == email_norm,
            AuthChallenge.purpose == "email_otp",
            AuthChallenge.used_at.is_(None),
        )
        .order_by(desc(AuthChallenge.created_at))
        .limit(1)
    ).scalar_one_or_none()

    if challenge is None or challenge.expires_at < now:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Code expired or not found. Request a new 6-digit code.",
        )
    if challenge.attempts >= OTP_MAX_ATTEMPTS:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many incorrect attempts. Please request a new code.",
        )

    expected = _hash_challenge(email_norm, payload.code)
    if not hmac.compare_digest(challenge.token_hash, expected):
        challenge.attempts += 1
        if challenge.attempts >= OTP_MAX_ATTEMPTS:
            challenge.used_at = now
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect 6-digit code.",
        )

    challenge.used_at = now
    user = _find_or_create_user(db, email_norm, settings, "user_login_otp")
    return UserPublic(id=str(user.id), email=user.email, role=user.role)


@router.post("/magic-link/request")
def request_magic_link(
    payload: EmailRequest,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
):
    """Issue a single-use passwordless magic sign-in link (15 min TTL)."""
    email_norm = payload.email.strip().lower()
    now = datetime.now(timezone.utc)
    db.execute(
        update(AuthChallenge)
        .where(
            AuthChallenge.email == email_norm,
            AuthChallenge.purpose == "magic_link",
            AuthChallenge.used_at.is_(None),
        )
        .values(used_at=now)
    )
    raw_token = secrets.token_urlsafe(32)
    db.add(
        AuthChallenge(
            email=email_norm,
            purpose="magic_link",
            token_hash=_hash_token(raw_token),
            expires_at=now + timedelta(minutes=MAGIC_LINK_TTL_MINUTES),
        )
    )
    _record_audit(db, None, "magic_link_requested")
    db.commit()

    magic_url = f"{settings.app_public_url.rstrip('/')}/auth/magic?token={raw_token}"
    sent = send_magic_link_email(
        recipient_email=email_norm,
        magic_url=magic_url,
        ttl_minutes=MAGIC_LINK_TTL_MINUTES,
        smtp_host=settings.smtp_host,
        smtp_port=settings.smtp_port,
        smtp_user=settings.smtp_user,
        smtp_password=settings.smtp_password,
        smtp_from=settings.smtp_from,
    )
    resp: dict[str, str | bool] = {
        "ok": True,
        "message": (
            "A magic sign-in link has been sent to your email."
            if sent
            else "SMTP is not configured; a development-only sign-in link was generated below."
        ),
    }
    if not sent and settings.environment == "development":
        resp["dev_magic_url"] = magic_url
    return resp


@router.post("/magic-link/verify", response_model=UserPublic)
def verify_magic_link(
    payload: MagicLinkVerifyRequest,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> UserPublic:
    """Redeem a single-use magic sign-in link and sign in (or auto-create) the user."""
    now = datetime.now(timezone.utc)
    token_hash = _hash_token(payload.token)
    challenge = db.execute(
        select(AuthChallenge).where(
            AuthChallenge.purpose == "magic_link",
            AuthChallenge.token_hash == token_hash,
        )
    ).scalar_one_or_none()

    if challenge is None or challenge.used_at is not None or challenge.expires_at < now:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Magic link is invalid or expired. Request a new link.",
        )

    db.execute(
        update(AuthChallenge)
        .where(
            AuthChallenge.email == challenge.email,
            AuthChallenge.purpose == "magic_link",
            AuthChallenge.used_at.is_(None),
        )
        .values(used_at=now)
    )
    user = _find_or_create_user(db, challenge.email, settings, "user_login_magic_link")
    return UserPublic(id=str(user.id), email=user.email, role=user.role)


@router.post("/oauth-exchange")
def oauth_exchange(
    payload: OAuthExchangeRequest,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
):
    """Server-to-server account lookup/creation after Next.js verifies OAuth 2.0 callback."""
    email_norm = payload.email.strip().lower()
    user = _find_or_create_user(db, email_norm, settings, f"user_login_oauth_{payload.provider}")
    return {
        "id": str(user.id),
        "email": user.email,
        "role": user.role,
        "pin_enabled": bool(user.pin_enabled and user.pin_hash),
    }
