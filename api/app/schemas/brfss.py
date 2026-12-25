from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class BrfssPredictionRequest(BaseModel):
    """Input schema for the 881K combined CDC BRFSS (2015 + 2020 + 2021) population model."""

    model_config = ConfigDict(extra="forbid")

    bmi: float = Field(..., ge=12.0, le=70.0, description="Body mass index in kg/m² (12-70)")
    age_category: int = Field(
        ...,
        ge=1,
        le=13,
        description="CDC 5-year age band: 1=18-24, 2=25-29, ..., 12=75-79, 13=80+",
    )
    general_health: int = Field(
        ...,
        ge=1,
        le=5,
        description="1=Excellent, 2=Very good, 3=Good, 4=Fair, 5=Poor",
    )
    sex: Literal[0, 1] = Field(..., description="0 = female, 1 = male")
    diabetes: Literal[0, 1, 2] = Field(
        default=0,
        description="0 = no (or pregnancy only), 1 = pre-diabetes/borderline, 2 = yes",
    )
    smoking: Literal[0, 1] = Field(default=0, description="1 = history of smoking")
    physical_activity: Literal[0, 1] = Field(default=1, description="1 = regular exercise")
    heavy_alcohol: Literal[0, 1] = Field(
        default=0,
        description="1 = heavy alcohol consumption",
    )

    chest_pain_now: bool = Field(default=False)
    trouble_breathing: bool = Field(default=False)
