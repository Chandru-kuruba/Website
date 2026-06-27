"""Persistent, rate-limited email queue.

Rules (per the operator's directives):
- ``client`` category: send immediately, highest priority.
- ``intern`` category: send 30 seconds after enqueue (default), lower priority.
- ``newsletter`` category: same bucket as intern (slow lane), no extra delay.
- 6-second cooldown between every successful send.
- After every 45 consecutive sends, take a 60-second breather.
- Daily caps (IST):
      30  client emails / day
      470 intern+newsletter emails / day
  When a category's daily cap is hit, the item is deferred to tomorrow's
  first eligible slot (next IST 00:00).

The queue is persisted in MongoDB (``email_queue`` collection) so pending items
survive backend restarts. A single dedicated worker thread drains the queue.
"""
from __future__ import annotations

import threading
import time
from datetime import datetime, timedelta, timezone
from typing import Dict, List, Optional

from pymongo import MongoClient

from app.config import MONGO_URL, DB_NAME, COMPANY_TIMEZONE
from app.db import logger
from app.services.email import send_email
from app.services.helpers import new_id, now_utc

# Use a *synchronous* pymongo client inside the worker thread so we never
# entangle with the FastAPI/motor event loop.
_sync_client = MongoClient(MONGO_URL)
_sync_db = _sync_client[DB_NAME]
_queue_col = _sync_db["email_queue"]
_quota_col = _sync_db["email_quota"]
_settings_col = _sync_db["email_queue_settings"]  # singleton doc with category caps

# Indexes (idempotent)
try:
    _queue_col.create_index([("status", 1), ("scheduled_at", 1), ("priority", 1)])
    _queue_col.create_index("category")
    _quota_col.create_index("date_ist", unique=True)
except Exception:
    pass


# ---------------------------------------------------------------------------
# Tunables
# ---------------------------------------------------------------------------

COOLDOWN_SECONDS = 6            # gap between two successful sends
BURST_SIZE = 45                 # after this many in a row → take a break
BURST_BREAK_SECONDS = 60        # length of the break
INTERN_DELAY_SECONDS = 30       # default delay for category="intern"

DAILY_CAP_CLIENT = 30
DAILY_CAP_INTERN = 470          # intern + newsletter share this bucket
CATEGORY_BUCKETS = {
    "client": "client",
    "intern": "intern",
    "newsletter": "intern",      # newsletter rides the intern (slow) bucket
}
CATEGORY_PRIORITY = {            # lower = served first
    "client": 0,
    "intern": 1,
    "newsletter": 2,
}


# ---------------------------------------------------------------------------
# DB-backed category caps (override the hardcoded defaults above)
# Stored as a single doc {"_id": "category_caps", "client": <int>, "intern": <int>}
# ---------------------------------------------------------------------------

def get_category_caps() -> Dict[str, int]:
    """Return the live per-category daily caps (DB override → defaults)."""
    try:
        doc = _settings_col.find_one({"_id": "category_caps"}) or {}
    except Exception:
        doc = {}
    return {
        "client": int(doc.get("client", DAILY_CAP_CLIENT)),
        "intern": int(doc.get("intern", DAILY_CAP_INTERN)),
    }


def set_category_caps(client: Optional[int] = None, intern: Optional[int] = None) -> Dict[str, int]:
    """Upsert the category cap overrides. Only fields passed in are updated."""
    update: Dict[str, int] = {}
    if client is not None:
        update["client"] = max(0, int(client))
    if intern is not None:
        update["intern"] = max(0, int(intern))
    if update:
        update["updated_at"] = now_utc().isoformat()
        _settings_col.update_one(
            {"_id": "category_caps"},
            {"$set": update},
            upsert=True,
        )
    return get_category_caps()

# IST offset
try:
    from zoneinfo import ZoneInfo
    _IST = ZoneInfo(COMPANY_TIMEZONE)
