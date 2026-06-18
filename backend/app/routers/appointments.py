"""Appointment slots, booking, and admin appointment management."""
import os
from datetime import date, datetime, timedelta, time as dtime, timezone
from typing import List
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, HTTPException, Query, Request

from app.config import (
    COMPANY_NAME,
    COMPANY_TIMEZONE,
    FRONTEND_URL,
    MEETING_URL,
    OFFICIAL_EMAIL,
)
from app.db import db, logger
from app.schemas import AppointmentIn
from app.services.email import render_email_template, send_email_async
from app.services.google import (
    get_google_credentials,
    create_meet_event_sync,
    google_is_connected,
    GOOGLE_OAUTH_KEY,
)
from app.services.helpers import client_ip, new_id, now_utc, rate_limit
from app.services.security import require_admin
from app.config import GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REDIRECT_URI

router = APIRouter(prefix="/api")

# Slot model
CLIENT_START_HOUR = int(os.environ.get("CLIENT_START_HOUR", "9"))
CLIENT_END_HOUR = int(os.environ.get("CLIENT_END_HOUR", "17"))
COMPANY_TZ = ZoneInfo(COMPANY_TIMEZONE)
SLOT_MIN = 30
CLOSED_WEEKDAYS = {6}  # Sunday closed


def _build_day_slots(day: date, client_tz: ZoneInfo) -> List[datetime]:
    if day.weekday() in CLOSED_WEEKDAYS:
        return []
    slots = []
    cursor = datetime.combine(day, dtime(CLIENT_START_HOUR, 0), tzinfo=client_tz)
    end = datetime.combine(day, dtime(CLIENT_END_HOUR, 0), tzinfo=client_tz)
    while cursor < end:
        slots.append(cursor.astimezone(timezone.utc))
        cursor += timedelta(minutes=SLOT_MIN)
    return slots


@router.get("/appointments/slots")
async def available_slots(
    day: str = Query(..., description="YYYY-MM-DD in CLIENT tz"),
    tz: str = Query("Asia/Kolkata", description="IANA timezone of the booking client"),
):
    try:
        target = date.fromisoformat(day)
    except Exception:
        raise HTTPException(400, "Invalid date format")
    try:
        client_tz = ZoneInfo(tz)
    except Exception:
        client_tz = COMPANY_TZ

    today_client = datetime.now(client_tz).date()
    if target <= today_client:
        return {"day": day, "tz": tz, "slots": []}

    all_slots = _build_day_slots(target, client_tz)
    if not all_slots:
        return {"day": day, "tz": tz, "slots": [], "duration_min": SLOT_MIN}
    booked = await db.appointments.find(
        {"slot_utc": {"$gte": all_slots[0].isoformat(),
                      "$lt": (all_slots[-1] + timedelta(minutes=SLOT_MIN)).isoformat()},
         "status": {"$ne": "cancelled"}},
        {"_id": 0, "slot_utc": 1},
    ).to_list(500)
    booked_set = {b["slot_utc"] for b in booked}
    free = [s.isoformat() for s in all_slots if s.isoformat() not in booked_set]
    return {"day": day, "tz": tz, "slots": free, "duration_min": SLOT_MIN}


