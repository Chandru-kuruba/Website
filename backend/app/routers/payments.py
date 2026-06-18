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
from app.services.security import require_admin
from fastapi import Depends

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
    """Razorpay webhook handler.

    SECURITY: If RAZORPAY_WEBHOOK_SECRET is set in env, every event MUST be
    HMAC-signed correctly. If the secret is not set, the endpoint refuses all
    events (so we never act on unverified data in production).
    """
    payload_bytes = await request.body()
    signature = request.headers.get("X-Razorpay-Signature", "")

    if not RAZORPAY_WEBHOOK_SECRET:
        logger.warning("[RZP-WEBHOOK] rejected: RAZORPAY_WEBHOOK_SECRET is not configured")
        raise HTTPException(503, "Webhook secret not configured on server")
    if not signature:
        raise HTTPException(400, "Missing X-Razorpay-Signature header")
    expected = hmac.new(
        RAZORPAY_WEBHOOK_SECRET.encode("utf-8"), payload_bytes, hashlib.sha256
    ).hexdigest()
    if not hmac.compare_digest(expected, signature):
        logger.warning(f"[RZP-WEBHOOK] invalid signature from {request.client.host if request.client else '?'}")
        raise HTTPException(400, "Invalid webhook signature")

    try:
        import json as _json
        event = _json.loads(payload_bytes.decode("utf-8"))
    except Exception as e:
        logger.warning(f"[RZP-WEBHOOK] parse failed: {e}")
        raise HTTPException(400, "Bad JSON")

    event_name = event.get("event") or ""
    event_id = event.get("id") or f"evt_{now_utc().isoformat()}"

    # Idempotency: never act on the same event_id twice
    seen = await db.webhook_events.find_one({"_id": event_id})
    if seen:
        return {"received": True, "duplicate": True, "event": event_name}
    await db.webhook_events.insert_one({
        "_id": event_id,
        "event": event_name,
        "received_at": now_utc().isoformat(),
    })

    payment = (event.get("payload", {}).get("payment", {}) or {}).get("entity", {}) or {}
    order = (event.get("payload", {}).get("order", {}) or {}).get("entity", {}) or {}
    refund = (event.get("payload", {}).get("refund", {}) or {}).get("entity", {}) or {}
    notes = payment.get("notes") or order.get("notes") or {}
    cert_id = notes.get("certificate_id")

    try:
        if event_name in ("payment.captured", "order.paid") and cert_id:
            await db.certificates.update_one(
                {"certificate_id": cert_id},
                {"$set": {
                    "paid": True,
                    "paid_at": now_utc().isoformat(),
                    "razorpay_payment_id": payment.get("id"),
                    "razorpay_order_id": payment.get("order_id") or order.get("id"),
                    "payment_method": "razorpay-webhook",
                    "last_webhook_event": event_name,
                }},
            )
        elif event_name == "payment.failed" and cert_id:
            await db.certificates.update_one(
                {"certificate_id": cert_id},
                {"$set": {
                    "payment_failed": True,
                    "payment_failed_at": now_utc().isoformat(),
                    "payment_failure_reason": payment.get("error_description") or payment.get("error_code"),
                    "last_webhook_event": event_name,
                }},
            )
        elif event_name in ("refund.processed", "refund.created"):
            payment_id = refund.get("payment_id") or payment.get("id")
            if payment_id:
                await db.certificates.update_one(
                    {"razorpay_payment_id": payment_id},
                    {"$set": {
                        "refunded": True,
                        "refunded_at": now_utc().isoformat(),
                        "refund_id": refund.get("id"),
                        "refund_amount_paise": refund.get("amount"),
                        "last_webhook_event": event_name,
                    }},
                )
        else:
            logger.info(f"[RZP-WEBHOOK] ignoring event '{event_name}'")
    except Exception as e:
        logger.error(f"[RZP-WEBHOOK] handler error for {event_name}: {e}")

    logger.info(f"[RZP-WEBHOOK] processed event '{event_name}' (id={event_id})")


@router.get("/admin/payments/webhook-events")
async def admin_list_webhook_events(_: dict = Depends(require_admin)):
    rows = (
        await db.webhook_events.find({}, {"_id": 1, "event": 1, "received_at": 1})
        .sort("received_at", -1)
        .to_list(200)
    )
    return [{"id": r.get("_id"), "event": r.get("event"), "received_at": r.get("received_at")} for r in rows]


@router.get("/admin/payments/webhook-status")
async def admin_webhook_status(_: dict = Depends(require_admin)):
    total = await db.webhook_events.count_documents({})
    by_event = await db.webhook_events.aggregate([
        {"$group": {"_id": "$event", "n": {"$sum": 1}}},
        {"$sort": {"n": -1}},
    ]).to_list(20)
    last = await db.webhook_events.find_one({}, sort=[("received_at", -1)])
    return {
        "secret_configured": bool(RAZORPAY_WEBHOOK_SECRET),
        "total_events": total,
        "by_event": {r["_id"]: r["n"] for r in by_event},
        "last_received_at": last.get("received_at") if last else None,
        "webhook_url": f"{FRONTEND_URL}/api/payments/webhook" if FRONTEND_URL else "/api/payments/webhook",
    }