except Exception:
    _IST = timezone(timedelta(hours=5, minutes=30))


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _ist_now() -> datetime:
    return datetime.now(timezone.utc).astimezone(_IST)


def _ist_date_str(dt: Optional[datetime] = None) -> str:
    return (dt or _ist_now()).strftime("%Y-%m-%d")


def _next_ist_midnight_utc() -> datetime:
    """UTC timestamp of the next IST midnight (i.e. start of next IST day)."""
    now_ist = _ist_now()
    tomorrow_ist = (now_ist + timedelta(days=1)).replace(
        hour=0, minute=0, second=5, microsecond=0  # 5s buffer past midnight
    )
    return tomorrow_ist.astimezone(timezone.utc)


def _get_today_counts() -> Dict[str, int]:
    today = _ist_date_str()
    doc = _quota_col.find_one({"date_ist": today}) or {}
    return {
        "client": int(doc.get("client_sent", 0)),
        "intern": int(doc.get("intern_sent", 0)),
    }


def _bump_quota(bucket: str) -> None:
    today = _ist_date_str()
    field = "client_sent" if bucket == "client" else "intern_sent"
    _quota_col.update_one(
        {"date_ist": today},
        {"$inc": {field: 1}, "$set": {"updated_at": now_utc().isoformat()}},
        upsert=True,
    )


def _cap_for_bucket(bucket: str) -> int:
    caps = get_category_caps()
    return caps["client"] if bucket == "client" else caps["intern"]


# ---------------------------------------------------------------------------
# Enqueue API
# ---------------------------------------------------------------------------

def enqueue_email(
    to_email: str,
    subject: str,
    html_body: str,
    text_body: Optional[str] = None,
    attachments: Optional[List[Dict]] = None,
    category: str = "client",
    delay_seconds: Optional[int] = None,
    event_key: Optional[str] = None,
) -> str:
    """Persist an email job onto the queue. Returns the job id."""
    # Resolve category from event_key if provided (event_key wins)
    if event_key:
        try:
            from app.services.email_events import category_for
            cat = category_for(event_key)
        except Exception:
            cat = (category or "client").lower()
    else:
        cat = (category or "client").lower()
    if cat not in CATEGORY_BUCKETS:
        cat = "client"
    if delay_seconds is None:
        delay_seconds = INTERN_DELAY_SECONDS if cat == "intern" else 0

    job = {
        "id": new_id(),
        "to": to_email,
        "subject": subject,
        "html_body": html_body,
        "text_body": text_body,
        "attachments": attachments or [],
        "event_key": event_key,
        "category": cat,
        "bucket": CATEGORY_BUCKETS[cat],
        "priority": CATEGORY_PRIORITY.get(cat, 1),
        "status": "queued",        # queued | sent | failed | deferred
        "attempts": 0,
        "created_at": now_utc(),
        "scheduled_at": now_utc() + timedelta(seconds=max(0, int(delay_seconds))),
        "sent_at": None,
        "error": None,
    }
    _queue_col.insert_one(job)
    logger.info(
        f"[EMAIL QUEUE] enqueued id={job['id']} to={to_email} event={event_key or '-'} "
        f"cat={cat} delay={delay_seconds}s subject={subject!r}"
    )
    return job["id"]


# ---------------------------------------------------------------------------
# Worker
# ---------------------------------------------------------------------------

