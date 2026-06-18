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
    send_email_async(email, subject, html, event_key="appointment_reminder")
    await db.appointments.update_one(
        {"id": appt["id"]},
        {"$set": {flag: True, f"{flag}_at": datetime.now(timezone.utc).isoformat()}},
    )
    return 1


async def _send_daily_task_reminders() -> None:
    """For every intern with an offer letter, find the LOWEST week that has a task
    uploaded and is NOT yet submitted. If a task reminder hasn't been sent in the
    last 20 hours, send one. Throttled so we never spam more than ~1/day per intern.
    """
    sent = 0
    offers = await db.offer_letters.find({}, {"_id": 0}).to_list(10000)
    now = datetime.now(timezone.utc)
    cutoff = now - timedelta(hours=20)

    for offer in offers:
        domain = (offer.get("domain") or "").strip()
        email = (offer.get("student_email") or "").strip()
        offer_id = offer.get("offer_id")
        if not email or not domain or not offer_id:
            continue
        config = await db.domain_configs.find_one({"domain": domain})
        if not config or not config.get("is_open"):
            continue

        # Tasks uploaded for this domain (week → task) — only OPEN tasks
        now_iso = datetime.now(timezone.utc).isoformat()
        tasks_cur = db.tasks.find(
            {
                "domain": domain,
                "$or": [
                    {"is_open": True},
                    {"scheduled_open_at": {"$ne": None, "$lte": now_iso}},
                ],
            }, {"_id": 0, "pdf_b64": 0}
        ).sort("week_number", 1)
        tasks = [t async for t in tasks_cur]
        if not tasks:
            continue

        # Submissions by this intern
        subs = await db.work_submissions.find(
            {"offer_letter_id": offer_id}, {"_id": 0, "zip_b64": 0}
        ).to_list(500)
        submitted_weeks = {s["week_number"] for s in subs}

        # Lowest pending week with a task available
        pending_task = next((t for t in tasks if t["week_number"] not in submitted_weeks), None)
        if not pending_task:
            continue

        week = pending_task["week_number"]
        log = await db.task_reminder_log.find_one(
            {"offer_letter_id": offer_id, "week_number": week}
        )
        if log:
            try:
                last = datetime.fromisoformat(log["last_sent_at"])
                if last > cutoff:
                    continue
            except Exception:
                pass

        # Decide message tone: day 1 = "start", day 2+ = "complete"
        try:
            opened_at = datetime.fromisoformat(pending_task.get("created_at"))
            days_since_open = max(0, (now - opened_at).days)
        except Exception:
            days_since_open = 0

        if days_since_open == 0:
            subject = f"Week {week} task is live — let's start, {offer.get('student_name', 'intern')}!"
            opener_html = (
                f"<p>Hi {offer.get('student_name') or 'there'},</p>"
                f"<p>Great news — your <b>Week {week}</b> task for <b>{domain}</b> is now open. "
                f"Open the brief below and start working on it today.</p>"
            )
        elif days_since_open == 1:
            subject = f"Reminder · Complete Week {week} today"
            opener_html = (
                f"<p>Hi {offer.get('student_name') or 'there'},</p>"
                f"<p>This is a friendly reminder — please complete your <b>Week {week}</b> task for <b>{domain}</b> today. "
                f"Submitting early gives your mentor time to review.</p>"
            )
        else:
            subject = f"Pending · Week {week} task still not submitted"
            opener_html = (
                f"<p>Hi {offer.get('student_name') or 'there'},</p>"
                f"<p>Your <b>Week {week}</b> task is still pending submission. Please submit it as soon as possible to stay on track with your internship timeline.</p>"
            )

        tasks_url = f"{(FRONTEND_URL or '').rstrip('/')}/tasks"
        body_html = (
            opener_html
            + "<div style='background:#f9fafb;border-left:3px solid #002FA7;padding:14px 18px;margin:14px 0;'>"
            + "<div style='font-size:11px;text-transform:uppercase;letter-spacing:0.15em;color:#6b7280;'>Task</div>"
            + f"<div style='font-weight:700;color:#0A0A0A;margin-top:4px;'>Week {week} — {pending_task.get('title') or 'task'}</div>"
            + (f"<div style='color:#4B5563;margin-top:4px;font-size:13px;'>{pending_task.get('description')}</div>" if pending_task.get('description') else "")
            + "</div>"
            + "<p style='margin-top:10px;'>Open your task portal, download the brief, and submit your work as a single <b>.zip</b> file.</p>"
            + f"<p style='color:#6b7280;font-size:12px;'>Offer ID: <span style='font-family:Menlo,monospace;'>{offer_id}</span></p>"
        )
        send_email_async(
            email,
            subject,
            render_email_template(
                title=subject,
                preheader=f"Week {week} task is pending for {domain}",
                body_html=body_html,
                cta_label="Open Task Portal",
                cta_url=tasks_url,
            ),
            event_key="task_reminder_pending",
        )
        await db.task_reminder_log.update_one(
            {"offer_letter_id": offer_id, "week_number": week},
            {"$set": {"last_sent_at": now.isoformat()}},
            upsert=True,
        )
        sent += 1

    if sent:
        logger.info(f"[REMINDERS] daily task reminders sent {sent} email(s)")


