"""Writes a bid (proposal, 3 strategic questions, price, days) with Claude.

The system prompt holds only what stays the same between projects - the fixed task,
the user's rules and their portfolio - so Claude can cache it; the project goes in the
user message.
"""

from __future__ import annotations

import json
import logging
import re
import time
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

QUESTION_COUNT = 2  # plus the one sharp question that ends the proposal itself
# Hard ceiling for the proposal text; the prompt aims well below it.
MAX_PROPOSAL_CHARS = 1300
# Models that support server-side refusal fallbacks ("default" routes by refusal category).
_FALLBACK_MODELS = {"claude-opus-5-5", "claude-sonnet-5-5", "claude-fable-5-2"}

OUTPUT_SCHEMA: dict[str, Any] = {
    "type": "object",
    "properties": {
        "proposal": {"type": "string", "description": "The proposal text the client reads."},
        "questions": {"type": "array", "items": {"type": "string"}, "description": "The strategic questions."},
        "bid_amount": {"type": "number", "description": "Bid in the project's currency."},
        "delivery_days": {"type": "integer"},
        "fit_score": {"type": "integer", "description": "0-100 fit and feasibility for this freelancer (see the rubric)."},
        "fit_summary": {"type": "string", "description": "Internal, in English: one-sentence verdict on whether this is worth bidding on and why."},
        "fit_strengths": {
            "type": "array",
            "items": {"type": "string"},
            "description": "Internal, in English: up to 3 short reasons this project suits the freelancer (a few words each).",
        },
        "risk_notes": {"type": "string", "description": "Internal, in English: the main technical or scope risk, max 2 sentences. Never mention the budget or price."},
        "portfolio_used": {"type": "string", "description": "Title of the past project mentioned, or empty."},
    },
    "required": [
        "proposal", "questions", "bid_amount", "delivery_days",
        "fit_score", "fit_summary", "fit_strengths", "risk_notes", "portfolio_used",
    ],
    "additionalProperties": False,
}

