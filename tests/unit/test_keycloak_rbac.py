from __future__ import annotations

import importlib
import json
import sys
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import MagicMock

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import rsa
from fastapi.testclient import TestClient
from jwt.algorithms import RSAAlgorithm

ROOT_DIR = Path(__file__).resolve().parents[2]
API_DIR = ROOT_DIR / "api"
if str(API_DIR) not in sys.path:
    sys.path.insert(0, str(API_DIR))

TEST_SECRET = "test_keycloak_rbac_secret_value_12345"
ISSUER = "https://auth.example.com/realms/cardioassist"
AUDIENCE = "cardioassist-api"
KID = "test-rs256-key-1"


@pytest.fixture(scope="module")
def rsa_keys():
    priv = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    pub_jwk = json.loads(RSAAlgorithm.to_jwk(priv.public_key()))
    pub_jwk["kid"] = KID
    pub_jwk["use"] = "sig"
    pub_jwk["alg"] = "RS256"
    other_priv = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    return {"priv": priv, "other_priv": other_priv, "jwks": {"keys": [pub_jwk]}}


def _sign(
    priv,
    sub: str,
    email: str,
    roles: list[str],
    issuer: str = ISSUER,
    audience: str = AUDIENCE,
    exp_delta: timedelta = timedelta(minutes=5),
) -> str:
    now = datetime.now(timezone.utc)
    payload = {
        "sub": sub,
        "email": email,
        "email_verified": True,
        "name": email.split("@")[0].title(),
        "iss": issuer,
        "aud": audience,
        "iat": int(now.timestamp()),
        "exp": int((now + exp_delta).timestamp()),
        "realm_access": {"roles": roles},
    }
    return jwt.encode(payload, priv, algorithm="RS256", headers={"kid": KID})


def _make_app(monkeypatch, jwks: dict, auth_mode: str = "keycloak"):
    monkeypatch.setenv("DATABASE_URL", "postgresql+psycopg://user:pass@localhost:5432/testdb")
    monkeypatch.setenv("INTERNAL_API_SECRET", TEST_SECRET)
    monkeypatch.setenv("TABULAR_MODEL_PATH", str(ROOT_DIR / "ml" / "models" / "tabular.joblib"))
    monkeypatch.setenv("AUTH_MODE", auth_mode)
    monkeypatch.setenv("KEYCLOAK_ISSUER", ISSUER)
    monkeypatch.setenv("KEYCLOAK_AUDIENCE", AUDIENCE)
    monkeypatch.setenv("ENVIRONMENT", "test")

    from app.core import config as config_module

    config_module.get_settings.cache_clear()
    import app.main as main_module

    main_module = importlib.reload(main_module)
    main_module.app.state.jwks_override = jwks
    return main_module


def _fake_db_with_user(user_obj):
    db = MagicMock()
    db.execute.return_value.scalar_one_or_none.return_value = user_obj
    db.execute.return_value.scalar.return_value = 3
    db.execute.return_value.all.return_value = []
    return db


def test_valid_keycloak_jwt_syncs_profile_without_password(monkeypatch, rsa_keys) -> None:
    from app.database.session import get_db

    main_module = _make_app(monkeypatch, rsa_keys["jwks"])
    added: list[object] = []
    db = MagicMock()
    db.execute.return_value.scalar_one_or_none.return_value = None
    db.add.side_effect = lambda obj: added.append(obj)
    db.refresh.side_effect = lambda obj: setattr(obj, "id", uuid.uuid4())
    main_module.app.dependency_overrides[get_db] = lambda: (yield db)

    token = _sign(rsa_keys["priv"], "kc-sub-001", "patient@example.com", ["USER"])
    try:
        with TestClient(main_module.app) as client:
            r = client.get("/auth/me-profile", headers={"Authorization": f"Bearer {token}"})
            assert r.status_code == 200
            body = r.json()
            assert body["keycloak_sub"] == "kc-sub-001"
            assert body["role"] == "user"
            assert body["auth_source"] == "keycloak"
            # Verify no password hash is stored for Keycloak users.
            from app.database.models import User

            created_users = [o for o in added if isinstance(o, User)]
            assert len(created_users) == 1
            assert created_users[0].password_hash is None
    finally:
        main_module.app.dependency_overrides.clear()


@pytest.mark.parametrize(
    "case",
    ["expired", "wrong_sig", "wrong_aud", "wrong_iss", "missing"],
)
def test_invalid_or_missing_jwt_returns_401(monkeypatch, rsa_keys, case: str) -> None:
    main_module = _make_app(monkeypatch, rsa_keys["jwks"], auth_mode="keycloak")
    headers: dict[str, str] = {}
    if case == "expired":
        tok = _sign(rsa_keys["priv"], "sub", "u@example.com", ["USER"], exp_delta=timedelta(seconds=-30))
        headers = {"Authorization": f"Bearer {tok}"}
    elif case == "wrong_sig":
        tok = _sign(rsa_keys["other_priv"], "sub", "u@example.com", ["ADMIN"])
        headers = {"Authorization": f"Bearer {tok}"}
    elif case == "wrong_aud":
        tok = _sign(rsa_keys["priv"], "sub", "u@example.com", ["USER"], audience="other-api")
        headers = {"Authorization": f"Bearer {tok}"}
    elif case == "wrong_iss":
        tok = _sign(rsa_keys["priv"], "sub", "u@example.com", ["USER"], issuer="https://evil.example.com")
        headers = {"Authorization": f"Bearer {tok}"}

    with TestClient(main_module.app) as client:
        r = client.get("/auth/me-profile", headers=headers)
        assert r.status_code == 401


