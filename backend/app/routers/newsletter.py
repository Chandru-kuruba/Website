"""Newsletter subscriptions + admin broadcast composer.

Subscribers are tagged as `student`, `client`, or `other` so the admin can
target broadcasts.
"""
import asyncio
from typing import Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, EmailStr, Field

from app.config import FRONTEND_URL
from app.db import db, logger
from app.services.email import render_email_template, send_email_async
from app.services.helpers import client_ip, new_id, now_utc, rate_limit
from app.services.security import require_admin

router = APIRouter(prefix="/api")

SubscriberType = Literal["student", "client", "other"]


class SubscribeIn(BaseModel):
    email: EmailStr
    name: Optional[str] = Field(default=None, max_length=120)
    subscriber_type: SubscriberType = "other"
    source: Optional[str] = Field(default=None, max_length=80)
    website_url: Optional[str] = Field(default=None, max_length=300)  # honeypot


class BroadcastIn(BaseModel):
    subject: str = Field(min_length=2, max_length=200)
    body_html: str = Field(min_length=2)
    audience: Literal["student", "client", "all"] = "all"
    preheader: Optional[str] = None
    cta_label: Optional[str] = None
    cta_url: Optional[str] = None


@router.post("/newsletter/subscribe")
async def subscribe(payload: SubscribeIn, request: Request):
    if payload.website_url:
        # honeypot — silently succeed
        return {"ok": True, "subscribed": False}
    ip = client_ip(request)
    if not rate_limit(f"nl:{ip}", 5, 60):
        raise HTTPException(429, "Too many attempts. Please try again shortly.")

    email = payload.email.lower().strip()
    existing = await db.newsletter_subscribers.find_one({"email": email})
    if existing and not existing.get("unsubscribed"):
        return {"ok": True, "subscribed": True, "already": True}

    doc = {
        "id": existing.get("id") if existing else new_id(),
        "email": email,
        "name": (payload.name or "").strip(),
        "subscriber_type": payload.subscriber_type,
        "source": (payload.source or "").strip(),
        "unsubscribed": False,
        "unsubscribe_token": existing.get("unsubscribe_token") if existing else new_id(),
        "subscribed_at": now_utc().isoformat(),
    }
    await db.newsletter_subscribers.update_one(
        {"email": email},
        {"$set": doc, "$setOnInsert": {"created_at": doc["subscribed_at"]}},
        upsert=True,
    )
    return {"ok": True, "subscribed": True}


@router.get("/newsletter/unsubscribe")
async def unsubscribe(token: str):
    res = await db.newsletter_subscribers.update_one(
        {"unsubscribe_token": token},
        {"$set": {"unsubscribed": True, "unsubscribed_at": now_utc().isoformat()}},
    )
    if res.matched_count == 0:
        raise HTTPException(404, "Invalid unsubscribe link")
    return {"ok": True}


# ---- Admin ----

@router.get("/admin/newsletter/subscribers")
async def admin_list_subscribers(
    subscriber_type: Optional[str] = None,
    include_unsubscribed: bool = False,
    _: dict = Depends(require_admin),
):
    q: dict = {}
    if subscriber_type:
        q["subscriber_type"] = subscriber_type
    if not include_unsubscribed:
        q["unsubscribed"] = {"$ne": True}
    rows = (
        await db.newsletter_subscribers.find(q, {"_id": 0})
        .sort("subscribed_at", -1)
        .to_list(20000)
    )
    return rows


@router.get("/admin/newsletter/stats")
async def admin_newsletter_stats(_: dict = Depends(require_admin)):
    pipeline = [
        {"$group": {
            "_id": {"type": "$subscriber_type", "unsub": "$unsubscribed"},
            "n": {"$sum": 1},
        }},
    ]
    rows = await db.newsletter_subscribers.aggregate(pipeline).to_list(50)
    out = {"student": 0, "client": 0, "other": 0, "unsubscribed": 0, "total_active": 0}
    for r in rows:
        t = r["_id"].get("type") or "other"
        unsub = bool(r["_id"].get("unsub"))
        if unsub:
            out["unsubscribed"] += r["n"]
        else:
            out[t] = out.get(t, 0) + r["n"]
            out["total_active"] += r["n"]
    return out


@router.delete("/admin/newsletter/subscribers/{sub_id}")
async def admin_delete_subscriber(sub_id: str, _: dict = Depends(require_admin)):
    await db.newsletter_subscribers.delete_one({"id": sub_id})
    return {"ok": True}


@router.post("/admin/newsletter/broadcast")
async def admin_broadcast(payload: BroadcastIn, _: dict = Depends(require_admin)):
    q: dict = {"unsubscribed": {"$ne": True}}
    if payload.audience != "all":
        q["subscriber_type"] = payload.audience
    targets = await db.newsletter_subscribers.find(q, {"_id": 0}).to_list(50000)
    if not targets:
        raise HTTPException(400, "No subscribers in this audience.")

    base_url = (FRONTEND_URL or "").rstrip("/")
    total = 0
    for sub in targets:
        unsub_url = f"{base_url}/unsubscribe?token={sub.get('unsubscribe_token')}"
        body_with_footer = (
            payload.body_html
            + "<hr style='border:none;border-top:1px solid #e5e7eb;margin:24px 0 14px;'/>"
            + "<p style='color:#9CA3AF;font-size:11px;text-align:center;font-family:Menlo,monospace;'>"
            + "You're receiving this because you subscribed to Chand Web Technology updates.<br/>"
            + f"<a href='{unsub_url}' style='color:#9CA3AF;text-decoration:underline;'>Unsubscribe</a>"
            + "</p>"
        )
        html = render_email_template(
            title=payload.subject,
            preheader=payload.preheader or "",
            body_html=body_with_footer,
            cta_label=payload.cta_label,
            cta_url=payload.cta_url,
        )
        send_email_async(sub["email"], payload.subject, html, event_key="newsletter_broadcast")
        total += 1
        # Tiny yield so the event loop stays responsive on huge lists
        if total % 50 == 0:
            await asyncio.sleep(0)

    # Log the broadcast
    await db.newsletter_broadcasts.insert_one({
        "id": new_id(),
        "subject": payload.subject,
        "audience": payload.audience,
        "recipient_count": total,
        "sent_at": now_utc().isoformat(),
    })
    logger.info(f"[NEWSLETTER] broadcast '{payload.subject}' → {total} recipient(s) ({payload.audience})")
    return {"ok": True, "sent": total}


@router.get("/admin/newsletter/broadcasts")
async def admin_list_broadcasts(_: dict = Depends(require_admin)):
    rows = (
        await db.newsletter_broadcasts.find({}, {"_id": 0})
        .sort("sent_at", -1)
        .to_list(500)
    )
    return rows