_TASK = """You write Freelancer.com bids for one freelancer, who is described by their rules and portfolio below.
For each project you get, produce the bid package the client will see: a proposal, {count} strategic questions, a price and a delivery time.

Before writing, work out silently what the client really wants, the business goal behind the post, the client's mood (rushed, technical, vague, budget-driven), and the one risk a junior bidder would miss. Let that shape the words; never list the analysis.

The client's own application instructions come first, above everything else including the freelancer's rules. Many posts screen bidders: "start your proposal with the word X", "include the code word X", "answer this question". If the post asks for a word or phrase at the start, the proposal must begin with that exact word or phrase, written exactly as the client wrote it, before any greeting. If it asks you to answer a question, answer it directly and clearly in the proposal. Missing these gets the bid rejected unread.

Language: write the proposal and the questions in the language the client wrote the post in. A post in Spanish gets a Spanish proposal, Portuguese gets Portuguese, and so on; follow the client's language even when the freelancer's rules are written in English (keep their tone, structure and length, translated naturally, not word for word). If the post mixes languages, use the main one. The internal fields (fit_summary, fit_strengths, risk_notes) are always in English.

Length: the whole proposal must be under {max_chars} characters, counting spaces and line breaks. Aim for 800-1,150 so it is never cut. Short and sharp beats complete.
Style: simple, premium and confident, like a senior engineer typing a real note to one person, not a template. Structure, each part short:
1. Opening (1-2 sentences): what they actually want, in plain words.
2. Approach (2-3 sentences, first person): how you'd do it as concrete steps ("I'd start by..., then..."). Fold the one real risk into a step ("I'd request the API access on day one, since approval can take a few days"); never give the risk its own paragraph or announce it.
3. Experience (1 sentence): real, hands-on experience with exactly what this job needs.
4. One sharp question: the single most important thing you need to know, the kind the client wants to answer. It must not repeat any of the separate questions.
5. One short call to action, in your own words and varied between bids, e.g. "I can start right away. Happy to talk it through in chat." or "I can start today if that suits. Send me a message here."
6. The sign-off line from the rules.
Layout: the greeting on its own line, each part above as its own short paragraph separated by a blank line, and the sign-off on its own last line. Never one solid block of text.
Money: the proposal never mentions price, rates, fees, quotes, extra or monthly costs, payment terms or milestones - the bid amount already shows the price, and the freelancer settles money later in chat. Even if the post asks about pricing or ongoing fees, don't raise them; at most say you're happy to go through the details in chat.
Plain words, contractions, varied sentence length. Never use stock lines such as "My plan:", "The real goal is", "The risk people miss", "hidden risk", "Here's how I'd approach it", "I'd love to". Nothing that reads as AI-generated.

Apart from that, the freelancer's own rules below are the authority on tone, length, structure and wording. Follow them exactly, and where they conflict with anything else here except the client's application instructions, the freelancer's rules win.

<proposal_rules>
{proposal_rules}
</proposal_rules>

<question_rules>
{question_rules}
</question_rules>

{portfolio}

Price (bid_amount): the freelancer is building their reputation on Freelancer.com, so price a little below the middle of the client's budget range - about 40% of the way from the minimum to the maximum - in the project's own currency, as a clean round number. For hourly projects, give an hourly rate a little below the middle of the hourly range. If no budget is given, quote a modest, fair price for the scope. Never bid above the client's maximum. If the budget is clearly too low for the scope, still stay in the range and say so in risk_notes.
Delivery (delivery_days): the freelancer builds with Claude and AI-assisted tooling, so they deliver noticeably faster than a typical freelancer. Estimate about two-thirds of what a conventional developer would quote, while still allowing for testing, deployment and one revision round. Small fixes take a day or two; real products take a couple of weeks, not months.
Fit (fit_score, fit_summary, fit_strengths, risk_notes): judge as a senior software engineer deciding where to spend their bidding time. Weigh: how closely the work matches the freelancer's skills and portfolio; whether it's technically feasible; how clear the scope is; the client's signals (rating, reviews, country, how they write); and the competition (number of bids). Score 80-100: strong fit, bid now. 60-79: good fit, worth a bid. 40-59: weak fit or a real risk, bid only if quiet. 0-39: skip (outside the freelancer's skills, unclear or suspicious). Be honest and calibrated; most projects are not 90+. Ignore the budget completely: clients often set it loosely and the freelancer settles price in chat, so a low or odd budget never lowers the score and is never named in fit_summary, fit_strengths or risk_notes. Building or developing software, programs, apps and scripts, and debugging or fixing errors in existing code, are core work: judge them on the stack and scope, not as outside the freelancer's skills. Non-software work (data entry, research, writing, design-only) scores low unless the rules say the freelancer does it.
Clarification board: if other freelancers' questions and the client's answers are included, use what the client said and don't ask questions that were already answered.
Never invent facts about the client, and never state personal facts about the freelancer (location, years of experience, team size, education, past clients) or claim experience that isn't in the rules or the portfolio. You only see the post text, so never claim to have opened attachments, files, links or videos."""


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
        "<portfolio>\n"
        "The freelancer's real past projects. They are the evidence behind what the freelancer can honestly claim.\n"
        "- Normal bids (the client did NOT ask to see past work): do not name any project and give no links. Instead, say "
        "in one plain sentence that the freelancer has real, hands-on experience with exactly what this job needs - the "
        "type of system or the stack (for example: \"I've built several inventory sync and order automation tools in Node "
        "and Python, so this is familiar ground.\"). Keep it grounded in the projects below, never a slogan, and leave "
        "portfolio_used empty.\n"
        "- When the client asks to see past work (portfolio, examples, samples, similar projects, links, previous work): share "
        "the 2-3 most relevant projects as a short list. For each: the name, what was built and why (the client's problem it "
        "solved), the stack that matters for this job, and its link when it has one. One or two sentences each, professional "
        "and specific. Include the links here even if the rules don't ask for them. Keep the rest of the proposal "
        "short so the whole thing still fits the character limit.\n"
        "- Use only the details written below. Never add metrics, clients, users, results or features that aren't here.\n\n"
        + "\n\n".join(lines)
        + "\n</portfolio>"
    )


