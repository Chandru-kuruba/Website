"""Admin endpoints for sender identities + per-event routing."""
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, EmailStr, Field

from app.services.audit import audit_log
from app.services.email import render_email_template
from app.services.email_events import all_events
from app.services.email_identities import (
    ensure_default_identity,
    list_identities,
    list_routes,
    upsert_identity,
    delete_identity,
    set_default_identity,
    set_route,
    send_via_identity,
    get_identity_for_event,
)
from app.services.security import require_admin

router = APIRouter(prefix="/api")


class SmtpCreds(BaseModel):
    host: Optional[str] = None
    port: Optional[int] = 465
    user: Optional[str] = None
    password: Optional[str] = None  # blank/null = keep existing
    use_ssl: Optional[bool] = True


class ResendCreds(BaseModel):
    api_key: Optional[str] = None  # blank/null = keep existing


class ZeptoCreds(BaseModel):
    token: Optional[str] = None    # ZeptoMail Send Token (Zoho-enczapikey ...)
    region: Optional[str] = Field(default="in", pattern="^(in|com)$")


class IdentityIn(BaseModel):
    name: str = Field(..., min_length=2, max_length=80)
    provider: str = Field(..., pattern="^(smtp|resend|zepto)$")
    from_addr: str
    reply_to: Optional[str] = ""
    enabled: bool = True
    is_default: bool = False
    daily_quota: int = 500
    cooldown_seconds: float = 6
    burst_size: int = 45
    burst_break_seconds: int = 60
    smtp: Optional[SmtpCreds] = None
    resend: Optional[ResendCreds] = None
    zepto: Optional[ZeptoCreds] = None


class RouteIn(BaseModel):
    identity_id: str  # use "__default__" to clear the override


class TestSendIn(BaseModel):
    to_email: EmailStr


# ---- Identities CRUD ----

@router.get("/admin/email-identities")
async def list_ids(_: dict = Depends(require_admin)) -> List[Dict[str, Any]]:
    ensure_default_identity()  # idempotent seed
    return list_identities()


@router.post("/admin/email-identities")
async def create_id(payload: IdentityIn, request: Request, admin: dict = Depends(require_admin)):
    new_id = upsert_identity(payload.model_dump(), updated_by=admin.get("email") or "admin")
    await audit_log(admin, "identity_create", target_type="email_identity",
                    target_id=new_id,
                    after={"name": payload.name, "provider": payload.provider,
                           "from_addr": payload.from_addr},
                    request=request)
    return {"ok": True, "id": new_id}


@router.put("/admin/email-identities/{identity_id}")
async def update_id(
    identity_id: str, payload: IdentityIn, request: Request, admin: dict = Depends(require_admin)
):
    upsert_identity(payload.model_dump(), updated_by=admin.get("email") or "admin",
                    identity_id=identity_id)
    if payload.is_default:
        set_default_identity(identity_id)
    await audit_log(admin, "identity_update", target_type="email_identity",
                    target_id=identity_id,
                    after={"name": payload.name, "provider": payload.provider,
                           "from_addr": payload.from_addr, "is_default": payload.is_default},
                    request=request)
    return {"ok": True}


@router.delete("/admin/email-identities/{identity_id}")
async def del_id(identity_id: str, request: Request, admin: dict = Depends(require_admin)):
    try:
        ok = delete_identity(identity_id)
    except ValueError as e:
        raise HTTPException(400, str(e))
    if not ok:
        raise HTTPException(404, "Identity not found")
    await audit_log(admin, "identity_delete", target_type="email_identity",
                    target_id=identity_id, request=request)
    return {"ok": True}


@router.post("/admin/email-identities/{identity_id}/make-default")
async def make_default(identity_id: str, request: Request, admin: dict = Depends(require_admin)):
    ok = set_default_identity(identity_id)
    if not ok:
        raise HTTPException(404, "Identity not found")
    await audit_log(admin, "identity_make_default", target_type="email_identity",
                    target_id=identity_id, request=request)
    return {"ok": True}


@router.post("/admin/email-identities/{identity_id}/test")
async def test_identity(
    identity_id: str, payload: TestSendIn, _: dict = Depends(require_admin)
):
    from app.services.email_identities import _id_col  # type: ignore
    doc = _id_col.find_one({"id": identity_id}, {"_id": 0})
    if not doc:
        raise HTTPException(404, "Identity not found")
    subject = f"Identity test · {doc['name']}"
    html = render_email_template(
        title="It works.",
        preheader=f"Identity {doc['name']} ({doc['provider']}) is operational.",
        body_html=(
            f"<p>This is a test email from identity <b>{doc['name']}</b> "
            f"({doc['provider'].upper()}).</p>"
            f"<p>If you got this, this identity can send to <b>{payload.to_email}</b>.</p>"
        ),
    )
    ok = send_via_identity(doc, payload.to_email, subject, html)
    if not ok:
        raise HTTPException(502, f"Identity '{doc['name']}' failed to send. Check credentials.")
    return {"ok": True, "identity": doc["name"], "provider": doc["provider"]}


# ---- Event routing ----

@router.get("/admin/email-events")
async def list_event_routes(_: dict = Depends(require_admin)):
    events = all_events()
    routes = {r["event_key"]: r for r in list_routes()}
    out = []
    for e in events:
        r = routes.get(e["key"]) or {}
        ident = get_identity_for_event(e["key"])
        out.append({
            "key": e["key"],
            "label": e["label"],
            "category": e["category"],
            "description": e["description"],
            "identity_id": r.get("identity_id") or "__default__",
            "resolved_identity": {
                "id": ident.get("id"),
                "name": ident.get("name"),
                "provider": ident.get("provider"),
            } if ident else None,
            "is_override": bool(r),
        })
    return out


@router.put("/admin/email-events/{event_key}")
async def set_event_route(
    event_key: str, payload: RouteIn, request: Request, admin: dict = Depends(require_admin)
):
    # Validate event_key exists in the registry
    from app.services.email_events import event_by_key
    if not event_by_key(event_key):
        raise HTTPException(404, f"Unknown event_key: {event_key}")
    try:
        set_route(event_key, payload.identity_id, updated_by=admin.get("email") or "admin")
    except ValueError as e:
        raise HTTPException(400, str(e))
    await audit_log(admin, "email_route_set", target_type="email_route",
                    target_id=event_key, after={"identity_id": payload.identity_id},
                    request=request)
    return {"ok": True}
