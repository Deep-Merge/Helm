"""Settings for the AI proposal writer, kept in a local file next to the desktop app's data.

Holds the Claude API key (never sent back to the app in full), the chosen model and
writing depth, the user's own rules for proposals and questions, and their portfolio of
past projects. Never stored in the database.
"""

from __future__ import annotations

import json
import os
import uuid
from pathlib import Path
from typing import Any

MODELS: list[dict[str, Any]] = [
    {
        "id": "claude-opus-5-5",
        "name": "Claude Opus 5.5",
        "tagline": "Best writing for most bids",
        "detail": "Sharp, natural proposals. The recommended default.",
        "price": "$4 / $20 per million tokens",
        "speed": "Balanced",
        "recommended": True,
    },
    {
        "id": "claude-fable-5-2",
        "name": "Claude Fable 5.2",
        "tagline": "Most capable",
        "detail": "Deepest reasoning for big, complex projects. Slower and the most expensive.",
        "price": "$8 / $40 per million tokens",
        "speed": "Slowest",
    },
    {
        "id": "claude-sonnet-5-5",
        "name": "Claude Sonnet 5.5",
        "tagline": "Fast and capable",
        "detail": "Quicker replies at half the price of Opus.",
        "price": "$2 / $10 per million tokens",
        "speed": "Fast",
    },
    {
        "id": "claude-haiku-5-5",
        "name": "Claude Haiku 5.5",
        "tagline": "Fastest and cheapest",
        "detail": "Near-instant drafts for high-volume bidding.",
        "price": "$0.10 / $0.50 per million tokens",
        "speed": "Fastest",
    },
]
MODEL_IDS = {m["id"] for m in MODELS}
DEFAULT_MODEL = "claude-opus-5-5"
EFFORTS = ("low", "medium", "high")
DEFAULT_EFFORT = "medium"

DEFAULT_PROPOSAL_RULES = """I'm a senior Australian full-stack software engineer (React, Next.js, Node, Python, PHP/Laravel, C#/.NET, AI integrations) who builds fast with AI-assisted tooling.
Good fits for me: developing web apps, desktop programs and backend software, APIs and integrations, automation, and debugging or fixing errors in existing code.
Write like me typing a real note to one client: plain, warm, direct and confident. Simple but professional, never stiff.
Start with "Hi," on its own line (after the client's required word, if the post asks for one).
The first two lines matter most: say their situation in their own words, then name the heart of the problem - the likely cause, or the part that usually goes wrong. Show I understand WHY they need it, not just the feature list.
Then the plan in plain future tense ("First I'll..., then I'll..., before handing over I'll..."), naming their actual tools and setup. The smaller the job, the shorter the plan.
One line of proof and availability, like "I've done a lot of X like this, and I can start right away." Don't name past projects unless the client asks for past work.
If the post asks bidders to include things (timeline, availability, experience, device, a price), answer each one briefly and plainly.
End with one sharp question only an expert would ask - ideally an either/or about their setup - then a short invite like "Message me and we can go through it."
Money: only if the post asks for a price, state my bid in one plain line. Never mention extra, monthly or later fees, or quotes for other work.
600-1,000 characters for most jobs, never over 1,300. Short paragraphs, plain text only: no markdown, bullets or emojis. Use contractions.
Never write "Please" - always "Pls".
No buzzwords or AI phrases: no "leverage", "seamless", "robust", "cutting-edge", "delve", "I'd love to", "I am the perfect fit", "look no further", "with over N years of experience"."""

DEFAULT_QUESTION_RULES = """Each one specific to this project and the kind of question that makes the client think "this person gets it".
Each should uncover a missing requirement that changes how the work is done: scope, data, access, integrations, timeline, or the business priority.
Don't repeat the question that ends the proposal.
One short sentence each. No numbering, no preamble."""

QUESTION_COUNTS = (1, 2, 3, 4)
DEFAULT_QUESTION_COUNT = 3
_NAME_LIMIT = 40

_TEXT_LIMIT = 8000
_PORTFOLIO_LIMIT = 60