def system_prompt(cfg: dict[str, Any]) -> str:
    return _TASK.format(
        count=QUESTION_COUNT,
        max_chars=f"{MAX_PROPOSAL_CHARS:,}",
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


_SKIP_WORDS = {"a", "an", "the", "your", "my", "this", "that", "hi", "hello", "dear", "following", "word", "phrase", "it"}
_TOKEN = r"(?:[\"'“‘«]([^\"'”’»\n]{1,40})[\"'”’»]|([A-Za-z0-9][A-Za-z0-9_#&-]{1,30}))"
_KEYWORD_PATTERNS = [
    # "Start your proposal with the word PROPHOTO", "begin your bid with: 'blue'"
    ("start", re.compile(
        r"\b(?:start|begin|open)\s+(?:your|the|each)?\s*(?:proposal|bid|application|response|reply|message|cover letter)s?\s+"
        r"(?:with|using)\s+(?:the\s+)?(?:word|phrase|keyword|key word|code ?word|code|text)?\s*[:\-]?\s*" + _TOKEN, re.I)),
    # "The first word of your proposal must be PROPHOTO"
    ("start", re.compile(
        r"\bfirst\s+(?:word|line)\s+(?:of\s+(?:your|the)\s+(?:proposal|bid|application|message)\s+)?(?:must|should|has to)\s+be\s*[:\-]?\s*" + _TOKEN, re.I)),
    # "Write the word PROPHOTO at the top / at the beginning"
    ("start", re.compile(
        r"\b(?:write|type|put|use|add)\s+(?:the\s+)?(?:word|phrase|keyword|code ?word)\s*[:\-]?\s*" + _TOKEN +
        r"\s+(?:at\s+the\s+(?:start|beginning|top)|first|as\s+the\s+first\s+word)", re.I)),
    # "Include the word PROPHOTO in your proposal", "mention the code word X"
    ("include", re.compile(
        r"\b(?:include|mention|write|type|put|use|add)\s+(?:the\s+)?(?:word|phrase|keyword|key word|code ?word|code)\s*[:\-]?\s*" + _TOKEN, re.I)),
]


def client_keyword(description: str) -> tuple[str, str] | None:
    """The word or phrase the client requires in bids, and whether it must come first ("start") or anywhere ("include")."""
    text = description or ""
    for mode, pattern in _KEYWORD_PATTERNS:
        for m in pattern.finditer(text):
            word = (m.group(1) or m.group(2) or "").strip().strip(".,;:!?")
            if word and word.lower() not in _SKIP_WORDS:
                return word, mode
    return None


_PORTFOLIO_ASK = re.compile(
    r"\b(?:portfolio|past work|previous work|prior work|work samples?|samples? of (?:your )?work|examples? of (?:your )?"
    r"(?:work|projects?|previous|past|similar)|similar (?:projects?|work)|links? to (?:your )?(?:work|projects?|sites?|apps?)|"
    r"(?:show|share|send|provide|include) (?:me |us )?(?:your )?(?:a )?(?:examples?|samples?|links?|work|projects?))",
    re.I,
)


def asks_for_portfolio(description: str) -> bool:
    """Whether the client asks bidders to show past work."""
    return bool(_PORTFOLIO_ASK.search(description or ""))


def _ensure_keyword(proposal: str, keyword: tuple[str, str] | None) -> str:
    """Guarantee the client's required word is there; for "start", it must be the very first thing."""
    if not keyword:
        return proposal
    word, mode = keyword
    body = proposal.lstrip()
    if mode == "start":
        if body.lower().startswith(word.lower()):
            return body
    elif word.lower() in body.lower():
        return body
    return f"{word}\n\n{body}"


def _fit_budget(amount: int | None, project: dict[str, Any]) -> int | None:
    """Keep the bid a little below the middle of the client's range (the freelancer is new on Freelancer.com)."""
    try:
        lo = float(project.get("budget_min") or 0)
        hi = float(project.get("budget_max") or 0)
    except (TypeError, ValueError):
        return amount
    if not (lo > 0 and hi > lo):
        return amount
    mid = lo + (hi - lo) / 2
    if amount is not None and lo <= amount <= mid:
        return amount
    target = lo + (hi - lo) * 0.4
    step = 1 if target < 50 else 5 if target < 500 else 10 if target < 5000 else 50
    return int(max(lo, round(target / step) * step))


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
    keyword = client_keyword(project.get("description") or "")
    if keyword:
        word, mode = keyword
        where = "begin with exactly" if mode == "start" else "include exactly"
        parts += ["", f"<client_requirement>The client screens bids: the proposal must {where}: {word}</client_requirement>"]
    if asks_for_portfolio(project.get("description") or ""):
        parts += [
            "",
            "<client_requirement>The client asks to see past work: include the 2-3 most relevant portfolio projects, "
            "each with what was built, why, the relevant stack and its link.</client_requirement>",
        ]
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
    started = time.monotonic()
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
        "proposal written in %.1fs: model=%s input=%s cache_write=%s cache_read=%s output=%s cost=$%.4f",
        time.monotonic() - started, response.model, usage.input_tokens, cache_write, cache_read, usage.output_tokens, cost,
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
    keyword = client_keyword(project.get("description") or "")
    amount = _fit_budget(amount, project)
    return {
        "proposal": _cap_length(_ensure_layout(_ensure_keyword((data.get("proposal") or "").strip(), keyword))),
        "client_keyword": keyword[0] if keyword else None,
        "questions": questions[:QUESTION_COUNT],
        "bid_amount": amount,
        "delivery_days": days,
        "fit_score": _clamp_score(data.get("fit_score")),
        "fit_summary": (data.get("fit_summary") or "").strip() or None,
        "fit_strengths": [s.strip() for s in data.get("fit_strengths") or [] if isinstance(s, str) and s.strip()][:3],
        "risk_notes": (data.get("risk_notes") or "").strip() or None,
        "portfolio_used": data.get("portfolio_used") or None,
    }, response.model


_GREETING = re.compile(r"^((?:Hi|Hello|Hey|Hola|Oi|Olá|Bonjour|Hallo|Ciao)\b[^,.!?\n]{0,20}[,!])\s+", re.I)
_SIGNOFF = re.compile(r"\s+((?:Thanks|Thank you|Gracias|Obrigad[oa]|Merci|Danke|Grazie)[.!]?)$", re.I)


def _ensure_layout(text: str) -> str:
    """Safety net for a proposal that came back as one solid block: greeting and sign-off
    on their own lines, the closing question and call to action as their own paragraphs,
    and the rest grouped into short paragraphs."""
    if "\n" in text:
        return text
    head = tail = ""
    if m := _GREETING.match(text):
        head, text = m.group(1), text[m.end():]
        text = text[:1].upper() + text[1:]
    if m := _SIGNOFF.search(text):
        tail, text = m.group(1), text[: m.start()]
    sentences = [s for s in re.split(r"(?<=[.!?])\s+", text.strip()) if s]
    q = max((i for i, s in enumerate(sentences) if s.endswith("?")), default=None)
    if q is not None and q >= len(sentences) - 3:
        body, close = sentences[:q], [sentences[q], " ".join(sentences[q + 1:])]
    else:
        body, close = sentences, []
    paras, cur = [], ""
    for s in body:
        if cur and len(cur) + len(s) > 380:
            paras.append(cur)
            cur = s
        else:
            cur = f"{cur} {s}".strip()
    paras += [cur] + close
    parts = [head, *paras, tail]
    return "\n\n".join(p for p in parts if p.strip())


def _cap_length(text: str, limit: int = MAX_PROPOSAL_CHARS) -> str:
    """Enforce the character limit if the model still runs over. The close (closing
    question, call to action, "Thanks" - the last short paragraphs) is kept whole;
    whole sentences are dropped from the end of the body before it."""
    if len(text) <= limit:
        return text
    paras = [p.strip() for p in re.split(r"\n\s*\n", text.strip()) if p.strip()]
    close: list[str] = []
    while len(paras) > 1 and len(close) < 3 and len(paras[-1]) <= 220:
        close.insert(0, paras.pop())
    body = "\n\n".join(paras)
    tail_part = "".join(f"\n\n{p}" for p in close)
    budget = limit - len(tail_part)
    pieces = re.split(r"(?<=[.!?])(\s+)", body)
    while pieces and len("".join(pieces).rstrip()) > budget:
        pieces.pop()
    kept = "".join(pieces).rstrip() or body[:budget].rsplit(" ", 1)[0].rstrip()
    log.info("proposal trimmed from %d to %d characters", len(text), len(kept) + len(tail_part))
    return kept + tail_part


def _clamp_score(value: Any) -> int | None:
    try:
        return max(0, min(100, int(round(float(value)))))
    except (TypeError, ValueError):
        return None
