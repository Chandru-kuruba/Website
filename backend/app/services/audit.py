"""Admin audit trail — who-did-what for every sensitive admin write.

Usage from any router::

    from app.services.audit import audit_log
    await audit_log(admin, "mark_payout_paid", target_id=payout_id,
                    before={"status": "pending"}, after={"status": "paid"}, request=request)
"""
from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Dict, Optional

from fastapi import Request

from app.db import db, logger
from app.services.helpers import new_id


ACTIONS = {
    # money
    "mark_payout_paid":      "Marked referral payout paid",
    "seed_test_payout":      "Seeded test payout (dev)",
    "wipe_test_payouts":     "Wiped test payouts (dev)",

    # certificates / offers
    "certificate_create":    "Created certificate",
    "certificate_mark_paid": "Marked certificate paid",
    "certificate_revoke":    "Revoked certificate",
    "offer_letter_issued":   "Issued offer letter",
    "offer_letter_delete":   "Deleted offer letter",
    "offer_letter_can_refer":"Toggled can_refer on offer letter",

    # internships / leads
    "appointment_meta_update": "Updated appointment quote/payment meta",
    "intern_status_update":  "Updated internship application status",
    "asset_upload":          "Uploaded image asset",
    "asset_add":             "Added image/video asset (URL)",
    "asset_delete":          "Deleted asset",
    "qr_generate":           "Generated QR code",
    "staff_user_create":     "Created staff user",
    "staff_user_update":     "Updated staff user (perms / password / TOTP)",
    "staff_user_delete":     "Deleted staff user",
    "lead_status_update":    "Updated lead status",
    "lead_delete":           "Deleted lead",

    # email infra
    "identity_create":       "Created sender identity",
    "identity_update":       "Updated sender identity",
    "identity_delete":       "Deleted sender identity",
    "identity_make_default": "Promoted identity to default",
    "email_route_set":       "Set event → identity route",
    "email_template_save":   "Saved email template override",
    "email_template_reset":  "Reset email template to default",
    "email_provider_update": "Updated email provider (legacy switch)",
    "email_category_caps_update": "Updated category daily caps (client/intern)",

    # auth / session
    "admin_login":           "Admin login",
    "admin_login_failed":    "Admin login failed",
    "admin_logout":          "Admin logout",

    # backups
    "drive_connected":       "Connected Google Drive",
    "drive_disconnected":    "Disconnected Google Drive",
    "backup_run":            "Backup run",
    "backup_delete":         "Deleted backup file",
}


def _summarise(d: Any) -> Any:
    """Strip giant blobs (resume_b64, html_body, etc.) so the audit row stays small."""
    if not isinstance(d, dict):
        return d
    OMIT = {"resume_b64", "password", "smtp_password", "api_key",
            "access_token", "refresh_token", "html_body", "body_html"}
    out: Dict[str, Any] = {}
    for k, v in d.items():
        if k in OMIT:
            out[k] = "(omitted)" if v else None
        elif isinstance(v, str) and len(v) > 400:
            out[k] = v[:400] + f"…(+{len(v) - 400} more chars)"
        else:
            out[k] = v
    return out


async def audit_log(
    admin: Optional[Dict[str, Any]],
    action: str,
    *,
    target_type: Optional[str] = None,
    target_id: Optional[str] = None,
    before: Optional[Dict[str, Any]] = None,
    after: Optional[Dict[str, Any]] = None,
    extra: Optional[Dict[str, Any]] = None,
    request: Optional[Request] = None,
) -> str:
    doc: Dict[str, Any] = {
        "id": new_id(),
        "action": action,
        "action_label": ACTIONS.get(action, action),
        "target_type": target_type,
        "target_id": target_id,
        "actor_email": (admin or {}).get("email"),
        "actor_id":    (admin or {}).get("id"),
        "actor_role":  (admin or {}).get("role"),
        "before":  _summarise(before)  if before  else None,
        "after":   _summarise(after)   if after   else None,
        "extra":   _summarise(extra)   if extra   else None,
        "ip":         request.headers.get("x-forwarded-for", "").split(",")[0].strip() if request else None,
        "user_agent": request.headers.get("user-agent") if request else None,
        "path":       str(request.url.path) if request else None,
        "method":     request.method if request else None,
        "ts":         datetime.now(timezone.utc).isoformat(),
    }
    try:
        await db.audit_log.insert_one(doc)
    except Exception as e:  # never let audit failures break the actual action
        logger.error(f"[AUDIT] failed to write log: {e}")
    return doc["id"]
