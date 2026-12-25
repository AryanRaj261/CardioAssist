from __future__ import annotations

import importlib
import sys
from pathlib import Path
from types import SimpleNamespace

from fastapi.testclient import TestClient

ROOT_DIR = Path(__file__).resolve().parents[2]
API_DIR = ROOT_DIR / "api"
if str(API_DIR) not in sys.path:
    sys.path.insert(0, str(API_DIR))

TEST_SECRET = "test_hardening_secret_value_12345"


def test_ecg_last_conv_index_points_to_final_conv1d() -> None:
    source = (API_DIR / "app" / "services" / "ecg_service.py").read_text(encoding="utf-8")
    assert "self.features[12]" in source, "Grad-CAM must hook Conv1d at index 12, not ReLU at 10."


def test_pdf_service_escapes_xml_special_characters() -> None:
    from app.services.pdf_service import build_assessment_pdf

    pdf_bytes = build_assessment_pdf(
        {
            "id": "00000000-0000-0000-0000-000000000001",
            "created_at": "2026-12-25T00:00:00Z",
            "model_version": "test<script>&v1",
            "probability": 0.72,
            "explanation": {
                "threshold": 0.48,
                "shap_units": "log-odds",
                "shap_baseline_note": "Note with <tags> & symbols",
                "top_factors": [
                    {
                        "feature": "cp",
                        "label": "Chest pain <test> & type",
                        "value": 4,
                        "shap_value": 0.5,
                        "direction": "increases_risk",
                    }
                ],
            },
            "inputs": {"cp": 4, "notes": "<bad>&val"},
        }
    )
    assert pdf_bytes[:4] == b"%PDF"


def test_report_extract_rejects_spoofed_pdf_magic_bytes(monkeypatch) -> None:
    monkeypatch.setenv("DATABASE_URL", "postgresql+psycopg://user:pass@localhost:5432/testdb")
    monkeypatch.setenv("INTERNAL_API_SECRET", TEST_SECRET)
    monkeypatch.setenv("TABULAR_MODEL_PATH", str(ROOT_DIR / "ml" / "models" / "tabular.joblib"))
    monkeypatch.setenv("ENVIRONMENT", "test")

    from app.core import config as config_module

    config_module.get_settings.cache_clear()
    import app.main as main_module

    main_module = importlib.reload(main_module)

    with TestClient(main_module.app) as client:
        resp = client.post(
            "/report/extract",
            files={"file": ("fake.pdf", b"not actually a pdf!", "application/pdf")},
            headers={"X-Internal-Secret": TEST_SECRET},
        )
        assert resp.status_code == 400


def test_proxy_aware_rate_limit_key(monkeypatch) -> None:
    monkeypatch.setenv("DATABASE_URL", "postgresql+psycopg://user:pass@localhost:5432/testdb")
    monkeypatch.setenv("INTERNAL_API_SECRET", TEST_SECRET)
    monkeypatch.setenv("TABULAR_MODEL_PATH", str(ROOT_DIR / "ml" / "models" / "tabular.joblib"))
    monkeypatch.setenv("ENVIRONMENT", "test")

    import app.main as main_module

    req_ip = SimpleNamespace(headers={"X-Real-IP": "203.0.113.9, 10.0.0.1"}, client=SimpleNamespace(host="127.0.0.1"))
    assert main_module.rate_limit_key(req_ip) == "203.0.113.9"

    req_uid = SimpleNamespace(headers={"X-User-Id": "abc-123"}, client=SimpleNamespace(host="127.0.0.1"))
    assert main_module.rate_limit_key(req_uid) == "user:abc-123"


def test_logging_redacts_cardio70k_and_auth_fields() -> None:
    import json
    import logging
    from app.core.logging import SafeJsonFormatter

    fmt = SafeJsonFormatter()
    rec = logging.LogRecord("test", logging.INFO, "", 0, "msg", (), None)
    rec.safe_fields = {
        "ap_hi": 180,
        "weight": 95,
        "email": "user@example.com",
        "token_hash": "abc",
        "reset_url": "https://example.com/reset?token=xyz",
        "endpoint": "/predict/lifestyle",
    }
    parsed = json.loads(fmt.format(rec))
    assert parsed["ap_hi"] == "[REDACTED]"
    assert parsed["weight"] == "[REDACTED]"
    assert parsed["email"] == "[REDACTED]"
    assert parsed["token_hash"] == "[REDACTED]"
    assert parsed["reset_url"] == "[REDACTED]"
    assert parsed["endpoint"] == "/predict/lifestyle"


def test_emergency_keywords_expanded() -> None:
    from app.services.rag_service import contains_emergency_symptoms

    for phrase in ("having a heart attack", "signs of stroke", "chest tightness now", "fainting spell"):
        assert contains_emergency_symptoms(phrase) is True
    assert contains_emergency_symptoms("What is a healthy cholesterol level?") is False


