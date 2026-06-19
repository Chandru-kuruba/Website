"""Intern referral links.

Each issued offer letter doubles as a referral code. When someone applies to
an internship via `?ref=<offer_id>`, we tag the application with `referred_by`.
The intern gets a personal page on /tasks showing their referral count + link,
plus a UPI ID input where the 10%-on-completion payout will be sent.
Admin controls who is allowed to refer via `can_refer` on each offer letter.
"""
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Request

from app.services.audit import audit_log
from pydantic import BaseModel

from app.db import db, logger
from app.services.helpers import now_utc
from app.services.security import require_admin

router = APIRouter(prefix="/api")


class RefLookupOut(BaseModel):
    valid: bool
    referrer_name: Optional[str] = None
    referrer_domain: Optional[str] = None
    referrer_offer_id: Optional[str] = None


@router.get("/referrals/lookup")
async def lookup(code: str) -> RefLookupOut:
    code = (code or "").strip()
    if not code:
        return RefLookupOut(valid=False)
    offer = await db.offer_letters.find_one({"offer_id": code}, {"_id": 0})
    if not offer:
        return RefLookupOut(valid=False)
    # Only return as valid if the intern has been allowed to refer
    if not offer.get("can_refer"):
        return RefLookupOut(valid=False)
    return RefLookupOut(
        valid=True,
        referrer_name=offer.get("student_name"),
        referrer_domain=offer.get("domain"),
        referrer_offer_id=offer.get("offer_id"),
    )


@router.get("/referrals/stats")
async def stats(offer_letter_id: str):
    """Public — intern enters their own offer letter ID and gets their stats.

    Returns count of applications referred + sanitized list (no PII leakage —
    only first name + masked email + status + domain). Also returns whether
    referrals are enabled for this intern + current saved UPI ID.
    """
    offer = await db.offer_letters.find_one({"offer_id": offer_letter_id}, {"_id": 0})
    if not offer:
        raise HTTPException(404, "Invalid offer letter ID")
    apps = (
        await db.internship_applications.find(
            {"referred_by": offer_letter_id},
            {"_id": 0, "name": 1, "email": 1, "domain": 1, "status": 1, "created_at": 1,
             "utm_source": 1, "utm_medium": 1, "utm_campaign": 1, "utm_content": 1},
        )
        .sort("created_at", -1)
        .to_list(500)
    )

    def _mask(email: str) -> str:
        try:
            local, domain = email.split("@", 1)
            keep = max(1, min(3, len(local)))
            return local[:keep] + "***@" + domain
        except Exception:
            return "***"

    def _first(name: str) -> str:
        return (name or "").split()[0] if name else ""

    items = [{
        "first_name": _first(a.get("name")),
        "email_masked": _mask(a.get("email") or ""),
        "domain": a.get("domain"),
        "status": a.get("status"),
        "created_at": a.get("created_at"),
        "utm_source": a.get("utm_source"),
    } for a in apps]

    # UTM breakdown — how many came in via each channel
    utm_breakdown: dict = {}
    for a in apps:
        ch = (a.get("utm_source") or "direct").lower()
        utm_breakdown[ch] = utm_breakdown.get(ch, 0) + 1

    return {
        "intern": {
            "name": offer.get("student_name"),
            "domain": offer.get("domain"),
            "offer_id": offer.get("offer_id"),
            "can_refer": bool(offer.get("can_refer")),
            "upi_id": offer.get("upi_id") or "",
        },
        "total_referrals": len(items),
        "utm_breakdown": utm_breakdown,
        "items": items,
    }


class UpiSaveIn(BaseModel):
    offer_letter_id: str
    upi_id: str


