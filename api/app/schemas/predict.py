from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

URGENT_EMERGENCY_MESSAGE = (
    "Seek emergency medical care immediately. You reported current chest pain or "
    "trouble breathing. Call 112 (India) or your local emergency number right away "
    "and do not rely on this screening tool or drive yourself to the hospital."
)

MEDICAL_NOTICE = (
    "Educational screening aid only — not a medical diagnosis. Discuss any "
    "results and health concerns with a qualified healthcare professional."
)


class PredictionRequest(BaseModel):
    """UCI Heart Disease input schema with immediate emergency-symptom flags."""

    model_config = ConfigDict(extra="forbid")

    # Numeric clinical measurements
    age: int = Field(..., ge=18, le=120, description="Age in years (18-120)")
    trestbps: float = Field(
        ..., ge=50, le=300, description="Resting blood pressure in mm Hg (50-300)"
    )
    chol: float = Field(
        ..., ge=50, le=700, description="Serum cholesterol in mg/dL (50-700)"
    )
    thalach: float = Field(
        ..., ge=40, le=250, description="Maximum heart rate achieved in bpm (40-250)"
    )
    oldpeak: float = Field(
        ...,
        ge=0.0,
        le=10.0,
        description="ST depression induced by exercise relative to rest (0.0-10.0)",
    )
    ca: int | None = Field(
        default=None,
        ge=0,
        le=3,
        description="Number of major vessels colored by fluoroscopy (0-3); optional",
    )

    # Categorical UCI Heart Disease codes
    sex: Literal[0, 1] = Field(..., description="0 = female, 1 = male")
    cp: Literal[1, 2, 3, 4] = Field(
        ...,
        description=(
            "Chest pain type: 1 = typical angina, 2 = atypical angina, "
            "3 = non-anginal pain, 4 = asymptomatic"
        ),
    )
    fbs: Literal[0, 1] = Field(
        ..., description="Fasting blood sugar > 120 mg/dL: 0 = false, 1 = true"
    )
    restecg: Literal[0, 1, 2] = Field(
        ...,
        description=(
            "Resting ECG: 0 = normal, 1 = ST-T wave abnormality, "
            "2 = left ventricular hypertrophy"
        ),
    )
    exang: Literal[0, 1] = Field(
        ..., description="Exercise-induced angina: 0 = no, 1 = yes"
    )
    slope: Literal[1, 2, 3] = Field(
        ...,
        description="Slope of peak exercise ST segment: 1 = upsloping, 2 = flat, 3 = downsloping",
    )
    thal: Literal[3, 6, 7] | None = Field(
        default=None,
        description="Thalassemia: 3 = normal, 6 = fixed defect, 7 = reversible defect; optional",
    )

    # Safety red-flag symptoms checked before running the model
    chest_pain_now: bool = Field(
        default=False, description="Whether the user has chest pain right now"
    )
    trouble_breathing: bool = Field(
        default=False, description="Whether the user has trouble breathing right now"
    )

    @field_validator("ca", "thal", mode="before")
    @classmethod
    def _empty_string_to_none(cls, value: object) -> object:
        if value == "":
            return None
        return value


class ShapFactor(BaseModel):
    feature: str
    label: str
    value: int | float | None
    shap_value: float
    direction: Literal["increases_risk", "decreases_risk", "neutral"]


class PredictionResponse(BaseModel):
    urgent: Literal[False] = False
    assessment_id: str | None = None
    probability: float = Field(..., ge=0.0, le=1.0)
    above_threshold: bool
    threshold: float = Field(..., ge=0.0, le=1.0)
    top_factors: list[ShapFactor]
    shap_units: Literal["log-odds", "probability"]
    shap_baseline_note: str
    model_type: str
    model_version: str
    notice: str = MEDICAL_NOTICE


class UrgentSymptomResponse(BaseModel):
    """Returned exclusively when emergency symptoms are reported; contains no score."""

    urgent: Literal[True] = True
    message: str = URGENT_EMERGENCY_MESSAGE
