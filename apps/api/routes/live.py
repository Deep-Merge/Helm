"""Live discovery stream for the desktop app (see services/live_poller.py)."""

import asyncio
import json

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import StreamingResponse

from auth import AuthContext, get_auth
from services import live_poller

router = APIRouter(prefix="/live", tags=["live"])

HEARTBEAT_SEC = 15


def _poller_for(auth: AuthContext) -> live_poller.LivePoller:
    poller = live_poller.poller
    if not poller or poller.user_id != auth.user_id:
        raise HTTPException(status_code=404, detail="Live discovery is not running")
    return poller


@router.get("/status")
async def live_status(auth: AuthContext = Depends(get_auth)):
    return _poller_for(auth).status()


@router.get("/events")
async def live_events(request: Request, auth: AuthContext = Depends(get_auth)):
    """Server-sent events: `projects` when new ones are saved, `status` after each check."""
    poller = _poller_for(auth)
    queue = poller.subscribe()

    async def stream():
        try:
            yield f"event: status\ndata: {json.dumps(poller.status(), default=str)}\n\n"
            while not await request.is_disconnected():
                try:
                    yield await asyncio.wait_for(queue.get(), timeout=HEARTBEAT_SEC)
                except TimeoutError:
                    yield ": keep-alive\n\n"
        finally:
            poller.unsubscribe(queue)

    return StreamingResponse(
        stream(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )
