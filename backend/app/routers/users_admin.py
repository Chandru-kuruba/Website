"""Admin Users CRUD + per-module permissions.

Only super_admin can manage staff users. Staff users log in at the same
`/manage-cwt-portal-2026/login` URL, and the sidebar is filtered by their
permissions on the frontend. Backend endpoints are gated with
`require_permission("module_key")`.

New staff users have `must_setup_totp=True` — on first login they're forced
through the TOTP setup flow before accessing any protected route.
"""
import secrets
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, EmailStr, Field

from app.config import FRONTEND_URL
from app.db import db
from app.services.audit import audit_log
from app.services.email import render_email_template, send_email_async
from app.services.helpers import new_id, now_utc
from app.services.security import hash_password, require_super_admin

router = APIRouter(prefix="/api")

# Canonical permission keys — these MUST match sidebar route slugs.
PERMISSION_CATALOG = [
    {"key": "leads",                "label": "Leads"},
    {"key": "appointments",         "label": "Appointments"},
    {"key": "internships",          "label": "Internships"},
    {"key": "internship-settings",  "label": "Internship Settings"},
    {"key": "tasks",                "label": "Intern Tasks"},
    {"key": "intern-works",         "label": "Intern Submissions"},
    {"key": "newsletter",           "label": "Newsletter"},
    {"key": "payments-webhook",     "label": "Payments / Webhook"},
    {"key": "quotes",               "label": "Quotes"},
    {"key": "whatsapp-groups",      "label": "WhatsApp Groups"},
    {"key": "certificates",         "label": "Certificates"},
    {"key": "certificate-template", "label": "Certificate Template"},
    {"key": "offer-letters",        "label": "Offer Letters"},
    {"key": "referrals",            "label": "Referrals"},
    {"key": "projects",             "label": "Projects"},
    {"key": "blog",                 "label": "Blog"},
    {"key": "testimonials",         "label": "Testimonials"},
    {"key": "team",                 "label": "Team"},
    {"key": "analytics",            "label": "Analytics"},
    {"key": "visitors",             "label": "Visitors"},
    {"key": "integrations",         "label": "Integrations"},
    {"key": "email-provider",       "label": "Email Provider"},
    {"key": "email-identities",     "label": "Email Identities"},
    {"key": "email-routing",        "label": "Email Routing"},
    {"key": "email-templates",      "label": "Email Templates"},
    {"key": "email-limits",         "label": "Email Limits"},
    {"key": "email-queue",          "label": "Email Queue"},
    {"key": "audit-log",            "label": "Audit Log"},
    {"key": "backup",               "label": "Backup"},
    {"key": "feedback",             "label": "Feedback"},
    {"key": "utilities",            "label": "Utilities"},
    {"key": "legal",                "label": "Legal Pages"},
]
VALID_PERMS = {p["key"] for p in PERMISSION_CATALOG}


class StaffUserIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    email: EmailStr
    permissions: List[str] = Field(default_factory=list)
    send_invite: bool = True


class StaffUserUpdate(BaseModel):
    name: Optional[str] = Field(default=None, max_length=120)
    permissions: Optional[List[str]] = None
    enabled: Optional[bool] = None
    reset_password: bool = False
    reset_totp: bool = False


def _sanitize(u: dict) -> dict:
    """Remove sensitive fields from a user doc."""
    u = dict(u)
    u.pop("_id", None)
    u.pop("password_hash", None)
    u.pop("totp_secret", None)
    return u


def _filter_perms(perms: List[str]) -> List[str]:
    return sorted({p for p in (perms or []) if p in VALID_PERMS})


@router.get("/admin/permissions/_catalog")
async def get_permission_catalog(_: dict = Depends(require_super_admin)):
    """List all assignable permission keys."""
    return PERMISSION_CATALOG


@router.get("/admin/users")
async def list_users(_: dict = Depends(require_super_admin)):
    rows = await db.users.find({}, {"password_hash": 0, "totp_secret": 0, "_id": 0}) \
                          .sort("created_at", -1).to_list(200)
    return rows


@router.post("/admin/users")
async def create_staff_user(
    payload: StaffUserIn, request: Request, admin: dict = Depends(require_super_admin)
):
    email = payload.email.lower().strip()
    if await db.users.find_one({"email": email}):
        raise HTTPException(400, "A user with this email already exists.")
    temp_password = secrets.token_urlsafe(12)
    doc = {
        "id": new_id(),
        "email": email,
        "name": payload.name.strip(),
        "role": "staff",
        "password_hash": hash_password(temp_password),
        "permissions": _filter_perms(payload.permissions),
        "must_setup_totp": True,
        "must_reset_password": True,
        "enabled": True,
        "created_at": now_utc().isoformat(),
        "created_by": admin.get("email"),
    }
    await db.users.insert_one(doc)
    await audit_log(
        admin, "staff_user_create", target_type="user", target_id=email,
        after={"name": doc["name"], "permissions": doc["permissions"]},
        request=request,
    )
    if payload.send_invite:
        login_url = f"{(FRONTEND_URL or '').rstrip('/')}/manage-cwt-portal-2026/login"
        body_html = (
            f"<p>Hi {doc['name']},</p>"
            f"<p>You've been invited as a staff user on the Chand Web Technology admin panel.</p>"
            f"<p><b>Email:</b> {email}<br/>"
            f"<b>Temporary password:</b> <code style='background:#f4f4f5;padding:2px 6px;border-radius:2px;'>{temp_password}</code></p>"
            f"<p><b>Permissions assigned:</b> {', '.join(doc['permissions']) or '(none yet — admin will set later)'}</p>"
            f"<p>On first login you'll be required to set up Google Authenticator (TOTP) "
            f"and change this temporary password.</p>"
        )
        send_email_async(
            email,
            "You're invited to the Chand Web Tech admin panel",
            render_email_template(
                title="You're invited",
                preheader=f"Login URL: {login_url}",
                body_html=body_html,
                cta_label="Sign in now",
                cta_url=login_url,
            ),
            event_key="staff_invite",
        )
    return {"ok": True, "user": _sanitize(doc), "temp_password": temp_password}


@router.patch("/admin/users/{user_id}")
async def update_staff_user(
    user_id: str, payload: StaffUserUpdate, request: Request,
    admin: dict = Depends(require_super_admin),
):
    user = await db.users.find_one({"id": user_id}, {"password_hash": 0, "totp_secret": 0})
    if not user:
        raise HTTPException(404, "User not found")
    if user.get("role") == "super_admin":
        raise HTTPException(400, "Super admin cannot be modified here.")

    update: dict = {}
    new_temp_pw: Optional[str] = None
    if payload.name is not None:
        update["name"] = payload.name.strip()
    if payload.permissions is not None:
        update["permissions"] = _filter_perms(payload.permissions)
    if payload.enabled is not None:
        update["enabled"] = bool(payload.enabled)
    if payload.reset_password:
        new_temp_pw = secrets.token_urlsafe(12)
        update["password_hash"] = hash_password(new_temp_pw)
        update["must_reset_password"] = True
    if payload.reset_totp:
        update["totp_enabled"] = False
        update["must_setup_totp"] = True
        # NOTE: do NOT add totp_secret to $set when we plan to $unset it —
        # MongoDB rejects the same path appearing in both operators.

    if not update:
        raise HTTPException(400, "Nothing to update.")
    update["updated_at"] = now_utc().isoformat()
    mongo_update: dict = {"$set": update}
    if payload.reset_totp:
        mongo_update["$unset"] = {"totp_secret": ""}
    await db.users.update_one({"id": user_id}, mongo_update)

    await audit_log(
        admin, "staff_user_update", target_type="user", target_id=user.get("email"),
        before={"permissions": user.get("permissions"), "enabled": user.get("enabled")},
        after=update, request=request,
    )

    out = {"ok": True}
    if new_temp_pw:
        out["temp_password"] = new_temp_pw
    return out


@router.delete("/admin/users/{user_id}")
async def delete_staff_user(
    user_id: str, request: Request, admin: dict = Depends(require_super_admin)
):
    user = await db.users.find_one({"id": user_id}, {"_id": 0, "password_hash": 0, "totp_secret": 0})
    if not user:
        raise HTTPException(404, "User not found")
    if user.get("role") == "super_admin":
        raise HTTPException(400, "Super admin cannot be deleted.")
    await db.users.delete_one({"id": user_id})
    await audit_log(
        admin, "staff_user_delete", target_type="user",
        target_id=user.get("email"), before=user, request=request,
    )
    return {"ok": True}
