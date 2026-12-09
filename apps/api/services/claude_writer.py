"""Writes a bid (proposal, 3 strategic questions, price, days) with Claude.

The system prompt holds only what stays the same between projects - the fixed task,
the user's rules and their portfolio - so Claude can cache it; the project goes in the
user message.
"""

from __future__ import annotations

import json
import logging
from typing import Any

import anthropic

from services import writer_settings
from services.ai import AIServiceError

# uvicorn configures this logger, so these lines reach the API log file.
log = logging.getLogger("uvicorn.error")

# $ per million tokens (input, output) for the cost line in the log.
_PRICES = {
    "claude-opus-5-5": (4.0, 20.0),
    "claude-fable-5-2": (8.0, 40.0),
    "claude-sonnet-5-5": (2.0, 10.0),
    "claude-haiku-5-5": (0.10, 0.50),
}

QUESTION_COUNT = 3
# Models that support server-side refusal fallbacks ("default" routes by refusal category).
_FALLBACK_MODELS = {"claude-opus-5-5", "claude-sonnet-5-5", "claude-fable-5-2"}

OUTPUT_SCHEMA: dict[str, Any] = {
    "type": "object",
    "properties": {
        "proposal": {"type": "string", "description": "The proposal text the client reads."},
        "questions": {"type": "array", "items": {"type": "string"}, "description": "The strategic questions."},
        "bid_amount": {"type": "number", "description": "Bid in the project's currency."},
        "delivery_days": {"type": "integer"},
        "fit_score": {"type": "integer", "description": "0-100: how well this project fits the freelancer."},
        "risk_notes": {"type": "string", "description": "Internal: main risk and any budget/timeline caveat, max 2 sentences."},
        "portfolio_used": {"type": "string", "description": "Title of the past project mentioned, or empty."},
    },
    "required": ["proposal", "questions", "bid_amount", "delivery_days", "fit_score", "risk_notes", "portfolio_used"],
    "additionalProperties": False,
}

_TASK = """You write Freelancer.com bids for one freelancer, who is described by their rules and portfolio below.
For each project you get, produce the bid package the client will see: a proposal, {count} strategic questions, a price and a delivery time.

Before writing, work out silently what the client really wants, the business goal behind the post, the client's mood (rushed, technical, vague, budget-driven), and the one risk a junior bidder would miss. Let that shape the words; never list the analysis.

The freelancer's own rules below are the authority on tone, length, structure and wording. Follow them exactly, and where they conflict with anything else here, the freelancer's rules win.

<proposal_rules>
{proposal_rules}
</proposal_rules>

<question_rules>
{question_rules}
</question_rules>

{portfolio}

Price (bid_amount): the honest market price a strong senior developer would charge to deliver this exact scope end to end, in the project's own currency, as a clean whole number. Don't compute it from a fixed rate, don't undercut, and don't pad. For hourly projects give the hourly rate. If the client's budget is clearly too low, still quote fairly and say so in risk_notes.
Delivery (delivery_days): the real number of calendar days to build, test, deploy and do one revision round for this scope - small fixes take days, real products take weeks.
Clarification board: if other freelancers' questions and the client's answers are included, use what the client said and don't ask questions that were already answered.
Never invent facts about the client or claim experience that isn't in the portfolio or the rules."""


def _portfolio_block(items: list[dict[str, Any]]) -> str:
    if not items:
        return "<portfolio>\n(No past projects added yet. Speak about experience in general terms; don't invent specific projects.)\n</portfolio>"
    lines = []
    for p in items:
        parts = [f"- {p['title']}"]
        if p.get("stack"):
            parts.append(f"  Stack: {p['stack']}")
        if p.get("summary"):
            parts.append(f"  What I built: {p['summary']}")
        if p.get("link"):
            parts.append(f"  Link: {p['link']}")
        lines.append("\n".join(parts))
    return (
        "<portfolio>\nThe freelancer's past projects. Mention at most one, and only when it genuinely matches this project. "
        "Include its link only if the rules ask for links.\n\n" + "\n\n".join(lines) + "\n</portfolio>"
    )


def system_prompt(cfg: dict[str, Any]) -> str:
    return _TASK.format(
        count=QUESTION_COUNT,
        proposal_rules=cfg["proposal_rules"],
        question_rules=cfg["question_rules"],
        portfolio=_portfolio_block(cfg["portfolio"]),
    )


def _board_text(project: dict[str, Any]) -> str:
    snap = project.get("raw_snapshot") or {}
    if isinstance(snap, str):
        try:
            snap = json.loads(snap)
        except ValueError:
            snap = {}
    board = ((snap.get("clarifications") or {}).get("board") or {}) if isinstance(snap, dict) else {}
    comments = board.get("comments") or []
    users = board.get("users") or {}
    if not comments:
        return ""

    def who(uid: Any) -> str:
        u = users.get(str(uid)) or {}
        return "Client" if u.get("is_client") else "Freelancer"

    lines = []
    for c in comments[:30]:
        lines.append(f"{who(c.get('user_id'))}: {str(c.get('message') or '').strip()[:600]}")
        for r in (c.get("replies") or [])[:5]:
            lines.append(f"  ↳ {who(r.get('user_id'))}: {str(r.get('message') or '').strip()[:600]}")
    return "\n".join(lines)


