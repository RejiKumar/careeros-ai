"""Upstream failures must keep our error message on its way to the app."""

from __future__ import annotations

from pathlib import Path

APP = Path(__file__).resolve().parents[1] / "app"


def test_no_route_answers_with_a_status_the_proxy_replaces() -> None:
    # Cloudflare swaps origin 502 and 504 bodies for its own error page.
    offenders = [
        path.name
        for path in APP.rglob("*.py")
        if any(
            status in path.read_text(encoding="utf-8")
            for status in ("HTTP_502_BAD_GATEWAY", "HTTP_504_GATEWAY_TIMEOUT")
        )
    ]

    assert offenders == []
