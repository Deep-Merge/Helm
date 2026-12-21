"""Settings for the AI proposal writer: Claude API key, model, writing rules and portfolio."""

from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from auth import AuthContext, get_auth
from services import claude_writer, writer_settings
from services.ai import AIServiceError

router = APIRouter(prefix="/settings/writer", tags=["writer"])


class KeyBody(BaseModel):
    value: str


class PortfolioItem(BaseModel):
    id: str | None = None
    title: str = ""
    summary: str = ""
    stack: str = ""
    link: str = ""


class WriterPatch(BaseModel):
    model: str | None = None
    effort: str | None = None
    proposal_rules: str | None = None
    question_rules: str | None = None
    question_count: int | None = None
    sign_name: str | None = None
    score_only: bool | None = None
    portfolio: list[PortfolioItem] | None = Field(default=None, max_length=60)


@router.get("")
async def get_writer(auth: AuthContext = Depends(get_auth)) -> dict[str, Any]:
    return writer_settings.public()


@router.patch("")
async def patch_writer(body: WriterPatch, auth: AuthContext = Depends(get_auth)) -> dict[str, Any]:
    patch = body.model_dump(exclude_none=True)
    if "portfolio" in patch:
        patch["portfolio"] = [p for p in patch["portfolio"]]
    writer_settings.update(patch)
    return writer_settings.public()


@router.put("/key")
async def save_key(body: KeyBody, auth: AuthContext = Depends(get_auth)) -> dict[str, Any]:
    try:
        key = writer_settings.normalize_key(body.value)
    except ValueError as exc:
        raise HTTPException(400, str(exc))
    try:
        await claude_writer.check_key(key)
    except AIServiceError as exc:
        # A network problem shouldn't block saving; a rejected key should.
        if exc.status_code in (400, 403):
            raise HTTPException(400, exc.message)
    writer_settings.set_api_key(key)
    return writer_settings.public()


@router.delete("/key")
async def remove_key(auth: AuthContext = Depends(get_auth)) -> dict[str, Any]:
    writer_settings.clear_api_key()
    return writer_settings.public()
