"""Admin Utilities — single page with: image library, video library, QR generator.

Backend endpoints:
  - POST   /api/admin/assets/upload   (multipart image upload)
  - POST   /api/admin/assets          (add asset by URL — image or video)
  - GET    /api/admin/assets          (list all)
  - DELETE /api/admin/assets/{id}
  - GET    /api/assets/img/{id}       (PUBLIC — serves uploaded image bytes)
  - POST   /api/admin/qr/generate     (POST {text, size?} → returns PNG base64)

All admin endpoints require login (Bearer token or cookie).
"""
from __future__ import annotations

import base64
import io
from typing import Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, UploadFile
from fastapi.responses import Response
from pydantic import BaseModel, Field

from app.db import db
from app.services.audit import audit_log
from app.services.helpers import new_id, now_utc
from app.services.security import require_admin

router = APIRouter(prefix="/api")

MAX_IMAGE_BYTES = 5 * 1024 * 1024  # 5 MB per uploaded image

ALLOWED_IMAGE_MIME = {
    "image/png", "image/jpeg", "image/webp", "image/gif", "image/svg+xml",
}


class AssetIn(BaseModel):
    kind: str = Field(pattern=r"^(image|video)$")
    title: str = Field(min_length=1, max_length=200)
    url: str = Field(min_length=4, max_length=600)
    thumbnail: Optional[str] = Field(default=None, max_length=600)
    description: Optional[str] = Field(default=None, max_length=800)


class QRIn(BaseModel):
    text: str = Field(min_length=1, max_length=2000)
    size: int = Field(default=10, ge=4, le=30)
    border: int = Field(default=2, ge=0, le=10)
    dark: str = Field(default="#0A0A0A", pattern=r"^#?[0-9A-Fa-f]{6}$")
    light: str = Field(default="#FFFFFF", pattern=r"^#?[0-9A-Fa-f]{6}$")


def _norm_hex(c: str) -> str:
    return c if c.startswith("#") else f"#{c}"


@router.post("/admin/assets/upload")
async def upload_image(
    request: Request,
    title: str = Form(""),
    description: str = Form(""),
    file: UploadFile = File(...),
    admin: dict = Depends(require_admin),
):
    """Upload an image file (stored as base64 inline in MongoDB)."""
    if file.content_type not in ALLOWED_IMAGE_MIME:
        raise HTTPException(400, f"Unsupported image type: {file.content_type}")
    raw = await file.read()
    if len(raw) > MAX_IMAGE_BYTES:
        raise HTTPException(400, f"File too large (max {MAX_IMAGE_BYTES // 1024 // 1024} MB).")
    if not raw:
        raise HTTPException(400, "Empty file.")

    asset_id = new_id()
    doc = {
        "id": asset_id,
        "kind": "image",
        "title": (title or file.filename or "Untitled").strip()[:200],
        "description": (description or "").strip()[:800],
        "filename": file.filename,
        "content_type": file.content_type,
        "size_bytes": len(raw),
        "data_b64": base64.b64encode(raw).decode("ascii"),
        "url": f"/api/assets/img/{asset_id}",
        "created_at": now_utc().isoformat(),
        "uploaded_by": admin.get("email"),
    }
    await db.assets.insert_one(doc)
    await audit_log(
        admin, "asset_upload", target_type="asset", target_id=asset_id,
        after={"kind": "image", "title": doc["title"], "size_bytes": doc["size_bytes"]},
        request=request,
    )
    return {
        "id": asset_id,
        "kind": "image",
        "title": doc["title"],
        "url": doc["url"],
        "filename": doc["filename"],
        "content_type": doc["content_type"],
        "size_bytes": doc["size_bytes"],
        "created_at": doc["created_at"],
    }


