"""Certificates: verification, admin CRUD, mark-paid, pricing, PDF download."""
import re
from datetime import datetime, timezone
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import Response as FastAPIResponse

from app.config import DEFAULT_CERT_PRICING, FRONTEND_URL, RAZORPAY_KEY_ID
from app.db import db
from app.schemas import CertificateIn, CertificatePricingIn
from app.services.audit import audit_log
from app.services.email import render_email_template, send_email_async
from app.services.helpers import new_id, now_utc
from app.services.pdf import build_certificate_pdf
from app.services.security import require_admin

router = APIRouter(prefix="/api")


def _mask_name(name: str) -> str:
    if not name:
        return ""
    parts = name.split()
    return " ".join(p[0] + "•" * max(len(p) - 1, 1) for p in parts)


def _strip_private_cert_fields(cert: dict) -> dict:
    return {
        "certificate_id": cert.get("certificate_id"),
        "domain": cert.get("domain"),
        "duration": cert.get("duration"),
        "issue_date": cert.get("issue_date"),
        "completion_date": cert.get("completion_date"),
        "student_name_masked": _mask_name(cert.get("student_name") or ""),
    }


async def get_cert_pricing() -> dict:
    doc = await db.app_settings.find_one({"key": "certificate_pricing"}, {"_id": 0})
    if not doc:
        return dict(DEFAULT_CERT_PRICING)
    return {
        "amount_inr": int(doc.get("amount_inr") or DEFAULT_CERT_PRICING["amount_inr"]),
        "currency": doc.get("currency") or DEFAULT_CERT_PRICING["currency"],
        "title": doc.get("title") or DEFAULT_CERT_PRICING["title"],
        "subtitle": doc.get("subtitle") or DEFAULT_CERT_PRICING["subtitle"],
        "features": doc.get("features") or DEFAULT_CERT_PRICING["features"],
    }


# ---- Pricing ----

@router.get("/settings/certificate-pricing")
async def public_cert_pricing():
    pricing = await get_cert_pricing()
    return {**pricing, "razorpay_key_id": RAZORPAY_KEY_ID}


@router.get("/admin/settings/certificate-pricing")
async def admin_cert_pricing(_: dict = Depends(require_admin)):
    return await get_cert_pricing()


@router.put("/admin/settings/certificate-pricing")
async def update_cert_pricing(payload: CertificatePricingIn, _: dict = Depends(require_admin)):
    data = payload.model_dump()
    data["updated_at"] = now_utc().isoformat()
    await db.app_settings.update_one(
        {"key": "certificate_pricing"},
        {"$set": data, "$setOnInsert": {"key": "certificate_pricing", "created_at": data["updated_at"]}},
        upsert=True,
    )
    return {"ok": True}


# ---- Verify ----

@router.get("/certificates/verify")
async def verify_certificate(cert_id: Optional[str] = None, name: Optional[str] = None):
    if not cert_id and not name:
        raise HTTPException(400, "Provide cert_id or name")
    q = {}
    if cert_id:
        q["certificate_id"] = cert_id.upper().strip()
    if name:
        q["student_name"] = {"$regex": re.escape(name.strip()), "$options": "i"}
    cert = await db.certificates.find_one(q, {"_id": 0})
    if not cert:
        return {"verified": False}

    if cert.get("require_payment") and not cert.get("paid"):
        pricing = await get_cert_pricing()
        return {
            "verified": False,
            "locked": True,
            "certificate": _strip_private_cert_fields(cert),
            "pricing": pricing,
        }

    return {"verified": True, "certificate": cert}


# ---- Admin CRUD ----

