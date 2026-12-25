from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator


class LifestylePredictionRequest(BaseModel):
    """Input schema for the 70,000-row Cardiovascular Disease screening model."""

    model_config = ConfigDict(extra="forbid")

    age_years: float = Field(..., ge=18, le=100, description="Age in years (18-100)")
    gender: Literal[1, 2] = Field(..., description="1 = female, 2 = male")
    height: float = Field(..., ge=120, le=230, description="Height in cm (120-230)")
    weight: float = Field(..., ge=30, le=220, description="Weight in kg (30-220)")
    ap_hi: float = Field(..., ge=60, le=260, description="Systolic BP in mm Hg (60-260)")
    ap_lo: float = Field(..., ge=30, le=180, description="Diastolic BP in mm Hg (30-180)")
    cholesterol: Literal[1, 2, 3] = Field(
        ..., description="1 = normal, 2 = above normal, 3 = well above normal"
    )
    gluc: Literal[1, 2, 3] = Field(
        ..., description="1 = normal, 2 = above normal, 3 = well above normal"
    )
    smoke: Literal[0, 1] = Field(default=0)
    alco: Literal[0, 1] = Field(default=0)
    active: Literal[0, 1] = Field(default=1)

    chest_pain_now: bool = Field(default=False)
    trouble_breathing: bool = Field(default=False)

    @model_validator(mode="after")
    def _validate_bp_order(self):
        if self.ap_hi <= self.ap_lo:
            raise ValueError("Systolic BP (ap_hi) must be higher than diastolic BP (ap_lo).")
        return self
