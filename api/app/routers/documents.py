import logging

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.core.security import require_admin_role
from app.database.models import Chunk, Document
from app.database.session import get_db
from app.services.rag_service import chunk_text_with_overlap, embed_texts

logger = logging.getLogger(__name__)
router = APIRouter(tags=["documents"])


@router.post("/documents", status_code=status.HTTP_201_CREATED)
async def ingest_guideline_document(
    title: str = Form(..., min_length=2, max_length=240),
    source_url: str | None = Form(default=None, max_length=500),
    file: UploadFile = File(..., description="PDF or UTF-8 text guideline document"),
    _admin_id=Depends(require_admin_role),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
):
    """Admin-only: extract, chunk, embed (MiniLM-L6-v2), and store a guideline in pgvector."""
    data = await file.read(settings.max_upload_bytes + 1)
    if not data:
        raise HTTPException(status_code=400, detail="Uploaded document is empty.")
    if len(data) > settings.max_upload_bytes:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"Document exceeds maximum allowed size ({settings.max_upload_mb} MB).",
        )

    filename = (file.filename or "").lower()
    page_texts: list[tuple[int, str]] = []
    if filename.endswith(".pdf") or data[:4] == b"%PDF":
        import pymupdf

        with pymupdf.open(stream=data, filetype="pdf") as pdf:
            for idx, page in enumerate(pdf, start=1):
                txt = page.get_text("text").strip()
                if txt:
                    page_texts.append((idx, txt))
    elif filename.endswith((".txt", ".md")):
        txt = data.decode("utf-8", errors="ignore").strip()
        if txt:
            page_texts.append((1, txt))
    else:
        raise HTTPException(
            status_code=400,
            detail="Unsupported document type. Upload a PDF, .txt, or .md guideline.",
        )

    chunk_records: list[tuple[int, str]] = []
    for page_num, txt in page_texts:
        for piece in chunk_text_with_overlap(txt, chunk_size=800, overlap=150):
            chunk_records.append((page_num, piece))

    if not chunk_records:
        raise HTTPException(
            status_code=400,
            detail="No readable text could be extracted from the document.",
        )

    try:
        embeddings = embed_texts([piece for _, piece in chunk_records])
    except ImportError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="RAG ingestion requires sentence-transformers installed in the API environment.",
        ) from exc

    doc = Document(title=title.strip(), source_url=source_url.strip() if source_url else None)
    db.add(doc)
    db.flush()

    for (page_num, piece), vec in zip(chunk_records, embeddings, strict=True):
        db.add(Chunk(document_id=doc.id, page=page_num, text=piece, embedding=vec))
    db.commit()

    logger.info(
        "Guideline document ingested",
        extra={"safe_fields": {"endpoint": "/documents", "chunks_added": len(chunk_records)}},
    )
    return {
        "document_id": str(doc.id),
        "title": doc.title,
        "source_url": doc.source_url,
        "pages_indexed": len(page_texts),
        "chunks_created": len(chunk_records),
    }
