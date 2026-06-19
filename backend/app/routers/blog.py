"""Blog: public list/detail + admin CRUD."""
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException

from app.db import db
from app.schemas import BlogPostIn
from app.services.helpers import new_id, now_utc, sanitize_html, slugify
from app.services.security import require_admin

router = APIRouter(prefix="/api")


@router.get("/blog")
async def list_blog(category: Optional[str] = None):
    q = {"is_published": True}
    if category:
        q["category"] = category
    rows = await db.blog_posts.find(q, {"_id": 0}).sort("created_at", -1).to_list(500)
    return rows


@router.get("/blog/{slug}")
async def get_post(slug: str):
    p = await db.blog_posts.find_one({"slug": slug, "is_published": True}, {"_id": 0})
    if not p:
        raise HTTPException(404, "Post not found")
    return p


@router.post("/admin/blog")
async def create_post(payload: BlogPostIn, _: dict = Depends(require_admin)):
    doc = payload.model_dump()
    doc["id"] = new_id()
    doc["slug"] = doc["slug"] or slugify(doc["title"])
    doc["content"] = sanitize_html(doc["content"])
    doc["created_at"] = now_utc().isoformat()
    await db.blog_posts.insert_one(doc)
    doc.pop("_id", None)
    return doc


@router.get("/admin/blog")
async def admin_list_blog(_: dict = Depends(require_admin)):
    rows = await db.blog_posts.find({}, {"_id": 0}).sort("created_at", -1).to_list(500)
    return rows


@router.put("/admin/blog/{post_id}")
async def update_post(post_id: str, payload: BlogPostIn, _: dict = Depends(require_admin)):
    data = payload.model_dump()
    if not data["slug"]:
        data["slug"] = slugify(data["title"])
    data["content"] = sanitize_html(data["content"])
    res = await db.blog_posts.update_one({"id": post_id}, {"$set": data})
    if res.matched_count == 0:
        raise HTTPException(404, "Not found")
    return {"ok": True}


@router.delete("/admin/blog/{post_id}")
async def delete_post(post_id: str, _: dict = Depends(require_admin)):
    await db.blog_posts.delete_one({"id": post_id})
    return {"ok": True}
