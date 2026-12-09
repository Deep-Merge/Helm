"""A project's public clarification board, read with the user's Freelancer login."""

from typing import Any

import httpx

from services import freelancer_login

API = "https://www.freelancer.com/api"


class LoginMissing(Exception):
    pass


class LoginExpired(Exception):
    pass


async def _get(client: httpx.AsyncClient, path: str, params: list[tuple[str, str]], auth: str | None) -> dict[str, Any]:
    headers = {"freelancer-auth-v2": auth} if auth else {}
    res = await client.get(f"{API}/{path}", params=params, headers=headers)
    if res.status_code in (401, 403):
        raise LoginExpired()
    res.raise_for_status()
    return res.json().get("result") or {}


def _comment(c: dict[str, Any]) -> dict[str, Any]:
    return {
        "id": c.get("id"),
        "user_id": c.get("from_user"),
        "message": c.get("message") or "",
        "time": c.get("time_created"),
        "replies": [],
    }


async def check_login() -> dict[str, Any]:
    """Confirms the saved login still works. Returns the account's username."""
    auth = freelancer_login.get()
    if not auth:
        raise LoginMissing()
    async with httpx.AsyncClient(timeout=15.0) as client:
        result = await _get(client, "users/0.1/self/", [("compact", "true")], auth)
    return {"user_id": result.get("id"), "username": result.get("username")}


async def fetch_board(freelancer_project_id: str, owner_id: int | None = None) -> dict[str, Any]:
    """Questions on the board (newest first), each with its replies and author."""
    auth = freelancer_login.get()
    if not auth:
        raise LoginMissing()

    async with httpx.AsyncClient(timeout=15.0) as client:
        feeds = await _get(
            client,
            "messages/0.1/comment_feeds/",
            [("context_ids[]", freelancer_project_id), ("context_type", "project"), ("compact", "true")],
            auth,
        )
        feed_list = feeds.get("comment_feeds") or []
        me = freelancer_login.user_id(auth)
        if not feed_list:
            return {"count": 0, "comments": [], "users": {}, "me": me}
        feed = feed_list[0]
        owner = owner_id or (feed.get("thread") or {}).get("owner")

        top = await _get(
            client,
            "messages/0.1/comments/",
            [("comment_feed_ids[]", str(feed["id"])), ("exclude_nested", "true"), ("include_count", "true"), ("compact", "true")],
            auth,
        )
        comments = [_comment(c) for c in top.get("comments") or []]

        with_replies = [str(c["id"]) for c in top.get("comments") or [] if c.get("has_replies")]
        if with_replies:
            nested = await _get(
                client,
                "messages/0.1/comments/",
                [("comment_feed_ids[]", str(feed["id"])), *[("parent_ids[]", i) for i in with_replies], ("compact", "true")],
                auth,
            )
            by_id = {c["id"]: c for c in comments}
            for r in nested.get("comments") or []:
                parent = by_id.get(r.get("parent_id"))
                if parent and r.get("id") != parent["id"]:
                    parent["replies"].append(_comment(r))
            for c in comments:
                c["replies"].sort(key=lambda r: r.get("time") or 0)

        ids = {c["user_id"] for c in comments} | {r["user_id"] for c in comments for r in c["replies"]}
        users: dict[str, Any] = {}
        ids.discard(None)
        if ids:
            result = await _get(
                client,
                "users/0.1/users/",
                [*[("users[]", str(i)) for i in ids], ("avatar", "true"), ("display_info", "true"), ("compact", "true")],
                None,  # public profiles; no login needed
            )
            for uid, u in (result.get("users") or {}).items():
                avatar = u.get("avatar_cdn") or u.get("avatar")
                if avatar and avatar.startswith("//"):
                    avatar = "https:" + avatar
                users[str(uid)] = {
                    "username": u.get("username"),
                    "name": u.get("public_name") or u.get("display_name") or u.get("username"),
                    "avatar": avatar,
                    "is_client": owner is not None and int(uid) == int(owner),
                }

    comments.sort(key=lambda c: c.get("time") or 0, reverse=True)
    return {"count": top.get("count", len(comments)), "comments": comments, "users": users, "me": me}
