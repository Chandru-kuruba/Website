"""Self-serve quote builder with admin-configurable dynamic pricing.

Data model:
- `quote_config` (singleton _id="config") — admin-edited pricing matrix:
    {
      currency: "INR",
      tiers: [{id, name, multiplier, description}],
      project_types: [{id, name, description, base_price, popular?: bool}],
      addons: [{id, name, price, description}],
    }
- `quote_requests` — submissions: {id, customer_*, project_type_id, tier_id,
   addon_ids, estimated_total, message, status}
"""
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, EmailStr, Field

from app.config import FRONTEND_URL, OFFICIAL_EMAIL
from app.db import db, logger
from app.services.email import render_email_template, send_email_async
from app.services.helpers import client_ip, new_id, now_utc, rate_limit
from app.services.security import require_admin

router = APIRouter(prefix="/api")


# --------- Default seed (used the first time admin opens settings) ----------

DEFAULT_CONFIG = {
    "currency": "INR",
    "tiers": [
        {"id": "starter",    "name": "Starter",    "multiplier": 1.0, "description": "MVP, 4-6 weeks"},
        {"id": "growth",     "name": "Growth",     "multiplier": 2.0, "description": "Full-stack, 6-10 weeks"},
        {"id": "enterprise", "name": "Enterprise", "multiplier": 4.0, "description": "Scale + integrations, 10+ weeks"},
    ],
    "project_types": [
        {"id": "website",   "name": "Marketing Website",  "base_price": 25000,  "description": "5-10 page brochure site"},
        {"id": "ecommerce", "name": "E-commerce Store",   "base_price": 60000,  "description": "Catalog, cart, checkout"},
        {"id": "saas",      "name": "SaaS / Web App",     "base_price": 120000, "description": "Auth, dashboards, billing"},
        {"id": "crm",       "name": "Custom CRM",         "base_price": 80000,  "description": "Internal tools, workflows"},
        {"id": "mobile",    "name": "Mobile App",         "base_price": 150000, "description": "iOS + Android"},
        {"id": "ai",        "name": "AI Tool / Chatbot",  "base_price": 70000,  "description": "LLM-powered automation"},
    ],
    "addons": [
        {"id": "payment_integration", "name": "Payment Integration (Razorpay/Stripe)", "price": 15000, "description": ""},
        {"id": "multilang",           "name": "Multi-language support",                "price": 20000, "description": ""},
        {"id": "blog_cms",            "name": "Blog / CMS",                            "price": 12000, "description": ""},
        {"id": "advanced_seo",        "name": "Advanced SEO + Schema",                 "price": 10000, "description": ""},
        {"id": "analytics",           "name": "Analytics dashboard",                   "price": 18000, "description": ""},
        {"id": "ai_assistant",        "name": "AI assistant / chatbot",                "price": 25000, "description": ""},
        {"id": "hosting_1y",          "name": "Hosting + maintenance (1 year)",        "price": 18000, "description": ""},
        {"id": "rush_delivery",       "name": "Rush delivery (1.5x speed)",            "price": 30000, "description": ""},
    ],
}


# ---------------------------- Schemas ----------------------------

class Tier(BaseModel):
    id: str = Field(min_length=1, max_length=40)
    name: str = Field(min_length=1, max_length=80)
    multiplier: float = Field(gt=0, le=20)
    description: Optional[str] = Field(default=None, max_length=200)


class ProjectType(BaseModel):
    id: str = Field(min_length=1, max_length=40)
    name: str = Field(min_length=1, max_length=80)
    base_price: int = Field(ge=0, le=100_000_000)
    description: Optional[str] = Field(default=None, max_length=200)


class Addon(BaseModel):
    id: str = Field(min_length=1, max_length=40)
    name: str = Field(min_length=1, max_length=120)
    price: int = Field(ge=0, le=100_000_000)
    description: Optional[str] = Field(default=None, max_length=200)


class QuoteConfigIn(BaseModel):
    currency: str = Field(default="INR", max_length=8)
    tiers: List[Tier] = Field(default_factory=list)
    project_types: List[ProjectType] = Field(default_factory=list)
    addons: List[Addon] = Field(default_factory=list)


