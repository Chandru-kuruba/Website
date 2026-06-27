"""Multi-identity email senders + per-event routing.

An "identity" is a single sender mailbox with its own credentials, quota and
throttle settings. The admin can have N identities (e.g. one GoDaddy mailbox
per address, one Resend domain) and route each of the 21 transactional events
to a chosen identity.

Collections
-----------
``email_identities`` — one doc per sender mailbox::

    {
        id: str,
        name: str,                    # human label, e.g. "godaddy-chandru"
        provider: "smtp" | "resend",
        from_addr: "Brand <hi@dom.com>",
        reply_to: str,
        is_default: bool,             # the global fallback identity
        enabled: bool,

        # Per-identity throttle
        daily_quota: int,
        cooldown_seconds: float,
        burst_size: int,
        burst_break_seconds: int,

        # Provider-specific credentials
        smtp: {host, port, user, password, use_ssl},
        resend: {api_key},

        created_at, updated_at, updated_by,
    }

``email_event_routes`` — one doc per event::

    { event_key: str, identity_id: str, updated_at, updated_by }

``email_quota`` — daily counters per identity (existing collection, now keyed
by (date_ist, identity_id)).
"""
from __future__ import annotations

import base64
import smtplib
import threading
import time
from datetime import datetime, timezone, timedelta
from email.mime.application import MIMEApplication
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from typing import Dict, List, Optional, Tuple

from pymongo import MongoClient

from app.config import (
    MONGO_URL, DB_NAME, COMPANY_TIMEZONE, OFFICIAL_EMAIL,
    SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM, SMTP_USE_SSL,
)
from app.db import logger
from app.services.helpers import new_id

_sync_client = MongoClient(MONGO_URL)
_sync_db = _sync_client[DB_NAME]
_id_col = _sync_db["email_identities"]
_route_col = _sync_db["email_event_routes"]
_quota_col = _sync_db["email_quota"]

try:
    _id_col.create_index("name", unique=True)
    _route_col.create_index("event_key", unique=True)
    # Migration: drop legacy single-field unique index from iteration 2
    for idx in _quota_col.list_indexes():
        if idx.get("name") == "date_ist_1":
            try:
                _quota_col.drop_index("date_ist_1")
                logger.info("[EMAIL ID] dropped legacy date_ist_1 index on email_quota")
            except Exception:
                pass
            break
    _quota_col.create_index([("date_ist", 1), ("identity_id", 1)], unique=True)
except Exception:
    pass


# In-process per-identity runtime state (cooldown / burst)
_state_lock = threading.Lock()
_state: Dict[str, Dict] = {}  # identity_id -> {last_send_at, burst_count}


# IST
try:
    from zoneinfo import ZoneInfo
    _IST = ZoneInfo(COMPANY_TIMEZONE)
except Exception:
    _IST = timezone(timedelta(hours=5, minutes=30))


def _ist_now() -> datetime:
    return datetime.now(timezone.utc).astimezone(_IST)


def _ist_date_str() -> str:
    return _ist_now().strftime("%Y-%m-%d")


def _next_ist_midnight_utc() -> datetime:
    now = _ist_now()
    tomorrow = (now + timedelta(days=1)).replace(hour=0, minute=0, second=5, microsecond=0)
    return tomorrow.astimezone(timezone.utc)


# ---------------------------------------------------------------------------
# Seed default identity (from .env) on first use
# ---------------------------------------------------------------------------

def ensure_default_identity() -> str:
    """Create the legacy GoDaddy SMTP identity from .env if no identity exists.

    Returns the default identity id.
    """
    existing = _id_col.find_one({"is_default": True})
    if existing:
        return existing["id"]
    # If any identity exists but none is default, promote the first
    any_doc = _id_col.find_one()
    if any_doc:
        _id_col.update_one({"id": any_doc["id"]}, {"$set": {"is_default": True}})
        return any_doc["id"]
    # Seed from .env
    doc = {
        "id": new_id(),
        "name": "godaddy-smtp",
        "provider": "smtp",
        "from_addr": f"Chand Web Technology <{SMTP_FROM or 'noreply@chandwebtech.com'}>",
        "reply_to": OFFICIAL_EMAIL or "",
        "is_default": True,
        "enabled": True,
        "daily_quota": 500,
        "cooldown_seconds": 6,
        "burst_size": 45,
        "burst_break_seconds": 60,
        "smtp": {
            "host": SMTP_HOST or "",
            "port": SMTP_PORT or 465,
            "user": SMTP_USER or "",
            "password": SMTP_PASS or "",
            "use_ssl": bool(SMTP_USE_SSL),
        },
        "resend": {"api_key": ""},
        "created_at": datetime.now(timezone.utc).isoformat(),
        "updated_at": datetime.now(timezone.utc).isoformat(),
        "updated_by": "system",
    }
    _id_col.insert_one(doc)
    logger.info(f"[EMAIL ID] seeded default identity '{doc['name']}' from .env")
    return doc["id"]


