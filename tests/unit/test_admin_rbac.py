from __future__ import annotations

import importlib
import sys
import uuid
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import MagicMock

from fastapi.testclient import TestClient

ROOT_DIR = Path(__file__).resolve().parents[2]
API_DIR = ROOT_DIR / "api"
if str(API_DIR) not in sys.path:
    sys.path.insert(0, str(API_DIR))

TEST_SECRET = "test_admin_rbac_secret_value_1234"


def _override_db(app, db_user):
    from app.database.session import get_db

    fake_db = MagicMock()
    fake_db.execute.return_value.scalar_one_or_none.return_value = db_user
    fake_db.execute.return_value.scalar.return_value = 0
    fake_db.execute.return_value.all.return_value = []

    def _gen():
        yield fake_db

    app.dependency_overrides[get_db] = _gen


def test_admin_endpoints_enforce_strict_db_backed_rbac(monkeypatch) -> None:
    monkeypatch.setenv("DATABASE_URL", "postgresql+psycopg://user:pass@localhost:5432/testdb")
    monkeypatch.setenv("INTERNAL_API_SECRET", TEST_SECRET)
    monkeypatch.setenv("TABULAR_MODEL_PATH", str(ROOT_DIR / "ml" / "models" / "tabular.joblib"))
    monkeypatch.setenv("ENVIRONMENT", "test")

    from app.core import config as config_module

    config_module.get_settings.cache_clear()
    import app.main as main_module

    main_module = importlib.reload(main_module)

    customer_id = str(uuid.uuid4())
    admin_id = str(uuid.uuid4())

    with TestClient(main_module.app) as client:
        try:
            # 1. Missing secret / user -> 401
            assert client.get("/admin/overview").status_code == 401

            # 2. Customer role header -> 403
            _override_db(main_module.app, SimpleNamespace(id=customer_id, role="user"))
            r_customer = client.get(
                "/admin/overview",
                headers={
                    "X-Internal-Secret": TEST_SECRET,
                    "X-User-Id": customer_id,
                    "X-User-Role": "user",
                },
            )
            assert r_customer.status_code == 403

            # 3. Spoofed admin header where DB row is actually 'user' -> 403
            r_spoof = client.get(
                "/admin/overview",
                headers={
                    "X-Internal-Secret": TEST_SECRET,
                    "X-User-Id": customer_id,
                    "X-User-Role": "admin",
                },
            )
            assert r_spoof.status_code == 403

            # 4. Real admin DB row + admin header -> 200
            _override_db(main_module.app, SimpleNamespace(id=admin_id, role="admin"))
            r_admin = client.get(
                "/admin/overview",
                headers={
                    "X-Internal-Secret": TEST_SECRET,
                    "X-User-Id": admin_id,
                    "X-User-Role": "admin",
                },
            )
            assert r_admin.status_code == 200
            assert "counts" in r_admin.json()
        finally:
            main_module.app.dependency_overrides.clear()
