"""Application emails are read from postings, never guessed."""

from __future__ import annotations

import httpx
from app.integrations.job_search.adzuna import _normalise as normalise_adzuna
from app.integrations.job_search.contacts import extract_contact_emails
from app.integrations.job_search.jsearch import JSearchJobSearchProvider
from app.integrations.supabase.client import get_supabase_clients
from app.main import API_V1_PREFIX, create_app
from fastapi.testclient import TestClient

from .fakes import FakeClients


def test_extracts_addresses_written_in_the_posting() -> None:
    text = "Send your CV to Careers@Acme.in. Or hr.team+jobs@acme.co.in; careers@acme.in"

    assert extract_contact_emails(text) == ["careers@acme.in", "hr.team+jobs@acme.co.in"]


def test_skips_mailboxes_that_do_not_take_applications() -> None:
    text = "noreply@acme.in privacy@acme.in accommodations@acme.in logo@2x.png you@example.com"

    assert extract_contact_emails(text) == []


def test_nothing_is_guessed_for_a_posting_without_an_address() -> None:
    assert extract_contact_emails("Acme Corp (acme.com) is hiring. Apply online.") == []


def test_returns_at_most_three_addresses() -> None:
    text = " ".join(f"person{i}@acme.in" for i in range(6))

    assert len(extract_contact_emails(text)) == 3


def test_jsearch_reads_the_address_beyond_the_description_cut_off() -> None:
    item = {
        "job_id": "a",
        "job_title": "Developer",
        "job_description": "x " * 600 + "Apply: jobs@acme.in",
    }
    provider = JSearchJobSearchProvider(
        api_key="key",
        transport=httpx.MockTransport(lambda r: httpx.Response(200, json={"data": [item]})),
    )

    [result] = provider.search("developer", None, None, page=1, limit=5)

    assert result.contact_emails == ["jobs@acme.in"]
    assert "jobs@acme.in" not in result.description


def test_adzuna_reads_the_address_from_the_description() -> None:
    result = normalise_adzuna({"id": "1", "description": "Mail hr@acme.in"})

    assert result.contact_emails == ["hr@acme.in"]


def test_saved_job_with_a_slash_in_its_id_can_be_removed() -> None:
    clients = FakeClients()
    app = create_app()
    app.dependency_overrides[get_supabase_clients] = lambda: clients
    client = TestClient(app)
    auth = {"Authorization": "Bearer good-token"}
    saved = client.post(
        f"{API_V1_PREFIX}/job-search/saved",
        json={"job_id": "ab/cd==", "job_title": "Dev", "company": "", "source": "x", "url": ""},
        headers=auth,
    )
    assert saved.status_code == 201

    removed = client.delete(f"{API_V1_PREFIX}/job-search/saved/ab%2Fcd%3D%3D", headers=auth)

    assert removed.status_code == 204
    assert client.get(f"{API_V1_PREFIX}/job-search/saved", headers=auth).json() == []