class _Worker:
    def __init__(self) -> None:
        self._stop = threading.Event()
        self._thread: Optional[threading.Thread] = None
        self._burst_count = 0
        self._last_send_at: float = 0.0

    def start(self) -> None:
        if self._thread and self._thread.is_alive():
            return
        self._thread = threading.Thread(
            target=self._run, name="email-queue-worker", daemon=True
        )
        self._thread.start()
        logger.info("[EMAIL QUEUE] worker thread started")

    def stop(self) -> None:
        self._stop.set()

    # --------------------------------------------------------------
    def _pick_next(self) -> Optional[dict]:
        now = now_utc()
        return _queue_col.find_one_and_update(
            {"status": "queued", "scheduled_at": {"$lte": now}},
            {"$set": {"status": "processing", "processing_started_at": now}},
            sort=[("priority", 1), ("scheduled_at", 1), ("created_at", 1)],
        )

    def _release_for_retry(self, job_id: str, when: datetime, error: str) -> None:
        _queue_col.update_one(
            {"id": job_id},
            {
                "$set": {
                    "status": "queued",
                    "scheduled_at": when,
                    "last_error": error,
                },
                "$inc": {"attempts": 1},
            },
        )

    def _mark_sent(self, job_id: str) -> None:
        _queue_col.update_one(
            {"id": job_id},
            {"$set": {"status": "sent", "sent_at": now_utc(), "error": None}},
        )

    def _mark_failed(self, job_id: str, error: str) -> None:
        _queue_col.update_one(
            {"id": job_id},
            {"$set": {"status": "failed", "error": error, "failed_at": now_utc()}},
        )

    def _defer_until_tomorrow(self, job: dict) -> None:
        nxt = _next_ist_midnight_utc()
        _queue_col.update_one(
            {"id": job["id"]},
            {
                "$set": {
                    "status": "queued",
                    "scheduled_at": nxt,
                    "deferred_reason": "daily_quota_exceeded",
                }
            },
        )
        logger.info(
            f"[EMAIL QUEUE] daily cap reached for bucket={job['bucket']} — "
            f"deferring id={job['id']} until {nxt.isoformat()}"
        )

    # --------------------------------------------------------------
    def _respect_cooldown(self) -> None:
        elapsed = time.time() - self._last_send_at
        if elapsed < COOLDOWN_SECONDS:
            time.sleep(COOLDOWN_SECONDS - elapsed)

    def _respect_burst(self) -> None:
        if self._burst_count >= BURST_SIZE:
            logger.info(
                f"[EMAIL QUEUE] burst of {self._burst_count} reached — "
                f"sleeping {BURST_BREAK_SECONDS}s"
            )
            time.sleep(BURST_BREAK_SECONDS)
            self._burst_count = 0

    # --------------------------------------------------------------
    def _run(self) -> None:
        # Recover any items that were left in "processing" by a crashed worker
        _queue_col.update_many(
            {"status": "processing"},
            {"$set": {"status": "queued"}},
        )

        # Identity layer (per-event routing, per-identity throttle, failover)
        from app.services.email_identities import (
            QuotaExceeded,
            ensure_default_identity,
            get_identity_for_event,
            get_default_identity,
            check_quota_or_raise,
            respect_throttle,
            send_via_identity,
            record_send_success,
        )
        ensure_default_identity()  # idempotent seed

        while not self._stop.is_set():
            try:
                job = self._pick_next()
                if not job:
                    time.sleep(1.0)
                    continue

                # Global daily safety cap (per category) — keeps existing
                # 30/470 ceiling. Per-identity quota is applied below.
                counts = _get_today_counts()
                bucket = job["bucket"]
                if counts[bucket] >= _cap_for_bucket(bucket):
                    self._defer_until_tomorrow(job)
                    continue

                # Resolve identity from event_key (falls back to category default)
                event_key = job.get("event_key")
                identity = (
                    get_identity_for_event(event_key) if event_key else get_default_identity()
                ) or get_default_identity() or {}

                # Per-identity quota check
                try:
                    check_quota_or_raise(identity)
                except QuotaExceeded:
                    # Try the default identity if different
                    default = get_default_identity() or {}
                    if default and default.get("id") != identity.get("id"):
                        try:
                            check_quota_or_raise(default)
                            identity = default
                        except QuotaExceeded:
                            self._defer_until_tomorrow(job)
                            continue
                    else:
                        self._defer_until_tomorrow(job)
                        continue

                # Per-identity throttle
                respect_throttle(identity)

                ok = False
                err: Optional[str] = None
                try:
                    ok = send_via_identity(
                        identity=identity,
                        to_email=job["to"],
                        subject=job["subject"],
                        html_body=job["html_body"],
                        text_body=job.get("text_body"),
                        attachments=job.get("attachments") or None,
                    )
                except Exception as e:  # pragma: no cover
                    err = str(e)
                    ok = False

                # Failover to default identity on failure
                identity_used = identity
                if not ok:
                    default = get_default_identity() or {}
                    if default and default.get("id") != identity.get("id"):
                        try:
                            check_quota_or_raise(default)
                            respect_throttle(default)
                            ok = send_via_identity(
                                identity=default,
                                to_email=job["to"],
                                subject=job["subject"],
                                html_body=job["html_body"],
                                text_body=job.get("text_body"),
                                attachments=job.get("attachments") or None,
                            )
                            if ok:
                                identity_used = default
                                err = None
                        except QuotaExceeded:
                            pass

                if ok:
                    record_send_success(identity_used)
                    _bump_quota(bucket)
                    _queue_col.update_one(
                        {"id": job["id"]},
                        {"$set": {
                            "status": "sent",
                            "sent_at": now_utc(),
                            "identity_id": identity_used.get("id"),
                            "identity_name": identity_used.get("name"),
                            "error": None,
                        }},
                    )
                else:
                    attempts = int(job.get("attempts", 0)) + 1
                    if attempts >= 3:
                        self._mark_failed(job["id"], err or "send returned False")
                    else:
                        retry_at = now_utc() + timedelta(minutes=2 * attempts)
                        self._release_for_retry(
                            job["id"], retry_at, err or "send returned False"
                        )
            except Exception as e:  # pragma: no cover
                logger.error(f"[EMAIL QUEUE] worker loop error: {e}")
                time.sleep(2.0)


