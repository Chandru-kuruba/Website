"""Pluggable email-provider layer.

The active provider (SMTP or Resend) is stored in a single Mongo doc so the
admin can switch on/off at runtime — no .env change, no restart.

Collection: ``email_provider_config``
Singleton doc shape::

    {
        "_id": "singleton",
        "provider": "smtp" | "resend",   # active provider
        "resend_api_key": "re_...",      # only used when provider=resend
        "resend_from": "Brand <hi@yourdomain.com>",
        "resend_reply_to": "",
        "updated_at": <iso str>,
        "updated_by": "admin@..."
    }

Default (no doc) → ``provider='smtp'`` so existing GoDaddy mail keeps working.
"""
from __future__ import annotations

import base64
import time
from typing import Dict, List, Optional, Tuple

from pymongo import MongoClient

from app.config import MONGO_URL, DB_NAME
from app.db import logger

_sync_client = MongoClient(MONGO_URL)
_sync_db = _sync_client[DB_NAME]
_cfg_col = _sync_db["email_provider_config"]

_CACHE_TTL_SEC = 10
_cache: Dict[str, object] = {"doc": None, "fetched_at": 0.0}


def _now() -> float:
    return time.time()


def _read_cfg_sync() -> Dict:
    """Read config with a tiny in-process cache (10 s) — cheap on Mongo."""
    if _cache["doc"] and (_now() - float(_cache["fetched_at"])) < _CACHE_TTL_SEC:
        return dict(_cache["doc"])  # type: ignore[arg-type]
    doc = _cfg_col.find_one({"_id": "singleton"}) or {}
    _cache["doc"] = doc
    _cache["fetched_at"] = _now()
    return dict(doc)


def invalidate_cache() -> None:
    _cache["doc"] = None
    _cache["fetched_at"] = 0.0


def get_active_provider() -> str:
    cfg = _read_cfg_sync()
    p = (cfg.get("provider") or "smtp").lower()
    return p if p in ("resend", "zepto", "smtp") else "smtp"


def get_zepto_credentials() -> Tuple[Optional[str], Optional[str], Optional[str], str]:
    """Returns (token, from, reply_to, region). region is 'in' or 'com'."""
    cfg = _read_cfg_sync()
    region = (cfg.get("zepto_region") or "in").lower()
    return (
        cfg.get("zepto_token") or None,
        cfg.get("zepto_from") or None,
        cfg.get("zepto_reply_to") or None,
        "in" if region == "in" else "com",
    )


def send_via_zepto(
    to_email: str,
    subject: str,
    html_body: str,
    text_body: Optional[str],
    attachments: Optional[List[Dict]],
) -> bool:
    """Send via ZeptoMail (Zoho TransMail) REST API."""
    import requests
    token, from_addr, reply_to, region = get_zepto_credentials()
    if not token or not from_addr:
        logger.error("[ZEPTO] token or from address missing — falling back to SMTP")
        return False
    endpoint = f"https://api.zeptomail.{region}/v1.1/email"
    auth_value = token if token.lower().startswith("zoho-enczapikey") else f"Zoho-enczapikey {token}"
    payload: Dict = {
        "from": {"address": from_addr},
        "to": [{"email_address": {"address": to_email}}],
        "subject": subject,
        "htmlbody": html_body,
    }
    if text_body:
        payload["textbody"] = text_body
    if reply_to:
        payload["reply_to"] = [{"address": reply_to}]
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
            logger.info(f"[ZEPTO SENT] to={to_email} subject={subject!r} status={r.status_code}")
            return True
        logger.error(f"[ZEPTO ERROR] status={r.status_code} body={r.text[:400]}")
        return False
    except Exception as e:
        logger.error(f"[ZEPTO EXCEPTION] to={to_email} :: {e}")
        return False


def get_resend_credentials() -> Tuple[Optional[str], Optional[str], Optional[str]]:
    cfg = _read_cfg_sync()
    return (
        cfg.get("resend_api_key") or None,
        cfg.get("resend_from") or None,
        cfg.get("resend_reply_to") or None,
    )


