"""Background scheduler that sends 24h-before and 1h-before appointment reminders.

Strategy: a simple asyncio loop that wakes every 5 minutes and scans for
'confirmed' appointments whose slot is within the reminder window AND the
corresponding flag (reminder_24h_sent / reminder_1h_sent) is False. After
sending it marks the flag so we never double-send.

Resilient to restarts: flags are persisted in Mongo. If a restart misses a
window, the next pass will catch any "missed" appointment whose slot is still
ahead of now (we only skip appointments whose slot is already in the past).
"""
import asyncio
from datetime import datetime, timedelta, timezone
from typing import Optional
from zoneinfo import ZoneInfo

from app.config import COMPANY_TIMEZONE, FRONTEND_URL, OFFICIAL_EMAIL
from app.db import db, logger
from app.services.email import render_email_template, send_email_async

SCAN_INTERVAL_SEC = 300  # every 5 min
COMPANY_TZ = ZoneInfo(COMPANY_TIMEZONE) if COMPANY_TIMEZONE else timezone.utc


def _format_local(slot_iso: str, tz_name: Optional[str]) -> str:
    try:
        dt = datetime.fromisoformat(slot_iso)
    except Exception:
        return slot_iso
    try:
        tz = ZoneInfo(tz_name) if tz_name else COMPANY_TZ
    except Exception:
        tz = COMPANY_TZ
    return dt.astimezone(tz).strftime("%A, %b %d, %Y · %I:%M %p %Z")


def _reschedule_url(token: str) -> str:
    base = (FRONTEND_URL or "").rstrip("/")
    return f"{base}/reschedule/{token}" if base else f"/reschedule/{token}"


def _build_reminder_email(appt: dict, when_label: str) -> tuple[str, str]:
    """Returns (subject, html_body) for a reminder email with reschedule button."""
    name = appt.get("name") or "there"
    meeting_link = (appt.get("meeting_link") or "").strip()
    local_time = _format_local(appt["slot_utc"], appt.get("timezone"))
    meeting_block = (
        f'<p style="margin-top:8px;"><b>Google Meet:</b><br/>'
        f'<a href="{meeting_link}" style="color:#002FA7;word-break:break-all;">{meeting_link}</a></p>'
        if meeting_link
        else '<p style="margin-top:8px;color:#6b7280;"><b>Meeting Link:</b> Our team will share the Google Meet link shortly before the call.</p>'
    )
    reschedule_url = _reschedule_url(appt.get("reschedule_token") or "")
    body_html = (
        f"<p>Hi {name},</p>"
        f"<p>This is a friendly reminder — your consultation with <b>Chand Web Technology</b> is <b>{when_label}</b>.</p>"
        f"<div style='background:#f9fafb;border-left:3px solid #002FA7;padding:14px 18px;margin:14px 0;font-size:16px;'><b>{local_time}</b></div>"
        f"{meeting_block}"
        f"<p style='margin-top:18px;'>Can't make it? You can pick a new slot in one click:</p>"
        f"<table role='presentation' cellspacing='0' cellpadding='0' border='0' style='margin:12px 0;'>"
        f"  <tr><td style='background:#FFD43B;border-radius:2px;'>"
        f"    <a href='{reschedule_url}' style='display:inline-block;padding:12px 22px;color:#0A0A0A;text-decoration:none;font-family:Helvetica,Arial,sans-serif;font-weight:700;font-size:14px;'>Reschedule this meeting</a>"
        f"  </td></tr>"
        f"</table>"
        f"<p style='color:#6b7280;font-size:12px;'>Or paste this link into your browser:<br/><a href='{reschedule_url}' style='color:#6b7280;'>{reschedule_url}</a></p>"
        f"<p style='margin-top:24px;color:#6b7280;font-size:13px;'>— Chandru &amp; team<br/>Chand Web Technology</p>"
    )
    subject = f"Reminder: your call with Chand Web Technology — {when_label}"
    html = render_email_template(
        title=f"Reminder · {when_label}",
        preheader=f"Your consultation is {when_label} ({local_time})",
        body_html=body_html,
        cta_label="Join Google Meet" if meeting_link else None,
        cta_url=meeting_link if meeting_link else None,
    )
    return subject, html


async def _send_due_reminders(window_hours: int, flag: str, when_label: str) -> None:
    """Find confirmed appointments inside the reminder window and email them.

    Window: appointments whose slot is between (now + window_hours - 15min,
    now + window_hours + 15min) AND whose `flag` is not yet True.
    Plus: any 'missed' confirmed appointment still in the future, closer than
    window_hours, that hasn't been notified yet (covers downtime).
    """
    now = datetime.now(timezone.utc)
    upper = (now + timedelta(hours=window_hours, minutes=15)).isoformat()
    lower = (now + timedelta(hours=window_hours, minutes=-15)).isoformat()
    # primary: inside the +/- 15 min window
    cursor = db.appointments.find(
        {
            "status": "confirmed",
            flag: {"$ne": True},
            "slot_utc": {"$gte": lower, "$lte": upper},
        }
    )
    # secondary: missed earlier (still in the future, but closer than the window)
    near_now = now.isoformat()
    near_upper = (now + timedelta(hours=window_hours, minutes=-15)).isoformat()
    missed_cursor = db.appointments.find(
        {
            "status": "confirmed",
            flag: {"$ne": True},
            "slot_utc": {"$gt": near_now, "$lt": near_upper},
        }
    )

    sent_count = 0
    seen = set()
    async for appt in cursor:
        seen.add(appt["id"])
        sent_count += await _send_one(appt, flag, when_label)
    async for appt in missed_cursor:
        if appt["id"] in seen:
            continue
        sent_count += await _send_one(appt, flag, when_label)

    if sent_count:
        logger.info(f"[REMINDERS] {window_hours}h pass sent {sent_count} email(s)")


async def _send_one(appt: dict, flag: str, when_label: str) -> int:
    email = (appt.get("email") or "").strip()
    if not email:
        await db.appointments.update_one({"id": appt["id"]}, {"$set": {flag: True}})
        return 0
    subject, html = _build_reminder_email(appt, when_label)
    send_email_async(email, subject, html)
    await db.appointments.update_one(
        {"id": appt["id"]},
        {"$set": {flag: True, f"{flag}_at": datetime.now(timezone.utc).isoformat()}},
    )
    return 1


async def reminders_loop() -> None:
    """Forever loop. Kicks off on app startup."""
    logger.info("[REMINDERS] background loop started")
    while True:
        try:
            await _send_due_reminders(24, "reminder_24h_sent", "in 24 hours")
            await _send_due_reminders(1, "reminder_1h_sent", "in 1 hour")
        except Exception as e:
            logger.error(f"[REMINDERS] error in loop: {e}")
        await asyncio.sleep(SCAN_INTERVAL_SEC)
