import logging
import uuid

from fastapi import APIRouter, Depends, HTTPException, Request, status

from app.core.security import get_optional_verified_user_id, verify_internal_secret
from app.database.models import Assessment
from app.database.session import SessionLocal
from app.schemas.brfss import BrfssPredictionRequest
from app.schemas.lifestyle import LifestylePredictionRequest
from app.schemas.predict import (
    PredictionRequest,
    PredictionResponse,
    UrgentSymptomResponse,
)
from app.services.predictor import TabularPredictor

logger = logging.getLogger(__name__)
router = APIRouter(tags=["prediction"])


def _persist_assessment(
    user_id: uuid.UUID,
    inputs: dict,
    result: PredictionResponse,
    endpoint: str,
) -> str:
    try:
        with SessionLocal() as db:
            row = Assessment(
                user_id=user_id,
                inputs=inputs,
                probability=result.probability,
                explanation={
                    "threshold": result.threshold,
                    "above_threshold": result.above_threshold,
                    "shap_units": result.shap_units,
                    "shap_baseline_note": result.shap_baseline_note,
                    "model_type": result.model_type,
                    "top_factors": [f.model_dump() for f in result.top_factors],
                },
                model_version=result.model_version,
            )
            db.add(row)
            db.commit()
            db.refresh(row)
            return str(row.id)
    except Exception as exc:
        logger.error(
            "Failed to persist assessment",
            extra={"safe_fields": {"endpoint": endpoint, "component": "database"}},
        )
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Prediction succeeded but could not be saved to history.",
        ) from exc


@router.post(
    "/predict",
    response_model=PredictionResponse | UrgentSymptomResponse,
    dependencies=[Depends(verify_internal_secret)],
)
def predict_risk(
    request: Request,
    payload: PredictionRequest,
    user_id: uuid.UUID | None = Depends(get_optional_verified_user_id),
) -> PredictionResponse | UrgentSymptomResponse:
    """Predict heart disease risk (UCI 4-cohort clinical model) with SHAP explanation."""
    if payload.chest_pain_now or payload.trouble_breathing:
        logger.info(
            "Urgent symptom alert returned",
            extra={"safe_fields": {"endpoint": "/predict", "urgent": True}},
        )
        return UrgentSymptomResponse()

    predictor: TabularPredictor | None = getattr(request.app.state, "predictor", None)
    if predictor is None:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Tabular model is not loaded.",
        )

    feature_values = payload.model_dump(exclude={"chest_pain_now", "trouble_breathing"})
    result = predictor.predict(feature_values)

    assessment_id = (
        _persist_assessment(user_id, feature_values, result, "/predict")
        if user_id is not None
        else None
    )
    logger.info(
        "Prediction completed",
        extra={
            "safe_fields": {
                "endpoint": "/predict",
                "urgent": False,
                "model_version": result.model_version,
                "model_type": result.model_type,
                "persisted": assessment_id is not None,
            }
        },
    )
    return result.model_copy(update={"assessment_id": assessment_id}) if assessment_id else result


@router.post(
    "/predict/simulate",
    response_model=PredictionResponse | UrgentSymptomResponse,
    dependencies=[Depends(verify_internal_secret)],
)
def simulate_risk(
    request: Request,
    payload: PredictionRequest,
) -> PredictionResponse | UrgentSymptomResponse:
    """Stateless what-if counterfactual simulation without saving to DB."""
    if payload.chest_pain_now or payload.trouble_breathing:
        logger.info(
            "Urgent symptom alert returned",
            extra={"safe_fields": {"endpoint": "/predict/simulate", "urgent": True}},
        )
        return UrgentSymptomResponse()

    predictor: TabularPredictor | None = getattr(request.app.state, "predictor", None)
    if predictor is None:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Tabular model is not loaded.",
        )

    feature_values = payload.model_dump(exclude={"chest_pain_now", "trouble_breathing"})
    result = predictor.predict(feature_values)

    logger.info(
        "What-if simulation completed",
        extra={
            "safe_fields": {
                "endpoint": "/predict/simulate",
                "urgent": False,
                "model_version": result.model_version,
                "model_type": result.model_type,
                "persisted": False,
            }
        },
    )
    return result


@router.post(
    "/predict/lifestyle",
    response_model=PredictionResponse | UrgentSymptomResponse,
    dependencies=[Depends(verify_internal_secret)],
)
def predict_lifestyle_risk(
    request: Request,
    payload: LifestylePredictionRequest,
    user_id: uuid.UUID | None = Depends(get_optional_verified_user_id),
) -> PredictionResponse | UrgentSymptomResponse:
    """Predict risk using the 70,000-row Cardiovascular Disease model with real SHAP."""
    if payload.chest_pain_now or payload.trouble_breathing:
        logger.info(
            "Urgent symptom alert returned",
            extra={"safe_fields": {"endpoint": "/predict/lifestyle", "urgent": True}},
        )
        return UrgentSymptomResponse()

    predictor: TabularPredictor | None = getattr(
        request.app.state, "lifestyle_predictor", None
    )
    if predictor is None:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="70K lifestyle model not loaded. Run python ml/training/train_cardio70k.py.",
        )

    raw = payload.model_dump(exclude={"chest_pain_now", "trouble_breathing"})
    raw["bmi"] = round(raw["weight"] / ((raw["height"] / 100.0) ** 2), 2)
    raw["pulse_pressure"] = round(raw["ap_hi"] - raw["ap_lo"], 1)

    result = predictor.predict(raw)
    assessment_id = (
        _persist_assessment(user_id, raw, result, "/predict/lifestyle")
        if user_id is not None
        else None
    )
    logger.info(
        "Lifestyle prediction completed",
        extra={
            "safe_fields": {
                "endpoint": "/predict/lifestyle",
                "model_version": result.model_version,
                "model_type": result.model_type,
                "persisted": assessment_id is not None,
            }
        },
    )
    return result.model_copy(update={"assessment_id": assessment_id}) if assessment_id else result