# ---------------------------------------------------------------------------
# Lookups
# ---------------------------------------------------------------------------

def get_identity_for_event(event_key: str) -> Dict:
    """Resolve which identity handles a given event.

    Order:
      1. explicit per-event route in `email_event_routes`
      2. global default identity
      3. seed/use the .env identity
    """
    route = _route_col.find_one({"event_key": event_key}, {"_id": 0})
    if route:
        ident = _id_col.find_one({"id": route["identity_id"], "enabled": True}, {"_id": 0})
        if ident:
            return ident
    default_id = ensure_default_identity()
    return _id_col.find_one({"id": default_id}, {"_id": 0}) or {}


def get_default_identity() -> Optional[Dict]:
    did = ensure_default_identity()
    return _id_col.find_one({"id": did}, {"_id": 0})


def list_identities() -> List[Dict]:
    rows = list(_id_col.find({}, {"_id": 0}).sort("name", 1))
    for r in rows:
        # mask credentials
        smtp = r.get("smtp") or {}
        if smtp.get("password"):
            smtp["password_masked"] = "•" * 8 + smtp["password"][-2:]
            smtp.pop("password", None)
        rs = r.get("resend") or {}
        if rs.get("api_key"):
            k = rs["api_key"]
            rs["api_key_masked"] = (k[:6] + "•" * max(4, len(k) - 10) + k[-4:]) if len(k) > 10 else "set"
            rs.pop("api_key", None)
        zp = r.get("zepto") or {}
        if zp.get("token"):
            t = zp["token"]
            zp["token_masked"] = (t[:8] + "•" * max(4, len(t) - 12) + t[-4:]) if len(t) > 12 else "set"
            zp.pop("token", None)
        if "region" not in zp:
            zp["region"] = "in"
        r["smtp"] = smtp
        r["resend"] = rs
        r["zepto"] = zp
    return rows


def upsert_identity(payload: Dict, updated_by: str, identity_id: Optional[str] = None) -> str:
    """Create or update an identity.

    If the payload omits credential fields (password/api_key), the existing
    stored secret is preserved.
    """
    now = datetime.now(timezone.utc).isoformat()
    update: Dict = {
        "name": payload["name"],
        "provider": payload["provider"],
        "from_addr": payload.get("from_addr") or "",
        "reply_to": payload.get("reply_to") or "",
        "enabled": bool(payload.get("enabled", True)),
        "daily_quota": int(payload.get("daily_quota") or 500),
        "cooldown_seconds": float(payload.get("cooldown_seconds") or 6),
        "burst_size": int(payload.get("burst_size") or 45),
        "burst_break_seconds": int(payload.get("burst_break_seconds") or 60),
        "updated_at": now,
        "updated_by": updated_by,
    }
    if identity_id:
        existing = _id_col.find_one({"id": identity_id}) or {}
    else:
        existing = {}

    # Merge SMTP creds
    new_smtp = dict(existing.get("smtp") or {})
    if payload.get("smtp"):
        for k in ("host", "port", "user", "use_ssl"):
            if k in payload["smtp"]:
                new_smtp[k] = payload["smtp"][k]
        if payload["smtp"].get("password"):
            new_smtp["password"] = payload["smtp"]["password"]
    update["smtp"] = new_smtp

    # Merge Resend creds
    new_resend = dict(existing.get("resend") or {})
    if payload.get("resend"):
        if payload["resend"].get("api_key"):
            new_resend["api_key"] = payload["resend"]["api_key"]
    update["resend"] = new_resend

    # Merge ZeptoMail creds (Zoho TransMail)
    new_zepto = dict(existing.get("zepto") or {})
    if payload.get("zepto"):
        if payload["zepto"].get("token"):
            new_zepto["token"] = payload["zepto"]["token"]
        if payload["zepto"].get("region"):
            new_zepto["region"] = "in" if payload["zepto"]["region"] == "in" else "com"
    if "region" not in new_zepto:
        new_zepto["region"] = "in"
    update["zepto"] = new_zepto

    if identity_id:
        _id_col.update_one({"id": identity_id}, {"$set": update})
        return identity_id

    update["id"] = new_id()
    update["created_at"] = now
    update["is_default"] = bool(payload.get("is_default", False))
    if update["is_default"]:
        _id_col.update_many({}, {"$set": {"is_default": False}})
    _id_col.insert_one(update)
    return update["id"]


