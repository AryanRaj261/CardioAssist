"""Keycloak OIDC JWT verification (RS256 JWKS) and RBAC permission enforcement.

Validates signature (JWKS), issuer, audience, and expiration using PyJWT + cryptography.
Never trusts frontend-supplied roles; extracts roles strictly from verified token claims
or live PostgreSQL user records (when AUTH_MODE allows local/hybrid proxy sessions).
"""
from __future__ import annotations

import hmac
import time
import uuid
from dataclasses import dataclass
from typing import Any, Callable

import httpx
import jwt
from fastapi import Depends, Header, HTTPException, Request, status
from jwt.algorithms import RSAAlgorithm
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.database.models import AuditLog, User
from app.database.session import get_db

ROLE_PRIORITY = ("admin", "manager", "user")

ROLE_PERMISSIONS: dict[str, frozenset[str]] = {
    "user": frozenset(
        {
            "read:own_profile",
            "update:own_profile",
            "create:assessment",
            "read:own_resources",
        }
    ),
    "manager": frozenset(
        {
            "read:own_profile",
            "update:own_profile",
            "create:assessment",
            "read:own_resources",
            "view:management_dashboard",
            "view:aggregate_metrics",
            "manage:permitted_records",
        }
    ),
    "admin": frozenset(
        {
            "read:own_profile",
            "update:own_profile",
            "create:assessment",
            "read:own_resources",
            "view:management_dashboard",
            "view:aggregate_metrics",
            "manage:permitted_records",
            "manage:users",
            "assign:roles",
            "delete:records",
            "manage:guidelines",
        }
    ),
}

_JWKS_CACHE: dict[str, tuple[float, dict[str, Any]]] = {}
_JWKS_TTL_SECONDS = 300.0


@dataclass(frozen=True)
class AuthenticatedPrincipal:
    user_id: uuid.UUID
    email: str
    role: str
    permissions: frozenset[str]
    auth_source: str  # "keycloak" | "local_proxy"
    keycloak_sub: str | None = None
    full_name: str | None = None
    email_verified: bool = False


def clear_jwks_cache() -> None:
    _JWKS_CACHE.clear()


def _fetch_jwks(jwks_url: str, force_refresh: bool = False) -> dict[str, Any]:
    now = time.monotonic()
    cached = _JWKS_CACHE.get(jwks_url)
    if cached and not force_refresh and (now - cached[0]) < _JWKS_TTL_SECONDS:
        return cached[1]
    try:
        with httpx.Client(timeout=5.0) as client:
            resp = client.get(jwks_url)
            resp.raise_for_status()
            data = resp.json()
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Unable to fetch Keycloak signing keys (JWKS).",
        ) from exc
    if not isinstance(data, dict) or "keys" not in data:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Invalid JWKS document returned by Keycloak.",
        )
    _JWKS_CACHE[jwks_url] = (now, data)
    return data


def _select_jwk(jwks: dict[str, Any], kid: str | None) -> dict[str, Any] | None:
    keys = jwks.get("keys") or []
    for k in keys:
        if kid and k.get("kid") == kid:
            return k
    if not kid and len(keys) == 1:
        return keys[0]
    return None