@router.post(
    "/predict/lifestyle/simulate",
    response_model=PredictionResponse | UrgentSymptomResponse,
    dependencies=[Depends(verify_internal_secret)],
)
def simulate_lifestyle_risk(
    request: Request,
    payload: LifestylePredictionRequest,
) -> PredictionResponse | UrgentSymptomResponse:
    """Stateless what-if counterfactual simulation on the 70K XGBoost model (never saved)."""
    if payload.chest_pain_now or payload.trouble_breathing:
        logger.info(
            "Urgent symptom alert returned",
            extra={"safe_fields": {"endpoint": "/predict/lifestyle/simulate", "urgent": True}},
        )
        return UrgentSymptomResponse()

    predictor: TabularPredictor | None = getattr(
        request.app.state, "lifestyle_predictor", None
    )
    if predictor is None:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="70K lifestyle model not loaded. Run python ml/training/train_cardio70k.py.",
        )

    raw = payload.model_dump(exclude={"chest_pain_now", "trouble_breathing"})
    raw["bmi"] = round(raw["weight"] / ((raw["height"] / 100.0) ** 2), 2)
    raw["pulse_pressure"] = round(raw["ap_hi"] - raw["ap_lo"], 1)
    result = predictor.predict(raw)

    logger.info(
        "Lifestyle simulation completed",
        extra={
            "safe_fields": {
                "endpoint": "/predict/lifestyle/simulate",
                "model_version": result.model_version,
                "model_type": result.model_type,
                "persisted": False,
            }
        },
    )
    return result


@router.post(
    "/predict/population",
    response_model=PredictionResponse | UrgentSymptomResponse,
    dependencies=[Depends(verify_internal_secret)],
)
def predict_population_risk(
    request: Request,
    payload: BrfssPredictionRequest,
    user_id: uuid.UUID | None = Depends(get_optional_verified_user_id),
) -> PredictionResponse | UrgentSymptomResponse:
    """Predict risk using the 881K combined CDC BRFSS (2015+2020+2021) XGBoost model with TreeSHAP."""
    if payload.chest_pain_now or payload.trouble_breathing:
        logger.info(
            "Urgent symptom alert returned",
            extra={"safe_fields": {"endpoint": "/predict/population", "urgent": True}},
        )
        return UrgentSymptomResponse()

    predictor: TabularPredictor | None = getattr(
        request.app.state, "brfss_predictor", None
    )
    if predictor is None:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="BRFSS population model not loaded. Run python ml/training/train_brfss.py.",
        )

    raw = payload.model_dump(exclude={"chest_pain_now", "trouble_breathing"})
    result = predictor.predict(raw)
    assessment_id = (
        _persist_assessment(user_id, raw, result, "/predict/population")
        if user_id is not None
        else None
    )
    logger.info(
        "Population prediction completed",
        extra={
            "safe_fields": {
                "endpoint": "/predict/population",
                "model_version": result.model_version,
                "model_type": result.model_type,
                "persisted": assessment_id is not None,
            }
        },
    )
    return result.model_copy(update={"assessment_id": assessment_id}) if assessment_id else result


@router.post(
    "/predict/population/simulate",
    response_model=PredictionResponse | UrgentSymptomResponse,
    dependencies=[Depends(verify_internal_secret)],
)
def simulate_population_risk(
    request: Request,
    payload: BrfssPredictionRequest,
) -> PredictionResponse | UrgentSymptomResponse:
    """Stateless what-if simulation on the 881K combined BRFSS XGBoost model (never saved)."""
    if payload.chest_pain_now or payload.trouble_breathing:
        logger.info(
            "Urgent symptom alert returned",
            extra={"safe_fields": {"endpoint": "/predict/population/simulate", "urgent": True}},
        )
        return UrgentSymptomResponse()

    predictor: TabularPredictor | None = getattr(
        request.app.state, "brfss_predictor", None
    )
    if predictor is None:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="BRFSS population model not loaded. Run python ml/training/train_brfss.py.",
        )

    raw = payload.model_dump(exclude={"chest_pain_now", "trouble_breathing"})
    result = predictor.predict(raw)

    logger.info(
        "Population simulation completed",
        extra={
            "safe_fields": {
                "endpoint": "/predict/population/simulate",
                "model_version": result.model_version,
                "model_type": result.model_type,
                "persisted": False,
            }
        },
    )
    return result
