"""Daily Mongo → Google Drive backup service.

Architecture:
- OAuth flow lives at ``/api/oauth/drive/start`` (admin only) → callback
  ``/api/oauth/drive/callback`` exchanges code → stores refresh_token in
  ``drive_oauth_token`` singleton.
- Admin endpoints: connect status, set folder id, run-now, list backups,
  download a backup, delete a backup, disconnect.
- Background scheduler thread: every 60 s, checks if today's IST 03:00 has
  passed and no successful backup exists for today → runs ``mongodump`` →
  uploads to Drive → prunes oldest beyond ``retention_days``.
"""
from __future__ import annotations

import os
import gzip
import shutil
import subprocess
import tempfile
import threading
import time
from datetime import datetime, timedelta, timezone
from typing import Dict, List, Optional

from pymongo import MongoClient

from app.config import (
    MONGO_URL, DB_NAME, COMPANY_TIMEZONE,
    GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, FRONTEND_URL, ADMIN_EMAIL,
)
from app.db import logger
from app.services.helpers import new_id

_sync_client = MongoClient(MONGO_URL)
_sync_db = _sync_client[DB_NAME]
_tok_col = _sync_db["drive_oauth_token"]    # singleton _id="singleton"
_cfg_col = _sync_db["drive_backup_config"]  # singleton _id="singleton"
_log_col = _sync_db["drive_backup_log"]     # one row per run

try:
    _log_col.create_index([("started_at", -1)])
except Exception:
    pass

DRIVE_SCOPES = ["https://www.googleapis.com/auth/drive.file"]

try:
    from zoneinfo import ZoneInfo
    _IST = ZoneInfo(COMPANY_TIMEZONE)
except Exception:
    _IST = timezone(timedelta(hours=5, minutes=30))


def _drive_redirect_uri() -> str:
    base = (FRONTEND_URL or "").rstrip("/")
    return f"{base}/api/oauth/drive/callback"


# ---------------------------------------------------------------------------
# Config + token store
# ---------------------------------------------------------------------------

def get_config() -> Dict:
    doc = _cfg_col.find_one({"_id": "singleton"}) or {}
    return {
        "folder_id":      doc.get("folder_id") or "",
        "retention_days": int(doc.get("retention_days") or 30),
        "schedule_hour":  int(doc.get("schedule_hour") or 3),       # IST hour
        "enabled":        bool(doc.get("enabled", False)),
        "updated_at":     doc.get("updated_at"),
        "updated_by":     doc.get("updated_by"),
    }


def save_config(folder_id: Optional[str] = None,
                retention_days: Optional[int] = None,
                schedule_hour: Optional[int] = None,
                enabled: Optional[bool] = None,
                updated_by: str = "admin") -> Dict:
    upd: Dict = {"updated_at": datetime.now(timezone.utc).isoformat(),
                 "updated_by": updated_by}
    if folder_id is not None:
        upd["folder_id"] = folder_id.strip()
    if retention_days is not None:
        upd["retention_days"] = int(retention_days)
    if schedule_hour is not None:
        upd["schedule_hour"] = int(schedule_hour)
    if enabled is not None:
        upd["enabled"] = bool(enabled)
    _cfg_col.update_one({"_id": "singleton"}, {"$set": upd}, upsert=True)
    return get_config()


def is_connected() -> bool:
    doc = _tok_col.find_one({"_id": "singleton"}) or {}
    return bool(doc.get("refresh_token"))


def get_status() -> Dict:
    last = _log_col.find_one({}, sort=[("started_at", -1)]) or {}
    cfg = get_config()
    return {
        "connected": is_connected(),
        "config": cfg,
        "last_run": {
            "status":     last.get("status"),
            "started_at": last.get("started_at"),
            "ended_at":   last.get("ended_at"),
            "file_id":    last.get("file_id"),
            "filename":   last.get("filename"),
            "size_bytes": last.get("size_bytes"),
            "error":      last.get("error"),
        } if last else None,
        "redirect_uri": _drive_redirect_uri(),
    }


def store_token(refresh_token: str, access_token: Optional[str] = None,
                expiry_iso: Optional[str] = None, scopes: Optional[List[str]] = None,
                actor: str = "admin") -> None:
    _tok_col.update_one(
        {"_id": "singleton"},
        {"$set": {
            "refresh_token": refresh_token,
            "access_token":  access_token,
            "expiry":        expiry_iso,
            "scopes":        scopes or DRIVE_SCOPES,
            "connected_by":  actor,
            "connected_at":  datetime.now(timezone.utc).isoformat(),
        }},
        upsert=True,
    )


def clear_token() -> None:
    _tok_col.delete_one({"_id": "singleton"})


