"""Internship open/close settings + domain-based week-wise task assignments.

Model:
- `internship_settings` (singleton): controls if internship APPLICATIONS are open.
- `domain_configs`: per-domain { duration_weeks, is_open, dates }.
- `tasks`: per-domain per-week PDF (domain + week_number unique).
  Each task has `is_open` (boolean) and optional `scheduled_open_at` (ISO datetime).
  Public flow only shows tasks where is_open=true OR scheduled_open_at<=now.

Public flow:
- Intern enters Offer Letter ID → system finds offer letter → intern's domain →
  returns domain config + visible week-wise tasks for that domain (only if domain.is_open).
"""
import base64
from datetime import datetime, timezone
from typing import Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from fastapi.responses import Response as FastAPIResponse
from pydantic import BaseModel, Field

from app.config import FRONTEND_URL
from app.db import db, logger
from app.services.email import render_email_template, send_email_async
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
    # Backfill defaults for legacy task documents that pre-date the visibility feature
    if "is_open" not in doc:
        doc["is_open"] = False
    if "scheduled_open_at" not in doc:
        doc["scheduled_open_at"] = None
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
MAX_ZIP_BYTES = 50 * 1024 * 1024  # 50 MB
ZIP_MAGIC = (b"PK\x03\x04", b"PK\x05\x06", b"PK\x07\x08")
ALLOWED_STATUSES = {"pending", "approved", "rejected", "changes_requested"}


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
    return [_strip(r) for r in rows]


