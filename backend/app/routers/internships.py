"""Internship application submission + admin management."""
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Request

from app.config import FRONTEND_URL, INTERNSHIP_EMAIL
from app.db import db, logger
from app.schemas import InternshipApplicationIn
from app.services.audit import audit_log
from app.services.email import render_email_template, send_email_async
from app.services.helpers import client_ip, new_id, now_utc, rate_limit
from app.services.security import require_admin

router = APIRouter(prefix="/api")


@router.post("/internships/apply")
async def apply_internship(payload: InternshipApplicationIn, request: Request):
    # Gate by open/close window
    settings = await db.internship_settings.find_one({"_id": "singleton"}, {"_id": 0}) or {}
    if settings.get("is_open") is False:
        raise HTTPException(
            403,
            settings.get("closed_message")
            or "Applications are currently closed. Please check back soon.",
        )

    ip = client_ip(request)
    if payload.website_url:
        logger.info(f"[HONEYPOT] blocked internship apply from {ip}")
        return {"ok": True, "application_id": "BLOCKED", "application": {}}
    if not rate_limit(f"intern:{ip}", 3, 300):
        raise HTTPException(429, "Too many applications. Please wait before trying again.")

    app_id = "CWT-INT-" + datetime.now(timezone.utc).strftime("%y%m") + "-" + new_id()[:6].upper()
    doc = payload.model_dump(exclude={"website_url"})
    doc["id"] = new_id()
    doc["application_id"] = app_id
    doc["status"] = "pending"
    doc["created_at"] = now_utc().isoformat()

    # Validate referral code (if any): must match a real offer letter
    ref_code = (doc.get("referred_by") or "").strip()
    if ref_code:
        ref_offer = await db.offer_letters.find_one({"offer_id": ref_code}, {"_id": 0})
        if ref_offer and ref_offer.get("can_refer"):
            doc["referred_by"] = ref_code
            doc["referrer_name"] = ref_offer.get("student_name")
            doc["referrer_domain"] = ref_offer.get("domain")
            # Auto-approve applications that came through an enabled referral link
            doc["status"] = "approved"
            doc["auto_approved_via_referral"] = True
        else:
            doc.pop("referred_by", None)  # silently drop bad/disabled codes
    else:
        doc.pop("referred_by", None)

    await db.internship_applications.insert_one(doc)

    wa = await db.whatsapp_groups.find_one({"domain": payload.domain})
    wa_link = wa.get("group_link") if wa else None
    wa_block = ""
    if wa_link:
        wa_block = (
            f"<div style='background:#e7f5e8;border-left:3px solid #25D366;padding:14px 18px;margin:14px 0;'>"
            f"<div style='font-size:11px;text-transform:uppercase;letter-spacing:0.15em;color:#15803d;'>WhatsApp Group · {payload.domain}</div>"
            f"<a href='{wa_link}' style='color:#15803d;font-weight:600;word-break:break-all;'>{wa_link}</a>"
            f"<div style='font-size:12px;color:#475569;margin-top:6px;'>Join now to receive onboarding instructions, internship guidelines &amp; meet your cohort.</div>"
            f"</div>"
        )

    intern_client_html = (
        f"<p>Hi {payload.name},</p>"
        f"<p>Welcome! Your application for the <b>{payload.domain}</b> internship at Chand Web Technology has been received and logged.</p>"
        f"<div style='background:#f9fafb;border-left:3px solid #002FA7;padding:14px 18px;margin:14px 0;'>"
        f"<div style='font-size:11px;text-transform:uppercase;letter-spacing:0.15em;color:#6b7280;'>Your application ID</div>"
        f"<div style='font-family:Menlo,monospace;font-size:18px;font-weight:700;color:#0A0A0A;margin-top:4px;'>{app_id}</div>"
        f"</div>"
        f"{wa_block}"
        f"<p><b>What happens next:</b></p>"
        f"<ul style='padding-left:20px;'>"
        f"<li>Our internship team reviews your application within <b>48 hours</b>.</li>"
        f"<li>You'll receive onboarding instructions &amp; internship guidelines from <b>{INTERNSHIP_EMAIL}</b>.</li>"
        f"<li>Shortlisted candidates get a 15-minute intro call.</li>"
        f"</ul>"
        f"<p style='margin-top:24px;color:#6b7280;font-size:13px;'>— Internship Team, Chand Web Technology</p>"
    )
    send_email_async(
        payload.email,
        f"Application received — {payload.domain} Internship · {app_id}",
        render_email_template(
            title="Welcome to Chand Web Technology",
            preheader=f"Your {payload.domain} internship application has been received.",
            body_html=intern_client_html,
            cta_label="Verify your application later",
            cta_url=f"{FRONTEND_URL}/verify-certificate?id={app_id}",
        ),
        event_key="application_ack",
    )
    intern_admin_html = (
        f"<p>A new internship application has been submitted.</p>"
        f"<table cellspacing='0' cellpadding='8' style='border-collapse:collapse;width:100%;margin-top:8px;font-size:14px;'>"
        f"<tr><td style='background:#f9fafb;width:130px;color:#6b7280;'>App ID</td><td><b>{app_id}</b></td></tr>"
        f"<tr><td style='background:#f9fafb;color:#6b7280;'>Name</td><td>{payload.name}</td></tr>"
        f"<tr><td style='background:#f9fafb;color:#6b7280;'>Email</td><td>{payload.email}</td></tr>"
        f"<tr><td style='background:#f9fafb;color:#6b7280;'>Phone</td><td>{payload.phone}</td></tr>"
        f"<tr><td style='background:#f9fafb;color:#6b7280;'>College</td><td>{payload.college}</td></tr>"
        f"<tr><td style='background:#f9fafb;color:#6b7280;'>Degree / Year</td><td>{payload.degree} · {payload.year}</td></tr>"
        f"<tr><td style='background:#f9fafb;color:#6b7280;'>Domain</td><td>{payload.domain}</td></tr>"
        f"<tr><td style='background:#f9fafb;color:#6b7280;'>LinkedIn</td><td>{payload.linkedin or '-'}</td></tr>"
        f"<tr><td style='background:#f9fafb;color:#6b7280;'>GitHub</td><td>{payload.github or '-'}</td></tr>"
        f"<tr><td style='background:#f9fafb;color:#6b7280;'>Resume</td><td>{payload.resume_url or '-'}</td></tr>"
        f"</table>"
    )
    send_email_async(
        INTERNSHIP_EMAIL,
        f"New intern — {payload.name} · {payload.domain} · {app_id}",
        render_email_template(
            title="New internship application",
            preheader=f"{payload.name} applied for {payload.domain}.",
            body_html=intern_admin_html,
            cta_label="Open admin panel",
            cta_url=f"{FRONTEND_URL}/admin/internships",
        ),
        event_key="application_admin_notify",
    )
    doc.pop("_id", None)
    return {"ok": True, "application_id": app_id, "application": doc}


