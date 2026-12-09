"""Freelancer login (for reads that need one) and the project clarification board."""

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from auth import AuthContext, get_auth
from services import freelancer_clarification as clar
from services import freelancer_login, store

router = APIRouter(tags=["freelancer"])


class LoginBody(BaseModel):
    value: str


@router.get("/settings/freelancer-login")
async def login_status(auth: AuthContext = Depends(get_auth)):
    """Whether a login is saved and still accepted by Freelancer."""
    if not freelancer_login.get():
        return {"connected": False}
    try:
        me = await clar.check_login()
        return {"connected": True, "valid": True, **me}
    except clar.LoginExpired:
        return {"connected": True, "valid": False}
    except Exception as exc:  # network trouble: don't claim it's expired
        return {"connected": True, "valid": None, "error": str(exc) or "Freelancer unavailable"}


@router.put("/settings/freelancer-login")
async def save_login(body: LoginBody, auth: AuthContext = Depends(get_auth)):
    try:
        value = freelancer_login.normalize(body.value)
    except ValueError as exc:
        raise HTTPException(400, str(exc))
    previous = freelancer_login.get()
    freelancer_login.set_value(value)
    try:
        me = await clar.check_login()
    except clar.LoginExpired:
        # Keep whatever worked before rather than a value Freelancer rejects.
        if previous:
            freelancer_login.set_value(previous)
        else:
            freelancer_login.clear()
        raise HTTPException(400, "Freelancer didn't accept this login. Copy a fresh value and try again.")
    except Exception:
        me = {}
    return {"connected": True, "valid": True if me else None, **me}


@router.delete("/settings/freelancer-login")
async def remove_login(auth: AuthContext = Depends(get_auth)):
    freelancer_login.clear()
    return {"connected": False}


@router.get("/projects/{project_id}/clarifications")
async def project_clarifications(project_id: str, auth: AuthContext = Depends(get_auth)):
    """The project's clarification board. Problems come back as `error`, not HTTP errors."""
    project = store.get_project(auth.user_id, project_id, persistent=auth.persistent)
    if not project:
        raise HTTPException(404, "Project not found")
    try:
        return await clar.fetch_board(str(project["freelancer_project_id"]))
    except clar.LoginMissing:
        return {"error": "login_missing"}
    except clar.LoginExpired:
        return {"error": "login_expired"}
    except Exception as exc:
        return {"error": str(exc) or "Freelancer unavailable"}
