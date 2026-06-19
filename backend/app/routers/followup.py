"""Post-meeting follow-up flow.

- Background task in the reminders loop sends a "How was your call?" email
  ~30 min after the appointment's end (slot_utc + duration_min + 30 min).
- The email has 3 CTAs:
  1. 👍 / 👎 feedback (one-click — recorded as a vote on `/feedback/<token>`)
  2. "Lock in the project" — opens admin-settable payment link OR quote page
  3. "Leave a Google review" — opens admin-settable Google review URL

The same `reschedule_token` is reused as the feedback token (one secret per
appointment).
"""
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field

from app.db import db
from app.services.audit import audit_log
from app.services.helpers import now_utc
from app.services.security import require_admin

router = APIRouter(prefix="/api")


class FeedbackIn(BaseModel):
    vote: Optional[str] = Field(default=None, pattern="^(up|down)$")
    comment: Optional[str] = Field(default=None, max_length=1500)
    would_recommend: Optional[bool] = None


class AppointmentMetaIn(BaseModel):
    quoted_amount_inr: Optional[int] = Field(default=None, ge=0, le=100_000_000)
    payment_link: Optional[str] = Field(default=None, max_length=400)
    deposit_percent: Optional[int] = Field(default=None, ge=0, le=100)
    notes: Optional[str] = Field(default=None, max_length=2000)


class FollowupSettingsIn(BaseModel):
    google_review_url: Optional[str] = Field(default=None, max_length=400)
    enabled: bool = True
    default_deposit_percent: int = Field(default=25, ge=0, le=100)
    cta_lock_in_url: Optional[str] = Field(default=None, max_length=400)


@router.get("/appointments/feedback/{token}")
async def get_feedback_state(token: str):
    appt = await db.appointments.find_one(
        {"reschedule_token": token},
        {"_id": 0, "google_event_id": 0},
    )
    if not appt:
        raise HTTPException(404, "Feedback link is invalid or expired.")
    settings = await _get_followup_settings()
    fb = await db.appointment_feedback.find_one({"appointment_id": appt["id"]}, {"_id": 0})
    return {
        "appointment": {
            "id": appt.get("id"),
            "name": appt.get("name"),
            "slot_utc": appt.get("slot_utc"),
            "timezone": appt.get("timezone"),
            "topic": appt.get("topic"),
            "quoted_amount_inr": appt.get("quoted_amount_inr"),
            "payment_link": appt.get("payment_link"),
            "deposit_percent": appt.get("deposit_percent") or settings.get("default_deposit_percent", 25),
        },
        "feedback": fb,
        "google_review_url": settings.get("google_review_url") or "",
    }


@router.post("/appointments/feedback/{token}")
async def post_feedback(token: str, payload: FeedbackIn):
    appt = await db.appointments.find_one({"reschedule_token": token})
    if not appt:
        raise HTTPException(404, "Feedback link is invalid or expired.")
    if not (payload.vote or payload.comment):
        raise HTTPException(400, "Please give a thumbs-up/down or write a comment.")

    now_iso = now_utc().isoformat()
    doc = {
        "appointment_id": appt["id"],
        "reschedule_token": token,
        "name": appt.get("name"),
        "email": appt.get("email"),
        "topic": appt.get("topic"),
        "vote": payload.vote,
        "comment": (payload.comment or "").strip(),
        "would_recommend": payload.would_recommend,
        "submitted_at": now_iso,
    }
    await db.appointment_feedback.update_one(
        {"appointment_id": appt["id"]},
        {"$set": doc},
        upsert=True,
    )
    await db.appointments.update_one(
        {"id": appt["id"]},
        {"$set": {"feedback_received": True, "feedback_at": now_iso}},
    )
    return {"ok": True}


# ---------------------------------------------------------------------------
# Admin: per-appointment quote + global follow-up settings
# ---------------------------------------------------------------------------

@router.put("/admin/appointments/{appt_id}/meta")
async def admin_set_appointment_meta(
    appt_id: str, payload: AppointmentMetaIn, request: Request, admin: dict = Depends(require_admin)
):
    update = {k: v for k, v in payload.model_dump().items() if v is not None}
    if not update:
        raise HTTPException(400, "Nothing to update.")
    before = await db.appointments.find_one(
        {"id": appt_id},
        {"_id": 0, "quoted_amount_inr": 1, "deposit_percent": 1, "payment_link": 1, "notes": 1, "name": 1},
    )
    update["meta_updated_at"] = now_utc().isoformat()
    res = await db.appointments.update_one({"id": appt_id}, {"$set": update})
    if res.matched_count == 0:
        raise HTTPException(404, "Appointment not found")
    await audit_log(
        admin, "appointment_meta_update", target_type="appointment",
        target_id=(before or {}).get("name") or appt_id,
        before=before, after=update, request=request,
    )
    return {"ok": True}


@router.get("/admin/feedback")
async def admin_list_feedback(_: dict = Depends(require_admin)):
    rows = (
        await db.appointment_feedback.find({}, {"_id": 0})
        .sort("submitted_at", -1)
        .to_list(2000)
    )
    return rows


DEFAULT_FOLLOWUP_SETTINGS = {
    "google_review_url": "",
    "enabled": True,
    "default_deposit_percent": 25,
    "cta_lock_in_url": "",
}


async def _get_followup_settings() -> dict:
    doc = await db.general_settings.find_one({"_id": "followup"}, {"_id": 0})
    if not doc:
        return dict(DEFAULT_FOLLOWUP_SETTINGS)
    return {**DEFAULT_FOLLOWUP_SETTINGS, **doc}


@router.get("/admin/followup/settings")
async def admin_get_followup_settings(_: dict = Depends(require_admin)):
    return await _get_followup_settings()


@router.put("/admin/followup/settings")
async def admin_update_followup_settings(
    payload: FollowupSettingsIn, _: dict = Depends(require_admin)
):
    data = payload.model_dump()
    data["updated_at"] = now_utc().isoformat()
    await db.general_settings.update_one(
        {"_id": "followup"}, {"$set": data}, upsert=True
    )
    return {"ok": True, **data}