def delete_identity(identity_id: str) -> bool:
    doc = _id_col.find_one({"id": identity_id})
    if not doc:
        return False
    if doc.get("is_default"):
        raise ValueError("cannot delete the default identity — set another as default first")
    _id_col.delete_one({"id": identity_id})
    _route_col.delete_many({"identity_id": identity_id})
    return True


def set_default_identity(identity_id: str) -> bool:
    doc = _id_col.find_one({"id": identity_id})
    if not doc:
        return False
    _id_col.update_many({}, {"$set": {"is_default": False}})
    _id_col.update_one({"id": identity_id}, {"$set": {"is_default": True}})
    return True


# ---------------------------------------------------------------------------
# Routing
# ---------------------------------------------------------------------------

def list_routes() -> List[Dict]:
    rows = list(_route_col.find({}, {"_id": 0}))
    return rows


def set_route(event_key: str, identity_id: str, updated_by: str) -> None:
    if identity_id and identity_id != "__default__":
        if not _id_col.find_one({"id": identity_id}):
            raise ValueError("identity not found")
        _route_col.update_one(
            {"event_key": event_key},
            {"$set": {
                "event_key": event_key,
                "identity_id": identity_id,
                "updated_at": datetime.now(timezone.utc).isoformat(),
                "updated_by": updated_by,
            }},
            upsert=True,
        )
    else:
        # "__default__" → remove the override so it falls back to default identity
        _route_col.delete_one({"event_key": event_key})


# ---------------------------------------------------------------------------
# Per-identity throttle + quota
# ---------------------------------------------------------------------------

def _state_for(identity_id: str) -> Dict:
    with _state_lock:
        s = _state.get(identity_id)
        if not s:
            s = {"last_send_at": 0.0, "burst_count": 0}
            _state[identity_id] = s
        return s


def _today_sent(identity_id: str) -> int:
    today = _ist_date_str()
    doc = _quota_col.find_one({"date_ist": today, "identity_id": identity_id}) or {}
    return int(doc.get("sent", 0))


def _bump_today(identity_id: str) -> None:
    today = _ist_date_str()
    _quota_col.update_one(
        {"date_ist": today, "identity_id": identity_id},
        {"$inc": {"sent": 1},
         "$set": {"updated_at": datetime.now(timezone.utc).isoformat()}},
        upsert=True,
    )


class QuotaExceeded(Exception):
    pass


def check_quota_or_raise(identity: Dict) -> None:
    if _today_sent(identity["id"]) >= int(identity.get("daily_quota", 500)):
        raise QuotaExceeded()


def respect_throttle(identity: Dict) -> None:
    """Block-sleep so this identity respects its own cooldown + burst rules."""
    s = _state_for(identity["id"])
    cooldown = float(identity.get("cooldown_seconds") or 6)
    burst_size = int(identity.get("burst_size") or 45)
    burst_break = int(identity.get("burst_break_seconds") or 60)

    if s["burst_count"] >= burst_size:
        logger.info(f"[EMAIL ID] {identity['name']} burst {s['burst_count']} reached — sleeping {burst_break}s")
        time.sleep(burst_break)
        s["burst_count"] = 0

    elapsed = time.time() - float(s["last_send_at"])
    if elapsed < cooldown:
        time.sleep(cooldown - elapsed)


def record_send_success(identity: Dict) -> None:
    s = _state_for(identity["id"])
    s["last_send_at"] = time.time()
    s["burst_count"] = int(s["burst_count"]) + 1
    _bump_today(identity["id"])


# ---------------------------------------------------------------------------
# Send via identity
# ---------------------------------------------------------------------------

