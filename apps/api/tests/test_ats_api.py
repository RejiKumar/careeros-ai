"""ATS readiness and keyword coverage: rules, API behaviour and ownership."""

from __future__ import annotations

import json

import httpx
from app.ai.gemini import GeminiProvider
from app.ai.provider import ProviderError, get_ai_provider
from app.ai.schemas import ResumeContent
from app.core.config import Settings, get_settings
from app.integrations.supabase.client import get_supabase_clients
from app.main import API_V1_PREFIX, create_app
from app.modules.ats.analyzer import (
    check_resume,
    contains_keyword,
    grounded_keywords,
    readiness_score,
    resume_text,
)
from fastapi.testclient import TestClient

from .fakes import FakeClients, FakeProvider, sample_resume_content

_AUTH = {"Authorization": "Bearer good-token"}
_GUEST = {"X-Guest-Id": "11111111-1111-4111-8111-111111111111"}
_RESUME_BYTES = b"Ada Lovelace\nMathematician\nSkills: Python, SQL\n"
_JD_TEXT = "Software Engineer. Required: Python, Go, Kubernetes."


def _make(provider: FakeProvider, **settings: object) -> tuple[TestClient, FakeClients]:
    clients = FakeClients()
    config = Settings(environment="dev", **settings)  # type: ignore[arg-type]
    app = create_app(config)
    app.dependency_overrides[get_settings] = lambda: config
    app.dependency_overrides[get_supabase_clients] = lambda: clients
    app.dependency_overrides[get_ai_provider] = lambda: provider
    return TestClient(app), clients


def _import(client: TestClient, headers: dict[str, str] = _AUTH) -> str:
    response = client.post(
        f"{API_V1_PREFIX}/resumes/import",
        files={"file": ("resume.txt", _RESUME_BYTES, "text/plain")},
        headers=headers,
    )
    assert response.status_code == 201
    return response.json()["resume"]["id"]


def _keywords(
    client: TestClient,
    resume_id: str,
    *,
    text: str = _JD_TEXT,
    headers: dict[str, str] = _AUTH,
) -> httpx.Response:
    return client.post(
        f"{API_V1_PREFIX}/ats/keywords",
        json={"resume_id": resume_id, "job_description": text},
        headers=headers,
    )


def _complete_resume() -> ResumeContent:
    return ResumeContent(
        contact={"email": "ada@mail.test", "phone": "+91 98765 43210", "location": "Kochi"},
        summary=" ".join(["word"] * 40),
        skills=[f"skill{i}" for i in range(8)],
        experience=[
            {
                "organization": "Acme",
                "title": "Engineer",
                "start_date": "2022",
                "bullets": ["Cut build time by 40%.", "Mentored 3 engineers."],
            }
        ],
        education=[{"institution": "University"}],
    )


def test_complete_resume_scores_full_marks() -> None:
    checks = check_resume(_complete_resume())

    assert {check.status for check in checks} == {"pass"}
    assert readiness_score(checks) == 100


def test_empty_resume_scores_low_and_skips_rules_that_cannot_apply() -> None:
    checks = {check.id: check for check in check_resume(ResumeContent())}

    assert checks["email"].status == "fail"
    assert checks["experience"].status == "fail"
    assert not {"dates", "bullets", "measurable"} & checks.keys()
    assert readiness_score(list(checks.values())) < 10


def test_findings_report_counts_taken_from_the_resume() -> None:
    checks = {check.id: check for check in check_resume(sample_resume_content())}

    assert checks["skills"].status == "warn"
    assert checks["skills"].detail.startswith("Only 2 listed.")
    assert checks["measurable"].status == "fail"
    assert checks["measurable"].detail.startswith("0 of 1 bullet points")


def test_keyword_matching_respects_term_boundaries() -> None:
    assert contains_keyword("Built REST APIs in C++ and Node.js", "API")
    assert contains_keyword("Built REST APIs in C++ and Node.js", "c++")
    assert contains_keyword("Skilled in machine-learning", "Machine Learning")
    assert not contains_keyword("Expert in C++ and C#", "C")
    assert not contains_keyword("JavaScript developer", "Java")
    assert not contains_keyword("Anything", "  ")