def user_message(project: dict[str, Any], direction: str | None) -> str:
    sign = project.get("bid_currency_sign") or "$"
    code = project.get("bid_currency_code") or "USD"
    facts = [
        f"Title: {project.get('title') or ''}",
        f"Budget: {project.get('budget_text') or 'Not specified'} ({project.get('budget_type') or 'unknown'} price, currency {code} {sign})",
        f"Skills: {', '.join(project.get('skills') or []) or 'Not specified'}",
    ]
    if project.get("client_country"):
        facts.append(f"Client country: {project['client_country']}")
    if project.get("bid_count") is not None:
        avg = f", average bid {sign}{round(float(project['bid_avg']))}" if project.get("bid_avg") else ""
        facts.append(f"Bids so far: {project['bid_count']}{avg}")
    parts = ["<project>", *facts, "", "Description:", (project.get("description") or "").strip(), "</project>"]
    board = _board_text(project)
    if board:
        parts += ["", "<clarification_board>", board, "</clarification_board>"]
    if direction and direction.strip():
        parts += ["", "<direction>", direction.strip(), "</direction>"]
    parts += ["", "Write the bid package for this project."]
    return "\n".join(parts)


def _error(exc: Exception) -> AIServiceError:
    if isinstance(exc, anthropic.AuthenticationError):
        return AIServiceError("Claude rejected the API key. Add a valid key in Settings → AI writer.", 400)
    if isinstance(exc, anthropic.PermissionDeniedError):
        return AIServiceError("This API key can't use the selected model. Pick another model in Settings.", 403)
    if isinstance(exc, anthropic.NotFoundError):
        return AIServiceError("The selected Claude model isn't available to this key. Pick another model in Settings.", 400)
    if isinstance(exc, anthropic.RateLimitError):
        return AIServiceError("Claude rate limit reached. Wait a moment and try again.", 429)
    if isinstance(exc, anthropic.BadRequestError):
        msg = getattr(exc, "message", "") or str(exc)
        if "credit balance" in msg.lower():
            return AIServiceError("Your Claude account is out of credits. Add credits at console.anthropic.com.", 402)
        return AIServiceError(f"Claude couldn't take this request: {msg}", 400)
    if isinstance(exc, anthropic.APIStatusError):
        return AIServiceError(f"Claude is having trouble ({exc.status_code}). Try again shortly.", 502)
    if isinstance(exc, anthropic.APIConnectionError):
        return AIServiceError("Couldn't reach Claude. Check your internet connection.", 502)
    return AIServiceError(f"Claude request failed: {exc}", 502)


def _client(key: str) -> anthropic.AsyncAnthropic:
    return anthropic.AsyncAnthropic(api_key=key, timeout=120.0)


async def check_key(key: str) -> None:
    """Cheap validity check: listing models costs no tokens."""
    try:
        await _client(key).models.list(limit=1)
    except Exception as exc:
        raise _error(exc) from exc


async def write_bid(project: dict[str, Any], direction: str | None = None) -> tuple[dict[str, Any], str]:
    key = writer_settings.api_key()
    if not key:
        raise AIServiceError("Add your Claude API key in Settings → AI writer to generate proposals.", 400)
    cfg = writer_settings.settings()
    model = cfg["model"]
    request: dict[str, Any] = {
        "model": model,
        "max_tokens": 16000,
        "system": [{"type": "text", "text": system_prompt(cfg), "cache_control": {"type": "ephemeral"}}],
        "messages": [{"role": "user", "content": user_message(project, direction)}],
        "output_config": {"effort": cfg["effort"], "format": {"type": "json_schema", "schema": OUTPUT_SCHEMA}},
    }
    client = _client(key)
    try:
        if model in _FALLBACK_MODELS:
            response = await client.beta.messages.create(
                **request, betas=["server-side-fallback-2026-07-01"], fallbacks="default",
            )
        else:
            response = await client.messages.create(**request)
    except Exception as exc:
        raise _error(exc) from exc

    if response.stop_reason == "refusal":
        raise AIServiceError("Claude declined to write a bid for this project.", 422)
    if response.stop_reason == "max_tokens":
        raise AIServiceError("Claude's answer was cut off. Try again, or pick a lower writing depth.", 502)
    texts = [b.text for b in response.content if b.type == "text"]
    if not texts:
        raise AIServiceError("Claude returned no proposal. Try again.", 502)
    try:
        data = json.loads(texts[-1])
    except ValueError as exc:
        raise AIServiceError("Claude's answer couldn't be read. Try again.", 502) from exc

    usage = response.usage
    cache_read = getattr(usage, "cache_read_input_tokens", 0) or 0
    cache_write = getattr(usage, "cache_creation_input_tokens", 0) or 0
    p_in, p_out = _PRICES.get(model, (0.0, 0.0))
    cost = (usage.input_tokens * p_in + cache_write * p_in * 1.25 + cache_read * p_in * 0.1 + usage.output_tokens * p_out) / 1_000_000
    log.info(
        "proposal written: model=%s input=%s cache_write=%s cache_read=%s output=%s cost=$%.4f",
        response.model, usage.input_tokens, cache_write, cache_read, usage.output_tokens, cost,
    )
    questions = [q.strip() for q in data.get("questions") or [] if isinstance(q, str) and q.strip()]
    try:
        amount = max(1, int(round(float(data.get("bid_amount") or 0)))) or None
    except (TypeError, ValueError):
        amount = None
    try:
        days = max(1, int(data.get("delivery_days") or 0)) or None
    except (TypeError, ValueError):
        days = None
    return {
        "proposal": (data.get("proposal") or "").strip(),
        "questions": questions[:QUESTION_COUNT],
        "bid_amount": amount,
        "delivery_days": days,
        "fit_score": data.get("fit_score"),
        "risk_notes": data.get("risk_notes"),
        "portfolio_used": data.get("portfolio_used") or None,
    }, response.model
