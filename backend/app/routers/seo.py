"""SEO: dynamic sitemap (blog + projects) and OG-preview JSON for blog posts."""
from typing import List

from fastapi import APIRouter, HTTPException, Response

from app.config import PUBLIC_SITE_URL
from app.db import db
from app.services.helpers import xml_escape

router = APIRouter(prefix="/api")


def _site() -> str:
    return PUBLIC_SITE_URL.rstrip("/")


@router.get("/sitemap-dynamic.xml")
async def sitemap_dynamic():
    """Dynamic sitemap covering DB-backed URLs (blog posts + projects).
    Static routes live in /public/sitemap.xml."""
    site = _site()
    parts: List[str] = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ]

    posts = await db.blog_posts.find(
        {"is_published": True}, {"_id": 0, "slug": 1, "created_at": 1, "updated_at": 1}
    ).to_list(length=2000)
    for p in posts:
        slug = p.get("slug")
        if not slug:
            continue
        lastmod = p.get("updated_at") or p.get("created_at") or ""
        loc = f"{site}/blog/{xml_escape(slug)}"
        parts.append(
            f"<url><loc>{loc}</loc>"
            + (f"<lastmod>{xml_escape(str(lastmod)[:10])}</lastmod>" if lastmod else "")
            + "<changefreq>monthly</changefreq><priority>0.65</priority></url>"
        )

    projects = await db.projects.find(
        {"is_published": True}, {"_id": 0, "id": 1, "created_at": 1}
    ).to_list(length=2000)
    for proj in projects:
        pid = proj.get("id")
        if not pid:
            continue
        lastmod = proj.get("created_at") or ""
        loc = f"{site}/projects/{xml_escape(pid)}"
        parts.append(
            f"<url><loc>{loc}</loc>"
            + (f"<lastmod>{xml_escape(str(lastmod)[:10])}</lastmod>" if lastmod else "")
            + "<changefreq>monthly</changefreq><priority>0.6</priority></url>"
        )

    parts.append("</urlset>")
    return Response(content="\n".join(parts), media_type="application/xml")


@router.get("/seo/preview/{slug}")
async def seo_preview(slug: str):
    post = await db.blog_posts.find_one({"slug": slug, "is_published": True}, {"_id": 0})
    if not post:
        raise HTTPException(status_code=404, detail="Not found")
    return {
        "title": post.get("title"),
        "description": post.get("excerpt"),
        "image": post.get("cover_image"),
        "url": f"{_site()}/blog/{slug}",
    }