# ---------------------------------------------------------------------------
# OAuth helpers
# ---------------------------------------------------------------------------

def build_auth_url(state: str) -> str:
    from google_auth_oauthlib.flow import Flow
    redir = _drive_redirect_uri()
    flow = Flow.from_client_config(
        {"web": {
            "client_id":     GOOGLE_CLIENT_ID,
            "client_secret": GOOGLE_CLIENT_SECRET,
            "auth_uri":      "https://accounts.google.com/o/oauth2/auth",
            "token_uri":     "https://oauth2.googleapis.com/token",
            "redirect_uris": [redir],
        }},
        scopes=DRIVE_SCOPES,
        redirect_uri=redir,
    )
    url, _ = flow.authorization_url(
        access_type="offline", include_granted_scopes="true",
        prompt="consent", state=state,
    )
    return url


def exchange_code(code: str) -> Dict:
    from google_auth_oauthlib.flow import Flow
    redir = _drive_redirect_uri()
    flow = Flow.from_client_config(
        {"web": {
            "client_id":     GOOGLE_CLIENT_ID,
            "client_secret": GOOGLE_CLIENT_SECRET,
            "auth_uri":      "https://accounts.google.com/o/oauth2/auth",
            "token_uri":     "https://oauth2.googleapis.com/token",
            "redirect_uris": [redir],
        }},
        scopes=None,
        redirect_uri=redir,
    )
    flow.fetch_token(code=code)
    creds = flow.credentials
    return {
        "refresh_token": creds.refresh_token,
        "access_token":  creds.token,
        "expiry":        creds.expiry.isoformat() if creds.expiry else None,
        "scopes":        list(creds.scopes or []),
    }


def _get_drive_service():
    from google.oauth2.credentials import Credentials
    from google.auth.transport.requests import Request as GoogleRequest
    from googleapiclient.discovery import build
    tok = _tok_col.find_one({"_id": "singleton"})
    if not tok or not tok.get("refresh_token"):
        raise RuntimeError("Drive not connected")
    creds = Credentials(
        token=tok.get("access_token"),
        refresh_token=tok["refresh_token"],
        token_uri="https://oauth2.googleapis.com/token",
        client_id=GOOGLE_CLIENT_ID,
        client_secret=GOOGLE_CLIENT_SECRET,
        scopes=tok.get("scopes") or DRIVE_SCOPES,
    )
    if not creds.valid:
        creds.refresh(GoogleRequest())
        _tok_col.update_one({"_id": "singleton"}, {"$set": {
            "access_token": creds.token,
            "expiry": creds.expiry.isoformat() if creds.expiry else None,
        }})
    return build("drive", "v3", credentials=creds, cache_discovery=False)


# ---------------------------------------------------------------------------
# Backup operations
# ---------------------------------------------------------------------------

def _make_backup_file() -> str:
    """Run mongodump + gzip → returns the local path to the .gz file."""
    ist_now = datetime.now(timezone.utc).astimezone(_IST)
    stamp = ist_now.strftime("%Y-%m-%d__%H-%M")
    fname = f"{DB_NAME}__{stamp}.archive.gz"
    out_dir = tempfile.mkdtemp(prefix="cwt_backup_")
    out_path = os.path.join(out_dir, fname)

    # Use mongodump's --archive=- + gzip pipe for portability
    archive_path = out_path[:-3]  # strip .gz
    cmd = [
        "mongodump", "--uri", MONGO_URL, "--db", DB_NAME,
        "--archive=" + archive_path, "--quiet",
    ]
    subprocess.check_call(cmd)
    with open(archive_path, "rb") as src, gzip.open(out_path, "wb") as dst:
        shutil.copyfileobj(src, dst)
    os.remove(archive_path)
    return out_path


def list_backups(limit: int = 50) -> List[Dict]:
    if not is_connected():
        return []
    cfg = get_config()
    folder = cfg["folder_id"]
    if not folder:
        return []
    svc = _get_drive_service()
    q = f"'{folder}' in parents and trashed=false"
    res = svc.files().list(
        q=q, orderBy="createdTime desc", pageSize=int(limit),
        fields="files(id, name, size, createdTime, mimeType)",
    ).execute()
    return res.get("files", [])


