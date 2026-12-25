"""RAG pipeline: chunking, MiniLM embeddings, pgvector retrieval, cross-encoder reranking."""
from __future__ import annotations

import re
from functools import lru_cache
from typing import Any

import httpx
from sqlalchemy import text
from sqlalchemy.orm import Session

EMBEDDING_MODEL_NAME = "sentence-transformers/all-MiniLM-L6-v2"
RERANKER_MODEL_NAME = "cross-encoder/ms-marco-MiniLM-L-6-v2"
RERANK_MIN_SCORE = -1.5  # conservative threshold; returns "I don't know" when unsupported

EMERGENCY_KEYWORDS = (
    "chest pain",
    "chest pressure",
    "chest tightness",
    "pressure in chest",
    "tightness in chest",
    "crushing pain",
    "heart attack",
    "stroke",
    "fainting",
    "left arm pain",
    "pain in my left arm",
    "trouble breathing",
    "shortness of breath",
    "can't breathe",
    "cannot breathe",
    "difficulty breathing",
)


def contains_emergency_symptoms(question: str) -> bool:
    q = question.lower()
    return any(kw in q for kw in EMERGENCY_KEYWORDS)


def chunk_text_with_overlap(
    content: str, chunk_size: int = 800, overlap: int = 150
) -> list[str]:
    """Split text into overlapping character chunks preserving word boundaries."""
    cleaned = re.sub(r"\s+", " ", content).strip()
    if not cleaned:
        return []
    if len(cleaned) <= chunk_size:
        return [cleaned]

    chunks: list[str] = []
    start = 0
    while start < len(cleaned):
        end = min(start + chunk_size, len(cleaned))
        if end < len(cleaned):
            ws = cleaned.rfind(" ", start, end)
            if ws > start + chunk_size // 2:
                end = ws
        piece = cleaned[start:end].strip()
        if piece:
            chunks.append(piece)
        if end >= len(cleaned):
            break
        start = max(end - overlap, start + 1)
    return chunks


@lru_cache(maxsize=1)
def _get_embedder():
    from sentence_transformers import SentenceTransformer

    return SentenceTransformer(EMBEDDING_MODEL_NAME)


@lru_cache(maxsize=1)
def _get_reranker():
    from sentence_transformers import CrossEncoder

    return CrossEncoder(RERANKER_MODEL_NAME)


def embed_texts(texts: list[str]) -> list[list[float]]:
    model = _get_embedder()
    vectors = model.encode(texts, normalize_embeddings=True, show_progress_bar=False)
    return [vec.tolist() for vec in vectors]


def retrieve_and_rerank(
    db: Session,
    question: str,
    retrieve_k: int = 12,
    top_k: int = 4,
) -> list[dict[str, Any]]:
    query_vec = embed_texts([question])[0]
    sql = text(
        """
        SELECT c.id, c.document_id, d.title, d.source_url, c.page, c.text,
               1 - (c.embedding <=> CAST(:qvec AS vector)) AS cosine_sim
        FROM chunks c
        JOIN documents d ON d.id = c.document_id
        ORDER BY c.embedding <=> CAST(:qvec AS vector)
        LIMIT :k
        """
    )
    vec_literal = "[" + ",".join(f"{x:.8f}" for x in query_vec) + "]"
    rows = db.execute(sql, {"qvec": vec_literal, "k": retrieve_k}).mappings().all()
    if not rows:
        return []

    reranker = _get_reranker()
    pairs = [(question, row["text"]) for row in rows]
    scores = reranker.predict(pairs)

    ranked: list[dict[str, Any]] = []
    for row, score in zip(rows, scores, strict=True):
        ranked.append(
            {
                "chunk_id": str(row["id"]),
                "document_id": str(row["document_id"]),
                "title": row["title"],
                "source_url": row["source_url"],
                "page": int(row["page"]),
                "text": row["text"],
                "cosine_similarity": round(float(row["cosine_sim"]), 4),
                "rerank_score": round(float(score), 4),
            }
        )
    ranked.sort(key=lambda item: item["rerank_score"], reverse=True)
    return ranked[:top_k]


def generate_grounded_answer(
    question: str,
    passages: list[dict[str, Any]],
    llm_base_url: str,
    llm_api_key: str,
    llm_model: str,
) -> tuple[str, list[dict[str, Any]]]:
    """Answer strictly from retrieved passages with citations, or say 'I don't know'."""
    if not passages or passages[0]["rerank_score"] < RERANK_MIN_SCORE:
        return (
            "I don't know based on the guideline documents currently loaded in CardioAssist.",
            [],
        )

    if not llm_api_key:
        raise RuntimeError(
            "LLM_API_KEY is not configured. Set LLM_BASE_URL, LLM_API_KEY, and LLM_MODEL in .env."
        )

    context_blocks = []
    citations = []
    for idx, p in enumerate(passages, start=1):
        context_blocks.append(f"[{idx}] {p['title']} (page {p['page']}): {p['text']}")
        citations.append(
            {
                "index": idx,
                "title": p["title"],
                "page": p["page"],
                "source_url": p["source_url"],
                "rerank_score": p["rerank_score"],
                "excerpt": p["text"][:220],
            }
        )

    system_prompt = (
        "You are CardioAssist, an educational heart-health assistant. "
        "Answer ONLY using the numbered guideline passages provided below. "
        "Cite passages inline using [1], [2], etc. "
        "If the passages do not contain enough evidence to answer, reply exactly: "
        "'I don't know based on the guideline documents currently loaded.' "
        "Never diagnose a patient or invent medical advice."
    )
    user_prompt = f"Passages:\n\n" + "\n\n".join(context_blocks) + f"\n\nQuestion: {question}"

    endpoint = llm_base_url.rstrip("/") + "/chat/completions"
    with httpx.Client(timeout=30.0) as client:
        resp = client.post(
            endpoint,
            headers={
                "Authorization": f"Bearer {llm_api_key}",
                "Content-Type": "application/json",
            },
            json={
                "model": llm_model,
                "temperature": 0.1,
                "messages": [
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": user_prompt},
                ],
            },
        )
        resp.raise_for_status()
        answer = resp.json()["choices"][0]["message"]["content"].strip()

    return answer, citations
