from __future__ import annotations

from pathlib import Path

import pytest

ROOT_DIR = Path(__file__).resolve().parents[2]


@pytest.fixture(autouse=True)
def _default_test_dirs(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    """Ensure tests run cleanly on fresh clones/CI without a local .env or /app directory."""
    monkeypatch.setenv("UPLOAD_DIR", str(tmp_path / "uploads"))
    monkeypatch.setenv("MODEL_DIR", str(ROOT_DIR / "ml" / "models"))
