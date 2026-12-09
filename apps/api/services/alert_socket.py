"""Freelancer's live project alerts (the bell's "Project alerts"), over its notification socket.

Freelancer pushes a project to the skill channels it is posted in the moment it goes
live, about 10-15 s before it shows up in the public project list the poller reads.

The same socket also re-sends existing projects (reposts, resubmits), so callers must
treat an alert as new only when its project id is unknown.

Needs the user's Freelancer login (Settings). Read-only: it only subscribes and listens.
"""

from __future__ import annotations

import asyncio
import json
import logging
import random
import string
import time
from collections.abc import Awaitable, Callable
from typing import Any

import httpx
import websockets

from services import freelancer_login

log = logging.getLogger("helm.alerts")

SOCKET_HOST = "wss://notifications.freelancer.com"
JOBS_URL = "https://www.freelancer.com/api/projects/0.1/jobs/?compact=true"
SELF_URL = "https://www.freelancer.com/api/users/0.1/self/?jobs=true&compact=true"
RESUBSCRIBE_SEC = 300  # pick up filter / profile skill changes
NO_LOGIN_RETRY_SEC = 60


class AlertSocket:
    """Keeps one socket open; calls `on_project(alert_data)` for every project alert."""

    def __init__(
        self,
        on_project: Callable[[dict[str, Any]], Awaitable[None]],
        filter_skills: Callable[[], list[str]],
        on_state: Callable[[], None] = lambda: None,
    ):
        self.on_project = on_project
        self.filter_skills = filter_skills
        self.on_state = on_state
        self.task: asyncio.Task | None = None
        self._job_ids: dict[str, int] = {}
        self.state: dict[str, Any] = {
            "connected": False,
            "channels": 0,
            "last_alert_at": None,
            "alerts": 0,
            "error": None,
        }

    def start(self) -> None:
        self.task = asyncio.create_task(self._run(), name="alert-socket")

    async def stop(self) -> None:
        if self.task:
            self.task.cancel()

    # ---- channels ----------------------------------------------------------

    async def _channels(self, auth: str) -> list[int]:
        """Job ids of the Find filter's skills plus the profile's skills."""
        async with httpx.AsyncClient(timeout=20.0, headers={"User-Agent": "Mozilla/5.0"}) as client:
            if not self._job_ids:
                res = await client.get(JOBS_URL)
                res.raise_for_status()
                self._job_ids = {j["name"].strip().lower(): int(j["id"]) for j in res.json().get("result") or []}
            ids = {self._job_ids[s.strip().lower()] for s in self.filter_skills() if s.strip().lower() in self._job_ids}
            try:
                res = await client.get(SELF_URL, headers={"freelancer-auth-v2": auth})
                if res.status_code == 200:
                    ids |= {int(j["id"]) for j in (res.json().get("result") or {}).get("jobs") or [] if j.get("id")}
            except httpx.HTTPError:
                pass
        return sorted(ids)

    # ---- connection ----------------------------------------------------------

    def _set(self, **kw: Any) -> None:
        self.state.update(kw)
        self.on_state()

    async def _run(self) -> None:
        backoff = 2.0
        while True:
            auth = freelancer_login.get()
            if not auth:
                self._set(connected=False, error="No Freelancer login in Settings")
                await asyncio.sleep(NO_LOGIN_RETRY_SEC)
                continue
            try:
                await self._session(auth)
                backoff = 2.0
            except asyncio.CancelledError:
                raise
            except _LoginRejected:
                self._set(connected=False, error="Freelancer login expired")
                await asyncio.sleep(NO_LOGIN_RETRY_SEC)
            except Exception as exc:
                self._set(connected=False, error=f"Alert socket: {exc}" if str(exc) else "Alert socket disconnected")
                log.info("alert socket dropped: %s", exc)
                await asyncio.sleep(backoff + random.random())
                backoff = min(backoff * 2, 60.0)

    async def _session(self, auth: str) -> None:
        uid, hash2 = auth.split(";", 1)
        server = random.randint(100, 999)
        session = "".join(random.choices(string.ascii_lowercase + string.digits, k=8))
        url = f"{SOCKET_HOST}/{server}/{session}/websocket"

        async with websockets.connect(
            url, origin="https://www.freelancer.com", user_agent_header="Mozilla/5.0", open_timeout=15, ping_interval=None
        ) as ws:
            subscribed: list[int] = []
            next_resub = 0.0
            while True:
                raw = await asyncio.wait_for(ws.recv(), timeout=90)  # server heartbeats every ~25 s
                if raw == "o":
                    await _send(ws, {"channel": "auth", "body": {"hash2": hash2, "user_id": int(uid)}})
                    continue
                if raw == "h":
                    pass
                elif raw.startswith("c"):
                    raise ConnectionError(raw)
                elif raw.startswith("a"):
                    for item in json.loads(raw[1:]):
                        msg = json.loads(item) if isinstance(item, str) else item
                        channel = msg.get("channel")
                        body = msg.get("body")
                        if channel == "subscribe":
                            if body != "OK" and not isinstance(body, dict):
                                raise _LoginRejected()
                            if not subscribed:
                                subscribed = await self._subscribe(ws, auth)
                                next_resub = time.monotonic() + RESUBSCRIBE_SEC
                        elif channel == "user" and isinstance(body, dict) and body.get("type") == "project":
                            data = body.get("data") or {}
                            if data.get("id"):
                                self.state["alerts"] += 1
                                self.state["last_alert_at"] = time.time()
                                asyncio.create_task(self.on_project(data))
                if subscribed and time.monotonic() > next_resub:
                    subscribed = await self._subscribe(ws, auth, subscribed)
                    next_resub = time.monotonic() + RESUBSCRIBE_SEC

    async def _subscribe(self, ws: Any, auth: str, current: list[int] | None = None) -> list[int]:
        channels = await self._channels(auth)
        added = [c for c in channels if c not in (current or [])]
        if added:
            await _send(ws, {"channel": "channels", "body": {"channels": added}})
        self._set(connected=True, channels=len(channels), error=None)
        if not current:
            log.info("alert socket listening on %d skill channels", len(channels))
        return sorted(set(channels) | set(current or []))


class _LoginRejected(Exception):
    pass


async def _send(ws: Any, message: dict[str, Any]) -> None:
    # SockJS frames are a JSON array of JSON-encoded strings.
    await ws.send(json.dumps([json.dumps(message)]))