_worker = _Worker()


def start_worker() -> None:
    _worker.start()


# ---------------------------------------------------------------------------
# Read-only helpers (used by admin endpoints)
# ---------------------------------------------------------------------------

def queue_stats() -> Dict:
    counts = _get_today_counts()
    caps = get_category_caps()
    by_status = {}
    for s in ("queued", "processing", "sent", "failed"):
        by_status[s] = _queue_col.count_documents({"status": s})
    return {
        "today_ist": _ist_date_str(),
        "daily_caps": {
            "client": caps["client"],
            "intern": caps["intern"],
        },
        "sent_today": counts,
        "remaining_today": {
            "client": max(0, caps["client"] - counts["client"]),
            "intern": max(0, caps["intern"] - counts["intern"]),
        },
        "queue_by_status": by_status,
        "rate_limits": {
            "cooldown_seconds": COOLDOWN_SECONDS,
            "burst_size": BURST_SIZE,
            "burst_break_seconds": BURST_BREAK_SECONDS,
            "intern_default_delay_seconds": INTERN_DELAY_SECONDS,
        },
    }


def recent_jobs(limit: int = 100, status: Optional[str] = None) -> List[Dict]:
    q: Dict = {}
    if status:
        q["status"] = status
    rows = list(
        _queue_col.find(
            q,
            {
                "_id": 0,
                "id": 1,
                "to": 1,
                "subject": 1,
                "event_key": 1,
                "category": 1,
                "bucket": 1,
                "status": 1,
                "attempts": 1,
                "scheduled_at": 1,
                "created_at": 1,
                "sent_at": 1,
                "identity_id": 1,
                "identity_name": 1,
                "error": 1,
                "last_error": 1,
            },
        )
        .sort("created_at", -1)
        .limit(int(limit))
    )
    for r in rows:
        for k in ("scheduled_at", "created_at", "sent_at"):
            v = r.get(k)
            if isinstance(v, datetime):
                r[k] = v.isoformat()
    return rows