@router.post("/appointments")
async def book_appointment(payload: AppointmentIn, request: Request):
    ip = client_ip(request)
    if payload.website_url:
        logger.info(f"[HONEYPOT] blocked appointment from {ip}")
        return {"ok": True, "appointment": {}, "display_time": ""}
    if not rate_limit(f"appt:{ip}", 3, 60):
        raise HTTPException(429, "Too many booking attempts. Please wait a minute.")

    slot_iso = payload.slot_utc.astimezone(timezone.utc).isoformat()
    existing = await db.appointments.find_one({"slot_utc": slot_iso, "status": {"$ne": "cancelled"}})
    if existing:
        raise HTTPException(409, "Slot already booked. Please pick another.")

    doc = payload.model_dump(exclude={"website_url"})
    doc["id"] = new_id()
    doc["slot_utc"] = slot_iso
    doc["status"] = "confirmed"
    doc["created_at"] = now_utc().isoformat()
    doc["reschedule_token"] = new_id()
    doc["reminder_24h_sent"] = False
    doc["reminder_1h_sent"] = False

    try:
        client_tz = ZoneInfo(payload.timezone)
    except Exception:
        client_tz = timezone.utc
    local_time = payload.slot_utc.astimezone(client_tz).strftime("%A, %b %d, %Y · %I:%M %p %Z")

    meeting_link = ""
    event_id = None
    creds = await get_google_credentials()
    if creds:
        try:
            event = create_meet_event_sync(
                creds,
                summary=f"Consultation with {payload.name} — {COMPANY_NAME}",
                description=(
                    f"Booked via chandwebtechnology.com\n\n"
                    f"Client: {payload.name}\nEmail: {payload.email}\nPhone: {payload.phone or '-'}\n"
                    f"Company: {payload.company or '-'}\nCountry: {payload.country or '-'}\n"
                    f"Topic: {payload.topic or '-'}\n"
                    f"Client timezone: {payload.timezone}\n"
                ),
                start_utc=payload.slot_utc,
                duration_min=payload.duration_min,
                attendee_emails=[payload.email, OFFICIAL_EMAIL],
                client_tz=payload.timezone,
            )
            meeting_link = event.get("hangoutLink") or ""
            event_id = event.get("id")
        except Exception as e:
            logger.error(f"[GOOGLE] failed to create Meet event: {e}")

    if not meeting_link:
        meeting_link = (MEETING_URL or "").strip()

    doc["meeting_link"] = meeting_link
    doc["google_event_id"] = event_id
    await db.appointments.insert_one(doc)

    meeting_block = (
        f'<p style="margin-top:8px;"><b>Google Meet Link:</b><br/><a href="{meeting_link}" style="color:#002FA7;word-break:break-all;">{meeting_link}</a></p>'
        if meeting_link
        else '<p style="margin-top:8px;color:#6b7280;"><b>Meeting Link:</b> Our team will send the Google Meet link shortly before the call.</p>'
    )
    reschedule_url = f"{(FRONTEND_URL or '').rstrip('/')}/reschedule/{doc['reschedule_token']}"
    reschedule_block = (
        f"<p style='margin-top:18px;'>Need a different time? You can reschedule in one click:</p>"
        f"<table role='presentation' cellspacing='0' cellpadding='0' border='0' style='margin:12px 0;'>"
        f"  <tr><td style='background:#FFD43B;border-radius:2px;'>"
        f"    <a href='{reschedule_url}' style='display:inline-block;padding:12px 22px;color:#0A0A0A;text-decoration:none;font-family:Helvetica,Arial,sans-serif;font-weight:700;font-size:14px;'>Reschedule this meeting</a>"
        f"  </td></tr>"
        f"</table>"
        f"<p style='color:#6b7280;font-size:12px;word-break:break-all;'>{reschedule_url}</p>"
    )
    client_html = (
        f"<p>Hi {payload.name},</p>"
        f"<p>Your free consultation with <b>Chand Web Technology</b> is confirmed for:</p>"
        f"<div style='background:#f9fafb;border-left:3px solid #002FA7;padding:14px 18px;margin:14px 0;font-size:16px;'><b>{local_time}</b></div>"
        f"{meeting_block}"
        f"{reschedule_block}"
        f"<p>We'll send a reminder 24 hours and 1 hour before the meeting.</p>"
        f"<p style='margin-top:24px;color:#6b7280;font-size:13px;'>— Chandru &amp; team<br/>Chand Web Technology</p>"
    )
    send_email_async(
        payload.email,
        f"Your consultation is confirmed — {local_time}",
        render_email_template(
            title="Booking confirmed",
            preheader=f"Your 30-min consultation is scheduled for {local_time}",
            body_html=client_html,
            cta_label="Add to calendar" if meeting_link else None,
            cta_url=meeting_link if meeting_link else None,
        ),
        event_key="appointment_confirmation",
    )
    admin_html = (
        f"<p>A new consultation has just been booked.</p>"
        f"<table cellspacing='0' cellpadding='8' style='border-collapse:collapse;width:100%;margin-top:8px;font-size:14px;'>"
        f"<tr><td style='background:#f9fafb;width:130px;color:#6b7280;'>Client</td><td>{payload.name}</td></tr>"
        f"<tr><td style='background:#f9fafb;color:#6b7280;'>Email</td><td><a href='mailto:{payload.email}' style='color:#002FA7;'>{payload.email}</a></td></tr>"
        f"<tr><td style='background:#f9fafb;color:#6b7280;'>Phone</td><td>{payload.phone or '-'}</td></tr>"
        f"<tr><td style='background:#f9fafb;color:#6b7280;'>Country</td><td>{payload.country or '-'}</td></tr>"
        f"<tr><td style='background:#f9fafb;color:#6b7280;'>Company</td><td>{payload.company or '-'}</td></tr>"
        f"<tr><td style='background:#f9fafb;color:#6b7280;'>Time</td><td><b>{local_time}</b></td></tr>"
        f"<tr><td style='background:#f9fafb;color:#6b7280;'>Topic</td><td>{payload.topic or '-'}</td></tr>"
        f"<tr><td style='background:#f9fafb;color:#6b7280;'>Meet link</td><td>{meeting_link or '(create one before the call)'}</td></tr>"
        f"</table>"
    )
    send_email_async(
        OFFICIAL_EMAIL,
        f"New booking — {payload.name} ({payload.country or '-'})",
        render_email_template(
            title="New consultation booked",
            preheader=f"{payload.name} just booked a call for {local_time}",
            body_html=admin_html,
            cta_label="Open in admin",
            cta_url=f"{FRONTEND_URL}/admin/appointments",
        ),
        event_key="appointment_admin_notify",
    )
    doc.pop("_id", None)
    return {"ok": True, "appointment": doc, "display_time": local_time}


