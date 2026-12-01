"""Application email addresses published in a job posting.

Only addresses that literally appear in the posting are returned; none is ever
guessed from a company name or domain. The addresses are untrusted external data
that the user reviews before writing to them, and they are never logged.
"""

from __future__ import annotations

import re

_MAX_CONTACTS = 3
_EMAIL = re.compile(
    r"(?<![A-Za-z0-9._%+\-])"
    r"[A-Za-z0-9][A-Za-z0-9._%+\-]{0,63}@(?:[A-Za-z0-9\-]{1,63}\.)+[A-Za-z]{2,24}"
    r"(?![A-Za-z0-9\-])"
)
# Mailboxes that postings publish for something other than applications.
_NOT_FOR_APPLICATIONS = re.compile(
    r"^(no.?reply|do.?not.?reply|privacy|dpo|data.?protection|abuse|legal|security|"
    r"accommodations?|accessibility|reasonable.?accommodations?|unsubscribe|fraud)"
)
_NOT_AN_ADDRESS = (".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg")
_PLACEHOLDER_DOMAINS = ("example.com", "example.org", "domain.com")


def extract_contact_emails(text: str) -> list[str]:
    """Distinct application email addresses in ``text``, in order of appearance."""
    found: list[str] = []
    for match in _EMAIL.finditer(text):
        email = match.group(0).lower()
        local, domain = email.split("@", 1)
        if _NOT_FOR_APPLICATIONS.match(local):
            continue
        if email.endswith(_NOT_AN_ADDRESS) or domain in _PLACEHOLDER_DOMAINS:
            continue
        if email not in found:
            found.append(email)
    return found[:_MAX_CONTACTS]
