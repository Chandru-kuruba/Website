"""Doc templates (certificate / offer letter) + offer letter CRUD + admin PDF download."""
import re
import secrets
from datetime import datetime
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import Response as FastAPIResponse

from app.config import COMPANY_TIMEZONE, FRONTEND_URL
from app.db import db
from app.schemas import DocTemplateIn, OfferLetterIn
from app.services.audit import audit_log
from app.services.email import render_email_template, send_email_async
from app.services.helpers import new_id, now_utc
from app.services.pdf import build_offer_letter_pdf
from app.services.security import require_admin

router = APIRouter(prefix="/api")

COMPANY_TZ = ZoneInfo(COMPANY_TIMEZONE)


# ---- Doc Templates ----

@router.get("/admin/doc-templates/{tpl_type}")
async def get_doc_template(tpl_type: str, _: dict = Depends(require_admin)):
    if tpl_type not in ("certificate", "offer_letter"):
        raise HTTPException(400, "Invalid template type")
    doc = await db.doc_templates.find_one({"type": tpl_type}, {"_id": 0})
    if not doc:
        return {"type": tpl_type, "pages": []}
    return doc


@router.put("/admin/doc-templates/{tpl_type}")
async def save_doc_template(tpl_type: str, payload: DocTemplateIn, _: dict = Depends(require_admin)):
    if tpl_type != payload.type:
        raise HTTPException(400, "Type mismatch")
    if tpl_type not in ("certificate", "offer_letter"):
        raise HTTPException(400, "Invalid template type")
    data = payload.model_dump()
    if tpl_type == "certificate" and data.get("svg_pages"):
        data["svg_pages"] = data["svg_pages"][:1]
    if data.get("svg_pages"):
        first_svg = next((p.get("svg") for p in data["svg_pages"] if p.get("svg")), None)
        if first_svg and not data.get("svg"):
            data["svg"] = first_svg
    data["updated_at"] = now_utc().isoformat()
    await db.doc_templates.update_one(
        {"type": tpl_type},
        {"$set": data, "$setOnInsert": {"id": new_id(), "created_at": data["updated_at"]}},
        upsert=True,
    )
    return {"ok": True}


# ---- Offer letters ----

@router.get("/admin/offer-letters")
async def list_offer_letters(_: dict = Depends(require_admin)):
    rows = await db.offer_letters.find({}, {"_id": 0}).sort("created_at", -1).to_list(2000)
    return rows