def test_assistant_reports_cardio70k_metrics() -> None:
    from app.services.assistant_service import answer_assistant_message

    res = answer_assistant_message(
        messages=[{"role": "user", "content": "Tell me about the 70k model metrics"}],
        model_dir=ROOT_DIR / "ml" / "models",
        llm_base_url="",
        llm_api_key="",
        llm_model="",
    )
    assert res["urgent"] is False
    assert "Cardio 70K" in res["reply"]
    assert "68,597" in res["reply"]


def test_report_extract_rejects_oversized_upload(monkeypatch) -> None:
    monkeypatch.setenv("DATABASE_URL", "postgresql+psycopg://user:pass@localhost:5432/testdb")
    monkeypatch.setenv("INTERNAL_API_SECRET", TEST_SECRET)
    monkeypatch.setenv("TABULAR_MODEL_PATH", str(ROOT_DIR / "ml" / "models" / "tabular.joblib"))
    monkeypatch.setenv("MAX_UPLOAD_MB", "1")
    monkeypatch.setenv("ENVIRONMENT", "test")

    from app.core import config as config_module

    config_module.get_settings.cache_clear()
    import app.main as main_module

    main_module = importlib.reload(main_module)

    with TestClient(main_module.app) as client:
        oversized = b"%PDF-" + (b"0" * (1024 * 1024 + 10))
        resp = client.post(
            "/report/extract",
            files={"file": ("big.pdf", oversized, "application/pdf")},
            headers={"X-Internal-Secret": TEST_SECRET},
        )
        assert resp.status_code == 413


def test_delete_account_cleans_ecg_upload_directory(tmp_path: Path, monkeypatch) -> None:
    import uuid
    from unittest.mock import MagicMock
    from app.core.security import hash_password
    from app.database.session import get_db

    monkeypatch.setenv("DATABASE_URL", "postgresql+psycopg://user:pass@localhost:5432/testdb")
    monkeypatch.setenv("INTERNAL_API_SECRET", TEST_SECRET)
    monkeypatch.setenv("TABULAR_MODEL_PATH", str(ROOT_DIR / "ml" / "models" / "tabular.joblib"))
    monkeypatch.setenv("UPLOAD_DIR", str(tmp_path))
    monkeypatch.setenv("ENVIRONMENT", "test")

    from app.core import config as config_module

    config_module.get_settings.cache_clear()
    import app.main as main_module

    main_module = importlib.reload(main_module)
    uid = uuid.uuid4()
    user_ecg_dir = tmp_path / "ecg" / str(uid)
    user_ecg_dir.mkdir(parents=True)
    (user_ecg_dir / "sample.hea").write_text("header", encoding="utf-8")

    user = SimpleNamespace(id=uid, email="del@example.com", password_hash=hash_password("StrongPass1!"))
    fake_db = MagicMock()
    fake_db.execute.return_value.scalar_one_or_none.return_value = user
    main_module.app.dependency_overrides[get_db] = lambda: (yield fake_db)

    try:
        with TestClient(main_module.app) as client:
            r = client.request(
                "DELETE",
                "/auth/account",
                json={"password": "StrongPass1!"},
                headers={"X-Internal-Secret": TEST_SECRET, "X-User-Id": str(uid)},
            )
            assert r.status_code == 200
            assert not user_ecg_dir.exists()
    finally:
        main_module.app.dependency_overrides.clear()


def test_ecg_rejects_header_path_traversal(tmp_path: Path, monkeypatch) -> None:
    import uuid

    monkeypatch.setenv("DATABASE_URL", "postgresql+psycopg://user:pass@localhost:5432/testdb")
    monkeypatch.setenv("INTERNAL_API_SECRET", TEST_SECRET)
    monkeypatch.setenv("TABULAR_MODEL_PATH", str(ROOT_DIR / "ml" / "models" / "tabular.joblib"))
    monkeypatch.setenv("MODEL_DIR", str(tmp_path))
    monkeypatch.setenv("UPLOAD_DIR", str(tmp_path / "uploads"))
    monkeypatch.setenv("ENVIRONMENT", "test")
    # Create dummy checkpoint marker so test reaches .hea header validation before inference.
    (tmp_path / "ecg_cnn.pt").write_bytes(b"marker")

    from app.core import config as config_module

    config_module.get_settings.cache_clear()
    import app.main as main_module

    main_module = importlib.reload(main_module)

    bad_hea = b"rec 12 100 1000\n../secret.dat 16 1000 16 0 0 0 0 I\n"
    with TestClient(main_module.app) as client:
        r = client.post(
            "/ecg",
            files={
                "hea_file": ("test.hea", bad_hea, "application/octet-stream"),
                "dat_file": ("test.dat", b"\x00\x01\x02", "application/octet-stream"),
            },
            headers={"X-Internal-Secret": TEST_SECRET, "X-User-Id": str(uuid.uuid4())},
        )
        assert r.status_code == 400
        assert "invalid signal file reference" in r.json()["detail"].lower()