@router.post("/admin/certificates")
async def create_certificate(payload: CertificateIn, request: Request, admin: dict = Depends(require_admin)):
    offer = None
    if payload.offer_id:
        offer = await db.offer_letters.find_one({"offer_id": payload.offer_id})
        if not offer:
            raise HTTPException(404, "Offer letter not found")
        existing = await db.certificates.find_one({"offer_id": payload.offer_id})
        if existing:
            raise HTTPException(409, "A certificate already exists for this offer letter")

    if payload.application_id:
        existing = await db.certificates.find_one({"certificate_id": payload.application_id})
        if existing:
            raise HTTPException(409, "A certificate already exists for this application")
        cert_id = payload.application_id
    elif offer and offer.get("application_id"):
        cert_id = offer["application_id"]
        existing = await db.certificates.find_one({"certificate_id": cert_id})
        if existing:
            raise HTTPException(409, "A certificate already exists for this application")
    else:
        year = datetime.now(timezone.utc).strftime("%Y")
        count = await db.certificates.count_documents({"certificate_id": {"$regex": f"^CWT{year}-"}}) + 1
        cert_id = f"CWT{year}-{count:04d}"

    pricing = await get_cert_pricing()

    doc = payload.model_dump()
    doc["id"] = new_id()
    doc["certificate_id"] = cert_id
    doc["issue_date"] = now_utc().date().isoformat()
    doc["created_at"] = now_utc().isoformat()
    doc["paid"] = False
    doc["amount_inr"] = pricing["amount_inr"]
    doc["currency"] = pricing["currency"]
    if offer:
        doc.setdefault("application_id", offer.get("application_id"))
    # Copy referral source from the originating application so payouts can be
    # generated when the certificate is paid.
    target_app_id_pre = doc.get("application_id")
    if target_app_id_pre:
        src_app = await db.internship_applications.find_one(
            {"application_id": target_app_id_pre},
            {"_id": 0, "referred_by": 1, "referrer_name": 1, "referrer_domain": 1},
        )
        if src_app and src_app.get("referred_by"):
            doc["referred_by"] = src_app["referred_by"]
            doc["referrer_name"] = src_app.get("referrer_name")
    await db.certificates.insert_one(doc)

    target_app_id = doc.get("application_id")
    if target_app_id:
        await db.internship_applications.update_one(
            {"application_id": target_app_id},
            {"$set": {"status": "certificate_issued", "certificate_id": cert_id}},
        )

    if payload.student_email:
        view_url = f"{FRONTEND_URL}/verify-certificate?id={cert_id}"
        extras = []
        if payload.letter_recommendation:
            extras.append("Letter of Recommendation")
        if payload.letter_appreciation:
            extras.append("Letter of Appreciation")
        extras_html = ""
        if extras:
            extras_html = "<p style='margin-top:8px;'>We've also enclosed: <b>" + " &amp; ".join(extras) + "</b>.</p>"
        cert_html = (
            f"<p>Congratulations, <b>{payload.student_name}</b>!</p>"
            f"<p>You've successfully completed the <b>{payload.domain}</b> internship at Chand Web Technology. Your verifiable completion certificate is ready and waiting for you.</p>"
            f"<div style='background:#f9fafb;border-left:3px solid #E53935;padding:14px 18px;margin:14px 0;'>"
            f"<div style='font-size:11px;text-transform:uppercase;letter-spacing:0.15em;color:#6b7280;'>Certificate ID</div>"
            f"<div style='font-family:Menlo,monospace;font-size:18px;font-weight:700;color:#0A0A0A;margin-top:4px;'>{cert_id}</div>"
            f"</div>"
            f"{extras_html}"
            f"<p>Click the button below to view your certificate and download the PDF.</p>"
        )
        send_email_async(
            payload.student_email,
            f"Your certificate is ready — {cert_id}",
            render_email_template(
                title="Your certificate is ready",
                preheader=f"View and download your {payload.domain} completion certificate.",
                body_html=cert_html,
                cta_label="View your certificate",
                cta_url=view_url,
            ),
            event_key="certificate_ready",
        )
    doc.pop("_id", None)
    await audit_log(
        admin, "certificate_create", target_type="certificate", target_id=cert_id,
        after={"student_name": doc.get("student_name"), "domain": doc.get("domain"),
               "offer_id": doc.get("offer_id"), "amount_inr": doc.get("amount_inr")},
        request=request,
    )
    return doc


@router.get("/admin/certificates")
async def list_certificates(_: dict = Depends(require_admin)):
    rows = await db.certificates.find({}, {"_id": 0}).sort("created_at", -1).to_list(2000)
    return rows


@router.delete("/admin/certificates/{cid}")
async def delete_certificate(cid: str, request: Request, admin: dict = Depends(require_admin)):
    cert = await db.certificates.find_one({"id": cid}, {"_id": 0})
    await db.certificates.delete_one({"id": cid})
    await audit_log(admin, "certificate_revoke", target_type="certificate",
                    target_id=(cert or {}).get("certificate_id") or cid,
                    before=cert, request=request)
    return {"ok": True}


