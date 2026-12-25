from __future__ import annotations

import importlib
import sys
from pathlib import Path

from fastapi.testclient import TestClient

ROOT_DIR = Path(__file__).resolve().parents[2]
API_DIR = ROOT_DIR / "api"
if str(API_DIR) not in sys.path:
    sys.path.insert(0, str(API_DIR))

TEST_SECRET = "test_assistant_secret_value_12345"


def test_assistant_safety_metrics_and_auth(monkeypatch) -> None:
    monkeypatch.setenv("DATABASE_URL", "postgresql+psycopg://user:pass@localhost:5432/testdb")
    monkeypatch.setenv("INTERNAL_API_SECRET", TEST_SECRET)
    monkeypatch.setenv("TABULAR_MODEL_PATH", str(ROOT_DIR / "ml" / "models" / "tabular.joblib"))
    monkeypatch.setenv("MODEL_DIR", str(ROOT_DIR / "ml" / "models"))
    monkeypatch.setenv("LLM_API_KEY", "")
    monkeypatch.setenv("ENVIRONMENT", "test")

    from app.core import config as config_module

    config_module.get_settings.cache_clear()
    import app.main as main_module

    main_module = importlib.reload(main_module)

    with TestClient(main_module.app) as client:
        # Missing secret -> 401
        assert (
            client.post("/assistant", json={"messages": [{"role": "user", "content": "hi"}]}).status_code
            == 401
        )

        # Emergency symptom -> 112 safety guard
        urg = client.post(
            "/assistant",
            json={"messages": [{"role": "user", "content": "I have crushing chest pain right now"}]},
            headers={"X-Internal-Secret": TEST_SECRET},
        )
        assert urg.status_code == 200
        assert urg.json()["urgent"] is True
        assert urg.json()["mode"] == "safety_guard"
        assert "112" in urg.json()["reply"]

        # Metrics question -> returns real saved ROC-AUC dynamically in local_guide mode
        import json

        saved_auc = f"{json.loads((ROOT_DIR / 'ml' / 'models' / 'tabular_metrics.json').read_text())['held_out_test']['roc_auc']:.4f}"
        met = client.post(
            "/assistant",
            json={"messages": [{"role": "user", "content": "Show me model metrics and ROC-AUC"}]},
            headers={"X-Internal-Secret": TEST_SECRET},
        )
        assert met.status_code == 200
        assert met.json()["mode"] == "local_guide"
        assert saved_auc in met.json()["reply"]
