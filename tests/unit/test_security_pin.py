from __future__ import annotations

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

TEST_SECRET = "test_security_pin_secret_value_12345"


def _make_app(monkeypatch):
    monkeypatch.setenv("DATABASE_URL", "postgresql+psycopg://user:pass@localhost:5432/testdb")
    monkeypatch.setenv("INTERNAL_API_SECRET", TEST_SECRET)
    monkeypatch.setenv("TABULAR_MODEL_PATH", str(ROOT_DIR / "ml" / "models" / "tabular.joblib"))
    monkeypatch.setenv("ENVIRONMENT", "test")

    from app.core import config as config_module

    config_module.get_settings.cache_clear()
    import app.main as main_module

    return importlib.reload(main_module)


def test_pin_set_rejects_weak_pins_and_hashes_with_argon2(monkeypatch) -> None:
    from app.database.session import get_db

    main_module = _make_app(monkeypatch)
    uid = uuid.uuid4()
    user = SimpleNamespace(
        id=uid,
        email="pin@example.com",
        role="user",
        pin_hash=None,
        pin_enabled=False,
        pin_attempts=0,
        pin_locked_until=None,
    )
    fake_db = MagicMock()
    fake_db.execute.return_value.scalar_one_or_none.return_value = user
    main_module.app.dependency_overrides[get_db] = lambda: (yield fake_db)
    headers = {"X-Internal-Secret": TEST_SECRET, "X-User-Id": str(uid)}

    try:
        with TestClient(main_module.app) as client:
            r_weak = client.post("/auth/pin/set", json={"pin": "123456"}, headers=headers)
            assert r_weak.status_code == 400

            r_ok = client.post("/auth/pin/set", json={"pin": "482917"}, headers=headers)
            assert r_ok.status_code == 200
            assert user.pin_enabled is True
            assert user.pin_hash is not None
            assert "482917" not in user.pin_hash
            assert user.pin_hash.startswith("$argon2")
    finally:
        main_module.app.dependency_overrides.clear()


def test_pin_verify_locks_after_5_wrong_attempts_and_accepts_correct(monkeypatch) -> None:
    from app.core.security import hash_password
    from app.database.session import get_db

    main_module = _make_app(monkeypatch)
    uid = uuid.uuid4()
    user = SimpleNamespace(
        id=uid,
        email="pin@example.com",
        role="user",
        pin_hash=hash_password("482917"),
        pin_enabled=True,
        pin_attempts=0,
        pin_locked_until=None,
    )
    fake_db = MagicMock()
    fake_db.execute.return_value.scalar_one_or_none.return_value = user
    main_module.app.dependency_overrides[get_db] = lambda: (yield fake_db)
    headers = {"X-Internal-Secret": TEST_SECRET, "X-User-Id": str(uid)}

    try:
        with TestClient(main_module.app) as client:
            # Valid PIN succeeds
            r_ok = client.post("/auth/pin/verify", json={"pin": "482917"}, headers=headers)
            assert r_ok.status_code == 200
            assert r_ok.json()["ok"] is True

            # 4 wrong attempts -> 401, 5th -> 429 lockout
            for _ in range(4):
                r_bad = client.post("/auth/pin/verify", json={"pin": "907314"}, headers=headers)
                assert r_bad.status_code == 401
            r_lock = client.post("/auth/pin/verify", json={"pin": "907314"}, headers=headers)
            assert r_lock.status_code == 429
            assert user.pin_locked_until is not None
            assert user.pin_locked_until > datetime.now(timezone.utc)

            # Even correct PIN is rejected while locked
            r_still = client.post("/auth/pin/verify", json={"pin": "482917"}, headers=headers)
            assert r_still.status_code == 429

            # After lockout expires, disable requires current PIN
            user.pin_locked_until = datetime.now(timezone.utc) - timedelta(minutes=1)
            r_bad_dis = client.request("DELETE", "/auth/pin", json={"current_pin": "111222"}, headers=headers)
            assert r_bad_dis.status_code == 401
            r_dis = client.request("DELETE", "/auth/pin", json={"current_pin": "482917"}, headers=headers)
            assert r_dis.status_code == 200
            assert user.pin_enabled is False
            assert user.pin_hash is None
    finally:
        main_module.app.dependency_overrides.clear()
