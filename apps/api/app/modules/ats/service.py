"""ATS use cases: readiness check and job keyword coverage for an owned resume.

The score is an estimate and never an official ATS result. The job description
is untrusted user text; keywords returned by the provider are kept only when
they literally appear in it. Nothing here is persisted.
"""

from __future__ import annotations

from fastapi import status

from app.ai.provider import CareerAiProvider, ProviderError
from app.ai.schemas import ResumeContent
from app.core.auth import CurrentActor
from app.core.errors import AppError
from app.integrations.supabase.client import SupabaseClients, require_service_client
from app.modules.resumes.repository import ResumeRepository

from .analyzer import (
    check_resume,
    contains_keyword,
    grounded_keywords,
    readiness_score,
    resume_text,
)
from .schema import AtsCheckResponse, AtsKeywordResponse


class ResumeNotFoundError(AppError):
    def __init__(self) -> None:
        super().__init__(
            code="not_found",
            message="Resume not found.",
            status_code=status.HTTP_404_NOT_FOUND,
        )


class NoResumeContentError(AppError):
    def __init__(self) -> None:
        super().__init__(
            code="no_resume_content",
            message="This resume has no content to check yet. Import or edit it first.",
            status_code=status.HTTP_400_BAD_REQUEST,
        )


class KeywordAiError(AppError):
    def __init__(self) -> None:
        super().__init__(
            code="ai_provider_error",
            message="Keywords could not be checked right now. Please try again.",
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        )


class NoKeywordsFoundError(AppError):
    def __init__(self) -> None:
        super().__init__(
            code="no_keywords_found",
            message="No skills or requirements were found in that text. "
            "Paste the full job description.",
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
        )


class AtsService:
    def __init__(self, clients: SupabaseClients) -> None:
        self._resume_repository = ResumeRepository(require_service_client(clients))

    def check(self, actor: CurrentActor, *, resume_id: str) -> AtsCheckResponse:
        version_id, content = self._current_content(actor, resume_id)
        checks = check_resume(content)
        return AtsCheckResponse(
            resume_id=resume_id,
            resume_version_id=version_id,
            score=readiness_score(checks),
            checks=checks,
        )

    def keywords(
        self,
        actor: CurrentActor,
        *,
        resume_id: str,
        job_description: str,
        provider: CareerAiProvider,
    ) -> AtsKeywordResponse:
        version_id, content = self._current_content(actor, resume_id)
        try:
            result = provider.extract_job_keywords(job_description)
        except ProviderError as exc:
            raise KeywordAiError() from exc
        keywords = grounded_keywords(result.content.keywords, job_description)
        if not keywords:
            raise NoKeywordsFoundError()
        text = resume_text(content)
        matched = [keyword for keyword in keywords if contains_keyword(text, keyword)]
        missing = [keyword for keyword in keywords if keyword not in matched]
        return AtsKeywordResponse(
            resume_id=resume_id,
            resume_version_id=version_id,
            coverage=round(100 * len(matched) / len(keywords)),
            matched=matched,
            missing=missing,
        )

    def _current_content(self, actor: CurrentActor, resume_id: str) -> tuple[str, ResumeContent]:
        resume = self._resume_repository.get_resume(actor=actor, resume_id=resume_id)
        if resume is None:
            raise ResumeNotFoundError()
        version_id = resume.get("current_version_id")
        if not version_id:
            raise NoResumeContentError()
        version = self._resume_repository.get_version(resume_id=resume_id, version_id=version_id)
        if version is None:
            raise NoResumeContentError()
        return version_id, ResumeContent.model_validate(version["structured_data"])
