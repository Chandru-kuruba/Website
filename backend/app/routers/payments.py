"""Razorpay payment order + verify + webhook."""
import hashlib
import hmac
import re

from fastapi import APIRouter, HTTPException, Request

from app.config import (
    FRONTEND_URL, RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, RAZORPAY_WEBHOOK_SECRET,
    razorpay_client,
)
from app.db import db, logger
from app.schemas import PaymentOrderIn, PaymentVerifyIn
from app.services.email import render_email_template, send_email_async
from app.services.helpers import now_utc
from app.services.pdf import build_certificate_pdf
from app.routers.certificates import get_cert_pricing

router = APIRouter(prefix="/api")


@router.post("/payments/create-order")
async def create_payment_order(payload: PaymentOrderIn, request: Request):
    if not razorpay_client:
        raise HTTPException(503, "Payments are not configured")
    cert = await db.certificates.find_one({"certificate_id": payload.certificate_id.upper().strip()})
    if not cert:
        raise HTTPException(404, "Certificate not found")
    if cert.get("paid"):
        return {"already_paid": True}

    pricing = await get_cert_pricing()
    amount_paise = int(pricing["amount_inr"]) * 100

    receipt = ("CWT-" + payload.certificate_id)[:40]
    order = razorpay_client.order.create({
        "amount": amount_paise,
        "currency": pricing["currency"],
        "receipt": receipt,
        "notes": {
            "certificate_id": cert["certificate_id"],
            "student_name": cert.get("student_name", ""),
            "domain": cert.get("domain", ""),
        },
    })
    await db.certificates.update_one(
        {"id": cert["id"]},
        {"$set": {"razorpay_order_id": order["id"], "order_created_at": now_utc().isoformat()}},
    )
    return {
        "order_id": order["id"],
        "amount": order["amount"],
        "currency": order["currency"],
        "key_id": RAZORPAY_KEY_ID,
        "certificate_id": cert["certificate_id"],
        "student_name": cert.get("student_name", ""),
        "student_email": cert.get("student_email", ""),
    }


@router.post("/payments/verify")
async def verify_payment(payload: PaymentVerifyIn):
    if not razorpay_client:
        raise HTTPException(503, "Payments are not configured")
    cert = await db.certificates.find_one({"certificate_id": payload.certificate_id.upper().strip()})
    if not cert:
        raise HTTPException(404, "Certificate not found")
    body = f"{payload.razorpay_order_id}|{payload.razorpay_payment_id}".encode("utf-8")
    expected = hmac.new(
        RAZORPAY_KEY_SECRET.encode("utf-8"), body, hashlib.sha256
    ).hexdigest()
    if not hmac.compare_digest(expected, payload.razorpay_signature):
        raise HTTPException(400, "Payment signature verification failed")

    await db.certificates.update_one(
        {"id": cert["id"]},
        {
            "$set": {
                "paid": True,
                "paid_at": now_utc().isoformat(),
                "razorpay_payment_id": payload.razorpay_payment_id,
                "razorpay_signature": payload.razorpay_signature,
                "payment_method": "razorpay",
            }
        },
    )

    if cert.get("student_email"):
        cert_html = (
            f"<p>Hi <b>{cert.get('student_name')}</b>,</p>"
            f"<p>Your verifiable completion certificate for the <b>{cert.get('domain')}</b> internship at Chand Web Technology is attached to this email as a PDF.</p>"
            f"<div style='background:#f9fafb;border-left:3px solid #16a34a;padding:14px 18px;margin:14px 0;'>"
            f"<div style='font-size:11px;text-transform:uppercase;letter-spacing:0.15em;color:#6b7280;'>Certificate ID</div>"
            f"<div style='font-family:Menlo,monospace;font-size:18px;font-weight:700;color:#0A0A0A;margin-top:4px;'>{cert.get('certificate_id')}</div>"
            f"</div>"
            f"<p>You can also view and re-download your certificate any time using the verification link below — anyone with the link can confirm its authenticity.</p>"
        )
        latest = await db.certificates.find_one({"id": cert["id"]}) or cert
        attachments = []
        pdf_bytes = await build_certificate_pdf(latest, FRONTEND_URL)
        if pdf_bytes:
            safe_name = re.sub(r"[^A-Za-z0-9_-]+", "_", cert.get("student_name") or "student")
            attachments.append({
                "filename": f"Certificate_{safe_name}_{cert.get('certificate_id')}.pdf",
                "mime": "application/pdf",
                "content": pdf_bytes,
            })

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
        )
    return {"ok": True, "certificate_id": cert.get("certificate_id")}


@router.post("/payments/webhook")
async def razorpay_webhook(request: Request):
    """Optional webhook for redundancy — Razorpay POSTs payment events here."""
    payload_bytes = await request.body()
    signature = request.headers.get("X-Razorpay-Signature", "")
    if RAZORPAY_WEBHOOK_SECRET:
        expected = hmac.new(
            RAZORPAY_WEBHOOK_SECRET.encode("utf-8"), payload_bytes, hashlib.sha256
        ).hexdigest()
        if not hmac.compare_digest(expected, signature):
            raise HTTPException(400, "Invalid webhook signature")
    try:
        import json as _json
        event = _json.loads(payload_bytes.decode("utf-8"))
        if event.get("event") in ("payment.captured", "order.paid"):
            payment = event.get("payload", {}).get("payment", {}).get("entity", {})
            notes = payment.get("notes", {})
            cert_id = notes.get("certificate_id")
            if cert_id:
                await db.certificates.update_one(
                    {"certificate_id": cert_id},
                    {"$set": {
                        "paid": True,
                        "paid_at": now_utc().isoformat(),
                        "razorpay_payment_id": payment.get("id"),
                        "payment_method": "razorpay-webhook",
                    }},
                )
    except Exception as e:
        logger.warning(f"webhook parse failed: {e}")
    return {"received": True}
