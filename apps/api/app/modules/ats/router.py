"""ATS router: thin HTTP layer over the ATS service.

Only the keyword check calls the AI provider, so only it counts against the
daily AI allowance; the readiness check is free and instant.
"""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends

from app.ai.provider import CareerAiProvider, get_ai_provider
from app.core.ai_quota import ai_quota
from app.core.auth import CurrentActor, get_current_actor
from app.integrations.supabase.client import SupabaseClients, get_supabase_clients

from .schema import (
    AtsCheckRequest,
    AtsCheckResponse,
    AtsKeywordRequest,
    AtsKeywordResponse,
)
from .service import AtsService

router = APIRouter(prefix="/ats", tags=["ats"])


def get_ats_service(
    clients: Annotated[SupabaseClients, Depends(get_supabase_clients)],
) -> AtsService:
    return AtsService(clients)


@router.post("/check", response_model=AtsCheckResponse)
def check_resume(
    payload: AtsCheckRequest,
    service: Annotated[AtsService, Depends(get_ats_service)],
    actor: Annotated[CurrentActor, Depends(get_current_actor)],
) -> AtsCheckResponse:
    return service.check(actor, resume_id=payload.resume_id)


@router.post(
    "/keywords",
    response_model=AtsKeywordResponse,
    dependencies=[Depends(ai_quota("ats_keywords"))],
)
def check_keywords(
    payload: AtsKeywordRequest,
    service: Annotated[AtsService, Depends(get_ats_service)],
    provider: Annotated[CareerAiProvider, Depends(get_ai_provider)],
    actor: Annotated[CurrentActor, Depends(get_current_actor)],
) -> AtsKeywordResponse:
    return service.keywords(
        actor,
        resume_id=payload.resume_id,
        job_description=payload.job_description,
        provider=provider,
    )
