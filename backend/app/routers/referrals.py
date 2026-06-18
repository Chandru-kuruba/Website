"""Intern referral links.

Each issued offer letter doubles as a referral code. When someone applies to
an internship via `?ref=<offer_id>`, we tag the application with `referred_by`.
The intern gets a personal page on /tasks showing their referral count + link,
plus a UPI ID input where the 10%-on-completion payout will be sent.
Admin controls who is allowed to refer via `can_refer` on each offer letter.
"""
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from app.db import db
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
            {"_id": 0, "name": 1, "email": 1, "domain": 1, "status": 1, "created_at": 1},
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
    } for a in apps]

    return {
        "intern": {
            "name": offer.get("student_name"),
            "domain": offer.get("domain"),
            "offer_id": offer.get("offer_id"),
            "can_refer": bool(offer.get("can_refer")),
            "upi_id": offer.get("upi_id") or "",
        },
        "total_referrals": len(items),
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
    offer_id: str, payload: CanReferIn, _: dict = Depends(require_admin)
):
    res = await db.offer_letters.update_one(
        {"offer_id": offer_id},
        {"$set": {"can_refer": bool(payload.can_refer), "can_refer_updated_at": now_utc().isoformat()}},
    )
    if res.matched_count == 0:
        raise HTTPException(404, "Offer letter not found")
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
    pipeline = [
        {"$match": {"referred_by": {"$exists": True, "$nin": [None, ""]}}},
        {"$group": {
            "_id": "$referred_by",
            "total": {"$sum": 1},
            "approved": {"$sum": {"$cond": [{"$eq": ["$status", "approved"]}, 1, 0]}},
            "last_at": {"$max": "$created_at"},
        }},
        {"$sort": {"total": -1, "last_at": -1}},
        {"$limit": 100},
    ]
    rows = await db.internship_applications.aggregate(pipeline).to_list(200)
    ids = [r["_id"] for r in rows]
    refs_cursor = db.offer_letters.find({"offer_id": {"$in": ids}}, {"_id": 0})
    refs = {r["offer_id"]: r async for r in refs_cursor}
    out = []
    for r in rows:
        ref = refs.get(r["_id"]) or {}
        out.append({
            "offer_id": r["_id"],
            "referrer_name": ref.get("student_name"),
            "referrer_domain": ref.get("domain"),
            "referrer_email": ref.get("student_email"),
            "upi_id": ref.get("upi_id"),
            "can_refer": bool(ref.get("can_refer")),
            "total_referrals": r["total"],
            "approved_referrals": r["approved"],
            "last_referral_at": r["last_at"],
        })
    return out
