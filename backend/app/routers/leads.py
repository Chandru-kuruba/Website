"""Public lead-capture form + admin lead management."""
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request

from app.config import FRONTEND_URL, OFFICIAL_EMAIL, PUBLIC_SITE_URL
from app.db import db, logger
from app.schemas import LeadIn, LeadStatusUpdate
from app.services.audit import audit_log
from app.services.email import render_email_template, send_email_async
from app.services.helpers import client_ip, new_id, now_utc, rate_limit
from app.services.security import require_admin

router = APIRouter(prefix="/api")


@router.post("/leads")
async def create_lead(payload: LeadIn, request: Request):
    ip = client_ip(request)
    if payload.website_url:
        logger.info(f"[HONEYPOT] blocked lead from {ip}")
        return {"ok": True, "lead": {}}
    if not rate_limit(f"lead:{ip}", 5, 60):
        raise HTTPException(429, "Too many submissions. Please wait a minute.")

    doc = payload.model_dump(exclude={"website_url"})
    doc["id"] = new_id()
    doc["status"] = "new"
    doc["ip"] = ip
    doc["created_at"] = now_utc().isoformat()
    await db.leads.insert_one(doc)

    admin_body = (
        f"<p>A new <b>{payload.form_type}</b> lead just came in via the website.</p>"
        f"<table cellspacing='0' cellpadding='8' style='border-collapse:collapse;width:100%;margin-top:8px;font-size:14px;'>"
        f"<tr><td style='background:#f9fafb;width:130px;color:#6b7280;'>Name</td><td>{payload.name}</td></tr>"
        f"<tr><td style='background:#f9fafb;color:#6b7280;'>Email</td><td><a href='mailto:{payload.email}' style='color:#002FA7;'>{payload.email}</a></td></tr>"
        f"<tr><td style='background:#f9fafb;color:#6b7280;'>Phone</td><td>{payload.phone or '-'}</td></tr>"
        f"<tr><td style='background:#f9fafb;color:#6b7280;'>Company</td><td>{payload.company or '-'}</td></tr>"
        f"<tr><td style='background:#f9fafb;color:#6b7280;'>Country</td><td>{payload.country or '-'}</td></tr>"
        f"<tr><td style='background:#f9fafb;color:#6b7280;'>Industry</td><td>{payload.industry or '-'}</td></tr>"
        f"<tr><td style='background:#f9fafb;color:#6b7280;vertical-align:top;'>Message</td><td>{payload.message}</td></tr>"
        f"</table>"
    )
    send_email_async(
        OFFICIAL_EMAIL,
        f"New {payload.form_type} lead — {payload.name}",
        render_email_template(
            title=f"New {payload.form_type} lead",
            preheader=f"{payload.name} just reached out via the {payload.form_type} form.",
            body_html=admin_body,
            cta_label="Open Admin Panel",
            cta_url=f"{FRONTEND_URL}/admin/leads",
        ),
        event_key="lead_admin_notify",
    )
    client_body = (
        f"<p>Hi {payload.name},</p>"
        f"<p>Thanks for reaching out to <b>CHAND WEB TECHNOLOGY</b>. We received your message and a real human from our team will reply within <b>24 hours</b> (Mon–Sat, 9 AM – 7 PM IST).</p>"
        f"<p>For something urgent, just reply to this email — it goes directly to our inbox.</p>"
        f"<p style='margin-top:24px;color:#6b7280;font-size:13px;'>— Team Chand Web Technology<br/>Bengaluru → Worldwide</p>"
    )
    send_email_async(
        payload.email,
        "We got your message — Chand Web Technology",
        render_email_template(
            title="Thanks for reaching out",
            preheader="We've received your message and will reply within 24 hours.",
            body_html=client_body,
            cta_label="Visit our website",
            cta_url=PUBLIC_SITE_URL,
        ),
        event_key="lead_ack",
    )
    doc.pop("_id", None)
    return {"ok": True, "lead": doc}


@router.get("/admin/leads")
async def list_leads(
    _: dict = Depends(require_admin),
    status_f: Optional[str] = Query(None, alias="status"),
):
    q = {}
    if status_f:
        q["status"] = status_f
    rows = await db.leads.find(q, {"_id": 0}).sort("created_at", -1).to_list(2000)
    return rows


@router.patch("/admin/leads/{lead_id}")
async def update_lead(lead_id: str, payload: LeadStatusUpdate, request: Request, admin: dict = Depends(require_admin)):
    before = await db.leads.find_one({"id": lead_id}, {"_id": 0, "status": 1, "email": 1, "name": 1})
    res = await db.leads.update_one({"id": lead_id}, {"$set": {"status": payload.status}})
    if res.matched_count == 0:
        raise HTTPException(404, "Lead not found")
    await audit_log(admin, "lead_status_update", target_type="lead", target_id=lead_id,
                    before={"status": (before or {}).get("status")},
                    after={"status": payload.status}, request=request)
    return {"ok": True}


@router.delete("/admin/leads/{lead_id}")
async def delete_lead(lead_id: str, request: Request, admin: dict = Depends(require_admin)):
    before = await db.leads.find_one({"id": lead_id}, {"_id": 0})
    await db.leads.delete_one({"id": lead_id})
    await audit_log(admin, "lead_delete", target_type="lead", target_id=lead_id,
                    before=before, request=request)
    return {"ok": True}