@router.get("/admin/internships")
async def list_internships(_: dict = Depends(require_admin)):
    # Strip the heavy resume_b64 blob from the list payload
    rows = await db.internship_applications.find(
        {}, {"_id": 0, "resume_b64": 0}
    ).sort("created_at", -1).to_list(2000)
    return rows


@router.get("/admin/internships/{aid}/resume")
async def download_resume(aid: str, _: dict = Depends(require_admin)):
    """Stream the uploaded resume file for a given application."""
    from fastapi import Response
    import base64
    doc = await db.internship_applications.find_one({"$or": [{"id": aid}, {"application_id": aid}]})
    if not doc:
        raise HTTPException(404, "Application not found")
    b64 = doc.get("resume_b64") or ""
    fname = doc.get("resume_filename") or f"resume_{aid}.pdf"
    if not b64:
        raise HTTPException(404, "No resume uploaded for this application")
    try:
        data = base64.b64decode(b64)
    except Exception:
        raise HTTPException(500, "Resume file is corrupted")
    ext = fname.lower().rsplit(".", 1)[-1] if "." in fname else "pdf"
    media = {
        "pdf": "application/pdf",
        "doc": "application/msword",
        "docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    }.get(ext, "application/octet-stream")
    return Response(
        content=data, media_type=media,
        headers={"Content-Disposition": f'attachment; filename="{fname}"'},
    )


@router.patch("/admin/internships/{aid}")
async def update_internship(aid: str, body: dict, request: Request, admin: dict = Depends(require_admin)):
    allowed = {k: v for k, v in body.items() if k in ("status",)}
    if not allowed:
        raise HTTPException(400, "No valid fields")
    before = await db.internship_applications.find_one(
        {"id": aid}, {"_id": 0, "status": 1, "application_id": 1, "name": 1, "email": 1},
    )
    await db.internship_applications.update_one({"id": aid}, {"$set": allowed})
    await audit_log(
        admin, "intern_status_update", target_type="internship_application",
        target_id=(before or {}).get("application_id") or aid,
        before={"status": (before or {}).get("status")},
        after=allowed, request=request,
    )
    return {"ok": True}
