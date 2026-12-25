from __future__ import annotations

import sys
from pathlib import Path

API_DIR = Path(__file__).resolve().parents[2] / "api"
if str(API_DIR) not in sys.path:
    sys.path.insert(0, str(API_DIR))

import pytest

from app.services.rag_service import chunk_text_with_overlap, contains_emergency_symptoms


def test_chunk_text_with_overlap() -> None:
    text = " ".join(f"word{i}" for i in range(400))
    chunks = chunk_text_with_overlap(text, chunk_size=200, overlap=40)
    assert len(chunks) > 1
    assert all(len(c) <= 210 for c in chunks)
    # Adjacent chunks should share overlapping words.
    assert set(chunks[0].split()) & set(chunks[1].split())


def test_emergency_keyword_detection() -> None:
    assert contains_emergency_symptoms("I have severe chest pain right now") is True
    assert contains_emergency_symptoms("I am having trouble breathing") is True
    assert contains_emergency_symptoms("What is a healthy LDL cholesterol level?") is False


def test_argon2_password_hashing() -> None:
    pytest.importorskip("pydantic_settings")
    from app.core.security import hash_password, verify_password

    pw = "StrongTestPassword!99"
    hashed = hash_password(pw)
    assert hashed != pw
    assert verify_password(pw, hashed) is True
    assert verify_password("WrongPassword", hashed) is False