@router.get("/admin/appointments")
async def list_appointments(_: dict = Depends(require_admin)):
    rows = await db.appointments.find({}, {"_id": 0}).sort("slot_utc", -1).to_list(2000)
    return rows


# ---- Reschedule (token-based, public) ----

@router.get("/appointments/reschedule/{token}")
async def get_reschedule(token: str):
    appt = await db.appointments.find_one(
        {"reschedule_token": token},
        {"_id": 0, "google_event_id": 0},
    )
    if not appt:
        raise HTTPException(404, "Reschedule link is invalid or expired.")
    if appt.get("status") == "cancelled":
        raise HTTPException(410, "This appointment was cancelled.")
    # Don't allow reschedule of meetings that already happened
    try:
        slot = datetime.fromisoformat(appt["slot_utc"])
        if slot < now_utc() - timedelta(hours=1):
            raise HTTPException(410, "This meeting has already passed.")
    except HTTPException:
        raise
    except Exception:
        pass
    return {
        "id": appt.get("id"),
        "name": appt.get("name"),
        "email": appt.get("email"),
        "topic": appt.get("topic"),
        "slot_utc": appt.get("slot_utc"),
        "timezone": appt.get("timezone"),
        "duration_min": appt.get("duration_min") or SLOT_MIN,
        "status": appt.get("status"),
    }