# ---------------------------------------------------------------------------
# Send via Resend (sync — called from the worker thread)
# ---------------------------------------------------------------------------

def send_via_resend(
    to_email: str,
    subject: str,
    html_body: str,
    text_body: Optional[str],
    attachments: Optional[List[Dict]],
) -> bool:
    api_key, from_addr, reply_to = get_resend_credentials()
    if not api_key or not from_addr:
        logger.error("[RESEND] api_key or from address missing — falling back to SMTP")
        return False
    try:
        import resend  # type: ignore
        resend.api_key = api_key

        params: Dict = {
            "from": from_addr,
            "to": [to_email],
            "subject": subject,
            "html": html_body,
        }
        if text_body:
            params["text"] = text_body
        if reply_to:
            params["reply_to"] = reply_to
        if attachments:
            atts = []
            for a in attachments:
                if not a or not a.get("content"):
                    continue
                content = a["content"]
                # Resend wants base64 string for binary content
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
        logger.info(f"[RESEND SENT] id={result.get('id')} to={to_email} subject={subject!r}")
        return True
    except Exception as e:
        logger.error(f"[RESEND ERROR] to={to_email} :: {e}")
        return False


# ---------------------------------------------------------------------------
# Admin helpers
# ---------------------------------------------------------------------------

def get_config_for_admin() -> Dict:
    """Returns the config with secrets MASKED."""
    cfg = _read_cfg_sync()
    api_key = cfg.get("resend_api_key") or ""
    masked = ""
    if api_key:
        masked = api_key[:6] + "•" * max(4, len(api_key) - 10) + api_key[-4:]
    zepto_token = cfg.get("zepto_token") or ""
    z_masked = ""
    if zepto_token:
        z_masked = zepto_token[:8] + "•" * max(4, len(zepto_token) - 12) + zepto_token[-4:]
    return {
        "provider": (cfg.get("provider") or "smtp").lower(),
        "resend_api_key_masked": masked,
        "resend_api_key_set": bool(api_key),
        "resend_from": cfg.get("resend_from") or "",
        "resend_reply_to": cfg.get("resend_reply_to") or "",
        "zepto_token_masked": z_masked,
        "zepto_token_set": bool(zepto_token),
        "zepto_from": cfg.get("zepto_from") or "",
        "zepto_reply_to": cfg.get("zepto_reply_to") or "",
        "zepto_region": (cfg.get("zepto_region") or "in").lower(),
        "updated_at": cfg.get("updated_at"),
        "updated_by": cfg.get("updated_by"),
    }


def upsert_config(
    provider: str,
    resend_api_key: Optional[str],
    resend_from: Optional[str],
    resend_reply_to: Optional[str],
    updated_by: str,
    zepto_token: Optional[str] = None,
    zepto_from: Optional[str] = None,
    zepto_reply_to: Optional[str] = None,
    zepto_region: Optional[str] = None,
) -> None:
    from datetime import datetime, timezone
    p = (provider or "").lower()
    provider = p if p in ("resend", "zepto", "smtp") else "smtp"
    update: Dict = {
        "provider": provider,
        "updated_at": datetime.now(timezone.utc).isoformat(),
        "updated_by": updated_by,
    }
    if resend_api_key is not None and resend_api_key.strip() != "":
        update["resend_api_key"] = resend_api_key.strip()
    if resend_from is not None:
        update["resend_from"] = resend_from.strip()
    if resend_reply_to is not None:
        update["resend_reply_to"] = resend_reply_to.strip()
    if zepto_token is not None and zepto_token.strip() != "":
        update["zepto_token"] = zepto_token.strip()
    if zepto_from is not None:
        update["zepto_from"] = zepto_from.strip()
    if zepto_reply_to is not None:
        update["zepto_reply_to"] = zepto_reply_to.strip()
    if zepto_region is not None:
        update["zepto_region"] = "in" if zepto_region.lower() == "in" else "com"

    _cfg_col.update_one({"_id": "singleton"}, {"$set": update}, upsert=True)
    invalidate_cache()
