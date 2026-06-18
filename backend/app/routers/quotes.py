"""Self-serve quote builder with admin-configurable multi-currency pricing.

Data model:
- `quote_config` (singleton _id="config") — admin-edited:
    {
      default_currency: "INR",
      currencies: [{code, symbol, country_codes:[…], rounding}],
      tiers: [{id, name, multiplier, description}],
      project_types: [{id, name, description, prices: {USD: 500, INR: 25000, …}}],
      addons: [{id, name, description, prices: {USD: 200, INR: 12000, …}}],
    }
- `quote_requests` — submissions, now includes currency + country.
"""
from typing import Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, EmailStr, Field

from app.config import FRONTEND_URL, OFFICIAL_EMAIL
from app.db import db, logger
from app.routers.analytics import _parse_geo
from app.services.email import render_email_template, send_email_async
from app.services.helpers import client_ip, new_id, now_utc, rate_limit
from app.services.security import require_admin

router = APIRouter(prefix="/api")


# ---------- Default seed (used the first time admin opens settings) ----------

DEFAULT_CURRENCIES = [
    {"code": "INR", "symbol": "₹",  "country_codes": ["IN"]},
    {"code": "USD", "symbol": "$",  "country_codes": ["US", "CA", "SG", "PH", "MY", "VN", "TH", "ID", "KE", "NG"]},
    {"code": "EUR", "symbol": "€",  "country_codes": ["DE", "FR", "IT", "ES", "NL", "BE", "AT", "PT", "FI", "IE"]},
    {"code": "GBP", "symbol": "£",  "country_codes": ["GB"]},
    {"code": "AED", "symbol": "AED ", "country_codes": ["AE", "SA", "QA", "BH", "KW", "OM"]},
    {"code": "AUD", "symbol": "A$", "country_codes": ["AU", "NZ"]},
]

# Reasonable starting prices in each currency (admin can edit anytime).
_DEF_PROJECT_PRICES = {
    "website":   {"INR": 25000,  "USD": 499,  "EUR": 459,  "GBP": 399,  "AED": 1799, "AUD": 749},
    "ecommerce": {"INR": 60000,  "USD": 1199, "EUR": 1099, "GBP": 949,  "AED": 4399, "AUD": 1799},
    "saas":      {"INR": 120000, "USD": 2399, "EUR": 2199, "GBP": 1899, "AED": 8799, "AUD": 3599},
    "crm":       {"INR": 80000,  "USD": 1599, "EUR": 1499, "GBP": 1299, "AED": 5899, "AUD": 2399},
    "mobile":    {"INR": 150000, "USD": 2999, "EUR": 2799, "GBP": 2399, "AED": 10999,"AUD": 4499},
    "ai":        {"INR": 70000,  "USD": 1399, "EUR": 1299, "GBP": 1099, "AED": 5099, "AUD": 2099},
}
_DEF_ADDON_PRICES = {
    "payment_integration": {"INR": 15000, "USD": 299, "EUR": 279, "GBP": 239, "AED": 1099, "AUD": 449},
    "multilang":           {"INR": 20000, "USD": 399, "EUR": 369, "GBP": 319, "AED": 1469, "AUD": 599},
    "blog_cms":            {"INR": 12000, "USD": 239, "EUR": 219, "GBP": 189, "AED":  879, "AUD": 359},
    "advanced_seo":        {"INR": 10000, "USD": 199, "EUR": 179, "GBP": 159, "AED":  729, "AUD": 299},
    "analytics":           {"INR": 18000, "USD": 359, "EUR": 329, "GBP": 279, "AED": 1319, "AUD": 539},
    "ai_assistant":        {"INR": 25000, "USD": 499, "EUR": 459, "GBP": 399, "AED": 1829, "AUD": 749},
    "hosting_1y":          {"INR": 18000, "USD": 359, "EUR": 329, "GBP": 279, "AED": 1319, "AUD": 539},
    "rush_delivery":       {"INR": 30000, "USD": 599, "EUR": 549, "GBP": 469, "AED": 2199, "AUD": 899},
}