def run_backup_now(triggered_by: str = "admin") -> Dict:
    if not is_connected():
        raise RuntimeError("Drive not connected — connect first")
    cfg = get_config()
    folder = cfg.get("folder_id")
    if not folder:
        raise RuntimeError("Destination folder ID not set in config")

    started = datetime.now(timezone.utc)
    log = {
        "id": new_id(),
        "started_at": started.isoformat(),
        "status": "running",
        "triggered_by": triggered_by,
    }
    _log_col.insert_one(dict(log))

    try:
        path = _make_backup_file()
        size = os.path.getsize(path)

        from googleapiclient.http import MediaFileUpload
        svc = _get_drive_service()
        media = MediaFileUpload(path, mimetype="application/gzip", resumable=True)
        meta = {"name": os.path.basename(path), "parents": [folder]}
        result = svc.files().create(body=meta, media_body=media,
                                    fields="id, name, size, createdTime").execute()

        _log_col.update_one({"id": log["id"]}, {"$set": {
            "status":     "success",
            "ended_at":   datetime.now(timezone.utc).isoformat(),
            "file_id":    result.get("id"),
            "filename":   result.get("name"),
            "size_bytes": int(size),
        }})

        # Retention prune
        keep_n = int(cfg.get("retention_days") or 30)
        files = list_backups(limit=keep_n + 50)
        for f in files[keep_n:]:
            try:
                svc.files().delete(fileId=f["id"]).execute()
                logger.info(f"[BACKUP] pruned old backup: {f['name']}")
            except Exception as e:
                logger.error(f"[BACKUP] prune failed for {f['name']}: {e}")

        # Cleanup local temp
        try:
            shutil.rmtree(os.path.dirname(path), ignore_errors=True)
        except Exception:
            pass

        return {"ok": True, "file_id": result.get("id"), "filename": result.get("name"),
                "size_bytes": size}
    except Exception as e:
        logger.error(f"[BACKUP] failed: {e}")
        _log_col.update_one({"id": log["id"]}, {"$set": {
            "status":   "failed",
            "ended_at": datetime.now(timezone.utc).isoformat(),
            "error":    str(e),
        }})
        # Notify admin on repeated failure
        recent = list(_log_col.find({}, sort=[("started_at", -1)]).limit(2))
        if len(recent) >= 2 and all(r.get("status") == "failed" for r in recent):
            try:
                from app.services.email import render_email_template, send_email_async
                send_email_async(
                    ADMIN_EMAIL,
                    "Mongo backup FAILED twice in a row",
                    render_email_template(
                        title="Backup needs attention",
                        preheader="Two consecutive backup runs have failed.",
                        body_html=f"<p>Last error: <code>{str(e)[:500]}</code></p>",
                    ),
                )
            except Exception:
                pass
        raise


def delete_backup_file(file_id: str) -> bool:
    svc = _get_drive_service()
    svc.files().delete(fileId=file_id).execute()
    return True


def get_backup_blob(file_id: str) -> bytes:
    """Streams the file from Drive into memory and returns bytes."""
    import io
    from googleapiclient.http import MediaIoBaseDownload
    svc = _get_drive_service()
    buf = io.BytesIO()
    req = svc.files().get_media(fileId=file_id)
    dl = MediaIoBaseDownload(buf, req)
    done = False
    while not done:
        _, done = dl.next_chunk()
    buf.seek(0)
    return buf.read()


# ---------------------------------------------------------------------------
# Background scheduler
# ---------------------------------------------------------------------------

class _Scheduler:
    def __init__(self) -> None:
        self._stop = threading.Event()
        self._thread: Optional[threading.Thread] = None

    def start(self) -> None:
        if self._thread and self._thread.is_alive():
            return
        self._thread = threading.Thread(target=self._run, name="drive-backup-scheduler", daemon=True)
        self._thread.start()
        logger.info("[BACKUP] scheduler started")

    def _run(self) -> None:
        while not self._stop.is_set():
            try:
                cfg = get_config()
                if cfg["enabled"] and is_connected() and cfg["folder_id"]:
                    now_ist = datetime.now(timezone.utc).astimezone(_IST)
                    target = now_ist.replace(hour=cfg["schedule_hour"], minute=0,
                                             second=0, microsecond=0)
                    # Has the target passed today AND we haven't run successfully today?
                    if now_ist >= target:
                        today_str = now_ist.strftime("%Y-%m-%d")
                        last_ok = _log_col.find_one({"status": "success"},
                                                    sort=[("started_at", -1)])
                        last_day = ""
                        if last_ok and last_ok.get("started_at"):
                            try:
                                d = datetime.fromisoformat(last_ok["started_at"])
                                last_day = d.astimezone(_IST).strftime("%Y-%m-%d")
                            except Exception:
                                pass
                        if last_day != today_str:
                            logger.info("[BACKUP] scheduler triggering daily run")
                            try:
                                run_backup_now(triggered_by="scheduler")
                            except Exception:
                                pass
            except Exception as e:  # pragma: no cover
                logger.error(f"[BACKUP] scheduler loop error: {e}")
            time.sleep(60)


_sched = _Scheduler()


def start_scheduler() -> None:
    _sched.start()