def verify_keycloak_jwt(
    token: str,
    settings: Settings,
    jwks_override: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Verify RS256 signature, issuer, audience, and expiration of a Keycloak access token."""
    try:
        unverified_header = jwt.get_unverified_header(token)
    except jwt.InvalidTokenError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Malformed JWT header.",
        ) from exc

    alg = unverified_header.get("alg")
    if alg != "RS256":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Unsupported JWT signing algorithm (RS256 required).",
        )

    kid = unverified_header.get("kid")
    if jwks_override is not None:
        jwk_data = _select_jwk(jwks_override, kid)
    else:
        jwks = _fetch_jwks(settings.resolved_jwks_url)
        jwk_data = _select_jwk(jwks, kid)
        if jwk_data is None:
            # Handle key rotation once on unknown kid.
            jwks = _fetch_jwks(settings.resolved_jwks_url, force_refresh=True)
            jwk_data = _select_jwk(jwks, kid)

    if jwk_data is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Unknown JWT signing key (kid).",
        )

    try:
        public_key = RSAAlgorithm.from_jwk(jwk_data)
        claims = jwt.decode(
            token,
            key=public_key,
            algorithms=["RS256"],
            issuer=settings.keycloak_issuer,
            audience=settings.keycloak_audience,
            options={"require": ["exp", "iat", "iss", "sub"]},
        )
    except jwt.ExpiredSignatureError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Access token has expired.",
        ) from exc
    except jwt.InvalidAudienceError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid access token audience.",
        ) from exc
    except jwt.InvalidIssuerError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid access token issuer.",
        ) from exc
    except jwt.InvalidTokenError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid access token.",
        ) from exc

    return claims


def extract_role_from_claims(claims: dict[str, Any], audience: str) -> str:
    """Map trusted Keycloak realm/client roles to CardioAssist role (defaults to 'user')."""
    raw_roles: set[str] = set()
    realm_access = claims.get("realm_access")
    if isinstance(realm_access, dict):
        for r in realm_access.get("roles") or []:
            if isinstance(r, str):
                raw_roles.add(r.lower())

    resource_access = claims.get("resource_access")
    if isinstance(resource_access, dict):
        client_access = resource_access.get(audience)
        if isinstance(client_access, dict):
            for r in client_access.get("roles") or []:
                if isinstance(r, str):
                    raw_roles.add(r.lower())

    for candidate in ROLE_PRIORITY:
        if candidate in raw_roles:
            return candidate
    return "user"


def sync_keycloak_user(
    db: Session,
    claims: dict[str, Any],
    audience: str,
) -> User:
    """Upsert Keycloak profile in PostgreSQL using unique `sub` (never stores passwords)."""
    sub = str(claims["sub"])
    email_raw = claims.get("email")
    if not email_raw or not isinstance(email_raw, str):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Access token missing required email claim.",
        )
    email_norm = email_raw.strip().lower()
    full_name = claims.get("name") or claims.get("preferred_username")
    email_verified = bool(claims.get("email_verified", False))
    token_role = extract_role_from_claims(claims, audience)

    user = db.execute(select(User).where(User.keycloak_sub == sub)).scalar_one_or_none()
    if user is None:
        # Link existing local account with same verified email if present.
        user = db.execute(select(User).where(User.email == email_norm)).scalar_one_or_none()

    if user is None:
        user = User(
            email=email_norm,
            password_hash=None,
            keycloak_sub=sub,
            full_name=str(full_name) if full_name else None,
            email_verified=email_verified,
            role=token_role,
        )
        db.add(user)
        db.flush()
        db.add(AuditLog(user_id=user.id, action="keycloak_user_synced_new"))
        db.commit()
        db.refresh(user)
        return user

    changed = False
    if user.keycloak_sub != sub:
        user.keycloak_sub = sub
        changed = True
    if user.email != email_norm:
        user.email = email_norm
        changed = True
    if full_name and not user.full_name:
        user.full_name = str(full_name)
        changed = True
    if user.email_verified != email_verified:
        user.email_verified = email_verified
        changed = True
    # Trusted Keycloak token claim is authoritative for role.
    if user.role != token_role:
        user.role = token_role
        changed = True

    if changed:
        db.commit()
        db.refresh(user)
    return user


def require_auth(
    request: Request,
    authorization: str | None = Header(default=None, alias="Authorization"),
    x_internal_secret: str | None = Header(default=None, alias="X-Internal-Secret"),
    x_user_id: str | None = Header(default=None, alias="X-User-Id"),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> AuthenticatedPrincipal:
    """Verify caller via Keycloak Bearer JWT (RS256 JWKS) or local/hybrid internal proxy."""
    if authorization and authorization.lower().startswith("bearer "):
        token = authorization[7:].strip()
        if not token:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Empty Bearer token.",
            )
        jwks_override = getattr(request.app.state, "jwks_override", None)
        claims = verify_keycloak_jwt(token, settings, jwks_override=jwks_override)
        user = sync_keycloak_user(db, claims, settings.keycloak_audience)
        role = user.role if user.role in ROLE_PERMISSIONS else "user"
        return AuthenticatedPrincipal(
            user_id=user.id,
            email=user.email,
            role=role,
            permissions=ROLE_PERMISSIONS[role],
            auth_source="keycloak",
            keycloak_sub=user.keycloak_sub,
            full_name=user.full_name,
            email_verified=user.email_verified,
        )

    if settings.auth_mode == "keycloak":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing Keycloak Bearer access token.",
        )

    # Local or hybrid mode: trust only verified Next.js internal proxy + DB user lookup.
    if not x_internal_secret or not hmac.compare_digest(
        x_internal_secret.encode("utf-8"),
        settings.internal_api_secret.encode("utf-8"),
    ):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required.",
        )
    if not x_user_id:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing verified user identifier.",
        )
    try:
        uid = uuid.UUID(x_user_id)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid user identifier format.",
        ) from exc

    user = db.execute(select(User).where(User.id == uid)).scalar_one_or_none()
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Account not found.",
        )
    role = user.role if user.role in ROLE_PERMISSIONS else "user"
    return AuthenticatedPrincipal(
        user_id=user.id,
        email=user.email,
        role=role,
        permissions=ROLE_PERMISSIONS[role],
        auth_source="local_proxy",
        keycloak_sub=user.keycloak_sub,
        full_name=user.full_name,
        email_verified=user.email_verified,
    )


def require_role(*allowed_roles: str) -> Callable[..., AuthenticatedPrincipal]:
    """Dependency enforcing that the verified caller holds one of the allowed RBAC roles."""
    allowed = frozenset(r.lower() for r in allowed_roles)

    def _checker(
        principal: AuthenticatedPrincipal = Depends(require_auth),
    ) -> AuthenticatedPrincipal:
        if principal.role.lower() not in allowed:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Insufficient role. Required: {', '.join(sorted(allowed))}.",
            )
        return principal

    return _checker


def require_permission(*required_permissions: str) -> Callable[..., AuthenticatedPrincipal]:
    """Dependency enforcing fine-grained RBAC permissions derived from verified roles."""
    required = frozenset(required_permissions)

    def _checker(
        principal: AuthenticatedPrincipal = Depends(require_auth),
    ) -> AuthenticatedPrincipal:
        missing = required.difference(principal.permissions)
        if missing:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Insufficient permissions for this action.",
            )
        return principal

    return _checker
