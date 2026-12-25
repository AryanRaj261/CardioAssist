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

TEST_SECRET = "test_realtime_share_secret_12345"


def _make_app(monkeypatch):
    monkeypatch.setenv("DATABASE_URL", "postgresql+psycopg://user:pass@localhost:5432/testdb")
    monkeypatch.setenv("INTERNAL_API_SECRET", TEST_SECRET)
    monkeypatch.setenv("TABULAR_MODEL_PATH", str(ROOT_DIR / "ml" / "models" / "tabular.joblib"))
    monkeypatch.setenv("AUTH_MODE", "hybrid")
    monkeypatch.setenv("ENVIRONMENT", "test")

    from app.core import config as config_module

    config_module.get_settings.cache_clear()
    import app.main as main_module

    return importlib.reload(main_module)


def test_realtime_stream_blocks_regular_user(monkeypatch) -> None:
    from app.database.session import get_db

    main_module = _make_app(monkeypatch)
    uid = uuid.uuid4()
    user_row = SimpleNamespace(
        id=uid, email="u@example.com", keycloak_sub=None, full_name=None, email_verified=True, role="user"
    )
    fake_db = MagicMock()
    fake_db.execute.return_value.scalar_one_or_none.return_value = user_row
    main_module.app.dependency_overrides[get_db] = lambda: (yield fake_db)

    try:
        with TestClient(main_module.app) as client:
            r = client.get(
                "/realtime/activity-stream",
                headers={"X-Internal-Secret": TEST_SECRET, "X-User-Id": str(uid)},
            )
            assert r.status_code == 403
    finally:
        main_module.app.dependency_overrides.clear()


def test_share_link_lifecycle_and_token_hashing(monkeypatch) -> None:
    from app.database.models import ReportShareLink
    from app.database.session import get_db

    main_module = _make_app(monkeypatch)
    uid = uuid.uuid4()
    aid = uuid.uuid4()
    assessment = SimpleNamespace(id=aid, user_id=uid)
    added: list[object] = []

    fake_db = MagicMock()
    fake_db.execute.return_value.scalar_one_or_none.return_value = assessment
    fake_db.add.side_effect = lambda obj: added.append(obj)
    fake_db.refresh.side_effect = lambda obj: setattr(obj, "id", uuid.uuid4())
    main_module.app.dependency_overrides[get_db] = lambda: (yield fake_db)
    headers = {"X-Internal-Secret": TEST_SECRET, "X-User-Id": str(uid)}

    try:
        with TestClient(main_module.app) as client:
            r = client.post(f"/report/{aid}/share", json={"ttl_minutes": 15}, headers=headers)
            assert r.status_code == 201
            share_url = r.json()["share_url"]
            raw_token = share_url.rsplit("/", 1)[-1]

            created = [o for o in added if isinstance(o, ReportShareLink)]
            assert len(created) == 1
            assert created[0].token_hash == hashlib.sha256(raw_token.encode()).hexdigest()
            assert raw_token not in created[0].token_hash

            # Expired link returns 410 Gone
            expired_link = SimpleNamespace(
                id=uuid.uuid4(),
                assessment_id=aid,
                token_hash=created[0].token_hash,
                expires_at=datetime.now(timezone.utc) - timedelta(minutes=1),
                revoked_at=None,
            )
            fake_db.execute.return_value.scalar_one_or_none.return_value = expired_link
            r_exp = client.get(
                f"/report/shared/{raw_token}",
                headers={"X-Internal-Secret": TEST_SECRET},
            )
            assert r_exp.status_code == 410

            # Revoked link returns 410 Gone
            revoked_link = SimpleNamespace(
                id=uuid.uuid4(),
                assessment_id=aid,
                token_hash=created[0].token_hash,
                expires_at=datetime.now(timezone.utc) + timedelta(minutes=30),
                revoked_at=datetime.now(timezone.utc),
            )
            fake_db.execute.return_value.scalar_one_or_none.return_value = revoked_link
            r_rev = client.get(
                f"/report/shared/{raw_token}",
                headers={"X-Internal-Secret": TEST_SECRET},
            )
            assert r_rev.status_code == 410

            # Active links list endpoint returns metadata only (no raw token/hash)
            active_link = SimpleNamespace(
                id=uuid.uuid4(),
                assessment_id=aid,
                expires_at=datetime.now(timezone.utc) + timedelta(minutes=30),
                created_at=datetime.now(timezone.utc),
            )
            fake_db.execute.return_value.scalars.return_value.all.return_value = [active_link]
            r_list = client.get("/report/shares", headers=headers)
            assert r_list.status_code == 200
            shares = r_list.json()["shares"]
            assert len(shares) == 1
            assert "token_hash" not in shares[0]
            assert "raw_token" not in shares[0]
    finally:
        main_module.app.dependency_overrides.clear()


def test_logging_redacts_share_tokens_and_urls() -> None:
    import json
    import logging
    from app.core.logging import SafeJsonFormatter

    fmt = SafeJsonFormatter()
    rec = logging.LogRecord("test", logging.INFO, "", 0, "msg", (), None)
    rec.safe_fields = {
        "raw_token": "super-secret-token",
        "share_url": "https://example.com/api/report/shared/super-secret-token",
        "endpoint": "/report/share",
    }
    parsed = json.loads(fmt.format(rec))
    assert parsed["raw_token"] == "[REDACTED]"
    assert parsed["share_url"] == "[REDACTED]"
    assert parsed["endpoint"] == "/report/share"


def test_realtime_snapshot_cache_and_cap() -> None:
    from unittest.mock import patch
    from app.routers import realtime

    realtime.clear_snapshot_cache()
    assert realtime.MAX_STREAM_SECONDS == 300.0
    fake_db = MagicMock()
    fake_db.execute.return_value.scalar.return_value = 5
    fake_db.execute.return_value.all.return_value = []
    fake_cm = MagicMock()
    fake_cm.__enter__.return_value = fake_db
    fake_cm.__exit__.return_value = False

    with patch.object(realtime, "SessionLocal", return_value=fake_cm) as mock_sl:
        s1 = realtime.build_activity_snapshot()
        s2 = realtime.build_activity_snapshot()
        assert s1 == s2
        assert mock_sl.call_count == 1
    realtime.clear_snapshot_cache()
