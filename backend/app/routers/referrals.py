"""Intern referral links.

Each issued offer letter doubles as a referral code. When someone applies to
an internship via `?ref=<offer_id>`, we tag the application with `referred_by`.
The intern gets a personal page on /tasks showing their referral count + link.
"""
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from app.db import db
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
    only first name + masked email + status + domain).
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
        },
        "total_referrals": len(items),
        "items": items,
    }


@router.get("/admin/referrals")
async def admin_list(_: dict = Depends(require_admin)):
    """All applications that came in via a ref link, joined with the referrer."""
    apps = await db.internship_applications.find(
        {"referred_by": {"$exists": True, "$ne": None, "$ne": ""}},
        {"_id": 0},
    ).sort("created_at", -1).to_list(5000)
    # Enrich with referrer info
    referrer_ids = list({a.get("referred_by") for a in apps if a.get("referred_by")})
    refs_cursor = db.offer_letters.find({"offer_id": {"$in": referrer_ids}}, {"_id": 0})
    refs = {r["offer_id"]: r async for r in refs_cursor}
    for a in apps:
        r = refs.get(a.get("referred_by") or "")
        a["referrer_name"] = r.get("student_name") if r else None
        a["referrer_domain"] = r.get("domain") if r else None
    return apps


@router.get("/admin/referrals/leaderboard")
async def admin_leaderboard(_: dict = Depends(require_admin)):
    pipeline = [
        {"$match": {"referred_by": {"$exists": True, "$ne": None, "$ne": ""}}},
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
    # Enrich with referrer details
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
            "total_referrals": r["total"],
            "approved_referrals": r["approved"],
            "last_referral_at": r["last_at"],
        })
    return out
