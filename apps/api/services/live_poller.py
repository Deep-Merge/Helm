"""Live discovery: checks Freelancer for new projects every few seconds.

Why this is fast:
- A small "what's newest" request (ids and times only, no descriptions) runs
  every `DISCOVER_POLL_SEC` seconds over one kept-alive connection.
- Full details are fetched only for ids we have never seen, in one batch.
- New projects are saved and pushed straight to subscribers (the desktop UI's
  event stream), so nothing waits for the UI to poll.

Fastest path: with a Freelancer login saved in Settings, `AlertSocket` also listens to
Freelancer's live project alerts, which arrive the second a project is posted (about
10-15 s before the public list shows it). Alerts for project ids we already know
(reposts, resubmits) are ignored. The poller keeps running as the backup.

Budget: Freelancer allows 200 requests/minute and 1000/hour per IP for anonymous
calls (from its `ratelimit-limit` header). At 6 s that's 600/hour plus about one
detail request per new batch. A 429 pauses polling (Retry-After, else 10 min)
and doubles the interval for the next hour.
"""

from __future__ import annotations

import asyncio
import json
import logging
import time
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo
from typing import Any
from urllib.parse import urlencode

import httpx

from services.alert_socket import AlertSocket
from services.discover import (
    FREELANCER_BACKOFF_SEC,
    GLOBAL_DISCOVER_FP,
    _backend,
    _get_cursor,
    _set_cursor,
    _set_freelancer_backoff,
)
from services.freelancer_search import FREELANCER_API, map_freelancer_project
from services.project_filters import apply_project_filters

# uvicorn configures this logger, so catch-up lines reach the API log file.
log = logging.getLogger("uvicorn.error")

LATEST_PAGE_SIZE = 20
MAX_CATCHUP_PAGES = 5
DETAIL_BATCH = 50
ACTIVE_FILTER_NAME = "Desktop"
AUTO_SEEN_EVERY_SEC = 600
# Catch-up: after a start, sleep, network drop or pause longer than GAP_CATCHUP_SEC, every
# project posted since the last good check is fetched by time window (not "stop at the first
# known page": the live check saves the newest ones first, which would hide the gap).
GAP_CATCHUP_SEC = 120
CATCHUP_OVERLAP_SEC = 600
CATCHUP_PAGE_SIZE = 50
CATCHUP_MAX_PAGES = 40
CATCHUP_DEFAULT_LOOKBACK_SEC = 12 * 3600  # first run, nothing recorded yet
CATCHUP_MAX_LOOKBACK_SEC = 24 * 3600
CATCHUP_RETRY_SEC = 60
HEADERS = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Helm/0.1"}


class RateLimited(Exception):
    def __init__(self, retry_after: int):
        super().__init__(f"rate limited for {retry_after}s")
        self.retry_after = retry_after


def active_filters(backend: Any, user_id: str) -> dict[str, Any] | None:
    """The desktop Find page's current filters (saved as the "Desktop" preset)."""
    if not hasattr(backend, "list_saved_filters"):
        return None
    for row in backend.list_saved_filters(user_id):
        if row.get("name") == ACTIVE_FILTER_NAME:
            filters: dict[str, Any] = {
                "q": row.get("q") or None,
                "exclude_countries": row.get("countries") or [],
                "skills": row.get("skills") or [],
                "min_budget": row.get("min_budget"),
                "max_budget": row.get("max_budget"),
                "hourly_min": row.get("min_hourly"),
                "hourly_max": row.get("max_hourly"),
            }
            if row.get("budget_type") in ("fixed", "hourly"):
                filters["budget_type"] = row["budget_type"]
            if row.get("days"):
                filters["days"] = row["days"]
            return filters
    return None


