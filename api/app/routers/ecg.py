import logging
import uuid
from pathlib import Path

from fastapi import APIRouter, Depends, File, HTTPException, Request, UploadFile, status
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.core.security import get_verified_user_id
from app.database.models import EcgResult
from app.database.session import get_db
from app.schemas.predict import MEDICAL_NOTICE
from app.services.ecg_service import EcgInferenceService

logger = logging.getLogger(__name__)
router = APIRouter(tags=["ecg"])


@router.post("/ecg")
async def analyze_ecg(
    request: Request,
    hea_file: UploadFile = File(..., description="WFDB header (.hea) file"),
    dat_file: UploadFile = File(..., description="WFDB signal (.dat) file"),
    user_id: uuid.UUID = Depends(get_verified_user_id),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
):
    """Run multi-label PTB-XL 1D CNN inference + Grad-CAM on uploaded WFDB files."""
    if not (hea_file.filename or "").lower().endswith(".hea"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="hea_file must have a .hea extension.",
        )
    if not (dat_file.filename or "").lower().endswith(".dat"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="dat_file must have a .dat extension.",
        )

    ecg_service: EcgInferenceService | None = getattr(request.app.state, "ecg_service", None)
    if ecg_service is None:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="ECG inference service is not initialized.",
        )
    # Fail before writing any medical files to disk if checkpoint is missing.
    if not ecg_service.checkpoint_path.is_file():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=(
                f"ECG model checkpoint not found at '{ecg_service.checkpoint_path}'. "
                "Train it with PTB-XL via: python3 ml/training/train_ecg.py"
            ),
        )

    max_bytes = settings.max_upload_bytes
    hea_bytes = await hea_file.read(max_bytes + 1)
    if len(hea_bytes) > max_bytes:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"Combined ECG upload exceeds limit ({settings.max_upload_mb} MB).",
        )
    dat_bytes = await dat_file.read(max_bytes + 1 - len(hea_bytes))
    if len(hea_bytes) == 0 or len(dat_bytes) == 0:
        raise HTTPException(status_code=400, detail="Uploaded WFDB files cannot be empty.")
    if len(hea_bytes) + len(dat_bytes) > max_bytes:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"Combined ECG upload exceeds limit ({settings.max_upload_mb} MB).",
        )

    hea_text = hea_bytes.decode("utf-8", errors="ignore")
    hea_lines = hea_text.splitlines()
    if not hea_lines:
        raise HTTPException(status_code=400, detail="WFDB header file is empty.")

    # Validate signal filename tokens on non-comment header lines to block path traversal.
    record_id = uuid.uuid4().hex
    sanitized_lines: list[str] = [hea_lines[0]]
    for line in hea_lines[1:]:
        stripped = line.strip()
        if not stripped or stripped.startswith("#"):
            sanitized_lines.append(line)
            continue
        parts = stripped.split()
        sig_file = parts[0]
        if "/" in sig_file or "\\" in sig_file or ".." in sig_file or not sig_file.lower().endswith(".dat"):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Invalid signal file reference inside WFDB .hea header.",
            )
        parts[0] = f"{record_id}.dat"
        sanitized_lines.append(" ".join(parts))

    user_dir = settings.upload_dir / "ecg" / str(user_id)
    user_dir.mkdir(parents=True, exist_ok=True)
    record_base = user_dir / record_id
    hea_path = user_dir / f"{record_id}.hea"
    dat_path = user_dir / f"{record_id}.dat"

    hea_path.write_text("\n".join(sanitized_lines) + "\n", encoding="utf-8")
    dat_path.write_bytes(dat_bytes)

    def _cleanup() -> None:
        hea_path.unlink(missing_ok=True)
        dat_path.unlink(missing_ok=True)

    try:
        result = ecg_service.predict_wfdb(record_base)
    except RuntimeError as exc:
        _cleanup()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc
    except ImportError as exc:
        _cleanup()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="ECG inference requires torch and wfdb installed in the API environment.",
        ) from exc
    except ValueError as exc:
        _cleanup()
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        _cleanup()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Could not process the uploaded WFDB record.",
        ) from exc

    row = EcgResult(
        user_id=user_id,
        file_path=str(Path("ecg") / str(user_id) / record_id),
        labels=result["labels"],
        probabilities=result["probabilities"],
    )
    db.add(row)
    db.commit()
    db.refresh(row)

    logger.info(
        "ECG inference completed",
        extra={"safe_fields": {"endpoint": "/ecg", "model_version": result["model_version"]}},
    )
    return {
        "id": str(row.id),
        **result,
        "notice": MEDICAL_NOTICE,
    }