def test_user_blocked_from_manager_and_admin_and_cannot_self_elevate(monkeypatch, rsa_keys) -> None:
    from app.database.session import get_db

    main_module = _make_app(monkeypatch, rsa_keys["jwks"])
    uid = uuid.uuid4()
    user_row = SimpleNamespace(
        id=uid, email="u@example.com", keycloak_sub="kc-u", full_name="User", email_verified=True, role="user"
    )
    main_module.app.dependency_overrides[get_db] = lambda: (yield _fake_db_with_user(user_row))
    token = _sign(rsa_keys["priv"], "kc-u", "u@example.com", ["USER"])

    try:
        with TestClient(main_module.app) as client:
            assert client.get("/manager/overview", headers={"Authorization": f"Bearer {token}"}).status_code == 403
            assert client.get("/admin/overview", headers={"Authorization": f"Bearer {token}"}).status_code == 403
            # Attempting to sneak role="admin" into profile update is rejected (422 extra="forbid").
            r_elevate = client.patch(
                "/auth/profile",
                json={"full_name": "Sneaky", "role": "admin"},
                headers={"Authorization": f"Bearer {token}"},
            )
            assert r_elevate.status_code == 422
    finally:
        main_module.app.dependency_overrides.clear()


def test_manager_can_view_dashboard_but_cannot_assign_admin(monkeypatch, rsa_keys) -> None:
    from app.database.session import get_db

    main_module = _make_app(monkeypatch, rsa_keys["jwks"])
    uid = uuid.uuid4()
    mgr_row = SimpleNamespace(
        id=uid, email="m@example.com", keycloak_sub="kc-m", full_name="Manager", email_verified=True, role="manager"
    )
    main_module.app.dependency_overrides[get_db] = lambda: (yield _fake_db_with_user(mgr_row))
    token = _sign(rsa_keys["priv"], "kc-m", "m@example.com", ["MANAGER"])

    try:
        with TestClient(main_module.app) as client:
            r_mgr = client.get("/manager/overview", headers={"Authorization": f"Bearer {token}"})
            assert r_mgr.status_code == 200
            assert r_mgr.json()["viewer_role"] == "manager"
            assert r_mgr.json()["can_assign_admin"] is False

            # Manager strictly blocked from assigning ADMIN role or hitting admin endpoints.
            r_role = client.patch(
                f"/admin/users/{uuid.uuid4()}/role",
                json={"role": "admin"},
                headers={"Authorization": f"Bearer {token}"},
            )
            assert r_role.status_code == 403
    finally:
        main_module.app.dependency_overrides.clear()


def test_admin_can_access_admin_and_assign_manager_role(monkeypatch, rsa_keys) -> None:
    from app.database.session import get_db

    main_module = _make_app(monkeypatch, rsa_keys["jwks"])
    admin_id = uuid.uuid4()
    target_id = uuid.uuid4()
    admin_row = SimpleNamespace(
        id=admin_id, email="a@example.com", keycloak_sub="kc-a", full_name="Admin", email_verified=True, role="admin"
    )
    target_row = SimpleNamespace(id=target_id, email="t@example.com", role="user")

    db = MagicMock()
    db.execute.return_value.scalar_one_or_none.side_effect = [admin_row, target_row]
    main_module.app.dependency_overrides[get_db] = lambda: (yield db)
    token = _sign(rsa_keys["priv"], "kc-a", "a@example.com", ["ADMIN"])

    try:
        with TestClient(main_module.app) as client:
            r = client.patch(
                f"/admin/users/{target_id}/role",
                json={"role": "manager"},
                headers={"Authorization": f"Bearer {token}"},
            )
            assert r.status_code == 200
            assert r.json()["role"] == "manager"
    finally:
        main_module.app.dependency_overrides.clear()


def test_resource_ownership_prevents_cross_user_report_access(monkeypatch, rsa_keys) -> None:
    from app.database.session import get_db

    main_module = _make_app(monkeypatch, rsa_keys["jwks"], auth_mode="hybrid")
    db = MagicMock()
    # Owner-scoped query returns None when User A requests User B's assessment ID.
    db.execute.return_value.scalar_one_or_none.return_value = None
    main_module.app.dependency_overrides[get_db] = lambda: (yield db)

    try:
        with TestClient(main_module.app) as client:
            r = client.get(
                f"/report/{uuid.uuid4()}",
                headers={"X-Internal-Secret": TEST_SECRET, "X-User-Id": str(uuid.uuid4())},
            )
            assert r.status_code == 404
    finally:
        main_module.app.dependency_overrides.clear()
