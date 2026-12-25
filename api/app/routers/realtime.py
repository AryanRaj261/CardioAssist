"""Real-time Server-Sent Events (SSE) activity stream for Admin & Manager dashboards.

Emits strictly privacy-safe aggregate counts and event metadata (never patient inputs,
emails, passwords, or screening probabilities). Includes a short shared snapshot cache
and max stream duration so open tabs never exhaust workers or hammer PostgreSQL.
"""
from __future__ import annotations

import asyncio
import json
import threading
import time
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, Request
from fastapi.responses import StreamingResponse
from sqlalchemy import desc, func, select

from app.core.keycloak import AuthenticatedPrincipal, require_role
from app.database.models import Assessment, AuditLog, Chat, Document, EcgResult, User
from app.database.session import SessionLocal

router = APIRouter(prefix="/realtime", tags=["realtime"])

STREAM_INTERVAL_SECONDS = 3.0
SNAPSHOT_CACHE_TTL_SECONDS = 2.0
MAX_STREAM_SECONDS = 300.0

_cache_lock = threading.Lock()
_cached_snapshot: dict | None = None
_cached_at: float = 0.0


def clear_snapshot_cache() -> None:
    global _cached_snapshot, _cached_at
    with _cache_lock:
        _cached_snapshot = None
        _cached_at = 0.0


def build_activity_snapshot(use_cache: bool = True) -> dict:
    """Query live non-PII KPI counts and recent operational events (2s shared cache)."""
    global _cached_snapshot, _cached_at
    now_mono = time.monotonic()
    if use_cache:
        with _cache_lock:
            if _cached_snapshot is not None and (now_mono - _cached_at) < SNAPSHOT_CACHE_TTL_SECONDS:
                return _cached_snapshot

    with SessionLocal() as db:
        total_users = db.execute(select(func.count(User.id))).scalar() or 0
        total_assessments = db.execute(select(func.count(Assessment.id))).scalar() or 0
        total_ecgs = db.execute(select(func.count(EcgResult.id))).scalar() or 0
        total_chats = db.execute(select(func.count(Chat.id))).scalar() or 0
        total_docs = db.execute(select(func.count(Document.id))).scalar() or 0

        recent_audits = db.execute(
            select(AuditLog.id, AuditLog.action, AuditLog.created_at)
            .order_by(desc(AuditLog.created_at))
            .limit(8)
        ).all()
        recent_runs = db.execute(
            select(Assessment.id, Assessment.model_version, Assessment.created_at)
            .order_by(desc(Assessment.created_at))
            .limit(6)
        ).all()

    events = [
        {
            "id": f"audit-{r.id}",
            "kind": "audit",
            "label": r.action.replace("_", " "),
            "created_at": r.created_at.isoformat(),
        }
        for r in recent_audits
    ] + [
        {
            "id": f"run-{r.id}",
            "kind": "screening",
            "label": f"Screening run ({r.model_version})",
            "created_at": r.created_at.isoformat(),
        }
        for r in recent_runs
    ]
    events.sort(key=lambda e: e["created_at"], reverse=True)

    snapshot = {
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "counts": {
            "total_users": int(total_users),
            "assessments": int(total_assessments),
            "ecg_results": int(total_ecgs),
            "chats": int(total_chats),
            "documents": int(total_docs),
        },
        "events": events[:10],
    }
    with _cache_lock:
        _cached_snapshot = snapshot
        _cached_at = now_mono
    return snapshot


@router.get("/activity-stream")
async def activity_stream(
    request: Request,
    _principal: AuthenticatedPrincipal = Depends(require_role("manager", "admin")),
):
    """Stream live anonymized platform activity over SSE (MANAGER & ADMIN only)."""

    async def event_generator():
        last_signature = ""
        started_at = time.monotonic()
        try:
            while (time.monotonic() - started_at) < MAX_STREAM_SECONDS:
                if await request.is_disconnected():
                    break
                snapshot = await asyncio.to_thread(build_activity_snapshot)
                signature = json.dumps(
                    {"counts": snapshot["counts"], "top": snapshot["events"][:3]},
                    sort_keys=True,
                )
                if signature != last_signature:
                    last_signature = signature
                    yield f"event: snapshot\ndata: {json.dumps(snapshot)}\n\n"
                else:
                    yield f": heartbeat {snapshot['timestamp']}\n\n"
                await asyncio.sleep(STREAM_INTERVAL_SECONDS)
            yield "event: recycle\ndata: {}\n\n"
        except asyncio.CancelledError:
            return

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-store, no-cache, must-revalidate",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )
