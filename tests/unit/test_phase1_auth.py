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

TEST_SECRET = "test_phase1_auth_secret_value_12345"


def _make_client(monkeypatch):
    monkeypatch.setenv("DATABASE_URL", "postgresql+psycopg://user:pass@localhost:5432/testdb")
    monkeypatch.setenv("INTERNAL_API_SECRET", TEST_SECRET)
    monkeypatch.setenv("TABULAR_MODEL_PATH", str(ROOT_DIR / "ml" / "models" / "tabular.joblib"))
    monkeypatch.setenv("ENVIRONMENT", "development")
    monkeypatch.setenv("SMTP_HOST", "")

    from app.core import config as config_module

    config_module.get_settings.cache_clear()
    import app.main as main_module

    return importlib.reload(main_module)


def test_reset_token_rejects_expired_and_reused_tokens(monkeypatch) -> None:
    from app.database.session import get_db

    main_module = _make_client(monkeypatch)
    fake_db = MagicMock()

    expired_token = SimpleNamespace(
        user_id=uuid.uuid4(),
        token_hash=hashlib.sha256(b"x" * 24).hexdigest(),
        expires_at=datetime.now(timezone.utc) - timedelta(minutes=5),
        used_at=None,
    )
    fake_db.execute.return_value.scalar_one_or_none.return_value = expired_token
    main_module.app.dependency_overrides[get_db] = lambda: (yield fake_db)

    try:
        with TestClient(main_module.app) as client:
            r_exp = client.post(
                "/auth/reset-password",
                json={"token": "x" * 24, "new_password": "NewStrongPassword1!"},
                headers={"X-Internal-Secret": TEST_SECRET},
            )
            assert r_exp.status_code == 400

            used_token = SimpleNamespace(
                user_id=uuid.uuid4(),
                token_hash=hashlib.sha256(b"y" * 24).hexdigest(),
                expires_at=datetime.now(timezone.utc) + timedelta(minutes=10),
                used_at=datetime.now(timezone.utc),
            )
            fake_db.execute.return_value.scalar_one_or_none.return_value = used_token
            r_used = client.post(
                "/auth/reset-password",
                json={"token": "y" * 24, "new_password": "NewStrongPassword1!"},
                headers={"X-Internal-Secret": TEST_SECRET},
            )
            assert r_used.status_code == 400
    finally:
        main_module.app.dependency_overrides.clear()


def test_delete_account_requires_valid_password(monkeypatch) -> None:
    from app.core.security import hash_password
    from app.database.session import get_db

    main_module = _make_client(monkeypatch)
    uid = uuid.uuid4()
    user = SimpleNamespace(id=uid, email="t@example.com", password_hash=hash_password("CorrectPass1!"))
    fake_db = MagicMock()
    fake_db.execute.return_value.scalar_one_or_none.return_value = user
    main_module.app.dependency_overrides[get_db] = lambda: (yield fake_db)

    try:
        with TestClient(main_module.app) as client:
            r_wrong = client.request(
                "DELETE",
                "/auth/account",
                json={"password": "WrongPassword1!"},
                headers={"X-Internal-Secret": TEST_SECRET, "X-User-Id": str(uid)},
            )
            assert r_wrong.status_code == 401
            fake_db.delete.assert_not_called()

            r_ok = client.request(
                "DELETE",
                "/auth/account",
                json={"password": "CorrectPass1!"},
                headers={"X-Internal-Secret": TEST_SECRET, "X-User-Id": str(uid)},
            )
            assert r_ok.status_code == 200
            fake_db.delete.assert_called_once_with(user)
    finally:
        main_module.app.dependency_overrides.clear()
