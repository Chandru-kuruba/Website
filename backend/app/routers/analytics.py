"""Visitor tracking + admin analytics + admin dashboard stats."""
from datetime import datetime, timedelta, timezone, time as dtime

from fastapi import APIRouter, Depends, Request

from app.config import IPINFO_TOKEN
from app.db import db, logger
from app.schemas import VisitorIn
from app.services.helpers import new_id, now_utc
from app.services.security import require_admin

router = APIRouter(prefix="/api")


def _parse_geo(ip: str) -> dict:
    """Look up IP -> country/region/city via ipinfo.io. Returns empty dict on failure."""
    fallback = {"country": None, "region": None, "city": None, "loc": None}
    if not ip or ip in ("127.0.0.1", "0.0.0.0", "unknown", "localhost", "::1"):
        return fallback
    if not IPINFO_TOKEN:
        return fallback
    try:
        import requests
        r = requests.get(
            f"https://ipinfo.io/{ip}/json",
            headers={"Authorization": f"Bearer {IPINFO_TOKEN}"},
            timeout=3,
        )
        if r.status_code == 200:
            d = r.json()
            return {
                "country": d.get("country"),
                "region": d.get("region"),
                "city": d.get("city"),
                "loc": d.get("loc"),
            }
    except Exception as e:
        logger.warning(f"[GEO] lookup failed for {ip}: {e}")
    return fallback


@router.post("/visitors/track")
async def track_visitor(payload: VisitorIn, request: Request):
    xff = request.headers.get("x-forwarded-for", "")
    ip = xff.split(",")[0].strip() if xff else (request.client.host if request.client else "0.0.0.0")
    geo = _parse_geo(ip)
    doc = payload.model_dump()
    doc["id"] = new_id()
    doc["ip"] = ip
    doc.update(geo)
    doc["user_agent"] = request.headers.get("user-agent", "")
    doc["created_at"] = now_utc().isoformat()
    await db.visitors.insert_one(doc)
    if payload.project_id:
        await db.projects.update_one({"id": payload.project_id}, {"$inc": {"views": 1}})
    return {"ok": True}


@router.get("/admin/visitors")
async def list_visitors(_: dict = Depends(require_admin), limit: int = 200, skip: int = 0):
    total = await db.visitors.count_documents({})
    rows = await db.visitors.find({}, {"_id": 0}).sort("created_at", -1).skip(skip).limit(limit).to_list(limit)
    return {"total": total, "rows": rows, "limit": limit, "skip": skip}


@router.get("/admin/analytics")
async def analytics(_: dict = Depends(require_admin)):
    total = await db.visitors.count_documents({})
    usa = await db.visitors.count_documents({"country": "US"})
    sessions = await db.visitors.aggregate([
        {"$group": {"_id": "$session_id", "count": {"$sum": 1}}},
    ]).to_list(10000)
    unique = len(sessions)
    returning = sum(1 for s in sessions if s["count"] > 1)

    top_pages_cursor = db.visitors.aggregate([
        {"$group": {"_id": "$page", "count": {"$sum": 1}}},
        {"$sort": {"count": -1}},
        {"$limit": 10},
    ])
    top_pages = [{"page": r["_id"], "count": r["count"]} async for r in top_pages_cursor]

    top_countries_cursor = db.visitors.aggregate([
        {"$match": {"country": {"$ne": None}}},
        {"$group": {"_id": "$country", "count": {"$sum": 1}}},
        {"$sort": {"count": -1}},
        {"$limit": 10},
    ])
    top_countries = [{"country": r["_id"], "count": r["count"]} async for r in top_countries_cursor]

    top_cities_cursor = db.visitors.aggregate([
        {"$match": {"city": {"$ne": None}}},
        {"$group": {"_id": {"city": "$city", "country": "$country"}, "count": {"$sum": 1}}},
        {"$sort": {"count": -1}},
        {"$limit": 10},
    ])
    top_cities = [{"city": r["_id"]["city"], "country": r["_id"].get("country"), "count": r["count"]} async for r in top_cities_cursor]

    leads_count = await db.leads.count_documents({})
    conversion = round((leads_count / total * 100), 2) if total else 0

    last_7 = []
    today = datetime.now(timezone.utc).date()
    for i in range(6, -1, -1):
        d = today - timedelta(days=i)
        start = datetime.combine(d, dtime.min, tzinfo=timezone.utc).isoformat()
        end = datetime.combine(d, dtime.max, tzinfo=timezone.utc).isoformat()
        c = await db.visitors.count_documents({"created_at": {"$gte": start, "$lte": end}})
        last_7.append({"date": d.isoformat(), "visits": c})

    return {
        "total_visitors": total,
        "unique_visitors": unique,
        "returning_visitors": returning,
        "usa_visitors": usa,
        "leads_count": leads_count,
        "conversion_rate": conversion,
        "top_pages": top_pages,
        "top_countries": top_countries,
        "top_cities": top_cities,
        "last_7_days": last_7,
    }


@router.get("/admin/stats")
async def admin_stats(_: dict = Depends(require_admin)):
    leads = await db.leads.count_documents({})
    new_leads = await db.leads.count_documents({"status": "new"})
    appointments = await db.appointments.count_documents({"status": {"$ne": "cancelled"}})
    upcoming = await db.appointments.count_documents({
        "slot_utc": {"$gte": now_utc().isoformat()},
        "status": {"$ne": "cancelled"},
    })
    interns = await db.internship_applications.count_documents({})
    pending_interns = await db.internship_applications.count_documents({"status": "pending"})
    projects = await db.projects.count_documents({})
    certs = await db.certificates.count_documents({})
    posts = await db.blog_posts.count_documents({})
    visitors = await db.visitors.count_documents({})
    return {
        "leads": leads, "new_leads": new_leads,
        "appointments": appointments, "upcoming_appointments": upcoming,
        "internships": interns, "pending_internships": pending_interns,
        "projects": projects, "certificates": certs, "blog_posts": posts,
        "visitors": visitors,
    }
