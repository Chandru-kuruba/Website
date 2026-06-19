"""Public project listings + admin CRUD."""
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException

from app.db import db
from app.schemas import ProjectIn
from app.services.helpers import new_id, now_utc
from app.services.security import require_admin

router = APIRouter(prefix="/api")


@router.get("/projects")
async def public_projects(industry: Optional[str] = None):
    q = {"is_published": True}
    if industry:
        q["industry"] = industry
    rows = await db.projects.find(q, {"_id": 0}).sort("created_at", -1).to_list(500)
    return rows


@router.get("/projects/{project_id}")
async def get_project(project_id: str):
    p = await db.projects.find_one({"id": project_id}, {"_id": 0})
    if not p:
        raise HTTPException(404, "Project not found")
    return p


@router.post("/admin/projects")
async def create_project(payload: ProjectIn, _: dict = Depends(require_admin)):
    doc = payload.model_dump()
    doc["id"] = new_id()
    doc["created_at"] = now_utc().isoformat()
    doc["views"] = 0
    doc["clicks"] = 0
    await db.projects.insert_one(doc)
    doc.pop("_id", None)
    return doc


@router.put("/admin/projects/{project_id}")
async def update_project(project_id: str, payload: ProjectIn, _: dict = Depends(require_admin)):
    res = await db.projects.update_one({"id": project_id}, {"$set": payload.model_dump()})
    if res.matched_count == 0:
        raise HTTPException(404, "Project not found")
    return {"ok": True}


@router.delete("/admin/projects/{project_id}")
async def delete_project(project_id: str, _: dict = Depends(require_admin)):
    await db.projects.delete_one({"id": project_id})
    return {"ok": True}


@router.post("/projects/{project_id}/click")
async def project_click(project_id: str):
    await db.projects.update_one({"id": project_id}, {"$inc": {"clicks": 1}})
    return {"ok": True}