@router.post("/appointments/reschedule/{token}")
async def do_reschedule(token: str, payload: AppointmentIn, request: Request):
    """Reschedule an existing appointment using its token. Slot must be free.
    The token, email, name and basic data are preserved; we only move the time.
    """
    ip = client_ip(request)
    if payload.website_url:
        return {"ok": True, "appointment": {}, "display_time": ""}
    if not rate_limit(f"resch:{ip}", 6, 60):
        raise HTTPException(429, "Too many attempts. Please wait a minute.")

    appt = await db.appointments.find_one({"reschedule_token": token})
    if not appt:
        raise HTTPException(404, "Reschedule link is invalid or expired.")
    if appt.get("status") == "cancelled":
        raise HTTPException(410, "This appointment was cancelled.")

    new_slot_iso = payload.slot_utc.astimezone(timezone.utc).isoformat()
    if new_slot_iso == appt.get("slot_utc"):
        raise HTTPException(400, "That's the same time as your current booking. Pick a different slot.")
    # Make sure new slot isn't taken
    conflict = await db.appointments.find_one(
        {
            "slot_utc": new_slot_iso,
            "status": {"$ne": "cancelled"},
            "id": {"$ne": appt["id"]},
        }
    )
    if conflict:
        raise HTTPException(409, "That slot was just booked. Please pick another.")

    try:
        client_tz = ZoneInfo(payload.timezone)
    except Exception:
        client_tz = timezone.utc
    local_time = payload.slot_utc.astimezone(client_tz).strftime("%A, %b %d, %Y · %I:%M %p %Z")

    # Try to recreate Meet event with the new time (best-effort)
    meeting_link = appt.get("meeting_link") or ""
    event_id = appt.get("google_event_id")
    creds = await get_google_credentials()
    if creds:
        try:
            event = create_meet_event_sync(
                creds,
                summary=f"Consultation with {appt.get('name')} — {COMPANY_NAME} (rescheduled)",
                description=(
                    f"Rescheduled via chandwebtechnology.com\n\n"
                    f"Client: {appt.get('name')}\nEmail: {appt.get('email')}\n"
                    f"Topic: {appt.get('topic') or '-'}\n"
                ),
                start_utc=payload.slot_utc,
                duration_min=payload.duration_min,
                attendee_emails=[appt.get("email"), OFFICIAL_EMAIL],
                client_tz=payload.timezone,
            )
            meeting_link = event.get("hangoutLink") or meeting_link
            event_id = event.get("id") or event_id
        except Exception as e:
            logger.error(f"[GOOGLE] reschedule create_event failed: {e}")

    if not meeting_link:
        meeting_link = (MEETING_URL or "").strip()

    # Update in place — same token, reset reminder flags so they fire for the new time
    await db.appointments.update_one(
        {"id": appt["id"]},
        {"$set": {
            "slot_utc": new_slot_iso,
            "timezone": payload.timezone,
            "duration_min": payload.duration_min,
            "meeting_link": meeting_link,
            "google_event_id": event_id,
            "reminder_24h_sent": False,
            "reminder_1h_sent": False,
            "status": "confirmed",
            "rescheduled_at": now_utc().isoformat(),
        }},
    )

    # Confirmation emails
    reschedule_url = f"{(FRONTEND_URL or '').rstrip('/')}/reschedule/{token}"
    meeting_block = (
        f'<p style="margin-top:8px;"><b>Google Meet Link:</b><br/><a href="{meeting_link}" style="color:#002FA7;word-break:break-all;">{meeting_link}</a></p>'
        if meeting_link
        else '<p style="margin-top:8px;color:#6b7280;"><b>Meeting Link:</b> Our team will send the Google Meet link shortly before the call.</p>'
    )
    client_html = (
        f"<p>Hi {appt.get('name')},</p>"
        f"<p>Your consultation has been <b>rescheduled</b>. The new time is:</p>"
        f"<div style='background:#f9fafb;border-left:3px solid #002FA7;padding:14px 18px;margin:14px 0;font-size:16px;'><b>{local_time}</b></div>"
        f"{meeting_block}"
        f"<p style='margin-top:18px;'>Need to change it again? <a href='{reschedule_url}' style='color:#002FA7;'>Use the same link</a> to pick another slot.</p>"
        f"<p style='margin-top:24px;color:#6b7280;font-size:13px;'>— Chandru &amp; team<br/>Chand Web Technology</p>"
    )
    send_email_async(
        appt.get("email"),
        f"Your consultation has been rescheduled — {local_time}",
        render_email_template(
            title="Rescheduled",
            preheader=f"New time: {local_time}",
            body_html=client_html,
            cta_label="Add to calendar" if meeting_link else None,
            cta_url=meeting_link if meeting_link else None,
        ),
        event_key="appointment_reschedule",
    )
    send_email_async(
        OFFICIAL_EMAIL,
        f"Rescheduled — {appt.get('name')} ({appt.get('country') or '-'})",
        render_email_template(
            title="Booking rescheduled",
            preheader=f"{appt.get('name')} moved their call to {local_time}",
            body_html=(
                f"<p><b>{appt.get('name')}</b> rescheduled their consultation.</p>"
                f"<p>New time: <b>{local_time}</b></p>"
                f"<p>Email: <a href='mailto:{appt.get('email')}'>{appt.get('email')}</a></p>"
            ),
            cta_label="Open in admin",
            cta_url=f"{FRONTEND_URL}/admin/appointments",
        ),
        event_key="appointment_reschedule_admin",
    )

    refreshed = await db.appointments.find_one({"id": appt["id"]}, {"_id": 0})
    return {"ok": True, "appointment": refreshed, "display_time": local_time}


@router.delete("/admin/appointments/{aid}")
async def cancel_appointment(aid: str, _: dict = Depends(require_admin)):
    await db.appointments.update_one({"id": aid}, {"$set": {"status": "cancelled"}})
    return {"ok": True}


# ---- Google status / disconnect (admin-only) ----

@router.get("/google/status")
async def google_status(_: dict = Depends(require_admin)):
    connected = await google_is_connected()
    row = await db.google_oauth.find_one({"key": GOOGLE_OAUTH_KEY}) if connected else None
    return {
        "configured": bool(GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET and GOOGLE_REDIRECT_URI),
        "connected": connected,
        "account": row.get("email") if row else None,
        "connected_at": row.get("created_at") if row else None,
        "redirect_uri": GOOGLE_REDIRECT_URI,
    }


@router.post("/google/disconnect")
async def google_disconnect(_: dict = Depends(require_admin)):
    await db.google_oauth.delete_one({"key": GOOGLE_OAUTH_KEY})
    return {"ok": True}
