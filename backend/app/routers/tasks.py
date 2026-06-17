"""Internship open/close settings + Task tracks (1w/2w/4w/5w/ongoing) with
domain-scoped PDF tasks gated by offer letter ID."""
import base64
from datetime import datetime
from typing import List, Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from fastapi.responses import Response as FastAPIResponse
from pydantic import BaseModel, Field

from app.db import db
from app.services.helpers import new_id, now_utc
from app.services.security import require_admin

router = APIRouter(prefix="/api")


# ---------------------------------------------------------------------------
# Schemas
# ---------------------------------------------------------------------------

class InternshipSettingsIn(BaseModel):
    is_open: bool = True
    open_date: Optional[str] = None          # ISO date "YYYY-MM-DD"
    close_date: Optional[str] = None         # ISO date "YYYY-MM-DD"
    closed_message: Optional[str] = None


class TaskTrackIn(BaseModel):
    name: str = Field(min_length=1, max_length=80)        # e.g. "1 Week"
    duration_label: Optional[str] = None                  # e.g. "1 Week", "Ongoing"
    is_open: bool = False
    open_date: Optional[str] = None
    close_date: Optional[str] = None
    description: Optional[str] = None


# ---------------------------------------------------------------------------
# Internship Settings
# ---------------------------------------------------------------------------

DEFAULT_SETTINGS = {
    "is_open": True,
    "open_date": None,
    "close_date": None,
    "closed_message": "Applications are currently closed. Please check back soon.",
}


async def _get_settings() -> dict:
    doc = await db.internship_settings.find_one({"_id": "singleton"}, {"_id": 0})
    if not doc:
        return dict(DEFAULT_SETTINGS)
    return {**DEFAULT_SETTINGS, **doc}


@router.get("/internships/settings")
async def public_internship_settings():
    """Public — used by the Internships page to show open/close + dates."""
    return await _get_settings()


@router.get("/admin/internships/settings")
async def admin_get_internship_settings(_: dict = Depends(require_admin)):
    return await _get_settings()


@router.put("/admin/internships/settings")
async def admin_update_internship_settings(
    payload: InternshipSettingsIn, _: dict = Depends(require_admin)
):
    data = payload.model_dump()
    data["updated_at"] = now_utc().isoformat()
    await db.internship_settings.update_one(
        {"_id": "singleton"}, {"$set": data}, upsert=True
    )
    return {"ok": True, **data}


# ---------------------------------------------------------------------------
# Task Tracks (1 week / 2 week / 4 week / 5 week / ongoing)
# ---------------------------------------------------------------------------

def _strip_track(t: dict) -> dict:
    t.pop("_id", None)
    return t


@router.get("/tasks/tracks")
async def public_list_tracks():
    """Only OPEN tracks are visible to public. We don't reveal tasks here."""
    rows = await db.task_tracks.find({"is_open": True}, {"_id": 0}).sort("order", 1).to_list(100)
    return rows


@router.get("/admin/task-tracks")
async def admin_list_tracks(_: dict = Depends(require_admin)):
    rows = await db.task_tracks.find({}, {"_id": 0}).sort("order", 1).to_list(100)
    return rows


@router.post("/admin/task-tracks")
async def admin_create_track(payload: TaskTrackIn, _: dict = Depends(require_admin)):
    order_doc = await db.task_tracks.find_one({}, sort=[("order", -1)])
    next_order = (order_doc.get("order", 0) + 1) if order_doc else 1
    doc = payload.model_dump()
    doc["id"] = new_id()
    doc["order"] = next_order
    doc["created_at"] = now_utc().isoformat()
    await db.task_tracks.insert_one(doc)
    return _strip_track(doc)


@router.put("/admin/task-tracks/{track_id}")
async def admin_update_track(
    track_id: str, payload: TaskTrackIn, _: dict = Depends(require_admin)
):
    data = payload.model_dump()
    data["updated_at"] = now_utc().isoformat()
    res = await db.task_tracks.update_one({"id": track_id}, {"$set": data})
    if res.matched_count == 0:
        raise HTTPException(404, "Track not found")
    return {"ok": True}


@router.delete("/admin/task-tracks/{track_id}")
async def admin_delete_track(track_id: str, _: dict = Depends(require_admin)):
    await db.task_tracks.delete_one({"id": track_id})
    await db.tasks.delete_many({"track_id": track_id})
    return {"ok": True}


# ---------------------------------------------------------------------------
# Tasks (PDF uploads — per domain, per track)
# ---------------------------------------------------------------------------

MAX_PDF_BYTES = 15 * 1024 * 1024  # 15 MB


def _strip_task(t: dict, *, include_pdf: bool = False) -> dict:
    t.pop("_id", None)
    if not include_pdf:
        t.pop("pdf_b64", None)
    return t