@router.post("/referrals/upi")
async def save_upi(payload: UpiSaveIn):
    """Public — intern saves their UPI ID for the 10%-on-completion payout."""
    offer = await db.offer_letters.find_one({"offer_id": payload.offer_letter_id})
    if not offer:
        raise HTTPException(404, "Invalid offer letter ID")
    if not offer.get("can_refer"):
        raise HTTPException(403, "Referrals not enabled for this offer letter")
    upi = (payload.upi_id or "").strip()
    if "@" not in upi or len(upi) < 5 or len(upi) > 80:
        raise HTTPException(400, "Enter a valid UPI ID like name@bank")
    await db.offer_letters.update_one(
        {"offer_id": payload.offer_letter_id},
        {"$set": {"upi_id": upi, "upi_updated_at": now_utc().isoformat()}},
    )
    return {"ok": True, "upi_id": upi}


# ---- ADMIN ----

class CanReferIn(BaseModel):
    can_refer: bool


@router.put("/admin/offer-letters/{offer_id}/can-refer")
async def admin_set_can_refer(
    offer_id: str, payload: CanReferIn, request: Request, admin: dict = Depends(require_admin)
):
    before = await db.offer_letters.find_one({"offer_id": offer_id}, {"_id": 0, "can_refer": 1})
    res = await db.offer_letters.update_one(
        {"offer_id": offer_id},
        {"$set": {"can_refer": bool(payload.can_refer), "can_refer_updated_at": now_utc().isoformat()}},
    )
    if res.matched_count == 0:
        raise HTTPException(404, "Offer letter not found")
    await audit_log(admin, "offer_letter_can_refer", target_type="offer_letter",
                    target_id=offer_id,
                    before={"can_refer": bool((before or {}).get("can_refer"))},
                    after={"can_refer": bool(payload.can_refer)}, request=request)
    return {"ok": True, "can_refer": bool(payload.can_refer)}


@router.get("/admin/referrals")
async def admin_list(_: dict = Depends(require_admin)):
    """All applications that came in via a ref link, joined with the referrer."""
    apps = await db.internship_applications.find(
        {"referred_by": {"$exists": True, "$nin": [None, ""]}},
        {"_id": 0},
    ).sort("created_at", -1).to_list(5000)
    referrer_ids = list({a.get("referred_by") for a in apps if a.get("referred_by")})
    refs_cursor = db.offer_letters.find({"offer_id": {"$in": referrer_ids}}, {"_id": 0})
    refs = {r["offer_id"]: r async for r in refs_cursor}
    for a in apps:
        r = refs.get(a.get("referred_by") or "")
        a["referrer_name"] = r.get("student_name") if r else None
        a["referrer_domain"] = r.get("domain") if r else None
        a["referrer_upi_id"] = r.get("upi_id") if r else None
        a["referrer_can_refer"] = bool(r.get("can_refer")) if r else False
    return apps