@router.post("/admin/offer-letters")
async def create_offer_letter(payload: OfferLetterIn, request: Request, admin: dict = Depends(require_admin)):
    if payload.application_id:
        existing = await db.offer_letters.find_one({"application_id": payload.application_id})
        if existing:
            raise HTTPException(409, "An offer letter already exists for this application")

    doc = payload.model_dump()
    doc["id"] = new_id()
    doc["offer_id"] = f"CWT-OL-{datetime.now(COMPANY_TZ).strftime('%Y%m')}-{secrets.token_hex(3).upper()}"
    doc["created_at"] = now_utc().isoformat()
    await db.offer_letters.insert_one(doc)

    if payload.application_id:
        await db.internship_applications.update_one(
            {"application_id": payload.application_id},
            {"$set": {"status": "offer_issued", "offer_id": doc["offer_id"]}},
        )

    if payload.student_email:
        # Build LinkedIn "Add to Profile" deep-link so students can add the internship
        # offer straight onto their LinkedIn profile.
        from urllib.parse import quote
        from app.config import COMPANY_NAME, PUBLIC_SITE_URL
        try:
            iy, im, *_ = (payload.issue_date or "").split("-")
            issue_year = int(iy) if iy else datetime.now(COMPANY_TZ).year
            issue_month = int(im) if im else datetime.now(COMPANY_TZ).month
        except Exception:
            issue_year = datetime.now(COMPANY_TZ).year
            issue_month = datetime.now(COMPANY_TZ).month
        try:
            ey, em, *_ = (payload.end_date or "").split("-")
            exp_year = int(ey) if ey else None
            exp_month = int(em) if em else None
        except Exception:
            exp_year, exp_month = None, None

        li_params = {
            "startTask": "CERTIFICATION_NAME",
            "name": f"{payload.domain} Internship",
            "organizationName": COMPANY_NAME or "Chand Web Technology",
            "issueYear": str(issue_year),
            "issueMonth": str(issue_month),
            "certId": doc["offer_id"],
            "certUrl": f"{(PUBLIC_SITE_URL or FRONTEND_URL or '').rstrip('/')}/verify-certificate?id={doc['offer_id']}",
        }
        if exp_year and exp_month:
            li_params["expirationYear"] = str(exp_year)
            li_params["expirationMonth"] = str(exp_month)
        linkedin_url = "https://www.linkedin.com/profile/add?" + "&".join(
            f"{k}={quote(str(v), safe='')}" for k, v in li_params.items()
        )

        ol_html = (
            f"<p>Hi <b>{payload.student_name}</b>,</p>"
            f"<p>Congratulations! Your offer letter for the <b>{payload.domain}</b> internship at Chand Web Technology has been generated and is attached to this email as a PDF.</p>"
            f"<div style='background:#f9fafb;border-left:3px solid #002FA7;padding:14px 18px;margin:14px 0;'>"
            f"<div style='font-size:11px;text-transform:uppercase;letter-spacing:0.15em;color:#6b7280;'>Offer ID</div>"
            f"<div style='font-family:Menlo,monospace;font-size:18px;font-weight:700;color:#0A0A0A;margin-top:4px;'>{doc['offer_id']}</div>"
            f"</div>"
            f"<p>Please review the attached letter carefully. After accepting, your internship onboarding details will follow. We're excited to have you on the team.</p>"
            f"<p style='margin-top:18px;'><b>Showcase this on LinkedIn 🎉</b><br/>Add this internship straight to your LinkedIn profile in one click:</p>"
            f"<table role='presentation' cellspacing='0' cellpadding='0' border='0' style='margin:12px 0;'>"
            f"  <tr><td style='background:#0A66C2;border-radius:2px;'>"
            f"    <a href='{linkedin_url}' style='display:inline-block;padding:12px 22px;color:#ffffff;text-decoration:none;font-family:Helvetica,Arial,sans-serif;font-weight:700;font-size:14px;'>Add to LinkedIn Profile</a>"
            f"  </td></tr>"
            f"</table>"
            f"<p style='color:#6b7280;font-size:12px;'>You can also access your week-wise tasks anytime at "
            f"<a href='{(FRONTEND_URL or '').rstrip('/')}/tasks' style='color:#002FA7;'>{(FRONTEND_URL or '').rstrip('/')}/tasks</a> using this Offer ID.</p>"
        )

        attachments = []
        pdf_bytes = await build_offer_letter_pdf(doc, FRONTEND_URL)
        if pdf_bytes:
            safe_name = re.sub(r"[^A-Za-z0-9_-]+", "_", payload.student_name) or "student"
            attachments.append({
                "filename": f"OfferLetter_{safe_name}_{doc['offer_id']}.pdf",
                "mime": "application/pdf",
                "content": pdf_bytes,
            })

        send_email_async(
            payload.student_email,
            f"Offer Letter — {payload.domain} Internship · {doc['offer_id']}",
            render_email_template(
                title="Your offer letter is ready",
                preheader=f"{payload.domain} internship offer letter is attached.",
                body_html=ol_html,
            ),
            attachments=attachments,
            event_key="offer_letter_issued",
        )

    doc.pop("_id", None)
    await audit_log(
        admin, "offer_letter_issued", target_type="offer_letter", target_id=doc["offer_id"],
        after={"student_name": doc.get("student_name"), "student_email": doc.get("student_email"),
               "domain": doc.get("domain"), "application_id": doc.get("application_id")},
        request=request,
    )
    return doc


@router.get("/admin/offer-letters/{letter_id}")
async def get_offer_letter(letter_id: str, _: dict = Depends(require_admin)):
    doc = await db.offer_letters.find_one({"id": letter_id}, {"_id": 0})
    if not doc:
        raise HTTPException(404, "Not found")
    return doc


@router.delete("/admin/offer-letters/{letter_id}")
async def delete_offer_letter(letter_id: str, request: Request, admin: dict = Depends(require_admin)):
    offer = await db.offer_letters.find_one({"id": letter_id}, {"_id": 0})
    await db.offer_letters.delete_one({"id": letter_id})
    await audit_log(admin, "offer_letter_delete", target_type="offer_letter",
                    target_id=(offer or {}).get("offer_id") or letter_id,
                    before=offer, request=request)
    return {"ok": True}


@router.get("/admin/offer-letters/{letter_id}/pdf")
async def admin_download_offer_pdf(letter_id: str, _: dict = Depends(require_admin)):
    offer = await db.offer_letters.find_one({"id": letter_id})
    if not offer:
        raise HTTPException(404, "Offer letter not found")
    pdf_bytes = await build_offer_letter_pdf(offer, FRONTEND_URL)
    if not pdf_bytes:
        raise HTTPException(500, "Offer letter template not configured")
    safe_name = re.sub(r"[^A-Za-z0-9_-]+", "_", offer.get("student_name") or "student")
    filename = f"OfferLetter_{safe_name}_{offer.get('offer_id')}.pdf"
    return FastAPIResponse(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )
