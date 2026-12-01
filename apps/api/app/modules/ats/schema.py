"""ATS endpoint schemas (typed public API contract)."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, model_validator

from app.modules.job_match.schema import MAX_JOB_DESCRIPTION_CHARS

CheckStatus = Literal["pass", "warn", "fail"]
# Shorter text cannot be a job description; reject it before calling the AI.
MIN_JOB_DESCRIPTION_CHARS = 30


class AtsCheckRequest(BaseModel):
    resume_id: str


class AtsCheckItem(BaseModel):
    id: str
    label: str
    status: CheckStatus
    detail: str
    points: int
    max_points: int


class AtsCheckResponse(BaseModel):
    """An estimate of how readable a resume is to screening software."""

    resume_id: str
    resume_version_id: str
    score: int
    checks: list[AtsCheckItem]


class AtsKeywordRequest(BaseModel):
    resume_id: str
    job_description: str

    @model_validator(mode="after")
    def _job_description_acceptable(self) -> AtsKeywordRequest:
        if len(self.job_description.strip()) < MIN_JOB_DESCRIPTION_CHARS:
            raise ValueError("Paste the full job description.")
        if len(self.job_description) > MAX_JOB_DESCRIPTION_CHARS:
            limit = MAX_JOB_DESCRIPTION_CHARS
            raise ValueError(f"Job description exceeds the {limit} character limit.")
        return self


class AtsKeywordResponse(BaseModel):
    """Which of the job description's keywords literally appear in the resume."""

    resume_id: str
    resume_version_id: str
    coverage: int
    matched: list[str]
    missing: list[str]
