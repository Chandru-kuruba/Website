"""Testimonials & team members."""
from fastapi import APIRouter, Depends

from app.db import db
from app.schemas import TeamMemberIn, TestimonialIn
from app.services.helpers import new_id, now_utc
from app.services.security import require_admin

router = APIRouter(prefix="/api")


@router.get("/testimonials")
async def list_testimonials():
    rows = await db.testimonials.find({}, {"_id": 0}).sort("created_at", -1).to_list(200)
    return rows


@router.post("/admin/testimonials")
async def create_testimonial(payload: TestimonialIn, _: dict = Depends(require_admin)):
    doc = payload.model_dump()
    doc["id"] = new_id()
    doc["created_at"] = now_utc().isoformat()
    await db.testimonials.insert_one(doc)
    doc.pop("_id", None)
    return doc


@router.delete("/admin/testimonials/{tid}")
async def delete_testimonial(tid: str, _: dict = Depends(require_admin)):
    await db.testimonials.delete_one({"id": tid})
    return {"ok": True}


@router.get("/team")
async def list_team():
    rows = await db.team.find({}, {"_id": 0}).sort("order", 1).to_list(100)
    return rows


@router.post("/admin/team")
async def create_team(payload: TeamMemberIn, _: dict = Depends(require_admin)):
    doc = payload.model_dump()
    doc["id"] = new_id()
    doc["created_at"] = now_utc().isoformat()
    await db.team.insert_one(doc)
    doc.pop("_id", None)
    return doc


@router.delete("/admin/team/{tid}")
async def delete_team(tid: str, _: dict = Depends(require_admin)):
    await db.team.delete_one({"id": tid})
    return {"ok": True}