class QuoteSubmitIn(BaseModel):
    customer_name: str = Field(min_length=2, max_length=120)
    customer_email: EmailStr
    customer_phone: Optional[str] = Field(default=None, max_length=40)
    company: Optional[str] = Field(default=None, max_length=120)
    project_type_id: str = Field(min_length=1, max_length=40)
    tier_id: str = Field(min_length=1, max_length=40)
    addon_ids: List[str] = Field(default_factory=list, max_length=30)
    message: Optional[str] = Field(default=None, max_length=2000)
    website_url: Optional[str] = Field(default=None, max_length=300)  # honeypot


# ---------------------------- Helpers ----------------------------

async def _get_config() -> dict:
    doc = await db.quote_config.find_one({"_id": "config"}, {"_id": 0})
    if not doc:
        await db.quote_config.update_one(
            {"_id": "config"},
            {"$set": DEFAULT_CONFIG, "$setOnInsert": {"created_at": now_utc().isoformat()}},
            upsert=True,
        )
        return dict(DEFAULT_CONFIG)
    # Always ensure the 4 keys exist with sensible defaults
    return {**DEFAULT_CONFIG, **doc}


def _estimate(cfg: dict, project_type_id: str, tier_id: str, addon_ids: List[str]) -> dict:
    p = next((x for x in cfg["project_types"] if x["id"] == project_type_id), None)
    t = next((x for x in cfg["tiers"] if x["id"] == tier_id), None)
    if not p or not t:
        raise HTTPException(400, "Invalid project type or tier")
    base = int(p["base_price"])
    tier_subtotal = int(round(base * float(t["multiplier"])))
    addons = [a for a in cfg["addons"] if a["id"] in set(addon_ids)]
    addons_subtotal = sum(int(a["price"]) for a in addons)
    total = tier_subtotal + addons_subtotal
    return {
        "currency": cfg.get("currency", "INR"),
        "project": p, "tier": t, "addons": addons,
        "base_price": base,
        "tier_subtotal": tier_subtotal,
        "addons_subtotal": addons_subtotal,
        "total": total,
    }


# ---------------------------- Public ----------------------------

@router.get("/quote/config")
async def public_quote_config():
    return await _get_config()