@router.get("/admin/tasks")
async def admin_list_tasks(
    track_id: Optional[str] = None,
    domain: Optional[str] = None,
    _: dict = Depends(require_admin),
):
    q: dict = {}
    if track_id:
        q["track_id"] = track_id
    if domain:
        q["domain"] = domain
    rows = await db.tasks.find(q, {"_id": 0, "pdf_b64": 0}).sort("created_at", -1).to_list(2000)
    return rows


@router.post("/admin/tasks")
async def admin_upload_task(
    track_id: str = Form(...),
    domain: str = Form(...),
    title: str = Form(...),
    description: Optional[str] = Form(None),
    pdf: UploadFile = File(...),
    _: dict = Depends(require_admin),
):
    track = await db.task_tracks.find_one({"id": track_id})
    if not track:
        raise HTTPException(404, "Track not found")
    if pdf.content_type not in ("application/pdf", "application/octet-stream"):
        raise HTTPException(400, "Only PDF files are allowed")
    content = await pdf.read()
    if len(content) > MAX_PDF_BYTES:
        raise HTTPException(400, "PDF too large (max 15 MB)")
    if not content.startswith(b"%PDF"):
        raise HTTPException(400, "File does not look like a valid PDF")

    doc = {
        "id": new_id(),
        "track_id": track_id,
        "domain": domain.strip(),
        "title": title.strip(),
        "description": (description or "").strip(),
        "filename": pdf.filename or f"task-{new_id()[:8]}.pdf",
        "size_bytes": len(content),
        "pdf_b64": base64.b64encode(content).decode("ascii"),
        "created_at": now_utc().isoformat(),
    }
    await db.tasks.insert_one(doc)
    return _strip_task(doc)


@router.delete("/admin/tasks/{task_id}")
async def admin_delete_task(task_id: str, _: dict = Depends(require_admin)):
    await db.tasks.delete_one({"id": task_id})
    return {"ok": True}


@router.get("/admin/tasks/{task_id}/pdf")
async def admin_download_task_pdf(task_id: str, _: dict = Depends(require_admin)):
    doc = await db.tasks.find_one({"id": task_id})
    if not doc or not doc.get("pdf_b64"):
        raise HTTPException(404, "Task PDF not found")
    pdf_bytes = base64.b64decode(doc["pdf_b64"])
    return FastAPIResponse(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'inline; filename="{doc.get("filename", "task.pdf")}"'},
    )


# ---------------------------------------------------------------------------
# PUBLIC — intern-gated access (offer letter ID required)
# ---------------------------------------------------------------------------

class TaskAccessIn(BaseModel):
    offer_letter_id: str = Field(min_length=4, max_length=80)
    track_id: str


async def _verify_intern(offer_letter_id: str) -> dict:
    """Returns the offer letter doc if valid + currently active, else raises."""
    offer = await db.offer_letters.find_one({"offer_id": offer_letter_id.strip()})
    if not offer:
        raise HTTPException(404, "Invalid offer letter ID. Please contact your mentor.")
    return offer


@router.post("/tasks/access")
async def public_task_access(payload: TaskAccessIn):
    """Intern enters offer-letter ID + selects a track →
    returns the tasks ONLY for that intern's domain in that track (if track is open)."""
    track = await db.task_tracks.find_one({"id": payload.track_id}, {"_id": 0})
    if not track:
        raise HTTPException(404, "Track not found.")
    if not track.get("is_open"):
        raise HTTPException(403, "This task track is currently closed.")

    offer = await _verify_intern(payload.offer_letter_id)
    intern_domain = (offer.get("domain") or "").strip()
    if not intern_domain:
        raise HTTPException(400, "Your offer letter is missing a domain. Contact admin.")

    tasks = (
        await db.tasks.find(
            {"track_id": payload.track_id, "domain": intern_domain},
            {"_id": 0, "pdf_b64": 0},
        )
        .sort("created_at", 1)
        .to_list(500)
    )

    return {
        "intern": {
            "name": offer.get("student_name"),
            "domain": intern_domain,
            "offer_id": offer.get("offer_id"),
        },
        "track": track,
        "tasks": tasks,
    }


@router.get("/tasks/file/{task_id}")
async def public_task_download(task_id: str, offer_letter_id: str):
    """Gated PDF download. Caller must present the offer letter ID, and the
    intern's domain must match the task's domain, and the track must be open."""
    task = await db.tasks.find_one({"id": task_id})
    if not task or not task.get("pdf_b64"):
        raise HTTPException(404, "Task not found")
    track = await db.task_tracks.find_one({"id": task.get("track_id")})
    if not track or not track.get("is_open"):
        raise HTTPException(403, "This task is currently not available.")
    offer = await _verify_intern(offer_letter_id)
    if (offer.get("domain") or "").strip() != task.get("domain", "").strip():
        raise HTTPException(403, "This task is not assigned to your domain.")

    pdf_bytes = base64.b64decode(task["pdf_b64"])
    return FastAPIResponse(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'inline; filename="{task.get("filename", "task.pdf")}"'
        },
    )