def _path() -> Path:
    base = os.environ.get("HELM_DATA_DIR") or os.path.join(
        os.environ.get("LOCALAPPDATA") or str(Path.home()), "com.helm.desktop"
    )
    return Path(base) / "writer_settings.json"


def _read() -> dict[str, Any]:
    try:
        data = json.loads(_path().read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else {}
    except (OSError, ValueError):
        return {}


def _write(data: dict[str, Any]) -> None:
    p = _path()
    p.parent.mkdir(parents=True, exist_ok=True)
    tmp = p.with_suffix(".tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
    tmp.replace(p)


def api_key() -> str | None:
    return _read().get("api_key") or None


def set_api_key(value: str) -> None:
    data = _read()
    data["api_key"] = value
    _write(data)


def clear_api_key() -> None:
    data = _read()
    data.pop("api_key", None)
    _write(data)


def normalize_key(value: str) -> str:
    v = value.strip().strip('"').strip("'")
    if v.lower().startswith("anthropic_api_key="):
        v = v.split("=", 1)[1].strip()
    if not v.startswith("sk-ant-") or len(v) < 30 or any(c.isspace() for c in v):
        raise ValueError("That doesn't look like a Claude API key. It starts with sk-ant-.")
    return v


def settings() -> dict[str, Any]:
    """Everything the writer needs, with defaults filled in."""
    data = _read()
    model = data.get("model") if data.get("model") in MODEL_IDS else DEFAULT_MODEL
    effort = data.get("effort") if data.get("effort") in EFFORTS else DEFAULT_EFFORT
    return {
        "model": model,
        "effort": effort,
        "proposal_rules": data.get("proposal_rules") or DEFAULT_PROPOSAL_RULES,
        "question_rules": data.get("question_rules") or DEFAULT_QUESTION_RULES,
        "portfolio": data.get("portfolio") or [],
        "question_count": data.get("question_count") if data.get("question_count") in QUESTION_COUNTS else DEFAULT_QUESTION_COUNT,
        # Name under "Thanks," in every proposal; empty means sign off with "Thanks" only.
        "sign_name": str(data.get("sign_name") or "").strip(),
        # Automatic writing (auto-write, Ctrl+click) only scores the fit; no proposal or questions.
        "score_only": data.get("score_only") is True,
    }


def public() -> dict[str, Any]:
    """What the app may see: no key, only whether one is set and its last characters."""
    key = api_key()
    return {
        "key_set": bool(key),
        "key_hint": key[-4:] if key else None,
        **settings(),
        "models": MODELS,
        "defaults": {"proposal_rules": DEFAULT_PROPOSAL_RULES, "question_rules": DEFAULT_QUESTION_RULES},
        "question_counts": list(QUESTION_COUNTS),
    }


def _clean_portfolio(items: list[dict[str, Any]]) -> list[dict[str, Any]]:
    out = []
    for item in items[:_PORTFOLIO_LIMIT]:
        title = str(item.get("title") or "").strip()[:200]
        if not title:
            continue
        out.append({
            "id": str(item.get("id") or uuid.uuid4()),
            "title": title,
            "summary": str(item.get("summary") or "").strip()[:2000],
            "stack": str(item.get("stack") or "").strip()[:300],
            "link": str(item.get("link") or "").strip()[:500],
        })
    return out


def update(patch: dict[str, Any]) -> None:
    data = _read()
    if patch.get("model") in MODEL_IDS:
        data["model"] = patch["model"]
    if patch.get("effort") in EFFORTS:
        data["effort"] = patch["effort"]
    for field in ("proposal_rules", "question_rules"):
        if field in patch and patch[field] is not None:
            text = str(patch[field]).strip()[:_TEXT_LIMIT]
            # Empty means "back to the default".
            data[field] = text or None
    if patch.get("question_count") in QUESTION_COUNTS:
        data["question_count"] = patch["question_count"]
    if "sign_name" in patch and patch["sign_name"] is not None:
        data["sign_name"] = " ".join(str(patch["sign_name"]).split())[:_NAME_LIMIT]
    if isinstance(patch.get("score_only"), bool):
        data["score_only"] = patch["score_only"]
    if isinstance(patch.get("portfolio"), list):
        data["portfolio"] = _clean_portfolio(patch["portfolio"])
    _write(data)