async def _send_post_meeting_followups() -> None:
    """Sends a single follow-up email ~30 min after each appointment ends.

    Email has 3 CTAs:
      - 👍 / 👎 quick feedback (one-click on /feedback/<token>)
      - "Lock in the project" — payment_link if admin set one, else cta_lock_in_url
      - "Leave a Google review" — only if google_review_url is configured
    """
    settings_doc = await db.general_settings.find_one({"_id": "followup"}, {"_id": 0}) or {}
    if settings_doc.get("enabled") is False:
        return

    google_review_url = (settings_doc.get("google_review_url") or "").strip()
    cta_lock_in_default = (settings_doc.get("cta_lock_in_url") or "").strip()
    default_deposit = int(settings_doc.get("default_deposit_percent", 25))
    base = (FRONTEND_URL or "").rstrip("/")
    now = datetime.now(timezone.utc)
    sent = 0

    cursor = db.appointments.find(
        {
            "status": "confirmed",
            "followup_sent": {"$ne": True},
        }
    )
    async for appt in cursor:
        try:
            slot = datetime.fromisoformat(appt["slot_utc"])
        except Exception:
            continue
        end = slot + timedelta(minutes=int(appt.get("duration_min") or 30))
        if now < end + timedelta(minutes=30):
            continue  # too early
        # Cap retro reach: don't email about meetings older than 7 days
        if now > end + timedelta(days=7):
            await db.appointments.update_one({"id": appt["id"]}, {"$set": {"followup_sent": True, "followup_skipped": True}})
            continue

        email = (appt.get("email") or "").strip()
        if not email:
            await db.appointments.update_one({"id": appt["id"]}, {"$set": {"followup_sent": True}})
            continue

        name = appt.get("name") or "there"
        token = appt.get("reschedule_token") or ""
        fb_up = f"{base}/feedback/{token}?vote=up" if token else None
        fb_down = f"{base}/feedback/{token}?vote=down" if token else None

        # Lock-in CTA: payment link first, else admin default URL, else /quote
        lock_in_url = (appt.get("payment_link") or "").strip()
        if not lock_in_url:
            lock_in_url = cta_lock_in_default or f"{base}/quote"
        quoted = appt.get("quoted_amount_inr")
        dep_pct = int(appt.get("deposit_percent") or default_deposit or 25)
        if quoted:
            deposit_amt = int(round(quoted * dep_pct / 100))
            lock_in_label = f"Pay {dep_pct}% deposit (₹{deposit_amt:,}) to lock the project"
        else:
            lock_in_label = "Lock in the project"

        # Build email
        thumbs_block = (
            f"<table role='presentation' cellspacing='0' cellpadding='0' border='0' style='margin:14px 0;'>"
            f"  <tr>"
            f"    <td style='padding-right:10px;'><a href='{fb_up}' style='display:inline-block;background:#34D399;color:#0A0A0A;padding:14px 22px;text-decoration:none;font-weight:700;font-family:Helvetica,Arial,sans-serif;'>👍 Great call</a></td>"
            f"    <td><a href='{fb_down}' style='display:inline-block;background:#FEE2E2;color:#7F1D1D;padding:14px 22px;text-decoration:none;font-weight:700;font-family:Helvetica,Arial,sans-serif;'>👎 Not great</a></td>"
            f"  </tr>"
            f"</table>"
            if token else ""
        )
        review_block = (
            f"<p style='margin-top:18px;'>Loved the call? "
            f"<a href='{google_review_url}' style='color:#002FA7;font-weight:700;'>Leave a quick Google review →</a> "
            f"(takes 30 seconds, means the world to a small team like ours).</p>"
            if google_review_url else ""
        )
        body_html = (
            f"<p>Hi {name},</p>"
            f"<p>Thanks for taking the time today. A few quick things —</p>"
            f"<p style='margin-top:14px;'><b>1. How was the call with Chandru?</b></p>"
            f"{thumbs_block}"
            f"<p style='margin-top:18px;'><b>2. Ready to start?</b></p>"
            f"<table role='presentation' cellspacing='0' cellpadding='0' border='0' style='margin:8px 0;'>"
            f"  <tr><td style='background:#FFD43B;'>"
            f"    <a href='{lock_in_url}' style='display:inline-block;padding:14px 24px;color:#0A0A0A;text-decoration:none;font-family:Helvetica,Arial,sans-serif;font-weight:700;'>{lock_in_label}</a>"
            f"  </td></tr>"
            f"</table>"
            f"<p style='color:#6b7280;font-size:12px;'>You'll get a payment confirmation by email + WhatsApp instantly. Money-back guarantee if we can't deliver what we promised.</p>"
            f"{review_block}"
            f"<p style='margin-top:24px;color:#6b7280;font-size:13px;'>— Chandru &amp; team<br/>Chand Web Technology</p>"
        )
        subject = f"Thanks for your time today, {name.split()[0] if name else ''} — quick follow-up"
        send_email_async(
            email,
            subject,
            render_email_template(
                title="Thanks for your time today",
                preheader="One-click feedback + next steps inside",
                body_html=body_html,
                cta_label=None, cta_url=None,
            ),
            event_key="appointment_followup",
        )
        await db.appointments.update_one(
            {"id": appt["id"]},
            {"$set": {"followup_sent": True, "followup_sent_at": now.isoformat()}},
        )
        sent += 1

    if sent:
        logger.info(f"[REMINDERS] post-meeting follow-ups sent {sent} email(s)")


async def reminders_loop() -> None:
    """Forever loop. Kicks off on app startup."""
    logger.info("[REMINDERS] background loop started")
    # Lazy import to avoid circular dependency at module load.
    from app.routers.tasks import open_scheduled_tasks
    while True:
        try:
            await open_scheduled_tasks()
            await _send_due_reminders(24, "reminder_24h_sent", "in 24 hours")
            await _send_due_reminders(1, "reminder_1h_sent", "in 1 hour")
            await _send_daily_task_reminders()
            await _send_post_meeting_followups()
        except Exception as e:
            logger.error(f"[REMINDERS] error in loop: {e}")
        await asyncio.sleep(SCAN_INTERVAL_SEC)
