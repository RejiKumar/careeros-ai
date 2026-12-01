"""Deterministic ATS readiness rules and literal keyword matching.

Everything here is explainable and repeatable: no AI call, and every finding is
derived from text that is actually in the resume. The checks cover the content
the app extracted, not the visual layout of the uploaded file.
"""

from __future__ import annotations

import re

from app.ai.schemas import ResumeContent

from .schema import AtsCheckItem, CheckStatus

MAX_KEYWORDS = 25
_MAX_KEYWORD_CHARS = 60

_EMAIL = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
_MIN_PHONE_DIGITS = 7
_SUMMARY_WORDS = range(20, 121)
_MIN_SKILLS = 8
_MIN_BULLETS_PER_ROLE = 2
_MEASURABLE_SHARE = 0.3


def check_resume(content: ResumeContent) -> list[AtsCheckItem]:
    """Run every rule that applies to this resume."""
    checks = [
        _check_email(content),
        _check_phone(content),
        _check_location(content),
        _check_summary(content),
        _check_skills(content),
        _check_experience(content),
        _check_dates(content),
        _check_bullets(content),
        _check_measurable(content),
        _check_education(content),
    ]
    return [check for check in checks if check is not None]


def readiness_score(checks: list[AtsCheckItem]) -> int:
    """Points earned as a 0-100 share of the points available."""
    available = sum(check.max_points for check in checks)
    if available == 0:
        return 0
    return round(100 * sum(check.points for check in checks) / available)