@router.post("/admin/assets")
async def add_asset(payload: AssetIn, request: Request, admin: dict = Depends(require_admin)):
    """Add an asset by EXTERNAL url (e.g. YouTube embed, Cloudinary image URL)."""
    asset_id = new_id()
    doc = {
        "id": asset_id,
        "kind": payload.kind,
        "title": payload.title.strip(),
        "description": (payload.description or "").strip()[:800],
        "url": payload.url.strip(),
        "thumbnail": (payload.thumbnail or "").strip() or None,
        "data_b64": None,
        "content_type": None,
        "size_bytes": None,
        "created_at": now_utc().isoformat(),
        "uploaded_by": admin.get("email"),
    }
    await db.assets.insert_one(doc)
    await audit_log(
        admin, "asset_add", target_type="asset", target_id=asset_id,
        after={"kind": payload.kind, "title": doc["title"], "url": doc["url"]},
        request=request,
    )
    out = {k: v for k, v in doc.items() if k != "data_b64"}
    out.pop("_id", None)
    return out


@router.get("/admin/assets")
async def list_assets(kind: Optional[str] = None, _: dict = Depends(require_admin)):
    """List all assets (without the heavy base64 blob)."""
    q = {"kind": kind} if kind in ("image", "video") else {}
    rows = await db.assets.find(q, {"_id": 0, "data_b64": 0}).sort("created_at", -1).to_list(1000)
    return rows


@router.delete("/admin/assets/{asset_id}")
async def delete_asset(asset_id: str, request: Request, admin: dict = Depends(require_admin)):
    doc = await db.assets.find_one({"id": asset_id}, {"_id": 0, "data_b64": 0})
    res = await db.assets.delete_one({"id": asset_id})
    if res.deleted_count == 0:
        raise HTTPException(404, "Asset not found")
    await audit_log(
        admin, "asset_delete", target_type="asset", target_id=asset_id,
        before=doc, request=request,
    )
    return {"ok": True}


@router.get("/assets/img/{asset_id}")
async def public_image(asset_id: str):
    """Public — serve uploaded image bytes. Safe to embed anywhere."""
    doc = await db.assets.find_one(
        {"id": asset_id, "kind": "image"},
        {"_id": 0, "data_b64": 1, "content_type": 1},
    )
    if not doc or not doc.get("data_b64"):
        raise HTTPException(404, "Image not found")
    raw = base64.b64decode(doc["data_b64"])
    return Response(
        content=raw,
        media_type=doc.get("content_type") or "application/octet-stream",
        headers={"Cache-Control": "public, max-age=31536000, immutable"},
    )


@router.post("/admin/qr/generate")
async def generate_qr(payload: QRIn, request: Request, admin: dict = Depends(require_admin)):
    """Generate a QR code from a URL/text. Returns PNG base64 + SVG string."""
    try:
        import qrcode
        from qrcode.image.svg import SvgImage
    except ImportError:
        raise HTTPException(500, "qrcode library not installed on server")

    dark = _norm_hex(payload.dark)
    light = _norm_hex(payload.light)

    qr = qrcode.QRCode(
        version=None,
        error_correction=qrcode.constants.ERROR_CORRECT_M,
        box_size=payload.size,
        border=payload.border,
    )
    qr.add_data(payload.text)
    qr.make(fit=True)

    png_img = qr.make_image(fill_color=dark, back_color=light)
    buf = io.BytesIO()
    png_img.save(buf, format="PNG")
    png_b64 = base64.b64encode(buf.getvalue()).decode("ascii")

    svg_qr = qrcode.QRCode(
        error_correction=qrcode.constants.ERROR_CORRECT_M,
        box_size=payload.size,
        border=payload.border,
        image_factory=SvgImage,
    )
    svg_qr.add_data(payload.text)
    svg_qr.make(fit=True)
    svg_buf = io.BytesIO()
    svg_qr.make_image(fill_color=dark, back_color=light).save(svg_buf)
    svg_str = svg_buf.getvalue().decode("utf-8")

    await audit_log(
        admin, "qr_generate", target_type="qr", target_id=None,
        extra={"text_preview": payload.text[:120], "length": len(payload.text)},
        request=request,
    )
    return {
        "text": payload.text,
        "png_data_url": f"data:image/png;base64,{png_b64}",
        "png_b64": png_b64,
        "svg": svg_str,
    }
