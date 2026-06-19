"""Admin endpoints for Google Drive backup."""
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import RedirectResponse, Response
from pydantic import BaseModel

from app.services.audit import audit_log
from app.services.drive_backup import (
    build_auth_url, exchange_code, store_token, clear_token,
    get_config, save_config, get_status, list_backups,
    run_backup_now, delete_backup_file, get_backup_blob, is_connected,
)
from app.services.security import require_admin
from app.config import FRONTEND_URL

router = APIRouter(prefix="/api")


class ConfigIn(BaseModel):
    folder_id:      Optional[str] = None
    retention_days: Optional[int] = None
    schedule_hour:  Optional[int] = None
    enabled:        Optional[bool] = None


# ---- OAuth ----

@router.get("/oauth/drive/start")
async def drive_oauth_start(admin: dict = Depends(require_admin)):
    url = build_auth_url(state=(admin.get("email") or "admin"))
    return {"authorization_url": url}


@router.get("/oauth/drive/callback")
async def drive_oauth_callback(code: str = Query(...), state: str = Query("")):
    """User-visible — finishes OAuth, stores refresh_token, redirects back to the admin page."""
    try:
        tok = exchange_code(code)
    except Exception as e:
        raise HTTPException(400, f"OAuth exchange failed: {e}")
    if not tok.get("refresh_token"):
        raise HTTPException(400, "Google did not return a refresh_token. Revoke this app's access in your Google account and try again.")
    store_token(
        refresh_token=tok["refresh_token"],
        access_token=tok.get("access_token"),
        expiry_iso=tok.get("expiry"),
        scopes=tok.get("scopes"),
        actor=state or "admin",
    )
    await audit_log({"email": state}, "drive_connected", target_type="drive_oauth")
    front = (FRONTEND_URL or "").rstrip("/")
    return RedirectResponse(url=f"{front}/manage-cwt-portal-2026/backup?connected=1", status_code=302)


@router.post("/admin/drive/disconnect")
async def drive_disconnect(admin: dict = Depends(require_admin)):
    clear_token()
    await audit_log(admin, "drive_disconnected", target_type="drive_oauth")
    return {"ok": True}


# ---- Config + status ----

@router.get("/admin/backup/status")
async def status(_: dict = Depends(require_admin)):
    return get_status()


@router.put("/admin/backup/config")
async def update_config(payload: ConfigIn, admin: dict = Depends(require_admin)):
    new = save_config(
        folder_id=payload.folder_id,
        retention_days=payload.retention_days,
        schedule_hour=payload.schedule_hour,
        enabled=payload.enabled,
        updated_by=admin.get("email") or "admin",
    )
    return {"ok": True, "config": new}


# ---- Run / list / download / delete ----

@router.post("/admin/backup/run-now")
async def run_now(admin: dict = Depends(require_admin)):
    if not is_connected():
        raise HTTPException(400, "Drive not connected — click Connect Drive first")
    try:
        res = run_backup_now(triggered_by=admin.get("email") or "admin")
    except RuntimeError as e:
        raise HTTPException(400, str(e))
    except Exception as e:
        raise HTTPException(500, f"Backup failed: {e}")
    await audit_log(admin, "backup_run", target_type="backup", target_id=res.get("file_id"),
                    extra={"filename": res.get("filename"), "size": res.get("size_bytes")})
    return res


@router.get("/admin/backup/files")
async def list_files(_: dict = Depends(require_admin)):
    return list_backups(limit=100)


@router.get("/admin/backup/files/{file_id}/download")
async def download_file(file_id: str, _: dict = Depends(require_admin)):
    try:
        blob = get_backup_blob(file_id)
    except Exception as e:
        raise HTTPException(500, f"Download failed: {e}")
    return Response(
        content=blob, media_type="application/gzip",
        headers={"Content-Disposition": f'attachment; filename="{file_id}.archive.gz"'},
    )


@router.delete("/admin/backup/files/{file_id}")
async def delete_file(file_id: str, admin: dict = Depends(require_admin)):
    try:
        delete_backup_file(file_id)
    except Exception as e:
        raise HTTPException(500, f"Delete failed: {e}")
    await audit_log(admin, "backup_delete", target_type="backup", target_id=file_id)
    return {"ok": True}
