from __future__ import annotations

import os
import sys
from pathlib import Path

import pytest

ROOT_DIR = Path(__file__).resolve().parents[2]
API_DIR = ROOT_DIR / "api"
if str(API_DIR) not in sys.path:
    sys.path.insert(0, str(API_DIR))


@pytest.fixture(autouse=True)
def _default_test_dirs(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    """Ensure tests run cleanly on fresh clones/CI without a local .env or /app directory."""
    monkeypatch.setenv("UPLOAD_DIR", str(tmp_path / "uploads"))
    monkeypatch.setenv("MODEL_DIR", str(ROOT_DIR / "ml" / "models"))
    if not os.environ.get("DATABASE_URL"):
        monkeypatch.setenv("DATABASE_URL", "postgresql+psycopg://test:test@127.0.0.1:5432/test")
    if not os.environ.get("INTERNAL_API_SECRET"):
        monkeypatch.setenv("INTERNAL_API_SECRET", "ci_test_internal_secret_min_16_chars")