def _item(check_id: str, label: str, status: CheckStatus, detail: str, weight: int) -> AtsCheckItem:
    points = {"pass": weight, "warn": weight // 2, "fail": 0}[status]
    return AtsCheckItem(
        id=check_id,
        label=label,
        status=status,
        detail=detail,
        points=points,
        max_points=weight,
    )


def _check_email(content: ResumeContent) -> AtsCheckItem:
    email = (content.contact.email or "").strip()
    if _EMAIL.match(email):
        return _item("email", "Email address", "pass", "A valid email address was found.", 10)
    detail = "The email address does not look valid." if email else "No email address was found."
    return _item("email", "Email address", "fail", detail, 10)


def _check_phone(content: ResumeContent) -> AtsCheckItem:
    digits = sum(char.isdigit() for char in content.contact.phone or "")
    if digits >= _MIN_PHONE_DIGITS:
        return _item("phone", "Phone number", "pass", "A phone number was found.", 10)
    return _item("phone", "Phone number", "fail", "No complete phone number was found.", 10)


def _check_location(content: ResumeContent) -> AtsCheckItem:
    if (content.contact.location or "").strip():
        return _item("location", "Location", "pass", "A location was found.", 5)
    return _item(
        "location",
        "Location",
        "warn",
        "No location was found. Many employers filter applicants by location.",
        5,
    )


def _check_summary(content: ResumeContent) -> AtsCheckItem:
    words = len((content.summary or "").split())
    if words == 0:
        return _item("summary", "Profile summary", "fail", "No summary section was found.", 10)
    if words in _SUMMARY_WORDS:
        return _item("summary", "Profile summary", "pass", f"The summary has {words} words.", 10)
    return _item(
        "summary",
        "Profile summary",
        "warn",
        f"The summary has {words} words. Aim for 20 to 120.",
        10,
    )


def _check_skills(content: ResumeContent) -> AtsCheckItem:
    count = len([skill for skill in content.skills if skill.strip()])
    if count >= _MIN_SKILLS:
        return _item("skills", "Skills section", "pass", f"{count} skills are listed.", 15)
    if count:
        return _item(
            "skills",
            "Skills section",
            "warn",
            f"Only {count} listed. Add any other skills you really have.",
            15,
        )
    return _item("skills", "Skills section", "fail", "No skills section was found.", 15)


def _check_experience(content: ResumeContent) -> AtsCheckItem:
    label = "Work experience"
    if not content.experience:
        if content.projects:
            return _item(
                "experience",
                label,
                "warn",
                "No work experience was found. Your projects are listed instead.",
                15,
            )
        return _item("experience", label, "fail", "No work experience or projects were found.", 15)
    incomplete = sum(
        1
        for role in content.experience
        if not (role.title or "").strip() or not role.organization.strip()
    )
    if incomplete:
        return _item(
            "experience",
            label,
            "warn",
            f"{incomplete} of {len(content.experience)} roles are missing a job title "
            "or employer name.",
            15,
        )
    return _item(
        "experience", label, "pass", "Every role has a job title and an employer name.", 15
    )


def _check_dates(content: ResumeContent) -> AtsCheckItem | None:
    total = len(content.experience)
    if total == 0:
        return None
    dated = sum(1 for role in content.experience if (role.start_date or "").strip())
    detail = f"{dated} of {total} roles have a start date."
    status: CheckStatus = "pass" if dated == total else "warn" if dated else "fail"
    return _item("dates", "Employment dates", status, detail, 10)


def _check_bullets(content: ResumeContent) -> AtsCheckItem | None:
    total = len(content.experience)
    if total == 0:
        return None
    detailed = sum(1 for role in content.experience if len(role.bullets) >= _MIN_BULLETS_PER_ROLE)
    detail = f"{detailed} of {total} roles have at least {_MIN_BULLETS_PER_ROLE} bullet points."
    has_any = any(role.bullets for role in content.experience)
    status: CheckStatus = "pass" if detailed == total else "warn" if has_any else "fail"
    return _item("bullets", "Role descriptions", status, detail, 10)


def _check_measurable(content: ResumeContent) -> AtsCheckItem | None:
    bullets = [bullet for role in content.experience for bullet in role.bullets]
    bullets += [bullet for project in content.projects for bullet in project.bullets]
    if not bullets:
        return None
    numbered = sum(1 for bullet in bullets if any(char.isdigit() for char in bullet))
    share = numbered / len(bullets)
    status: CheckStatus = "pass" if share >= _MEASURABLE_SHARE else "warn" if numbered else "fail"
    detail = f"{numbered} of {len(bullets)} bullet points include a number."
    if status != "pass":
        detail += " Add real figures where you have them."
    return _item("measurable", "Measurable results", status, detail, 10)


def _check_education(content: ResumeContent) -> AtsCheckItem:
    if content.education:
        return _item("education", "Education", "pass", "An education section was found.", 5)
    return _item("education", "Education", "warn", "No education section was found.", 5)


# -- keyword coverage ---------------------------------------------------------


def _normalise(text: str) -> str:
    return re.sub(r"[\s\-‐-―_]+", " ", text).strip().lower()


def contains_keyword(text: str, keyword: str) -> bool:
    """Whether ``keyword`` appears in ``text`` as a whole term.

    Boundaries treat ``+`` and ``#`` as part of a word, so "C" does not match
    "C++" or "C#". A trailing plural "s" is accepted ("API" matches "APIs").
    """
    needle = _normalise(keyword)
    if not needle:
        return False
    plural = "s?" if len(needle) >= 3 and needle[-1].isalpha() else ""
    pattern = rf"(?<![a-z0-9+#]){re.escape(needle)}{plural}(?![a-z0-9+#])"
    return re.search(pattern, _normalise(text)) is not None


def grounded_keywords(candidates: list[str], job_description: str) -> list[str]:
    """Keep only keywords that really appear in the job description, without duplicates."""
    seen: set[str] = set()
    kept: list[str] = []
    for candidate in candidates:
        keyword = candidate.strip()
        key = _normalise(keyword)
        if not key or len(keyword) > _MAX_KEYWORD_CHARS or key in seen:
            continue
        if not contains_keyword(job_description, keyword):
            continue
        seen.add(key)
        kept.append(keyword)
    return kept[:MAX_KEYWORDS]


def resume_text(content: ResumeContent) -> str:
    """The searchable text of a resume. Contact details are deliberately left out."""
    parts: list[str | None] = [content.summary, *content.skills]
    for role in content.experience:
        parts += [role.title, role.organization, *role.bullets]
    for project in content.projects:
        parts += [project.name, project.description, *project.bullets]
    for entry in content.education:
        parts += [entry.degree, entry.field_of_study, entry.institution]
    parts += [*content.certifications, *content.languages]
    # The separator stops a phrase matching across two unrelated entries.
    return " | ".join(part for part in parts if part)
