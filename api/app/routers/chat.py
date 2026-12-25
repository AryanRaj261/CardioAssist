import logging
import uuid

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.core.security import get_verified_user_id
from app.database.models import Chat
from app.database.session import get_db
from app.schemas.predict import MEDICAL_NOTICE, URGENT_EMERGENCY_MESSAGE
from app.services.rag_service import (
    contains_emergency_symptoms,
    generate_grounded_answer,
    retrieve_and_rerank,
)

logger = logging.getLogger(__name__)
router = APIRouter(tags=["chat"])


class ChatRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    question: str = Field(..., min_length=3, max_length=1000)


@router.post("/chat")
def chat_with_guidelines(
    payload: ChatRequest,
    user_id: uuid.UUID = Depends(get_verified_user_id),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
):
    """Answer user questions strictly from indexed guideline passages with citations."""
    if contains_emergency_symptoms(payload.question):
        return {
            "urgent": True,
            "answer": URGENT_EMERGENCY_MESSAGE,
            "citations": [],
            "notice": MEDICAL_NOTICE,
        }

    try:
        from sqlalchemy import text as sql_text

        has_vector = bool(
            db.execute(
                sql_text("SELECT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'vector')")
            ).scalar()
        )
        if not has_vector:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail=(
                    "Guideline vector search requires pgvector (Docker Compose or PostgreSQL 18). "
                    "Use the floating AI Assistant button for immediate Q&A."
                ),
            )
        passages = retrieve_and_rerank(db, payload.question, retrieve_k=12, top_k=4)
        answer, citations = generate_grounded_answer(
            question=payload.question,
            passages=passages,
            llm_base_url=settings.llm_base_url,
            llm_api_key=settings.llm_api_key,
            llm_model=settings.llm_model,
        )
    except HTTPException:
        raise
    except ImportError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="RAG chat requires sentence-transformers installed in the API environment.",
        ) from exc
    except RuntimeError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc

    row = Chat(
        user_id=user_id,
        question=payload.question,
        answer=answer,
        citations=citations,
    )
    db.add(row)
    db.commit()
    db.refresh(row)

    logger.info(
        "RAG chat completed",
        extra={"safe_fields": {"endpoint": "/chat", "citations_count": len(citations)}},
    )
    return {
        "id": str(row.id),
        "urgent": False,
        "answer": answer,
        "citations": citations,
        "notice": MEDICAL_NOTICE,
    }