DEFAULT_CONFIG = {
    "default_currency": "INR",
    "currencies": DEFAULT_CURRENCIES,
    "tiers": [
        {"id": "starter",    "name": "Starter",    "multiplier": 1.0, "description": "MVP, 4-6 weeks"},
        {"id": "growth",     "name": "Growth",     "multiplier": 2.0, "description": "Full-stack, 6-10 weeks"},
        {"id": "enterprise", "name": "Enterprise", "multiplier": 4.0, "description": "Scale + integrations, 10+ weeks"},
    ],
    "project_types": [
        {"id": "website",   "name": "Marketing Website",  "description": "5-10 page brochure site",     "prices": _DEF_PROJECT_PRICES["website"]},
        {"id": "ecommerce", "name": "E-commerce Store",   "description": "Catalog, cart, checkout",     "prices": _DEF_PROJECT_PRICES["ecommerce"]},
        {"id": "saas",      "name": "SaaS / Web App",     "description": "Auth, dashboards, billing",   "prices": _DEF_PROJECT_PRICES["saas"]},
        {"id": "crm",       "name": "Custom CRM",         "description": "Internal tools, workflows",   "prices": _DEF_PROJECT_PRICES["crm"]},
        {"id": "mobile",    "name": "Mobile App",         "description": "iOS + Android",                "prices": _DEF_PROJECT_PRICES["mobile"]},
        {"id": "ai",        "name": "AI Tool / Chatbot",  "description": "LLM-powered automation",      "prices": _DEF_PROJECT_PRICES["ai"]},
    ],
    "addons": [
        {"id": "payment_integration", "name": "Payment Integration (Razorpay/Stripe)", "description": "", "prices": _DEF_ADDON_PRICES["payment_integration"]},
        {"id": "multilang",           "name": "Multi-language support",                "description": "", "prices": _DEF_ADDON_PRICES["multilang"]},
        {"id": "blog_cms",            "name": "Blog / CMS",                            "description": "", "prices": _DEF_ADDON_PRICES["blog_cms"]},
        {"id": "advanced_seo",        "name": "Advanced SEO + Schema",                 "description": "", "prices": _DEF_ADDON_PRICES["advanced_seo"]},
        {"id": "analytics",           "name": "Analytics dashboard",                   "description": "", "prices": _DEF_ADDON_PRICES["analytics"]},
        {"id": "ai_assistant",        "name": "AI assistant / chatbot",                "description": "", "prices": _DEF_ADDON_PRICES["ai_assistant"]},
        {"id": "hosting_1y",          "name": "Hosting + maintenance (1 year)",        "description": "", "prices": _DEF_ADDON_PRICES["hosting_1y"]},
        {"id": "rush_delivery",       "name": "Rush delivery (1.5x speed)",            "description": "", "prices": _DEF_ADDON_PRICES["rush_delivery"]},
    ],
}


# ---------------------------- Schemas ----------------------------

class Tier(BaseModel):
    id: str = Field(min_length=1, max_length=40)
    name: str = Field(min_length=1, max_length=80)
    multiplier: float = Field(gt=0, le=20)
    description: Optional[str] = Field(default=None, max_length=200)


class CurrencyDef(BaseModel):
    code: str = Field(min_length=3, max_length=3)
    symbol: str = Field(min_length=1, max_length=6)
    country_codes: List[str] = Field(default_factory=list, max_length=80)


class ProjectType(BaseModel):
    id: str = Field(min_length=1, max_length=40)
    name: str = Field(min_length=1, max_length=80)
    description: Optional[str] = Field(default=None, max_length=200)
    prices: Dict[str, int] = Field(default_factory=dict)


class Addon(BaseModel):
    id: str = Field(min_length=1, max_length=40)
    name: str = Field(min_length=1, max_length=120)
    description: Optional[str] = Field(default=None, max_length=200)
    prices: Dict[str, int] = Field(default_factory=dict)


class QuoteConfigIn(BaseModel):
    default_currency: str = Field(default="INR", min_length=3, max_length=3)
    currencies: List[CurrencyDef] = Field(default_factory=list)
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
    currency: Optional[str] = Field(default=None, min_length=3, max_length=3)
    message: Optional[str] = Field(default=None, max_length=2000)
    website_url: Optional[str] = Field(default=None, max_length=300)  # honeypot


# ---------------------------- Helpers ----------------------------

def _migrate_legacy(doc: dict) -> dict:
    """Lift legacy `base_price`/`price` to `prices[INR]` so old configs still work."""
    pts = doc.get("project_types") or []
    for p in pts:
        if "prices" not in p or not isinstance(p.get("prices"), dict):
            p["prices"] = {"INR": int(p.get("base_price") or 0)}
        p.pop("base_price", None)
    ads = doc.get("addons") or []
    for a in ads:
        if "prices" not in a or not isinstance(a.get("prices"), dict):
            a["prices"] = {"INR": int(a.get("price") or 0)}
        a.pop("price", None)
    if "currencies" not in doc:
        doc["currencies"] = DEFAULT_CURRENCIES
    if "default_currency" not in doc:
        doc["default_currency"] = doc.get("currency") or "INR"
    doc.pop("currency", None)
    return doc