@router.post("/admin/certificates/{cid}/mark-paid")
async def admin_mark_paid(cid: str, request: Request, admin: dict = Depends(require_admin)):
    cert = await db.certificates.find_one({"id": cid})
    if not cert:
        raise HTTPException(404, "Certificate not found")
    await db.certificates.update_one(
        {"id": cid},
        {"$set": {"paid": True, "paid_at": now_utc().isoformat(), "payment_method": "manual"}},
    )
    if cert.get("student_email"):
        latest = await db.certificates.find_one({"id": cid}) or cert
        attachments = []
        pdf_bytes = await build_certificate_pdf(latest, FRONTEND_URL)
        if pdf_bytes:
            safe_name = re.sub(r"[^A-Za-z0-9_-]+", "_", cert.get("student_name") or "student")
            attachments.append({
                "filename": f"Certificate_{safe_name}_{cert.get('certificate_id')}.pdf",
                "mime": "application/pdf",
                "content": pdf_bytes,
            })
        cert_html = (
            f"<p>Hi <b>{cert.get('student_name')}</b>,</p>"
            f"<p>Your verifiable completion certificate for the <b>{cert.get('domain')}</b> internship is attached to this email as a PDF.</p>"
            f"<div style='background:#f9fafb;border-left:3px solid #16a34a;padding:14px 18px;margin:14px 0;'>"
            f"<div style='font-size:11px;text-transform:uppercase;letter-spacing:0.15em;color:#6b7280;'>Certificate ID</div>"
            f"<div style='font-family:Menlo,monospace;font-size:18px;font-weight:700;color:#0A0A0A;margin-top:4px;'>{cert.get('certificate_id')}</div>"
            f"</div>"
            f"<p>You can also view and re-download it at any time from the public verification portal.</p>"
        )
        send_email_async(
            cert["student_email"],
            f"Your certificate · {cert.get('certificate_id')}",
            render_email_template(
                title="Your certificate is here",
                preheader="Your verifiable completion certificate is attached.",
                body_html=cert_html,
                cta_label="View your certificate",
                cta_url=f"{FRONTEND_URL}/verify-certificate?id={cert.get('certificate_id')}",
            ),
            attachments=attachments,
            event_key="certificate_paid_admin",
        )
    await audit_log(admin, "certificate_mark_paid", target_type="certificate",
                    target_id=cert.get("certificate_id") or cid,
                    before={"paid": False}, after={"paid": True, "payment_method": "manual"},
                    request=request)
    return {"ok": True}


# ---- Public PDF download ----

@router.get("/certificates/{cert_id}/pdf")
async def download_certificate_pdf(cert_id: str):
    cid = (cert_id or "").upper().strip()
    cert = await db.certificates.find_one({"certificate_id": cid})
    if not cert:
        raise HTTPException(404, "Certificate not found")
    if cert.get("require_payment") and not cert.get("paid"):
        raise HTTPException(402, "Certificate is locked — payment required")
    pdf_bytes = await build_certificate_pdf(cert, FRONTEND_URL)
    if not pdf_bytes:
        raise HTTPException(500, "Certificate template not configured")
    safe_name = re.sub(r"[^A-Za-z0-9_-]+", "_", cert.get("student_name") or "student")
    filename = f"Certificate_{safe_name}_{cid}.pdf"
    return FastAPIResponse(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


# ---- Pipeline helpers (eligibility lookups) ----

@router.get("/admin/internships/eligible-for-offer-letter")
async def eligible_for_offer_letter(_: dict = Depends(require_admin)):
    issued = await db.offer_letters.find(
        {"application_id": {"$ne": None}}, {"_id": 0, "application_id": 1}
    ).to_list(5000)
    issued_ids = {o["application_id"] for o in issued if o.get("application_id")}
    rows = await db.internship_applications.find({}, {"_id": 0}).sort("created_at", -1).to_list(5000)
    return [r for r in rows if r.get("application_id") not in issued_ids]


@router.get("/admin/offer-letters/eligible-for-certificate")
async def eligible_for_certificate(_: dict = Depends(require_admin)):
    issued = await db.certificates.find(
        {"offer_id": {"$ne": None}}, {"_id": 0, "offer_id": 1}
    ).to_list(5000)
    issued_offer_ids = {c["offer_id"] for c in issued if c.get("offer_id")}
    rows = await db.offer_letters.find({}, {"_id": 0}).sort("created_at", -1).to_list(5000)
    return [r for r in rows if r.get("offer_id") not in issued_offer_ids]