@router.post("/quote/submit")
async def public_quote_submit(payload: QuoteSubmitIn, request: Request):
    if payload.website_url:
        return {"ok": True, "quote_id": "BLOCKED", "estimate": {}}
    ip = client_ip(request)
    if not rate_limit(f"quote:{ip}", 5, 60):
        raise HTTPException(429, "Too many attempts. Please wait a minute.")

    cfg = await _get_config()
    est = _estimate(cfg, payload.project_type_id, payload.tier_id, payload.addon_ids)

    doc = {
        "id": new_id(),
        "customer_name": payload.customer_name.strip(),
        "customer_email": payload.customer_email.lower().strip(),
        "customer_phone": (payload.customer_phone or "").strip(),
        "company": (payload.company or "").strip(),
        "project_type_id": payload.project_type_id,
        "project_type_name": est["project"]["name"],
        "tier_id": payload.tier_id,
        "tier_name": est["tier"]["name"],
        "addon_ids": payload.addon_ids,
        "addon_names": [a["name"] for a in est["addons"]],
        "currency": est["currency"],
        "base_price": est["base_price"],
        "tier_subtotal": est["tier_subtotal"],
        "addons_subtotal": est["addons_subtotal"],
        "estimated_total": est["total"],
        "message": (payload.message or "").strip(),
        "status": "new",
        "created_at": now_utc().isoformat(),
    }
    await db.quote_requests.insert_one(doc)

    # Auto-reply to customer
    fmt_amt = f"₹{est['total']:,}"
    addons_lines = "".join(f"<li>{a['name']} — ₹{a['price']:,}</li>" for a in est["addons"]) or "<li><i>No add-ons selected</i></li>"
    customer_html = (
        f"<p>Hi {payload.customer_name},</p>"
        f"<p>Thanks for using our self-serve quote builder. Here's your rough estimate:</p>"
        f"<div style='background:#f9fafb;border-left:3px solid #002FA7;padding:14px 18px;margin:14px 0;'>"
        f"<div style='font-size:11px;text-transform:uppercase;letter-spacing:0.15em;color:#6b7280;'>Estimated total</div>"
        f"<div style='font-size:32px;font-weight:800;color:#0A0A0A;margin-top:4px;'>{fmt_amt}</div>"
        f"<div style='font-size:13px;color:#4B5563;margin-top:6px;'>{est['project']['name']} · {est['tier']['name']} tier</div>"
        f"</div>"
        f"<p><b>Breakdown</b></p>"
        f"<ul style='padding-left:18px;color:#4B5563;font-size:14px;'>"
        f"<li>{est['project']['name']} ({est['tier']['name']}) — ₹{est['tier_subtotal']:,}</li>"
        f"{addons_lines}"
        f"</ul>"
        f"<p style='margin-top:14px;'>This is a rough range to set expectations. Chandru will reach out shortly with a tailored proposal — we usually shave 10-20% off when we can find smart shortcuts.</p>"
    )
    send_email_async(
        doc["customer_email"],
        f"Your estimate from Chand Web Technology · {fmt_amt}",
        render_email_template(
            title="Your project estimate",
            preheader=f"Rough total: {fmt_amt}",
            body_html=customer_html,
            cta_label="Book a free consultation",
            cta_url=f"{(FRONTEND_URL or '').rstrip('/')}/appointment",
        ),
    )
    # Admin notification
    send_email_async(
        OFFICIAL_EMAIL,
        f"New quote · {fmt_amt} · {payload.customer_name}",
        render_email_template(
            title="New quote request",
            preheader=f"{est['project']['name']} ({est['tier']['name']}) → {fmt_amt}",
            body_html=(
                f"<p><b>{payload.customer_name}</b> ({payload.customer_email}) submitted a quote request.</p>"
                f"<p><b>Total: {fmt_amt}</b><br/>Project: {est['project']['name']} ({est['tier']['name']})<br/>"
                f"Phone: {doc['customer_phone'] or '-'}<br/>Company: {doc['company'] or '-'}</p>"
                f"<p><b>Add-ons:</b></p><ul>{addons_lines}</ul>"
                + (f"<p><b>Message:</b> {doc['message']}</p>" if doc['message'] else "")
            ),
            cta_label="Open admin",
            cta_url=f"{(FRONTEND_URL or '').rstrip('/')}/admin/quotes",
        ),
    )
    logger.info(f"[QUOTE] new request {doc['id']} · {fmt_amt}")
    return {"ok": True, "quote_id": doc["id"], "estimate": est}


# ---------------------------- Admin ----------------------------

@router.get("/admin/quote/config")
async def admin_quote_config(_: dict = Depends(require_admin)):
    return await _get_config()


@router.put("/admin/quote/config")
async def admin_update_quote_config(payload: QuoteConfigIn, _: dict = Depends(require_admin)):
    if not payload.tiers or not payload.project_types:
        raise HTTPException(400, "At least one tier and one project type are required.")
    data = payload.model_dump()
    data["updated_at"] = now_utc().isoformat()
    await db.quote_config.update_one({"_id": "config"}, {"$set": data}, upsert=True)
    return {"ok": True, **data}


@router.get("/admin/quotes")
async def admin_list_quotes(status: Optional[str] = None, _: dict = Depends(require_admin)):
    q: dict = {}
    if status:
        q["status"] = status
    rows = (
        await db.quote_requests.find(q, {"_id": 0})
        .sort("created_at", -1)
        .to_list(5000)
    )
    return rows


@router.put("/admin/quotes/{quote_id}")
async def admin_update_quote(
    quote_id: str,
    status: Optional[str] = None,
    admin_notes: Optional[str] = None,
    _: dict = Depends(require_admin),
):
    update: dict = {"updated_at": now_utc().isoformat()}
    if status:
        update["status"] = status
    if admin_notes is not None:
        update["admin_notes"] = admin_notes
    res = await db.quote_requests.update_one({"id": quote_id}, {"$set": update})
    if res.matched_count == 0:
        raise HTTPException(404, "Quote not found")
    return {"ok": True}


@router.delete("/admin/quotes/{quote_id}")
async def admin_delete_quote(quote_id: str, _: dict = Depends(require_admin)):
    await db.quote_requests.delete_one({"id": quote_id})
    return {"ok": True}