async def _get_config() -> dict:
    doc = await db.quote_config.find_one({"_id": "config"}, {"_id": 0})
    if not doc:
        await db.quote_config.update_one(
            {"_id": "config"},
            {"$set": DEFAULT_CONFIG, "$setOnInsert": {"created_at": now_utc().isoformat()}},
            upsert=True,
        )
        return dict(DEFAULT_CONFIG)
    return _migrate_legacy({**DEFAULT_CONFIG, **doc})


def _pick_currency(cfg: dict, requested: Optional[str], country_code: Optional[str]) -> str:
    codes = {c["code"] for c in cfg.get("currencies", [])}
    if requested and requested.upper() in codes:
        return requested.upper()
    if country_code:
        for c in cfg.get("currencies", []):
            if country_code.upper() in (c.get("country_codes") or []):
                return c["code"]
    return cfg.get("default_currency") or "INR"


def _currency_meta(cfg: dict, code: str) -> dict:
    for c in cfg.get("currencies", []):
        if c["code"] == code:
            return c
    return {"code": code, "symbol": code + " "}


def _price_for(item: dict, currency: str, fallback_currency: str) -> int:
    prices = item.get("prices") or {}
    if currency in prices and int(prices[currency]) >= 0:
        return int(prices[currency])
    if fallback_currency in prices:
        return int(prices[fallback_currency])
    # last resort: first available
    if prices:
        return int(next(iter(prices.values())))
    return 0


def _estimate(cfg: dict, project_type_id: str, tier_id: str, addon_ids: List[str], currency: str) -> dict:
    p = next((x for x in cfg["project_types"] if x["id"] == project_type_id), None)
    t = next((x for x in cfg["tiers"] if x["id"] == tier_id), None)
    if not p or not t:
        raise HTTPException(400, "Invalid project type or tier")
    fallback = cfg.get("default_currency") or "INR"
    base = _price_for(p, currency, fallback)
    tier_subtotal = int(round(base * float(t["multiplier"])))
    addons = [a for a in cfg["addons"] if a["id"] in set(addon_ids)]
    addon_prices = [(a, _price_for(a, currency, fallback)) for a in addons]
    addons_subtotal = sum(price for _, price in addon_prices)
    total = tier_subtotal + addons_subtotal
    meta = _currency_meta(cfg, currency)
    return {
        "currency": currency,
        "currency_symbol": meta.get("symbol", "₹"),
        "project": p, "tier": t,
        "addons": [{**a, "price": price} for a, price in addon_prices],
        "base_price": base,
        "tier_subtotal": tier_subtotal,
        "addons_subtotal": addons_subtotal,
        "total": total,
    }


def _fmt_amount(amount: int, currency: str, symbol: str) -> str:
    if currency == "INR":
        # Indian comma format (1,23,456)
        s = f"{amount:,}"
        try:
            ipart = str(amount)
            if len(ipart) > 3:
                last3 = ipart[-3:]
                rest = ipart[:-3]
                groups = []
                while len(rest) > 2:
                    groups.append(rest[-2:])
                    rest = rest[:-2]
                if rest:
                    groups.append(rest)
                s = ",".join(reversed(groups)) + "," + last3
        except Exception:
            pass
        return f"{symbol}{s}"
    return f"{symbol}{amount:,}"


# ---------------------------- Public ----------------------------

@router.get("/quote/config")
async def public_quote_config(request: Request, currency: Optional[str] = None):
    cfg = await _get_config()
    geo = _parse_geo(client_ip(request))
    suggested = _pick_currency(cfg, currency, geo.get("country"))
    return {**cfg, "suggested_currency": suggested, "country": geo.get("country")}


