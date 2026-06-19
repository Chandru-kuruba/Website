"""Admin endpoints for browsing & editing email templates."""
from typing import Optional, Dict

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, EmailStr

from app.services.audit import audit_log
from app.services.email_templates import (
    list_all, get_one, upsert_override, reset_override, preview, render_event,
)
from app.services.email import send_email
from app.services.security import require_admin

router = APIRouter(prefix="/api")


class TemplateUpdateIn(BaseModel):
    subject: Optional[str] = None
    title: Optional[str] = None
    preheader: Optional[str] = None
    body_html: Optional[str] = None
    cta_label: Optional[str] = None
    cta_url: Optional[str] = None


class PreviewIn(BaseModel):
    ctx: Optional[Dict] = None
    # Optional in-flight edits — useful while typing in the editor
    subject: Optional[str] = None
    title: Optional[str] = None
    preheader: Optional[str] = None
    body_html: Optional[str] = None
    cta_label: Optional[str] = None
    cta_url: Optional[str] = None


class TestSendIn(BaseModel):
    to_email: EmailStr
    ctx: Optional[Dict] = None


@router.get("/admin/email-templates")
async def list_templates(_: dict = Depends(require_admin)):
    return list_all()


@router.get("/admin/email-templates/{event_key}")
async def get_template(event_key: str, _: dict = Depends(require_admin)):
    try:
        return get_one(event_key)
    except ValueError as e:
        raise HTTPException(404, str(e))


@router.put("/admin/email-templates/{event_key}")
async def save_template(
    event_key: str, payload: TemplateUpdateIn, request: Request, admin: dict = Depends(require_admin)
):
    try:
        upsert_override(event_key, payload.model_dump(exclude_none=True),
                        updated_by=admin.get("email") or "admin")
    except ValueError as e:
        raise HTTPException(404, str(e))
    await audit_log(admin, "email_template_save", target_type="email_template",
                    target_id=event_key,
                    after=payload.model_dump(exclude_none=True), request=request)
    return get_one(event_key)


@router.post("/admin/email-templates/{event_key}/reset")
async def reset_template(event_key: str, request: Request, admin: dict = Depends(require_admin)):
    reset_override(event_key)
    await audit_log(admin, "email_template_reset", target_type="email_template",
                    target_id=event_key, request=request)
    return get_one(event_key)


@router.post("/admin/email-templates/{event_key}/preview")
async def preview_template(
    event_key: str, payload: PreviewIn, _: dict = Depends(require_admin)
):
    tpl_over = {k: getattr(payload, k) for k in
                ("subject", "title", "preheader", "body_html", "cta_label", "cta_url")
                if getattr(payload, k) is not None}
    try:
        return preview(event_key, ctx_override=payload.ctx or None,
                       template_override=tpl_over or None)
    except ValueError as e:
        raise HTTPException(404, str(e))


@router.post("/admin/email-templates/{event_key}/test-send")
async def test_send_template(
    event_key: str, payload: TestSendIn, _: dict = Depends(require_admin)
):
    try:
        subject, html = render_event(event_key, payload.ctx or {})
    except ValueError as e:
        raise HTTPException(404, str(e))
    ok = send_email(payload.to_email, subject, html)
    if not ok:
        raise HTTPException(502, "send failed — check provider/identity config")
    return {"ok": True, "subject": subject, "to": payload.to_email}
