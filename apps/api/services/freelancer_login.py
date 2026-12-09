"""The user's Freelancer web login (the `freelancer-auth-v2` value), kept in a local file.

Only used for reads that Freelancer refuses without a login, such as the project
clarification board. Stored next to the desktop app's other data, never in the database.
"""

import json
import os
import re
from pathlib import Path

_VALUE = re.compile(r"^\d+;\S+$")


def _path() -> Path:
    base = os.environ.get("HELM_DATA_DIR") or os.path.join(
        os.environ.get("LOCALAPPDATA") or str(Path.home()), "com.helm.desktop"
    )
    return Path(base) / "freelancer_login.json"


def normalize(value: str) -> str:
    """Accept the bare value, or a pasted `freelancer-auth-v2: ...` header line."""
    v = value.strip().strip('"').strip("'")
    if v.lower().startswith("freelancer-auth-v2"):
        v = v.split(":", 1)[1].strip() if ":" in v else ""
    if not _VALUE.match(v):
        raise ValueError("Expected the freelancer-auth-v2 value, like 12345678;AbCd…=")
    return v


def get() -> str | None:
    try:
        return json.loads(_path().read_text(encoding="utf-8")).get("auth_v2") or None
    except (OSError, ValueError):
        return None


def set_value(value: str) -> None:
    p = _path()
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(json.dumps({"auth_v2": value}), encoding="utf-8")


def clear() -> None:
    try:
        _path().unlink()
    except FileNotFoundError:
        pass


def user_id(value: str | None) -> str | None:
    return value.split(";", 1)[0] if value else None