def test_keywords_not_in_the_job_description_are_dropped() -> None:
    kept = grounded_keywords(["Python", "python", "Rust", " Go ", "x" * 80], _JD_TEXT)

    assert kept == ["Python", "Go"]


def test_resume_text_leaves_out_contact_details() -> None:
    text = resume_text(sample_resume_content())

    assert "Python" in text
    assert "ada@example.com" not in text


def test_check_returns_score_for_own_resume() -> None:
    client, clients = _make(FakeProvider())
    resume_id = _import(client)

    response = client.post(
        f"{API_V1_PREFIX}/ats/check", json={"resume_id": resume_id}, headers=_AUTH
    )

    assert response.status_code == 200
    body = response.json()
    assert body["resume_id"] == resume_id
    assert 0 <= body["score"] <= 100
    assert {"email", "skills", "experience"} <= {check["id"] for check in body["checks"]}
    # The readiness check is free.
    assert clients.service_client.table("ai_usage_events").rows[1:] == []


def test_check_requires_authentication() -> None:
    client, _ = _make(FakeProvider())

    response = client.post(f"{API_V1_PREFIX}/ats/check", json={"resume_id": "x"})

    assert response.status_code == 401


def test_another_actor_cannot_check_the_resume() -> None:
    client, _ = _make(FakeProvider())
    resume_id = _import(client)

    check = client.post(f"{API_V1_PREFIX}/ats/check", json={"resume_id": resume_id}, headers=_GUEST)
    keywords = _keywords(client, resume_id, headers=_GUEST)

    assert check.status_code == 404
    assert keywords.status_code == 404


def test_keywords_split_into_matched_and_missing() -> None:
    provider = FakeProvider()
    provider.keywords = ["Python", "Go", "Kubernetes", "Invented Skill"]
    client, _ = _make(provider)
    resume_id = _import(client)

    response = _keywords(client, resume_id)

    assert response.status_code == 200
    body = response.json()
    assert body["matched"] == ["Python"]
    assert body["missing"] == ["Go", "Kubernetes"]
    assert body["coverage"] == 33


def test_blank_job_description_is_rejected() -> None:
    client, _ = _make(FakeProvider())

    assert _keywords(client, "any", text="  ").status_code == 422


def test_too_short_text_is_rejected_without_calling_the_ai() -> None:
    provider = FakeProvider()
    client, _ = _make(provider)
    resume_id = _import(client)

    assert _keywords(client, resume_id, text="js").status_code == 422
    assert provider.keyword_calls == []


def test_text_without_keywords_is_reported_and_not_charged() -> None:
    provider = FakeProvider()
    provider.keywords = ["Invented Skill"]
    client, clients = _make(provider)
    resume_id = _import(client)
    before = len(clients.service_client.table("ai_usage_events").rows)

    response = _keywords(client, resume_id)

    assert response.status_code == 422
    assert response.json()["error"]["code"] == "no_keywords_found"
    assert len(clients.service_client.table("ai_usage_events").rows) == before


def test_provider_failure_is_a_safe_error() -> None:
    provider = FakeProvider()
    client, _ = _make(provider)
    resume_id = _import(client)
    provider._error = ProviderError("down")

    response = _keywords(client, resume_id)

    assert response.status_code == 503
    assert response.json()["error"]["code"] == "ai_provider_error"


def test_keyword_check_counts_against_the_daily_limit() -> None:
    client, _ = _make(FakeProvider(), ai_daily_limit_user=2)
    resume_id = _import(client)  # first AI action of the day

    assert _keywords(client, resume_id).status_code == 200
    blocked = _keywords(client, resume_id)

    assert blocked.status_code == 429
    assert blocked.json()["error"]["code"] == "daily_ai_limit_reached"


def test_gemini_adapter_parses_keywords() -> None:
    captured: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        captured.append(request)
        text = json.dumps({"keywords": ["Python"], "extra": 1})
        return httpx.Response(200, json={"candidates": [{"content": {"parts": [{"text": text}]}}]})

    provider = GeminiProvider("key", "model-x", transport=httpx.MockTransport(handler))

    result = provider.extract_job_keywords(_JD_TEXT)

    assert result.content.keywords == ["Python"]
    body = json.loads(captured[0].content)
    assert body["generationConfig"]["responseSchema"]["required"] == ["keywords"]
    assert _JD_TEXT in body["contents"][0]["parts"][0]["text"]
