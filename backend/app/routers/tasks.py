"""Internship open/close settings + domain-based week-wise task assignments.

Model:
- `internship_settings` (singleton): controls if internship APPLICATIONS are open.
- `domain_configs`: per-domain { duration_weeks, is_open, dates }.
- `tasks`: per-domain per-week PDF (domain + week_number unique).

Public flow:
- Intern enters Offer Letter ID → system finds offer letter → intern's domain →
  returns domain config + all tasks for that domain ordered by week, ONLY if domain.is_open.
"""
import base64
from typing import Optional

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
    open_date: Optional[str] = None          # "YYYY-MM-DD"
    close_date: Optional[str] = None
    closed_message: Optional[str] = None


class DomainConfigIn(BaseModel):
    duration_weeks: int = Field(ge=1, le=52)
    is_open: bool = False
    open_date: Optional[str] = None
    close_date: Optional[str] = None
    description: Optional[str] = None


# ---------------------------------------------------------------------------
# Internship application open/close window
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
# Domain configs (per-domain duration + open/close)
# ---------------------------------------------------------------------------

def _strip(doc: dict) -> dict:
    doc.pop("_id", None)
    return doc


@router.get("/admin/domain-configs")
async def admin_list_domain_configs(_: dict = Depends(require_admin)):
    rows = await db.domain_configs.find({}, {"_id": 0}).sort("domain", 1).to_list(500)
    return rows


@router.get("/admin/domain-configs/{domain}")
async def admin_get_domain_config(domain: str, _: dict = Depends(require_admin)):
    row = await db.domain_configs.find_one({"domain": domain}, {"_id": 0})
    if not row:
        raise HTTPException(404, "Domain config not set")
    return row


@router.put("/admin/domain-configs/{domain}")
async def admin_upsert_domain_config(
    domain: str, payload: DomainConfigIn, _: dict = Depends(require_admin)
):
    data = payload.model_dump()
    data["domain"] = domain
    data["updated_at"] = now_utc().isoformat()
    await db.domain_configs.update_one(
        {"domain": domain},
        {"$set": data, "$setOnInsert": {"id": new_id(), "created_at": data["updated_at"]}},
        upsert=True,
    )
    return {"ok": True, **data}


@router.delete("/admin/domain-configs/{domain}")
async def admin_delete_domain_config(domain: str, _: dict = Depends(require_admin)):
    await db.domain_configs.delete_one({"domain": domain})
    # NB: tasks for the domain are NOT auto-deleted to avoid accidental data loss.
    return {"ok": True}


# ---------------------------------------------------------------------------
# Tasks (domain + week_number)
# ---------------------------------------------------------------------------

MAX_PDF_BYTES = 15 * 1024 * 1024  # 15 MB


@router.get("/admin/tasks")
async def admin_list_tasks(
    domain: Optional[str] = None,
    _: dict = Depends(require_admin),
):
    q: dict = {}
    if domain:
        q["domain"] = domain
    rows = (
        await db.tasks.find(q, {"_id": 0, "pdf_b64": 0})
        .sort([("domain", 1), ("week_number", 1)])
        .to_list(5000)
    )
    return rows


@router.post("/admin/tasks")
async def admin_upload_task(
    domain: str = Form(...),
    week_number: int = Form(..., ge=1, le=52),
    title: str = Form(...),
    description: Optional[str] = Form(None),
    pdf: UploadFile = File(...),
    _: dict = Depends(require_admin),
):
    if pdf.content_type not in ("application/pdf", "application/octet-stream"):
        raise HTTPException(400, "Only PDF files are allowed")
    content = await pdf.read()
    if len(content) > MAX_PDF_BYTES:
        raise HTTPException(400, "PDF too large (max 15 MB)")
    if not content.startswith(b"%PDF"):
        raise HTTPException(400, "File does not look like a valid PDF")

    doc = {
        "id": new_id(),
        "domain": domain.strip(),
        "week_number": int(week_number),
        "title": title.strip(),
        "description": (description or "").strip(),
        "filename": pdf.filename or f"week-{week_number}-task.pdf",
        "size_bytes": len(content),
        "pdf_b64": base64.b64encode(content).decode("ascii"),
        "created_at": now_utc().isoformat(),
    }
    # Replace any existing task at the same domain+week (one task per week)
    await db.tasks.delete_many({"domain": doc["domain"], "week_number": doc["week_number"]})
    await db.tasks.insert_one(doc)
    doc.pop("pdf_b64", None)
    return _strip(doc)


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
# PUBLIC — single-step unlock by offer letter ID
# ---------------------------------------------------------------------------

class UnlockIn(BaseModel):
    offer_letter_id: str = Field(min_length=4, max_length=80)


async def _verify_intern(offer_letter_id: str) -> dict:
    offer = await db.offer_letters.find_one({"offer_id": offer_letter_id.strip()})
    if not offer:
        raise HTTPException(404, "Invalid offer letter ID. Please check & try again.")
    return offer


@router.post("/tasks/unlock")
async def public_unlock_tasks(payload: UnlockIn):
    """Single-step: enter offer letter ID → returns intern info, their domain's
    config + all week-wise tasks for that domain (only if domain is OPEN)."""
    offer = await _verify_intern(payload.offer_letter_id)
    intern_domain = (offer.get("domain") or "").strip()
    if not intern_domain:
        raise HTTPException(400, "Your offer letter is missing a domain. Contact admin.")

    config = await db.domain_configs.find_one({"domain": intern_domain}, {"_id": 0})
    if not config:
        raise HTTPException(
            403,
            f"Tasks for '{intern_domain}' are not yet published. Please check back later.",
        )
    if not config.get("is_open"):
        raise HTTPException(403, f"Tasks for '{intern_domain}' are currently closed.")

    tasks = (
        await db.tasks.find(
            {"domain": intern_domain},
            {"_id": 0, "pdf_b64": 0},
        )
        .sort("week_number", 1)
        .to_list(500)
    )

    return {
        "intern": {
            "name": offer.get("student_name"),
            "domain": intern_domain,
            "offer_id": offer.get("offer_id"),
            "start_date": offer.get("start_date"),
            "end_date": offer.get("end_date"),
        },
        "config": config,
        "tasks": tasks,
    }


@router.get("/tasks/file/{task_id}")
async def public_task_download(task_id: str, offer_letter_id: str):
    """Gated PDF download. Validates offer letter + domain match + domain open."""
    task = await db.tasks.find_one({"id": task_id})
    if not task or not task.get("pdf_b64"):
        raise HTTPException(404, "Task not found")
    config = await db.domain_configs.find_one({"domain": task.get("domain")})
    if not config or not config.get("is_open"):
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
