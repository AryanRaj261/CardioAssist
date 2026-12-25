#!/usr/bin/env python3
"""Evaluate CardioAssist RAG retrieval + cross-encoder reranking hit rate on 30 questions.

Runs against the live PostgreSQL + pgvector database populated via POST /documents.
Reports honest hit-rate@K and MRR — never invents metrics.
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parents[2]
API_DIR = ROOT_DIR / "api"
if str(API_DIR) not in sys.path:
    sys.path.insert(0, str(API_DIR))

from app.database.session import SessionLocal
from app.services.rag_service import retrieve_and_rerank


def main() -> int:
    parser = argparse.ArgumentParser(description="Evaluate RAG retrieval hit rate on 30 questions.")
    parser.add_argument(
        "--questions",
        type=Path,
        default=ROOT_DIR / "ml" / "evaluation" / "rag_questions_30.json",
    )
    parser.add_argument("--top-k", type=int, default=4)
    parser.add_argument("--out", type=Path, default=ROOT_DIR / "ml" / "evaluation" / "rag_eval_results.json")
    args = parser.parse_args()

    items = json.loads(args.questions.read_text(encoding="utf-8"))
    hits = 0
    rr_sum = 0.0
    details = []

    with SessionLocal() as db:
        for item in items:
            q = item["question"]
            keywords = [kw.lower() for kw in item["expected_keywords"]]
            passages = retrieve_and_rerank(db, q, retrieve_k=12, top_k=args.top_k)

            first_hit_rank = None
            for rank, p in enumerate(passages, start=1):
                txt = p["text"].lower()
                if any(kw in txt for kw in keywords):
                    first_hit_rank = rank
                    break

            is_hit = first_hit_rank is not None
            if is_hit:
                hits += 1
                rr_sum += 1.0 / first_hit_rank

            details.append(
                {
                    "question": q,
                    "hit": is_hit,
                    "first_hit_rank": first_hit_rank,
                    "top_rerank_score": passages[0]["rerank_score"] if passages else None,
                    "passages_returned": len(passages),
                }
            )

    n = len(items)
    report = {
        "total_questions": n,
        "top_k": args.top_k,
        "hits": hits,
        "hit_rate_at_k": round(hits / n, 4) if n else 0.0,
        "mrr_at_k": round(rr_sum / n, 4) if n else 0.0,
        "details": details,
    }
    args.out.write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(f"RAG Eval: Hit@{args.top_k} = {hits}/{n} ({report['hit_rate_at_k']:.1%}) | MRR = {report['mrr_at_k']:.4f}")
    print(f"Saved:    {args.out}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