def _send_via_smtp(identity: Dict, to_email: str, subject: str, html: str,
                   text: Optional[str], attachments: Optional[List[Dict]]) -> bool:
    smtp = identity.get("smtp") or {}
    host = smtp.get("host")
    user = smtp.get("user")
    if not host or not user:
        logger.error(f"[EMAIL ID] {identity['name']} SMTP missing host/user")
        return False
    try:
        outer = MIMEMultipart("mixed") if attachments else MIMEMultipart("alternative")
        outer["Subject"] = subject
        outer["From"] = identity.get("from_addr") or user
        outer["To"] = to_email
        outer["Reply-To"] = identity.get("reply_to") or user
        outer["Message-ID"] = f"<{new_id()}@chandwebtechnology.com>"
        outer["X-Mailer"] = "Chand Web Tech Platform"
        outer["MIME-Version"] = "1.0"

        plain = text or _to_text(html)
        if attachments:
            alt = MIMEMultipart("alternative")
            alt.attach(MIMEText(plain, "plain", "utf-8"))
            alt.attach(MIMEText(html, "html", "utf-8"))
            outer.attach(alt)
            for att in attachments:
                if not att or not att.get("content"):
                    continue
                mime = att.get("mime") or "application/octet-stream"
                _, _, subtype = mime.partition("/")
                part = MIMEApplication(att["content"], _subtype=subtype or "octet-stream")
                part.add_header("Content-Disposition", "attachment",
                                filename=att.get("filename", "attachment.bin"))
                outer.attach(part)
        else:
            outer.attach(MIMEText(plain, "plain", "utf-8"))
            outer.attach(MIMEText(html, "html", "utf-8"))

        port = int(smtp.get("port") or 465)
        use_ssl = bool(smtp.get("use_ssl"))
        password = smtp.get("password") or ""

        if use_ssl:
            with smtplib.SMTP_SSL(host, port, timeout=20) as s:
                s.login(user, password)
                s.sendmail(user, [to_email], outer.as_string())
        else:
            with smtplib.SMTP(host, port, timeout=20) as s:
                s.ehlo()
                s.starttls()
                s.ehlo()
                s.login(user, password)
                s.sendmail(user, [to_email], outer.as_string())
        logger.info(f"[EMAIL ID SMTP] identity={identity['name']} → {to_email} subj={subject!r}")
        return True
    except Exception as e:
        logger.error(f"[EMAIL ID SMTP ERROR] identity={identity['name']} to={to_email} :: {e}")
        return False


def _send_via_resend(identity: Dict, to_email: str, subject: str, html: str,
                     text: Optional[str], attachments: Optional[List[Dict]]) -> bool:
    api_key = (identity.get("resend") or {}).get("api_key")
    from_addr = identity.get("from_addr")
    if not api_key or not from_addr:
        logger.error(f"[EMAIL ID] {identity['name']} Resend missing api_key or from_addr")
        return False
    try:
        import resend  # type: ignore
        resend.api_key = api_key
        params: Dict = {"from": from_addr, "to": [to_email], "subject": subject, "html": html}
        if text:
            params["text"] = text
        if identity.get("reply_to"):
            params["reply_to"] = identity["reply_to"]
        if attachments:
            atts = []
            for a in attachments:
                if not a or not a.get("content"):
                    continue
                content = a["content"]
                if isinstance(content, (bytes, bytearray)):
                    content_b64 = base64.b64encode(bytes(content)).decode("ascii")
                else:
                    content_b64 = str(content)
                atts.append({
                    "filename": a.get("filename", "attachment.bin"),
                    "content": content_b64,
                    "content_type": a.get("mime") or "application/octet-stream",
                })
            if atts:
                params["attachments"] = atts
        result = resend.Emails.send(params)
        logger.info(f"[EMAIL ID RESEND] identity={identity['name']} id={result.get('id')} → {to_email}")
        return True
    except Exception as e:
        logger.error(f"[EMAIL ID RESEND ERROR] identity={identity['name']} to={to_email} :: {e}")
        return False


def _to_text(html: str) -> str:
    import re
    txt = re.sub(r"<br\s*/?>", "\n", html)
    txt = re.sub(r"</p>", "\n\n", txt)
    txt = re.sub(r"<[^>]+>", "", txt)
    txt = re.sub(r"\n{3,}", "\n\n", txt).strip()
    return txt


def send_via_identity(
    identity: Dict,
    to_email: str,
    subject: str,
    html_body: str,
    text_body: Optional[str] = None,
    attachments: Optional[List[Dict]] = None,
) -> bool:
    """Sends an email using the given identity. Caller must already have
    enforced throttle + quota. Returns True on success."""
    provider = (identity.get("provider") or "smtp").lower()
    if provider == "resend":
        return _send_via_resend(identity, to_email, subject, html_body, text_body, attachments)
    if provider == "zepto":
        return _send_via_zepto(identity, to_email, subject, html_body, text_body, attachments)
    return _send_via_smtp(identity, to_email, subject, html_body, text_body, attachments)