@router.get("/admin/referrals/leaderboard")
async def admin_leaderboard(_: dict = Depends(require_admin)):
    """Leaderboard of referrers. Now sourced from `referral_payouts` so a referral
    only counts when the referred student has actually paid for their certificate.

    For each referrer:
      - completed_referrals  → count of paid certificates (this is the "total" the
        user wanted to see — only counted after payment).
      - total_payout_pending → ₹ pending to be paid
      - total_payout_paid    → ₹ already paid out
    """
    pipeline = [
        {"$group": {
            "_id": "$referrer_offer_id",
            "completed_referrals": {"$sum": 1},
            "total_pending": {
                "$sum": {"$cond": [{"$eq": ["$payout_status", "pending"]}, "$payout_amount_inr", 0]}
            },
            "total_paid": {
                "$sum": {"$cond": [{"$eq": ["$payout_status", "paid"]}, "$payout_amount_inr", 0]}
            },
            "last_at": {"$max": "$created_at"},
        }},
        {"$sort": {"completed_referrals": -1, "last_at": -1}},
        {"$limit": 100},
    ]
    rows = await db.referral_payouts.aggregate(pipeline).to_list(200)
    ids = [r["_id"] for r in rows]

    # Also include referrers who have applications-in-flight (referred but not yet paid)
    pipeline_pipeline = [
        {"$match": {"referred_by": {"$exists": True, "$nin": [None, ""]}}},
        {"$group": {"_id": "$referred_by", "total_referrals": {"$sum": 1}}},
    ]
    flight_rows = await db.internship_applications.aggregate(pipeline_pipeline).to_list(500)
    flight_map = {r["_id"]: r["total_referrals"] for r in flight_rows}
    all_ids = list({*ids, *flight_map.keys()})

    refs_cursor = db.offer_letters.find({"offer_id": {"$in": all_ids}}, {"_id": 0})
    refs = {r["offer_id"]: r async for r in refs_cursor}
    row_map = {r["_id"]: r for r in rows}

    out = []
    for oid in all_ids:
        ref = refs.get(oid) or {}
        r = row_map.get(oid) or {}
        out.append({
            "offer_id": oid,
            "referrer_name": ref.get("student_name"),
            "referrer_domain": ref.get("domain"),
            "referrer_email": ref.get("student_email"),
            "upi_id": ref.get("upi_id"),
            "can_refer": bool(ref.get("can_refer")),
            "total_referrals": flight_map.get(oid, 0),         # how many applied
            "completed_referrals": r.get("completed_referrals", 0),  # how many paid
            "total_pending_inr": float(r.get("total_pending") or 0),
            "total_paid_inr": float(r.get("total_paid") or 0),
            "last_referral_at": r.get("last_at"),
        })
    out.sort(key=lambda x: (x["completed_referrals"], x["total_referrals"]), reverse=True)
    return out


@router.post("/admin/referral-payouts/_seed-test")
async def admin_seed_test_payout(request: Request, admin: dict = Depends(require_admin)):
    """DEV-ONLY: create a fake pending payout row so the admin can preview the
    Mark Paid flow without going through the whole apply→pay dance. Idempotent —
    only inserts when no test row already exists."""
    from app.services.helpers import new_id, now_utc
    existing = await db.referral_payouts.find_one({"id": "TEST-PAYOUT-DEMO"})
    if existing:
        return {"ok": True, "id": existing["id"], "already_existed": True}
    doc = {
        "id": "TEST-PAYOUT-DEMO",
        "referrer_offer_id": "CWT-OL-TEST-001",
        "referrer_name": "Demo Referrer (TEST)",
        "referrer_email": "demo-referrer@example.com",
        "referrer_upi_id": "demo@upi",
        "referred_application_id": "TEST-APP-001",
        "referred_name": "Demo Referred Student (TEST)",
        "referred_email": "demo-student@example.com",
        "certificate_id": "TEST-CERT-001",
        "certificate_amount_inr": 4990.0,
        "payout_amount_inr": 499.0,
        "payout_percent": 10.0,
        "payout_status": "pending",
        "is_test": True,
        "created_at": now_utc(),
        "paid_at": None,
        "created_by": admin.get("email") or "admin",
    }
    await db.referral_payouts.insert_one(doc)
    await audit_log(admin, "seed_test_payout", target_type="referral_payout",
                    target_id=doc["id"], after={"amount_inr": doc["payout_amount_inr"]},
                    request=request)
    return {"ok": True, "id": doc["id"], "already_existed": False}


@router.delete("/admin/referral-payouts/_seed-test")
async def admin_remove_test_payout(request: Request, admin: dict = Depends(require_admin)):
    """DEV-ONLY: removes all is_test=True payout rows (cleanup)."""
    res = await db.referral_payouts.delete_many({"is_test": True})
    await audit_log(admin, "wipe_test_payouts", target_type="referral_payout",
                    extra={"deleted": res.deleted_count}, request=request)
    return {"ok": True, "deleted": res.deleted_count}