class LivePoller:
    def __init__(self, user_id: str, interval: float):
        self.user_id = user_id
        self.base_interval = max(3.0, interval)
        self.interval = self.base_interval
        self.slow_until = 0.0
        self.backend = _backend(True)
        self.known: set[str] = set()
        self.subscribers: set[asyncio.Queue[str]] = set()
        self.client: httpx.AsyncClient | None = None
        self.task: asyncio.Task | None = None
        self.inflight: set[str] = set()  # ids being fetched/saved right now (poller or socket)
        self.next_auto_seen = 0.0
        # Start of a window still to be caught up (None when Helm has seen everything).
        self.catchup_from: datetime | None = None
        self.next_catchup_try = 0.0
        self.last_ok: datetime | None = None  # wall clock of the last successful check
        self.alerts = AlertSocket(self._on_alert, self._filter_skills, lambda: self._publish("status", self.status()))
        self.state: dict[str, Any] = {
            "running": False,
            "interval_sec": self.base_interval,
            "last_check_at": None,
            "last_new_at": None,
            "last_error": None,
            "paused_until": None,
            "checks": 0,
            "ratelimit_remaining": None,
            "catching_up": None,  # {"since", "gap_sec"} while a catch-up runs
            "last_catch_up": None,  # {"at", "since", "gap_sec", "recovered"}
        }

    # ---- lifecycle -------------------------------------------------------

    def start(self) -> None:
        self.task = asyncio.create_task(self._run(), name="live-poller")

    async def stop(self) -> None:
        await self.alerts.stop()
        if self.task:
            self.task.cancel()
        if self.client:
            await self.client.aclose()

    # ---- subscribers -----------------------------------------------------

    def subscribe(self) -> asyncio.Queue[str]:
        q: asyncio.Queue[str] = asyncio.Queue(maxsize=100)
        self.subscribers.add(q)
        return q

    def unsubscribe(self, q: asyncio.Queue[str]) -> None:
        self.subscribers.discard(q)

    def _publish(self, event: str, data: dict[str, Any]) -> None:
        message = f"event: {event}\ndata: {json.dumps(data, default=str)}\n\n"
        for q in list(self.subscribers):
            try:
                q.put_nowait(message)
            except asyncio.QueueFull:
                pass  # a stalled client misses events; it refetches on reconnect

    def status(self) -> dict[str, Any]:
        return {**self.state, "alerts": dict(self.alerts.state)}

    # ---- loop ------------------------------------------------------------

    async def _run(self) -> None:
        self.state["running"] = True
        self.client = httpx.AsyncClient(timeout=15.0, headers=HEADERS, http2=False)
        self.known = await asyncio.to_thread(self.backend.get_known_freelancer_ids, self.user_id)
        self.alerts.start()  # known ids are loaded, so alerts can be told apart from reposts
        # Cover the time Helm was closed: from the last good check (saved in the database).
        now = datetime.now(timezone.utc)
        last = await asyncio.to_thread(_get_cursor, self.backend, self.user_id, GLOBAL_DISCOVER_FP)
        self.catchup_from = last or now - timedelta(seconds=CATCHUP_DEFAULT_LOOKBACK_SEC)
        while True:
            started = time.monotonic()
            now = datetime.now(timezone.utc)
            # The PC slept, the network dropped or Freelancer paused us: catch up on that gap.
            if self.last_ok and self.catchup_from is None and (now - self.last_ok).total_seconds() > GAP_CATCHUP_SEC:
                self.catchup_from = self.last_ok
            try:
                if self.catchup_from is not None and time.monotonic() >= self.next_catchup_try:
                    try:
                        await self._catch_up(self.catchup_from)
                        self.catchup_from = None
                    except (RateLimited, asyncio.CancelledError):
                        raise
                    except Exception as exc:  # keep the live check going; retry the window soon
                        log.warning("catch-up failed, retrying in %ss: %s", CATCHUP_RETRY_SEC, exc)
                        self.next_catchup_try = time.monotonic() + CATCHUP_RETRY_SEC
                        self.state["catching_up"] = None
                await self._check()
                self.last_ok = datetime.now(timezone.utc)
                self.state["last_error"] = None
            except RateLimited as exc:
                self._pause(exc.retry_after)
                await asyncio.sleep(exc.retry_after)
                continue
            except asyncio.CancelledError:
                raise
            except Exception as exc:  # network blips: report, keep going
                self.state["last_error"] = _describe(exc)
                self._publish("status", self.status())
                await asyncio.sleep(10)
                continue
            if time.monotonic() >= self.next_auto_seen:
                self.next_auto_seen = time.monotonic() + AUTO_SEEN_EVERY_SEC
                await self._auto_seen()
            if self.slow_until and time.monotonic() > self.slow_until:
                self.interval, self.slow_until = self.base_interval, 0.0
                self.state["interval_sec"] = self.interval
            await asyncio.sleep(max(0.0, self.interval - (time.monotonic() - started)))

    async def _catch_up(self, since: datetime) -> None:
        """Fetch every project posted since `since` that Helm doesn't have.

        Pages through the newest-first list with a `from_time` window and skips known ids
        instead of stopping at them. Freelancer's order isn't strictly by post time, so it
        stops only when a whole page is older than the window (or the list ends).
        """
        now = datetime.now(timezone.utc)
        cutoff = max(since - timedelta(seconds=CATCHUP_OVERLAP_SEC), now - timedelta(seconds=CATCHUP_MAX_LOOKBACK_SEC))
        cutoff_ts = cutoff.timestamp()
        gap_sec = int((now - since).total_seconds())
        self.state["catching_up"] = {"since": since.isoformat(), "gap_sec": gap_sec}
        self._publish("status", self.status())

        new_ids: list[str] = []
        pages = 0
        for page in range(CATCHUP_MAX_PAGES):
            params = urlencode({
                "limit": CATCHUP_PAGE_SIZE,
                "offset": page * CATCHUP_PAGE_SIZE,
                "sort_field": "time_submitted",
                "from_time": int(cutoff_ts),
                "compact": "true",
            })
            result = await self._get(f"{FREELANCER_API}?{params}")
            projects = [p for p in result.get("projects") or [] if isinstance(p, dict) and p.get("id")]
            pages += 1
            if not projects:
                break
            for p in projects:
                pid = str(p["id"])
                posted = float(p.get("time_submitted") or 0)
                if posted >= cutoff_ts and pid not in self.known and pid not in self.inflight and pid not in new_ids:
                    new_ids.append(pid)
            if len(projects) < CATCHUP_PAGE_SIZE or all(float(p.get("time_submitted") or 0) < cutoff_ts for p in projects):
                break

        stored: list[dict[str, Any]] = []
        if new_ids:
            self.inflight.update(new_ids)
            try:
                items = await self._details(new_ids)
                stored = await asyncio.to_thread(self._save, items)
            finally:
                self.inflight.difference_update(new_ids)
            if stored:
                self.state["last_new_at"] = now.isoformat()
                self._announce(stored, recovered=True)

        await asyncio.to_thread(_set_cursor, self.backend, self.user_id, GLOBAL_DISCOVER_FP, now)
        self.state["catching_up"] = None
        self.state["last_catch_up"] = {"at": now.isoformat(), "since": since.isoformat(), "gap_sec": gap_sec, "recovered": len(stored)}
        self._publish("status", self.status())
        log.info("caught up on %d min: %d pages, %d new projects saved", gap_sec // 60, pages, len(stored))

    def _pause(self, seconds: int) -> None:
        self.interval = min(self.base_interval * 2, 60.0)
        self.slow_until = time.monotonic() + 3600
        self.state["interval_sec"] = self.interval
        until = datetime.now(timezone.utc).timestamp() + seconds
        self.state["paused_until"] = datetime.fromtimestamp(until, timezone.utc).isoformat()
        self.state["last_error"] = f"Freelancer asked us to slow down; paused for {max(1, seconds // 60)} min."
        _set_freelancer_backoff(self.backend, self.user_id, seconds)
        self._publish("status", self.status())

    async def _get(self, url: str) -> dict[str, Any]:
        assert self.client is not None
        res = await self.client.get(url)
        remaining = res.headers.get("ratelimit-remaining")
        if remaining and remaining.isdigit():
            self.state["ratelimit_remaining"] = int(remaining)
        if res.status_code == 429:
            retry = res.headers.get("retry-after")
            raise RateLimited(int(retry) if retry and retry.isdigit() else FREELANCER_BACKOFF_SEC)
        res.raise_for_status()
        payload = res.json()
        if payload.get("status") != "success":
            raise RuntimeError("Freelancer returned an error")
        return payload.get("result") or {}

    async def _latest_ids(self, offset: int) -> list[str]:
        params = urlencode({"limit": LATEST_PAGE_SIZE, "offset": offset, "sort_field": "time_submitted", "compact": "true"})
        result = await self._get(f"{FREELANCER_API}?{params}")
        return [str(p["id"]) for p in result.get("projects") or [] if isinstance(p, dict) and p.get("id")]

    async def _details(self, ids: list[str]) -> list[dict[str, Any]]:
        items: list[dict[str, Any]] = []
        for i in range(0, len(ids), DETAIL_BATCH):
            params: list[tuple[str, str]] = [
                ("full_description", "true"),
                ("job_details", "true"),
                ("owner_info", "true"),
                ("location_details", "true"),
            ] + [("projects[]", pid) for pid in ids[i : i + DETAIL_BATCH]]
            result = await self._get(f"https://www.freelancer.com/api/projects/0.1/projects/?{urlencode(params)}")
            items += [map_freelancer_project(p) for p in result.get("projects") or [] if isinstance(p, dict) and p.get("id")]
        return items

    async def _check(self) -> None:
        new_ids: list[str] = []
        for page in range(MAX_CATCHUP_PAGES):
            ids = await self._latest_ids(page * LATEST_PAGE_SIZE)
            fresh = [i for i in ids if i not in self.known and i not in self.inflight and i not in new_ids]
            new_ids += fresh
            # Keep paging only while the whole page was new (more may be hidden behind it).
            if not ids or len(fresh) < len(ids):
                break

        now = datetime.now(timezone.utc)
        self.state["checks"] += 1
        self.state["last_check_at"] = now.isoformat()
        self.state["paused_until"] = None

        if new_ids:
            self.inflight.update(new_ids)
            try:
                items = await self._details(new_ids)
                stored = await asyncio.to_thread(self._save, items)
            finally:
                self.inflight.difference_update(new_ids)
            if stored:
                self.state["last_new_at"] = now.isoformat()
                self._announce(stored)
        if self.catchup_from is None:  # never skip past a window that still needs catching up
            await asyncio.to_thread(_set_cursor, self.backend, self.user_id, GLOBAL_DISCOVER_FP, now)
        self._publish("status", self.status())

    # ---- New tab housekeeping ----------------------------------------------

    async def _auto_seen(self) -> None:
        """New keeps only today's and yesterday's projects; older unopened ones become Seen."""
        if not hasattr(self.backend, "mark_old_new_as_seen"):
            return
        local_now = datetime.now(ZoneInfo("America/New_York"))  # Helm runs on Eastern Time
        yesterday = (local_now - timedelta(days=1)).replace(hour=0, minute=0, second=0, microsecond=0)
        try:
            moved = await asyncio.to_thread(self.backend.mark_old_new_as_seen, self.user_id, yesterday.isoformat())
        except Exception as exc:
            log.warning("auto-seen failed: %s", exc)
            return
        if moved:
            log.info("moved %d projects posted before %s to Seen", moved, yesterday.date())
            self._publish("projects", {"new": 0, "matching": []})  # the app refreshes its list and counts

    # ---- live alerts ------------------------------------------------------

    def _filter_skills(self) -> list[str]:
        return (active_filters(self.backend, self.user_id) or {}).get("skills") or []

    async def _on_alert(self, data: dict[str, Any]) -> None:
        """A project alert from the socket. Only unknown ids are new projects."""
        fid = str(data.get("id"))
        if fid in self.known or fid in self.inflight:
            return  # a repost/resubmit of something we have, or already being handled
        self.inflight.add(fid)
        try:
            items: list[dict[str, Any]] = []
            for attempt in range(3):  # the by-id lookup can lag the alert by a moment
                try:
                    items = await self._details([fid])
                except RateLimited:
                    break
                except Exception as exc:
                    log.info("alert %s details failed: %s", fid, exc)
                if items:
                    break
                await asyncio.sleep(1.5 * (attempt + 1))
            stored = await asyncio.to_thread(self._save, items) if items else []
        finally:
            self.inflight.discard(fid)
        if stored:
            self.state["last_new_at"] = datetime.now(timezone.utc).isoformat()
            self._announce(stored)
            self._publish("status", self.status())

    def _save(self, items: list[dict[str, Any]]) -> list[dict[str, Any]]:
        stored: list[dict[str, Any]] = []
        for item in items:
            fid = str(item["freelancer_project_id"])
            if fid in self.known:
                continue
            try:
                row = self.backend.upsert_project(self.user_id, {**item, "freelancer_project_id": fid})
            except Exception as exc:
                log.warning("save %s failed: %s", fid, exc)
                continue
            self.known.add(fid)
            if row:
                stored.append(row)
        if stored and hasattr(self.backend, "rebuild_user_project_skills"):
            self.backend.rebuild_user_project_skills(self.user_id)
        return stored

    def _announce(self, projects: list[dict[str, Any]], recovered: bool = False) -> None:
        filters = active_filters(self.backend, self.user_id)
        matching = apply_project_filters(projects, filters) if filters else projects
        self._publish(
            "projects",
            {
                "new": len(projects),
                # True for projects found by a catch-up (posted while Helm was off or asleep).
                "recovered": recovered,
                "matching": [
                    {
                        "id": p.get("id"),
                        "title": p.get("title"),
                        "budget_text": p.get("budget_text"),
                        "posted_at": p.get("freelancer_posted_at") or p.get("first_seen_at"),
                        "url": p.get("url"),
                    }
                    for p in matching
                ],
            },
        )


def _describe(exc: Exception) -> str:
    if isinstance(exc, httpx.TimeoutException):
        return "Freelancer did not answer in time; retrying."
    if isinstance(exc, httpx.RequestError):
        return "Can't reach Freelancer (network); retrying."
    if isinstance(exc, httpx.HTTPStatusError):
        return f"Freelancer error {exc.response.status_code}; retrying."
    return f"Check failed: {exc}"


poller: LivePoller | None = None