@router.post("/quote/submit")
async def public_quote_submit(payload: QuoteSubmitIn, request: Request):
    if payload.website_url:
        return {"ok": True, "quote_id": "BLOCKED", "estimate": {}}
    ip = client_ip(request)
    if not rate_limit(f"quote:{ip}", 5, 60):
        raise HTTPException(429, "Too many attempts. Please wait a minute.")

    cfg = await _get_config()
    geo = _parse_geo(ip)
    currency = _pick_currency(cfg, payload.currency, geo.get("country"))
    est = _estimate(cfg, payload.project_type_id, payload.tier_id, payload.addon_ids, currency)
    fmt_amt = _fmt_amount(est["total"], currency, est["currency_symbol"])

    doc = {
        "id": new_id(),
        "customer_name": payload.customer_name.strip(),
        "customer_email": payload.customer_email.lower().strip(),
        "customer_phone": (payload.customer_phone or "").strip(),
        "company": (payload.company or "").strip(),
        "country_code": geo.get("country"),
        "project_type_id": payload.project_type_id,
        "project_type_name": est["project"]["name"],
        "tier_id": payload.tier_id,
        "tier_name": est["tier"]["name"],
        "addon_ids": payload.addon_ids,
        "addon_names": [a["name"] for a in est["addons"]],
        "currency": currency,
        "currency_symbol": est["currency_symbol"],
        "base_price": est["base_price"],
        "tier_subtotal": est["tier_subtotal"],
        "addons_subtotal": est["addons_subtotal"],
        "estimated_total": est["total"],
        "estimated_total_display": fmt_amt,
        "message": (payload.message or "").strip(),
        "status": "new",
        "created_at": now_utc().isoformat(),
    }
    await db.quote_requests.insert_one(doc)

    addons_lines = "".join(
        f"<li>{a['name']} — {_fmt_amount(a['price'], currency, est['currency_symbol'])}</li>"
        for a in est["addons"]
    ) or "<li><i>No add-ons selected</i></li>"
    customer_html = (
        f"<p>Hi {payload.customer_name},</p>"
        f"<p>Thanks for using our self-serve quote builder. Here's your rough estimate:</p>"
        f"<div style='background:#f9fafb;border-left:3px solid #002FA7;padding:14px 18px;margin:14px 0;'>"
        f"<div style='font-size:11px;text-transform:uppercase;letter-spacing:0.15em;color:#6b7280;'>Estimated total</div>"
        f"<div style='font-size:32px;font-weight:800;color:#0A0A0A;margin-top:4px;'>{fmt_amt}</div>"
        f"<div style='font-size:13px;color:#4B5563;margin-top:6px;'>{est['project']['name']} · {est['tier']['name']} tier · {currency}</div>"
        f"</div>"
        f"<p><b>Breakdown</b></p>"
        f"<ul style='padding-left:18px;color:#4B5563;font-size:14px;'>"
        f"<li>{est['project']['name']} ({est['tier']['name']}) — {_fmt_amount(est['tier_subtotal'], currency, est['currency_symbol'])}</li>"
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
        event_key="quote_ack",
    )
    send_email_async(
        OFFICIAL_EMAIL,
        f"New quote · {fmt_amt} · {payload.customer_name}",
        render_email_template(
            title="New quote request",
            preheader=f"{est['project']['name']} ({est['tier']['name']}) → {fmt_amt}",
            body_html=(
                f"<p><b>{payload.customer_name}</b> ({payload.customer_email}) submitted a quote request.</p>"
                f"<p><b>Total: {fmt_amt}</b> ({currency} · country {geo.get('country') or '?'})<br/>"
                f"Project: {est['project']['name']} ({est['tier']['name']})<br/>"
                f"Phone: {doc['customer_phone'] or '-'}<br/>Company: {doc['company'] or '-'}</p>"
                f"<p><b>Add-ons:</b></p><ul>{addons_lines}</ul>"
                + (f"<p><b>Message:</b> {doc['message']}</p>" if doc['message'] else "")
            ),
            cta_label="Open admin",
            cta_url=f"{(FRONTEND_URL or '').rstrip('/')}/admin/quotes",
        ),
        event_key="quote_admin_notify",
    )
    logger.info(f"[QUOTE] new request {doc['id']} · {fmt_amt} ({currency}, {geo.get('country') or '?'})")
    return {"ok": True, "quote_id": doc["id"], "estimate": est}


# ---------------------------- Admin ----------------------------

@router.get("/admin/quote/config")
async def admin_quote_config(_: dict = Depends(require_admin)):
    return await _get_config()


@router.put("/admin/quote/config")
async def admin_update_quote_config(payload: QuoteConfigIn, _: dict = Depends(require_admin)):
    if not payload.tiers or not payload.project_types or not payload.currencies:
        raise HTTPException(400, "At least one tier, project type, and currency are required.")
    if payload.default_currency.upper() not in {c.code.upper() for c in payload.currencies}:
        raise HTTPException(400, "Default currency must be one of the listed currencies.")
    data = payload.model_dump()
    data["default_currency"] = data["default_currency"].upper()
    for c in data["currencies"]:
        c["code"] = c["code"].upper()
        c["country_codes"] = [cc.upper() for cc in (c.get("country_codes") or [])]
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
