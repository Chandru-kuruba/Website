"""Admin-editable Terms & Privacy pages."""
from fastapi import APIRouter, Depends, HTTPException

from app.db import db
from app.schemas import LegalPageIn
from app.services.helpers import now_utc
from app.services.legal_defaults import DEFAULT_LEGAL, LEGAL_SLUGS, sanitize_legal_html
from app.services.security import require_admin

router = APIRouter(prefix="/api")


async def _get_legal_doc(slug: str) -> dict:
    doc = await db.legal_pages.find_one({"slug": slug}, {"_id": 0})
    if not doc:
        default = DEFAULT_LEGAL[slug]
        return {
            "slug": slug,
            "title": default["title"],
            "content": default["content"],
            "updated_at": None,
        }
    return {
        "slug": slug,
        "title": doc.get("title") or DEFAULT_LEGAL[slug]["title"],
        "content": doc.get("content") or DEFAULT_LEGAL[slug]["content"],
        "updated_at": doc.get("updated_at"),
    }


@router.get("/legal/{slug}")
async def public_get_legal(slug: str):
    if slug not in LEGAL_SLUGS:
        raise HTTPException(status_code=404, detail="Not found")
    return await _get_legal_doc(slug)


@router.get("/admin/legal/{slug}")
async def admin_get_legal(slug: str, _: dict = Depends(require_admin)):
    if slug not in LEGAL_SLUGS:
        raise HTTPException(status_code=404, detail="Not found")
    return await _get_legal_doc(slug)


@router.put("/admin/legal/{slug}")
async def admin_update_legal(slug: str, payload: LegalPageIn, _: dict = Depends(require_admin)):
    if slug not in LEGAL_SLUGS:
        raise HTTPException(status_code=404, detail="Not found")
    sanitized = sanitize_legal_html(payload.content)
    now_iso = now_utc().isoformat()
    await db.legal_pages.update_one(
        {"slug": slug},
        {
            "$set": {
                "title": payload.title.strip(),
                "content": sanitized,
                "updated_at": now_iso,
            },
            "$setOnInsert": {"slug": slug, "created_at": now_iso},
        },
        upsert=True,
    )
    return await _get_legal_doc(slug)