def _send_via_zepto(identity: Dict, to_email: str, subject: str, html: str,
                     text: Optional[str], attachments: Optional[List[Dict]]) -> bool:
    """Send via ZeptoMail using THIS identity's stored token + region."""
    import base64 as _b64
    import requests
    z = identity.get("zepto") or {}
    token = z.get("token")
    region = "in" if (z.get("region") or "in").lower() == "in" else "com"
    from_addr = identity.get("from_addr") or ""
    reply_to = identity.get("reply_to") or ""
    if not token or not from_addr:
        logger.error(f"[ZEPTO·{identity.get('name')}] token or from_addr missing")
        return False
    endpoint = f"https://api.zeptomail.{region}/v1.1/email"
    auth_value = token if token.lower().startswith("zoho-enczapikey") else f"Zoho-enczapikey {token}"
    payload: Dict = {
        "from": {"address": from_addr},
        "to": [{"email_address": {"address": to_email}}],
        "subject": subject,
        "htmlbody": html,
    }
    if text:
        payload["textbody"] = text
    if reply_to:
        payload["reply_to"] = [{"address": reply_to}]
    if attachments:
        atts = []
        for a in attachments:
            if not a or not a.get("content"):
                continue
            content = a["content"]
            if isinstance(content, (bytes, bytearray)):
                content_b64 = _b64.b64encode(bytes(content)).decode("ascii")
            else:
                content_b64 = str(content)
            atts.append({
                "content": content_b64,
                "mime_type": a.get("mime") or "application/octet-stream",
                "name": a.get("filename", "attachment.bin"),
            })
        if atts:
            payload["attachments"] = atts
    try:
        r = requests.post(
            endpoint,
            headers={"Authorization": auth_value, "Accept": "application/json",
                     "Content-Type": "application/json"},
            json=payload, timeout=20,
        )
        if 200 <= r.status_code < 300:
            logger.info(f"[ZEPTO·{identity.get('name')} SENT] to={to_email} status={r.status_code}")
            return True
        logger.error(f"[ZEPTO·{identity.get('name')} ERROR] status={r.status_code} body={r.text[:400]}")
        return False
    except Exception as e:
        logger.error(f"[ZEPTO·{identity.get('name')} EXCEPTION] :: {e}")
        return False


# ---------------------------------------------------------------------------
# High-level "send with event routing + failover"
# ---------------------------------------------------------------------------

def resolve_and_send(
    event_key: str,
    to_email: str,
    subject: str,
    html_body: str,
    text_body: Optional[str] = None,
    attachments: Optional[List[Dict]] = None,
) -> Tuple[bool, Optional[Dict], Optional[str]]:
    """Picks the identity for `event_key`, applies throttle+quota, sends.

    On failure, tries the default identity (if different).

    Returns (ok, identity_used, error_message).
    """
    identity = get_identity_for_event(event_key)
    if not identity or not identity.get("enabled", True):
        identity = get_default_identity() or {}

    if not identity:
        return False, None, "no identity available"

    # Quota check
    try:
        check_quota_or_raise(identity)
    except QuotaExceeded:
        # Try failing over to default identity if different + has quota
        default = get_default_identity() or {}
        if default and default.get("id") != identity.get("id"):
            try:
                check_quota_or_raise(default)
                identity = default
            except QuotaExceeded:
                return False, identity, "daily quota exceeded on both primary and default identity"
        else:
            return False, identity, "daily quota exceeded"

    respect_throttle(identity)
    ok = send_via_identity(identity, to_email, subject, html_body, text_body, attachments)
    if ok:
        record_send_success(identity)
        return True, identity, None

    # Failover to default if primary failed
    default = get_default_identity() or {}
    if default and default.get("id") != identity.get("id"):
        logger.info(f"[EMAIL ID] failover from {identity['name']} → {default.get('name')}")
        try:
            check_quota_or_raise(default)
        except QuotaExceeded:
            return False, identity, "primary identity failed, default identity quota exceeded"
        respect_throttle(default)
        ok2 = send_via_identity(default, to_email, subject, html_body, text_body, attachments)
        if ok2:
            record_send_success(default)
            return True, default, None
        return False, default, "primary and failover both failed"

    return False, identity, "send failed (no failover available)"