@router.post("/admin/tasks")
async def admin_upload_task(
    domain: str = Form(...),
    week_number: int = Form(..., ge=1, le=52),
    title: str = Form(...),
    description: Optional[str] = Form(None),
    is_open: bool = Form(True),
    scheduled_open_at: Optional[str] = Form(None),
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

    sched = (scheduled_open_at or "").strip() or None
    # Validate datetime if provided
    if sched:
        try:
            datetime.fromisoformat(sched.replace("Z", "+00:00"))
        except Exception:
            raise HTTPException(400, "scheduled_open_at must be ISO-8601 datetime")

    doc = {
        "id": new_id(),
        "domain": domain.strip(),
        "week_number": int(week_number),
        "title": title.strip(),
        "description": (description or "").strip(),
        "filename": pdf.filename or f"week-{week_number}-task.pdf",
        "size_bytes": len(content),
        "pdf_b64": base64.b64encode(content).decode("ascii"),
        "is_open": bool(is_open) and not sched,  # if scheduled, start as closed
        "scheduled_open_at": sched,
        "created_at": now_utc().isoformat(),
    }
    # Replace any existing task at the same domain+week (one task per week)
    await db.tasks.delete_many({"domain": doc["domain"], "week_number": doc["week_number"]})
    await db.tasks.insert_one(doc)

    # If task is immediately open, fire "task is ready" emails to interns of this domain
    if doc["is_open"]:
        try:
            await _notify_interns_task_open(doc)
        except Exception as e:
            logger.error(f"[TASK NOTIFY] failed: {e}")

    doc.pop("pdf_b64", None)
    return _strip(doc)


class TaskVisibilityIn(BaseModel):
    is_open: Optional[bool] = None
    scheduled_open_at: Optional[str] = None  # ISO datetime; empty string clears it


@router.put("/admin/tasks/{task_id}/visibility")
async def admin_task_visibility(
    task_id: str, payload: TaskVisibilityIn, _: dict = Depends(require_admin)
):
    """Open / close / schedule an existing task. Sends notification when toggled
    from closed → open."""
    task = await db.tasks.find_one({"id": task_id})
    if not task:
        raise HTTPException(404, "Task not found")

    update: dict = {"updated_at": now_utc().isoformat()}
    notify = False

    if payload.is_open is not None:
        new_open = bool(payload.is_open)
        if new_open and not task.get("is_open"):
            notify = True
        update["is_open"] = new_open
        if new_open:
            update["scheduled_open_at"] = None  # clear schedule on manual open

    if payload.scheduled_open_at is not None:
        sched = (payload.scheduled_open_at or "").strip() or None
        if sched:
            try:
                datetime.fromisoformat(sched.replace("Z", "+00:00"))
            except Exception:
                raise HTTPException(400, "scheduled_open_at must be ISO-8601 datetime")
            update["scheduled_open_at"] = sched
            update["is_open"] = False  # closed until scheduler opens it
            notify = False
        else:
            update["scheduled_open_at"] = None

    await db.tasks.update_one({"id": task_id}, {"$set": update})

    if notify:
        try:
            merged = {**task, **update}
            await _notify_interns_task_open(merged)
        except Exception as e:
            logger.error(f"[TASK NOTIFY] failed: {e}")

    return {"ok": True, **{k: v for k, v in update.items() if k != "updated_at"}}


async def _notify_interns_task_open(task: dict) -> None:
    """Email every intern whose offer letter matches this task's domain that the
    task is live. Idempotent: writes a marker so we never re-send for same task."""
    if not task.get("is_open"):
        return
    marker = await db.task_open_notify_log.find_one({"task_id": task["id"]})
    if marker:
        return
    domain = (task.get("domain") or "").strip()
    if not domain:
        return
    offers = await db.offer_letters.find(
        {"domain": domain}, {"_id": 0, "student_name": 1, "student_email": 1, "offer_id": 1}
    ).to_list(5000)
    sent = 0
    tasks_url = f"{(FRONTEND_URL or '').rstrip('/')}/tasks"
    for offer in offers:
        email = (offer.get("student_email") or "").strip()
        if not email:
            continue
        week = task.get("week_number")
        title = task.get("title") or f"Week {week} task"
        subject = f"Week {week} task is live — let's start, {offer.get('student_name') or 'intern'}!"
        body_html = (
            f"<p>Hi {offer.get('student_name') or 'there'},</p>"
            f"<p>Great news — your <b>Week {week}</b> task for <b>{domain}</b> is now open. "
            f"Open the brief below and start working on it today.</p>"
            f"<div style='background:#f9fafb;border-left:3px solid #002FA7;padding:14px 18px;margin:14px 0;'>"
            f"<div style='font-size:11px;text-transform:uppercase;letter-spacing:0.15em;color:#6b7280;'>Task</div>"
            f"<div style='font-weight:700;color:#0A0A0A;margin-top:4px;'>Week {week} — {title}</div>"
            + (f"<div style='color:#4B5563;margin-top:4px;font-size:13px;'>{task.get('description')}</div>" if task.get('description') else "")
            + "</div>"
            + "<p style='margin-top:10px;'>Open your task portal, download the brief, and submit your work as a single <b>.zip</b> file.</p>"
            + f"<p style='color:#6b7280;font-size:12px;'>Offer ID: <span style='font-family:Menlo,monospace;'>{offer.get('offer_id')}</span></p>"
        )
        send_email_async(
            email,
            subject,
            render_email_template(
                title=subject,
                preheader=f"Week {week} task is now live for {domain}",
                body_html=body_html,
                cta_label="Open Task Portal",
                cta_url=tasks_url,
            ),
            event_key="task_week_opened",
        )
        sent += 1
    await db.task_open_notify_log.insert_one({
        "task_id": task["id"],
        "domain": domain,
        "week_number": task.get("week_number"),
        "sent_count": sent,
        "sent_at": now_utc().isoformat(),
    })
    logger.info(f"[TASK NOTIFY] task {task['id']} (W{task.get('week_number')} {domain}) notified {sent} intern(s)")


async def open_scheduled_tasks() -> int:
    """Called by the reminders loop. Opens any task whose scheduled_open_at <= now."""
    now_iso = now_utc().isoformat()
    cursor = db.tasks.find({
        "is_open": {"$ne": True},
        "scheduled_open_at": {"$ne": None, "$lte": now_iso},
    })
    opened = 0
    async for t in cursor:
        await db.tasks.update_one(
            {"id": t["id"]},
            {"$set": {"is_open": True, "scheduled_open_at": None, "opened_at": now_iso}},
        )
        try:
            await _notify_interns_task_open({**t, "is_open": True})
        except Exception as e:
            logger.error(f"[TASK NOTIFY] scheduler failed for {t.get('id')}: {e}")
        opened += 1
    if opened:
        logger.info(f"[TASK SCHEDULER] opened {opened} scheduled task(s)")
    return opened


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


async def _intern_completion(offer_id: str) -> Optional[dict]:
    """Return the paid certificate doc for this offer letter, or None.

    Once a paid certificate exists, the intern's task page is FROZEN — no further
    submissions, no PDF downloads, and admin task changes are no longer visible.
    Only the referral panel stays interactive.
    """
    if not offer_id:
        return None
    cert = await db.certificates.find_one(
        {"offer_id": offer_id, "paid": True},
        {"_id": 0, "certificate_id": 1, "issue_date": 1, "paid_at": 1, "domain": 1},
    )
    return cert or None


@router.post("/tasks/unlock")
async def public_unlock_tasks(payload: UnlockIn):
    """Single-step: enter offer letter ID → returns intern info, their domain's
    config + all week-wise tasks for that domain (only if domain is OPEN).

    If the intern has already received a PAID certificate, the task page is
    frozen: tasks list is returned empty so admin changes don't affect the
    intern any more, and a `completed: True` flag is returned. Only the
    referral panel stays interactive on the frontend.
    """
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

    completion_cert = await _intern_completion(offer.get("offer_id"))
    if completion_cert:
        return {
            "intern": {
                "name": offer.get("student_name"),
                "domain": intern_domain,
                "offer_id": offer.get("offer_id"),
                "start_date": offer.get("start_date"),
                "end_date": offer.get("end_date"),
            },
            "config": _strip(config),
            "tasks": [],
            "completed": True,
            "certificate": {
                "certificate_id": completion_cert.get("certificate_id"),
                "issue_date": completion_cert.get("issue_date"),
                "paid_at": completion_cert.get("paid_at"),
                "domain": completion_cert.get("domain") or intern_domain,
            },
        }

    now_iso = now_utc().isoformat()
    tasks = (
        await db.tasks.find(
            {
                "domain": intern_domain,
                "$or": [
                    {"is_open": True},
                    {"scheduled_open_at": {"$ne": None, "$lte": now_iso}},
                ],
            },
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
        "config": _strip(config),
        "tasks": [_strip(t) for t in tasks],
        "completed": False,
    }


@router.get("/tasks/file/{task_id}")
async def public_task_download(task_id: str, offer_letter_id: str):
    """Gated PDF download. Validates offer letter + domain match + domain open + task open."""
    task = await db.tasks.find_one({"id": task_id})
    if not task or not task.get("pdf_b64"):
        raise HTTPException(404, "Task not found")
    config = await db.domain_configs.find_one({"domain": task.get("domain")})
    if not config or not config.get("is_open"):
        raise HTTPException(403, "This task is currently not available.")
    # Per-task visibility
    is_visible = bool(task.get("is_open"))
    sched = task.get("scheduled_open_at")
    if (not is_visible) and sched:
        try:
            if datetime.fromisoformat(sched.replace("Z", "+00:00")) <= datetime.now(timezone.utc):
                is_visible = True
        except Exception:
            pass
    if not is_visible:
        raise HTTPException(403, "This task is not open yet.")
    offer = await _verify_intern(offer_letter_id)
    if (offer.get("domain") or "").strip() != task.get("domain", "").strip():
        raise HTTPException(403, "This task is not assigned to your domain.")
    if await _intern_completion(offer.get("offer_id")):
        raise HTTPException(403, "Your internship is completed. Task downloads are closed.")

    pdf_bytes = base64.b64decode(task["pdf_b64"])
    return FastAPIResponse(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'inline; filename="{task.get("filename", "task.pdf")}"'
        },
    )


# ---------------------------------------------------------------------------
# WORK SUBMISSIONS (intern uploads ZIP per week)
# ---------------------------------------------------------------------------

class SubmissionStatusIn(BaseModel):
    status: str
    admin_notes: Optional[str] = None


def _strip_sub(s: dict, *, include_zip: bool = False) -> dict:
    s.pop("_id", None)
    if not include_zip:
        s.pop("zip_b64", None)
    return s


@router.post("/tasks/submit-work")
async def public_submit_work(
    offer_letter_id: str = Form(...),
    week_number: int = Form(..., ge=1, le=52),
    notes: Optional[str] = Form(None),
    zip_file: UploadFile = File(...),
):
    offer = await _verify_intern(offer_letter_id)
    intern_domain = (offer.get("domain") or "").strip()
    if not intern_domain:
        raise HTTPException(400, "Your offer letter is missing a domain. Contact admin.")
    if await _intern_completion(offer.get("offer_id")):
        raise HTTPException(403, "Your internship is completed. Submissions are closed.")

    config = await db.domain_configs.find_one({"domain": intern_domain})
    if not config:
        raise HTTPException(403, f"Submissions for '{intern_domain}' are not active yet.")
    if not config.get("is_open"):
        raise HTTPException(403, f"Submissions for '{intern_domain}' are currently closed.")
    if int(week_number) > int(config.get("duration_weeks", 0)):
        raise HTTPException(400, f"Week {week_number} is outside your domain's {config.get('duration_weeks')}-week duration.")

    content = await zip_file.read()
    if len(content) == 0:
        raise HTTPException(400, "Empty file.")
    if len(content) > MAX_ZIP_BYTES:
        raise HTTPException(400, "ZIP too large (max 50 MB).")
    if not any(content.startswith(m) for m in ZIP_MAGIC):
        raise HTTPException(400, "Only ZIP files are allowed. Please bundle all your files into a .zip and try again.")

    now_iso = now_utc().isoformat()
    doc = {
        "id": new_id(),
        "offer_letter_id": offer.get("offer_id"),
        "student_name": offer.get("student_name"),
        "student_email": offer.get("student_email"),
        "domain": intern_domain,
        "week_number": int(week_number),
        "filename": zip_file.filename or f"week-{week_number}-submission.zip",
        "size_bytes": len(content),
        "notes": (notes or "").strip(),
        "zip_b64": base64.b64encode(content).decode("ascii"),
        "status": "pending",
        "admin_notes": "",
        "submitted_at": now_iso,
        "updated_at": now_iso,
    }
    # Replace prior submission for the same intern+week (latest counts)
    await db.work_submissions.delete_many(
        {"offer_letter_id": doc["offer_letter_id"], "week_number": doc["week_number"]}
    )
    await db.work_submissions.insert_one(doc)
    return _strip_sub(doc)


@router.get("/tasks/my-submissions")
async def public_my_submissions(offer_letter_id: str):
    offer = await _verify_intern(offer_letter_id)
    rows = (
        await db.work_submissions.find(
            {"offer_letter_id": offer.get("offer_id")},
            {"_id": 0, "zip_b64": 0},
        )
        .sort("week_number", 1)
        .to_list(500)
    )
    return rows


@router.get("/admin/submissions")
async def admin_list_submissions(
    domain: Optional[str] = None,
    offer_letter_id: Optional[str] = None,
    status: Optional[str] = None,
    _: dict = Depends(require_admin),
):
    q: dict = {}
    if domain:
        q["domain"] = domain
    if offer_letter_id:
        q["offer_letter_id"] = offer_letter_id
    if status:
        q["status"] = status
    rows = (
        await db.work_submissions.find(q, {"_id": 0, "zip_b64": 0})
        .sort("submitted_at", -1)
        .to_list(5000)
    )
    return rows


@router.get("/admin/submissions/grouped")
async def admin_submissions_grouped(_: dict = Depends(require_admin)):
    """Group submissions by intern (offer letter id), include domain duration so
    the admin UI can render N week-slots per intern."""
    subs = await db.work_submissions.find({}, {"_id": 0, "zip_b64": 0}).sort("submitted_at", -1).to_list(10000)
    configs = await db.domain_configs.find({}, {"_id": 0}).to_list(500)
    config_by_domain = {c["domain"]: c for c in configs}

    interns: dict = {}
    for s in subs:
        key = s["offer_letter_id"]
        if key not in interns:
            cfg = config_by_domain.get(s["domain"]) or {}
            interns[key] = {
                "offer_letter_id": key,
                "student_name": s.get("student_name"),
                "student_email": s.get("student_email"),
                "domain": s["domain"],
                "duration_weeks": int(cfg.get("duration_weeks", 0)) or None,
                "submissions": [],
                "latest_submitted_at": s.get("submitted_at"),
            }
        interns[key]["submissions"].append(s)

    return list(interns.values())


@router.put("/admin/submissions/{sub_id}")
async def admin_update_submission(
    sub_id: str, payload: SubmissionStatusIn, _: dict = Depends(require_admin)
):
    if payload.status not in ALLOWED_STATUSES:
        raise HTTPException(400, f"Status must be one of: {sorted(ALLOWED_STATUSES)}")
    res = await db.work_submissions.update_one(
        {"id": sub_id},
        {"$set": {
            "status": payload.status,
            "admin_notes": (payload.admin_notes or "").strip(),
            "updated_at": now_utc().isoformat(),
        }},
    )
    if res.matched_count == 0:
        raise HTTPException(404, "Submission not found")
    return {"ok": True}


@router.delete("/admin/submissions/{sub_id}")
async def admin_delete_submission(sub_id: str, _: dict = Depends(require_admin)):
    await db.work_submissions.delete_one({"id": sub_id})
    return {"ok": True}


@router.get("/admin/submissions/{sub_id}/download")
async def admin_download_submission(sub_id: str, _: dict = Depends(require_admin)):
    sub = await db.work_submissions.find_one({"id": sub_id})
    if not sub or not sub.get("zip_b64"):
        raise HTTPException(404, "Submission not found")
    return FastAPIResponse(
        content=base64.b64decode(sub["zip_b64"]),
        media_type="application/zip",
        headers={
            "Content-Disposition": f'attachment; filename="{sub.get("filename", "submission.zip")}"'
        },
    )
