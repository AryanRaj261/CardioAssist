import logging
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, ConfigDict, Field

from app.core.config import Settings, get_settings
from app.core.security import verify_internal_secret
from app.services.assistant_service import answer_assistant_message

logger = logging.getLogger(__name__)
router = APIRouter(tags=["assistant"], dependencies=[Depends(verify_internal_secret)])


class AssistantMessage(BaseModel):
    model_config = ConfigDict(extra="forbid")
    role: Literal["user", "assistant"]
    content: str = Field(..., min_length=1, max_length=1500)


class AssistantRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    messages: list[AssistantMessage] = Field(..., min_length=1, max_length=16)


@router.post("/assistant")
def chat_assistant(
    payload: AssistantRequest,
    settings: Settings = Depends(get_settings),
):
    """Live CardioAssist helper chatbot (emergency-guarded, LLM-ready, zero medical logging)."""
    try:
        result = answer_assistant_message(
            messages=[m.model_dump() for m in payload.messages],
            model_dir=settings.model_dir,
            llm_base_url=settings.llm_base_url,
            llm_api_key=settings.llm_api_key,
            llm_model=settings.llm_model,
        )
    except Exception as exc:
        logger.error(
            "Assistant call failed",
            extra={"safe_fields": {"endpoint": "/assistant", "error_type": type(exc).__name__}},
        )
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Assistant could not respond right now.",
        ) from exc

    logger.info(
        "Assistant reply sent",
        extra={
            "safe_fields": {
                "endpoint": "/assistant",
                "mode": result["mode"],
                "urgent": result["urgent"],
            }
        },
    )
    return result
