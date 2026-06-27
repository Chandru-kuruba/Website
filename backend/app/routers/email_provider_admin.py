"""Admin endpoints for managing the email provider (SMTP vs Resend)."""
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, EmailStr, Field

from app.services.audit import audit_log
from app.services.email import render_email_template, send_email
from app.services.email_provider import (
    get_active_provider,
    get_config_for_admin,
    invalidate_cache,
    send_via_resend,
    send_via_zepto,
    upsert_config,
)
from app.services.security import require_admin

router = APIRouter(prefix="/api")


class EmailProviderConfigIn(BaseModel):
    provider: str = Field(..., pattern="^(smtp|resend|zepto)$")
    resend_api_key: Optional[str] = None
    resend_from: Optional[str] = None
    resend_reply_to: Optional[str] = None
    zepto_token: Optional[str] = None
    zepto_from: Optional[str] = None
    zepto_reply_to: Optional[str] = None
    zepto_region: Optional[str] = Field(None, pattern="^(in|com)$")


class TestSendIn(BaseModel):
    to_email: EmailStr
    provider_override: Optional[str] = Field(None, pattern="^(smtp|resend|zepto)$")


@router.get("/admin/email-provider")
async def admin_get_provider(_: dict = Depends(require_admin)):
    return get_config_for_admin()


@router.put("/admin/email-provider")
async def admin_update_provider(
    payload: EmailProviderConfigIn,
    request: Request,
    admin: dict = Depends(require_admin),
):
    upsert_config(
        provider=payload.provider,
        resend_api_key=payload.resend_api_key,
        resend_from=payload.resend_from,
        resend_reply_to=payload.resend_reply_to,
        updated_by=admin.get("email") or "admin",
        zepto_token=payload.zepto_token,
        zepto_from=payload.zepto_from,
        zepto_reply_to=payload.zepto_reply_to,
        zepto_region=payload.zepto_region,
    )
    await audit_log(admin, "email_provider_update", target_type="email_provider",
                    target_id=payload.provider,
                    after={"provider": payload.provider,
                           "resend_from": payload.resend_from,
                           "resend_reply_to": payload.resend_reply_to},
                    request=request)
    return {"ok": True, "config": get_config_for_admin()}


@router.post("/admin/email-provider/test")
async def admin_test_send(
    payload: TestSendIn, _: dict = Depends(require_admin)
):
    """Sends a small test email RIGHT NOW (synchronously, bypasses the queue).

    If ``provider_override`` is set, that provider is used for the test
    without changing the persisted active provider.
    """
    subject = "Test email · Chand Web Technology"
    html = render_email_template(
        title="It works.",
        preheader="Provider test — if you can read this, the pipe is open.",
        body_html=(
            "<p>This is a test message from the admin panel.</p>"
            f"<p><b>Active provider:</b> {(payload.provider_override or get_active_provider()).upper()}</p>"
            "<p>If you got this, your provider config is good.</p>"
        ),
    )

    override = (payload.provider_override or "").lower()
    if override == "resend":
        ok = send_via_resend(payload.to_email, subject, html, None, None)
        if not ok:
            raise HTTPException(502, "Resend send failed. Check API key + verified domain.")
        return {"ok": True, "via": "resend"}
    elif override == "zepto":
        ok = send_via_zepto(payload.to_email, subject, html, None, None)
        if not ok:
            raise HTTPException(502, "ZeptoMail send failed. Check token + verified sender.")
        return {"ok": True, "via": "zepto"}
    elif override == "smtp":
        # Temporarily mask the DB provider, send via SMTP path, then restore.
        from app.services import email_provider as _ep
        original = _ep.get_active_provider
        try:
            _ep.get_active_provider = lambda: "smtp"  # type: ignore[assignment]
            invalidate_cache()
            ok = send_email(payload.to_email, subject, html)
        finally:
            _ep.get_active_provider = original  # type: ignore[assignment]
            invalidate_cache()
        if not ok:
            raise HTTPException(502, "SMTP send failed. Check SMTP credentials in .env.")
        return {"ok": True, "via": "smtp"}
    else:
        ok = send_email(payload.to_email, subject, html)
        if not ok:
            raise HTTPException(502, "Send failed via the active provider.")
        return {"ok": True, "via": get_active_provider()}
