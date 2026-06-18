"""Pure utility helpers: time, IDs, slug, sanitisation, rate limit, IP, XML escape."""
from datetime import datetime, timezone
from collections import defaultdict
import re
import threading
import time
import uuid

import bleach
from fastapi import Request


def now_utc() -> datetime:
    return datetime.now(timezone.utc)


def new_id() -> str:
    return str(uuid.uuid4())


def slugify(text: str) -> str:
    text = re.sub(r"[^a-zA-Z0-9\s-]", "", text).strip().lower()
    return re.sub(r"\s+", "-", text)


# ---- Rate limiting (in-memory) ----

_rl_store: "defaultdict[str, list]" = defaultdict(list)
_rl_lock = threading.Lock()


def rate_limit(key: str, max_calls: int, window_sec: int) -> bool:
    """Return True if call is allowed, False if rate-limited."""
    now = time.time()
    cutoff = now - window_sec
    with _rl_lock:
        bucket = _rl_store[key]
        while bucket and bucket[0] < cutoff:
            bucket.pop(0)
        if len(bucket) >= max_calls:
            return False
        bucket.append(now)
        return True


def client_ip(request: Request) -> str:
    xff = request.headers.get("x-forwarded-for", "")
    if xff:
        return xff.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


# ---- HTML sanitisation ----

ALLOWED_HTML_TAGS = [
    "p", "br", "strong", "em", "u", "s", "strike", "ul", "ol", "li", "blockquote", "code",
    "pre", "h1", "h2", "h3", "h4", "h5", "h6", "a", "img", "hr", "span", "div",
]
ALLOWED_HTML_ATTRS = {
    "a": ["href", "title", "target", "rel"],
    "img": ["src", "alt", "title"],
    "*": ["class"],
}


def sanitize_html(value: str) -> str:
    if not value:
        return ""
    return bleach.clean(
        value,
        tags=ALLOWED_HTML_TAGS,
        attributes=ALLOWED_HTML_ATTRS,
        protocols=["http", "https", "mailto", "tel"],
        strip=True,
    )


# ---- XML escape ----

def xml_escape(s) -> str:
    if s is None:
        return ""
    return (
        str(s)
        .replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
        .replace('"', "&quot;")
        .replace("'", "&apos;")
    )
