"""Account Verification PIN endpoints (Argon2id-hashed 6-digit 2-step check)."""
from __future__ import annotations

import uuid
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import (
    get_verified_user_id,
    hash_password,
    verify_internal_secret,
    verify_password,
)
from app.database.models import AuditLog, User
from app.database.session import get_db

router = APIRouter(
    prefix="/auth/pin",
    tags=["security-pin"],
    dependencies=[Depends(verify_internal_secret)],
)

PIN_MAX_ATTEMPTS = 5
PIN_LOCKOUT_MINUTES = 15
WEAK_PINS = frozenset(
    {
        "000000",
        "111111",
        "222222",
        "333333",
        "444444",
        "555555",
        "666666",
        "777777",
        "888888",
        "999999",
        "123456",
        "654321",
        "123123",
    }
)


class PinSetRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    pin: str = Field(..., min_length=6, max_length=6, pattern=r"^\d{6}$")
    current_pin: str | None = Field(default=None, min_length=6, max_length=6, pattern=r"^\d{6}$")


class PinVerifyRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    pin: str = Field(..., min_length=6, max_length=6, pattern=r"^\d{6}$")


class PinDisableRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    current_pin: str = Field(..., min_length=6, max_length=6, pattern=r"^\d{6}$")


def _get_user(db: Session, user_id: uuid.UUID) -> User:
    user = db.execute(select(User).where(User.id == user_id)).scalar_one_or_none()
    if user is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Account not found.")
    return user


def _check_not_locked(user: User, now: datetime) -> None:
    if user.pin_locked_until and user.pin_locked_until > now:
        remaining = max(1, int((user.pin_locked_until - now).total_seconds() // 60) + 1)
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"PIN verification locked due to repeated failures. Try again in {remaining} min.",
        )


@router.get("/status")
def pin_status(
    user_id: uuid.UUID = Depends(get_verified_user_id),
    db: Session = Depends(get_db),
):
    """Return whether a verification PIN is enabled (never exposes the PIN or hash)."""
    user = _get_user(db, user_id)
    now = datetime.now(timezone.utc)
    locked = bool(user.pin_locked_until and user.pin_locked_until > now)
    return {"pin_enabled": bool(user.pin_enabled and user.pin_hash), "locked": locked}


@router.post("/set")
def set_pin(
    payload: PinSetRequest,
    user_id: uuid.UUID = Depends(get_verified_user_id),
    db: Session = Depends(get_db),
):
    """Create or change the user's Argon2id-hashed 6-digit Verification PIN."""
    if payload.pin in WEAK_PINS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Please choose a less predictable 6-digit PIN (avoid 123456 or repeated digits).",
        )

    user = _get_user(db, user_id)
    now = datetime.now(timezone.utc)

    # Require current PIN when rotating an already-enabled PIN.
    if user.pin_enabled and user.pin_hash:
        _check_not_locked(user, now)
        if not payload.current_pin or not verify_password(payload.current_pin, user.pin_hash):
            user.pin_attempts = int(user.pin_attempts or 0) + 1
            if user.pin_attempts >= PIN_MAX_ATTEMPTS:
                user.pin_locked_until = now + timedelta(minutes=PIN_LOCKOUT_MINUTES)
                user.pin_attempts = 0
            db.commit()
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Current Verification PIN is required and incorrect.",
            )

    user.pin_hash = hash_password(payload.pin)
    user.pin_enabled = True
    user.pin_attempts = 0
    user.pin_locked_until = None
    db.add(AuditLog(user_id=user.id, action="security_pin_configured"))
    db.commit()
    return {"ok": True, "pin_enabled": True, "message": "6-digit Verification PIN saved."}


@router.post("/verify")
def verify_pin(
    payload: PinVerifyRequest,
    user_id: uuid.UUID = Depends(get_verified_user_id),
    db: Session = Depends(get_db),
):
    """Verify the user's 6-digit PIN (constant-time Argon2id + 5-attempt lockout)."""
    user = _get_user(db, user_id)
    if not user.pin_enabled or not user.pin_hash:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Verification PIN is not enabled for this account.",
        )

    now = datetime.now(timezone.utc)
    _check_not_locked(user, now)

    if not verify_password(payload.pin, user.pin_hash):
        user.pin_attempts = int(user.pin_attempts or 0) + 1
        remaining = PIN_MAX_ATTEMPTS - user.pin_attempts
        if remaining <= 0:
            user.pin_locked_until = now + timedelta(minutes=PIN_LOCKOUT_MINUTES)
            user.pin_attempts = 0
            db.add(AuditLog(user_id=user.id, action="security_pin_locked"))
            db.commit()
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail=f"Too many incorrect attempts. PIN locked for {PIN_LOCKOUT_MINUTES} minutes.",
            )
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=f"Incorrect PIN. {remaining} attempt(s) remaining.",
        )

    user.pin_attempts = 0
    user.pin_locked_until = None
    db.add(AuditLog(user_id=user.id, action="security_pin_verified"))
    db.commit()
    return {
        "ok": True,
        "id": str(user.id),
        "email": user.email,
        "role": user.role,
    }


@router.delete("")
def disable_pin(
    payload: PinDisableRequest,
    user_id: uuid.UUID = Depends(get_verified_user_id),
    db: Session = Depends(get_db),
):
    """Disable Verification PIN after confirming the current PIN."""
    user = _get_user(db, user_id)
    if not user.pin_enabled or not user.pin_hash:
        return {"ok": True, "pin_enabled": False}

    now = datetime.now(timezone.utc)
    _check_not_locked(user, now)

    if not verify_password(payload.current_pin, user.pin_hash):
        user.pin_attempts = int(user.pin_attempts or 0) + 1
        if user.pin_attempts >= PIN_MAX_ATTEMPTS:
            user.pin_locked_until = now + timedelta(minutes=PIN_LOCKOUT_MINUTES)
            user.pin_attempts = 0
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect current PIN.",
        )

    user.pin_hash = None
    user.pin_enabled = False
    user.pin_attempts = 0
    user.pin_locked_until = None
    db.add(AuditLog(user_id=user.id, action="security_pin_disabled"))
    db.commit()
    return {"ok": True, "pin_enabled": False, "message": "Verification PIN disabled."}
