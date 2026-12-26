from __future__ import annotations

import sys
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parents[2]
API_DIR = ROOT_DIR / "api"
if str(API_DIR) not in sys.path:
    sys.path.insert(0, str(API_DIR))


def test_database_url_normalization_for_cloud_providers():
    from app.core.config import Settings

    base = {"internal_api_secret": "test_internal_secret_min_16_chars"}

    s1 = Settings(_env_file=None, database_url="postgres://user:pw@neon.tech/db?sslmode=require", **base)
    assert s1.database_url == "postgresql+psycopg://user:pw@neon.tech/db?sslmode=require"

    s2 = Settings(_env_file=None, database_url="postgresql://user:pw@db.example/app", **base)
    assert s2.database_url == "postgresql+psycopg://user:pw@db.example/app"

    s3 = Settings(_env_file=None, database_url="postgresql+psycopg://user:pw@localhost/db", **base)
    assert s3.database_url == "postgresql+psycopg://user:pw@localhost/db"