@router.get("/admin/referral-payouts")
async def admin_list_payouts(
    status: Optional[str] = None, _: dict = Depends(require_admin)
):
    """All referral payout entries (one row per paid certificate that came via a referral)."""
    q: dict = {}
    if status in ("pending", "paid"):
        q["payout_status"] = status
    rows = await db.referral_payouts.find(q, {"_id": 0}).sort("created_at", -1).to_list(2000)
    # Also return totals
    agg = await db.referral_payouts.aggregate([
        {"$group": {
            "_id": "$payout_status",
            "amount": {"$sum": "$payout_amount_inr"},
            "count": {"$sum": 1},
        }},
    ]).to_list(10)
    totals = {a["_id"]: {"amount": float(a["amount"] or 0), "count": int(a["count"] or 0)} for a in agg}
    return {
        "payouts": rows,
        "totals": {
            "pending_amount_inr": totals.get("pending", {}).get("amount", 0.0),
            "pending_count": totals.get("pending", {}).get("count", 0),
            "paid_amount_inr": totals.get("paid", {}).get("amount", 0.0),
            "paid_count": totals.get("paid", {}).get("count", 0),
        },
    }


@router.put("/admin/referral-payouts/{payout_id}/mark-paid")
async def admin_mark_payout_paid(
    payout_id: str, request: Request, admin: dict = Depends(require_admin)
):
    """Marks the payout as paid + emails the referrer with confirmation."""
    payout = await db.referral_payouts.find_one({"id": payout_id})
    if not payout:
        raise HTTPException(404, "Payout not found")
    if payout.get("payout_status") == "paid":
        return {"ok": True, "already_paid": True}

    now = now_utc().isoformat()
    await db.referral_payouts.update_one(
        {"id": payout_id},
        {"$set": {
            "payout_status": "paid",
            "paid_at": now,
            "paid_marked_by": admin.get("email"),
        }},
    )

    # Notify the referrer
    if payout.get("referrer_email"):
        try:
            from app.config import FRONTEND_URL as _FRONT
            from app.services.email import render_email_template, send_email_async
            amount_str = f"₹{payout.get('payout_amount_inr'):.2f}"
            cert_id = payout.get("certificate_id")
            referred_name = payout.get("referred_name") or "your referral"
            upi_id = payout.get("referrer_upi_id") or "(no UPI saved)"
            body_html = (
                f"<p>Hi {payout.get('referrer_name') or 'there'},</p>"
                f"<p>Great news — your <b>{amount_str}</b> referral payout has just been sent to your UPI.</p>"
                f"<div style='background:#f0fdf4;border-left:3px solid #16a34a;padding:14px 18px;margin:14px 0;'>"
                f"<div style='font-size:11px;text-transform:uppercase;letter-spacing:0.15em;color:#15803d;'>Payout</div>"
                f"<div style='font-family:Menlo,monospace;font-size:20px;font-weight:700;color:#0A0A0A;margin-top:4px;'>{amount_str}</div>"
                f"<div style='font-size:12px;color:#475569;margin-top:6px;'>For referring <b>{referred_name}</b> · Certificate {cert_id}</div>"
                f"<div style='font-size:12px;color:#475569;margin-top:4px;'>Sent to UPI: <b style='font-family:Menlo,monospace;'>{upi_id}</b></div>"
                f"</div>"
                f"<p>Thank you for spreading the word about Chand Web Technology. Keep referring — every successful completion = 10% of the certificate fee.</p>"
            )
            send_email_async(
                payout["referrer_email"],
                f"Your ₹{payout.get('payout_amount_inr'):.0f} referral payout has been sent",
                render_email_template(
                    title="Referral payout sent",
                    preheader=f"You've earned {amount_str} for referring {referred_name}",
                    body_html=body_html,
                    cta_label="See your referrals",
                    cta_url=f"{(_FRONT or '').rstrip('/')}/tasks",
                ),
                event_key="referral_payout_sent",
            )
        except Exception as e:
            logger.error(f"[PAYOUT] notify referrer email failed: {e}")

    await audit_log(admin, "mark_payout_paid", target_type="referral_payout", target_id=payout_id,
                    before={"status": "pending"}, after={"status": "paid", "amount_inr": payout.get("payout_amount_inr")},
                    request=request)
    return {"ok": True, "paid_at": now, "payout_id": payout_id}
