from __future__ import annotations

import hashlib
import importlib
import sys
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import MagicMock

from fastapi.testclient import TestClient

ROOT_DIR = Path(__file__).resolve().parents[2]
API_DIR = ROOT_DIR / "api"
if str(API_DIR) not in sys.path:
    sys.path.insert(0, str(API_DIR))

TEST_SECRET = "test_auth_options_secret_value_12345"


def _make_app(monkeypatch, env: str = "development"):
    monkeypatch.setenv("DATABASE_URL", "postgresql+psycopg://user:pass@localhost:5432/testdb")
    monkeypatch.setenv("INTERNAL_API_SECRET", TEST_SECRET)
    monkeypatch.setenv("TABULAR_MODEL_PATH", str(ROOT_DIR / "ml" / "models" / "tabular.joblib"))
    monkeypatch.setenv("ENVIRONMENT", env)
    monkeypatch.setenv("SMTP_HOST", "")

    from app.core import config as config_module

    config_module.get_settings.cache_clear()
    import app.main as main_module

    return importlib.reload(main_module)


def _hash_challenge(email: str, code: str) -> str:
    return hashlib.sha256(f"{email}:{code}".encode("utf-8")).hexdigest()


def test_otp_request_returns_dev_code_only_in_development(monkeypatch) -> None:
    from app.database.session import get_db

    fake_db = MagicMock()
    main_dev = _make_app(monkeypatch, env="development")
    main_dev.app.dependency_overrides[get_db] = lambda: (yield fake_db)
    try:
        with TestClient(main_dev.app) as client:
            r = client.post(
                "/auth/otp/request",
                json={"email": "newuser@example.com"},
                headers={"X-Internal-Secret": TEST_SECRET},
            )
            assert r.status_code == 200
            body = r.json()
            assert body["ok"] is True
            assert len(body["dev_code"]) == 6
            assert body["dev_code"].isdigit()
    finally:
        main_dev.app.dependency_overrides.clear()

    main_prod = _make_app(monkeypatch, env="production")
    main_prod.app.dependency_overrides[get_db] = lambda: (yield fake_db)
    try:
        with TestClient(main_prod.app) as client:
            r = client.post(
                "/auth/otp/request",
                json={"email": "newuser@example.com"},
                headers={"X-Internal-Secret": TEST_SECRET},
            )
            assert r.status_code == 200
            assert "dev_code" not in r.json()
    finally:
        main_prod.app.dependency_overrides.clear()


def test_otp_verify_rejects_wrong_code_and_locks_after_5_attempts(monkeypatch) -> None:
    from app.database.session import get_db

    main_module = _make_app(monkeypatch)
    fake_db = MagicMock()
    challenge = SimpleNamespace(
        email="otp@example.com",
        purpose="email_otp",
        token_hash=_hash_challenge("otp@example.com", "123456"),
        attempts=4,
        expires_at=datetime.now(timezone.utc) + timedelta(minutes=5),
        used_at=None,
    )
    fake_db.execute.return_value.scalar_one_or_none.return_value = challenge
    main_module.app.dependency_overrides[get_db] = lambda: (yield fake_db)

    try:
        with TestClient(main_module.app) as client:
            r = client.post(
                "/auth/otp/verify",
                json={"email": "otp@example.com", "code": "000000"},
                headers={"X-Internal-Secret": TEST_SECRET},
            )
            assert r.status_code == 401
            assert challenge.attempts == 5
            assert challenge.used_at is not None

            # Subsequent attempt blocked with 429 even if code matches
            challenge.used_at = None
            r_locked = client.post(
                "/auth/otp/verify",
                json={"email": "otp@example.com", "code": "123456"},
                headers={"X-Internal-Secret": TEST_SECRET},
            )
            assert r_locked.status_code == 429
    finally:
        main_module.app.dependency_overrides.clear()


def test_magic_link_rejects_expired_or_used_token(monkeypatch) -> None:
    from app.database.session import get_db

    main_module = _make_app(monkeypatch)
    fake_db = MagicMock()
    expired = SimpleNamespace(
        email="m@example.com",
        purpose="magic_link",
        token_hash=hashlib.sha256(b"t" * 24).hexdigest(),
        expires_at=datetime.now(timezone.utc) - timedelta(minutes=1),
        used_at=None,
    )
    fake_db.execute.return_value.scalar_one_or_none.return_value = expired
    main_module.app.dependency_overrides[get_db] = lambda: (yield fake_db)

    try:
        with TestClient(main_module.app) as client:
            r = client.post(
                "/auth/magic-link/verify",
                json={"token": "t" * 24},
                headers={"X-Internal-Secret": TEST_SECRET},
            )
            assert r.status_code == 400
    finally:
        main_module.app.dependency_overrides.clear()


def test_oauth_exchange_requires_internal_secret(monkeypatch) -> None:
    main_module = _make_app(monkeypatch)
    with TestClient(main_module.app) as client:
        r = client.post(
            "/auth/oauth-exchange",
            json={"email": "oauth@example.com", "provider": "google"},
        )
        assert r.status_code == 401


def test_oauth_exchange_creates_or_returns_user(monkeypatch) -> None:
    from app.database.session import get_db

    main_module = _make_app(monkeypatch)
    uid = uuid.uuid4()
    existing = SimpleNamespace(
        id=uid,
        email="oauth@example.com",
        role="user",
        pin_enabled=False,
        pin_hash=None,
    )
    fake_db = MagicMock()
    fake_db.execute.return_value.scalar_one_or_none.return_value = existing
    main_module.app.dependency_overrides[get_db] = lambda: (yield fake_db)

    try:
        with TestClient(main_module.app) as client:
            r = client.post(
                "/auth/oauth-exchange",
                json={"email": "OAuth@Example.com", "provider": "github"},
                headers={"X-Internal-Secret": TEST_SECRET},
            )
            assert r.status_code == 200
            assert r.json() == {
                "id": str(uid),
                "email": "oauth@example.com",
                "role": "user",
                "pin_enabled": False,
            }
    finally:
        main_module.app.dependency_overrides.clear()
