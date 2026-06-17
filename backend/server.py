from dotenv import load_dotenv
from pathlib import Path

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / ".env")

import os
import re
import uuid
import secrets
import logging
import smtplib
import io
import base64
from email.mime.text import MIMEText
from email.mime.multipart import MIMEMultipart
from email.mime.application import MIMEApplication
from datetime import datetime, timezone, timedelta, date, time as dtime
from typing import List, Optional, Literal, Dict

import jwt
import bcrypt
import pyotp
import hmac
import hashlib
import razorpay
import requests as http_client
from fastapi import FastAPI, APIRouter, Depends, HTTPException, Request, Response, Query, status
from fastapi.responses import JSONResponse, RedirectResponse
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
from pydantic import BaseModel, EmailStr, Field, ConfigDict
from zoneinfo import ZoneInfo

# Google API
from google.oauth2.credentials import Credentials as GoogleCredentials
from google.auth.transport.requests import Request as GoogleAuthRequest
from google_auth_oauthlib.flow import Flow
from googleapiclient.discovery import build as build_google_service

# ---------------------------------------------------------------------------
# Config
# ---------------------------------------------------------------------------

mongo_url = os.environ["MONGO_URL"]
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ["DB_NAME"]]

JWT_SECRET = os.environ["JWT_SECRET"]
JWT_ALGO = "HS256"
ACCESS_TTL_MIN = 60 * 24  # 24h
REFRESH_TTL_DAYS = 7
COMPANY_EMAIL = os.environ.get("COMPANY_EMAIL", "info@chandwebtechnology.com")
COMPANY_NAME = os.environ.get("COMPANY_NAME", "CHAND WEB TECHNOLOGY PRIVATE LIMITED")
OFFICIAL_EMAIL = os.environ.get("OFFICIAL_EMAIL", COMPANY_EMAIL)
SUPPORT_EMAIL = os.environ.get("SUPPORT_EMAIL", COMPANY_EMAIL)
INTERNSHIP_EMAIL = os.environ.get("INTERNSHIP_EMAIL", COMPANY_EMAIL)

# Razorpay
RAZORPAY_KEY_ID = os.environ.get("RAZORPAY_KEY_ID", "")
RAZORPAY_KEY_SECRET = os.environ.get("RAZORPAY_KEY_SECRET", "")
RAZORPAY_WEBHOOK_SECRET = os.environ.get("RAZORPAY_WEBHOOK_SECRET", "")
razorpay_client = None
if RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET:
    razorpay_client = razorpay.Client(auth=(RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET))

# Default certificate pricing — admin can override via /admin/settings/certificate-pricing
DEFAULT_CERT_PRICING = {
    "amount_inr": 499,
    "currency": "INR",
    "title": "Unlock Your Verifiable Certificate",
    "subtitle": "A single payment covers every cost — technical infrastructure, certificate generation, lifetime verification & blockchain-style proof.",
    "features": [
        "Verifiable certificate with unique ID and QR code",
        "Permanent record on our public verification portal",
        "PDF download + email delivery",
        "Letter of Recommendation (if included)",
        "Lifetime access — verify any time, from anywhere",
        "Covers all technical, hosting & administrative costs",
    ],
}

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s :: %(message)s")
logger = logging.getLogger("chand")

app = FastAPI(title="Chand Web Tech API")
api = APIRouter(prefix="/api")

# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def now_utc() -> datetime:
    return datetime.now(timezone.utc)


def new_id() -> str:
    return str(uuid.uuid4())


def hash_password(pw: str) -> str:
    return bcrypt.hashpw(pw.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")


def verify_password(pw: str, hashed: str) -> bool:
    try:
        return bcrypt.checkpw(pw.encode("utf-8"), hashed.encode("utf-8"))
    except Exception:
        return False


def create_access_token(user_id: str, email: str, role: str) -> str:
    payload = {
        "sub": user_id,
        "email": email,
        "role": role,
        "type": "access",
        "exp": now_utc() + timedelta(minutes=ACCESS_TTL_MIN),
    }
    return jwt.encode(payload, JWT_SECRET, algorithm=JWT_ALGO)


def create_refresh_token(user_id: str) -> str:
    payload = {
        "sub": user_id,
        "type": "refresh",
        "exp": now_utc() + timedelta(days=REFRESH_TTL_DAYS),
    }
    return jwt.encode(payload, JWT_SECRET, algorithm=JWT_ALGO)


def set_auth_cookies(resp: Response, access: str, refresh: str):
    resp.set_cookie("access_token", access, httponly=True, secure=True, samesite="none",
                    max_age=ACCESS_TTL_MIN * 60, path="/")
    resp.set_cookie("refresh_token", refresh, httponly=True, secure=True, samesite="none",
                    max_age=REFRESH_TTL_DAYS * 86400, path="/")


def clear_auth_cookies(resp: Response):
    resp.delete_cookie("access_token", path="/")
    resp.delete_cookie("refresh_token", path="/")


def slugify(text: str) -> str:
    text = re.sub(r"[^a-zA-Z0-9\s-]", "", text).strip().lower()
    return re.sub(r"\s+", "-", text)


# ---------------------------------------------------------------------------
# SMTP Email (MOCKED if SMTP_HOST not set — logs only)
# ---------------------------------------------------------------------------

import threading
import time
import bleach
from collections import defaultdict

# ---------------------------------------------------------------------------
# Simple in-memory rate limiter
# ---------------------------------------------------------------------------

_rl_store: "defaultdict[str, list]" = defaultdict(list)
_rl_lock = threading.Lock()


def rate_limit(key: str, max_calls: int, window_sec: int) -> bool:
    """Return True if call is allowed, False if rate-limited."""
    now = time.time()
    cutoff = now - window_sec
    with _rl_lock:
        bucket = _rl_store[key]
        # purge expired
        while bucket and bucket[0] < cutoff:
            bucket.pop(0)
        if len(bucket) >= max_calls:
            return False
        bucket.append(now)
        return True


def client_ip(request: Request) -> str:
    xff = request.headers.get("x-forwarded-for", "")
    if xff:
        return xff.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


# Honeypot field name — bots fill it, humans don't see it.
HONEYPOT_FIELD = "website_url"

ALLOWED_HTML_TAGS = [
    "p", "br", "strong", "em", "u", "s", "strike", "ul", "ol", "li", "blockquote", "code",
    "pre", "h1", "h2", "h3", "h4", "h5", "h6", "a", "img", "hr", "span", "div",
]
ALLOWED_HTML_ATTRS = {"a": ["href", "title", "target", "rel"], "img": ["src", "alt", "title"], "*": ["class"]}


def sanitize_html(value: str) -> str:
    if not value:
        return ""
    return bleach.clean(value, tags=ALLOWED_HTML_TAGS, attributes=ALLOWED_HTML_ATTRS, strip=True)


def render_email_template(title: str, preheader: str, body_html: str, cta_label: Optional[str] = None, cta_url: Optional[str] = None) -> str:
    """Render a branded HTML email with logo, body, optional CTA and footer.

    All inline CSS for maximum email-client compatibility.
    """
    logo_url = os.environ.get("LOGO_URL", "")
    public_site = os.environ.get("PUBLIC_SITE_URL", "https://chandwebtechnology.com")
    cta_html = ""
    if cta_label and cta_url:
        cta_html = f"""
        <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:24px 0;">
          <tr>
            <td style="background:#002FA7;border-radius:2px;">
              <a href="{cta_url}" style="display:inline-block;padding:14px 28px;color:#ffffff;text-decoration:none;font-family:'Helvetica Neue',Arial,sans-serif;font-weight:700;font-size:14px;letter-spacing:0.02em;">{cta_label}</a>
            </td>
          </tr>
        </table>
        """
    logo_block = (
        f'<img src="{logo_url}" alt="Chand Web Technology" width="120" height="auto" style="display:block;max-width:120px;height:auto;border:0;outline:none;text-decoration:none;" />'
        if logo_url
        else f'<div style="font-family:Georgia,serif;font-weight:bold;font-size:22px;color:#0A0A0A;">CHAND WEB TECHNOLOGY</div>'
    )

    return f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1.0">
<title>{title}</title>
</head>
<body style="margin:0;padding:0;background-color:#f4f4f5;font-family:'Helvetica Neue',Arial,sans-serif;color:#111827;">
<span style="display:none!important;visibility:hidden;opacity:0;color:transparent;height:0;width:0;overflow:hidden;mso-hide:all;">{preheader}</span>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#f4f4f5;">
  <tr>
    <td align="center" style="padding:32px 16px;">
      <table role="presentation" width="600" cellspacing="0" cellpadding="0" border="0" style="max-width:600px;background:#ffffff;border:1px solid #e5e7eb;border-radius:4px;">
        <!-- Header -->
        <tr>
          <td style="padding:28px 32px;border-bottom:1px solid #e5e7eb;background:#ffffff;">
            <table role="presentation" width="100%"><tr>
              <td>{logo_block}</td>
              <td align="right" style="font-family:'Helvetica Neue',Arial,sans-serif;font-size:11px;color:#6b7280;letter-spacing:0.15em;text-transform:uppercase;">CIN U62012KA2025PTC201894</td>
            </tr></table>
          </td>
        </tr>
        <!-- Body -->
        <tr>
          <td style="padding:36px 32px 12px 32px;font-family:'Helvetica Neue',Arial,sans-serif;color:#111827;line-height:1.6;font-size:15px;">
            <h1 style="margin:0 0 16px 0;font-size:24px;line-height:1.25;font-weight:700;letter-spacing:-0.01em;color:#0A0A0A;">{title}</h1>
            <div style="color:#374151;">
              {body_html}
            </div>
            {cta_html}
          </td>
        </tr>
        <!-- Divider -->
        <tr><td style="padding:0 32px;"><div style="height:1px;background:#e5e7eb;"></div></td></tr>
        <!-- Footer -->
        <tr>
          <td style="padding:24px 32px 32px 32px;font-family:'Helvetica Neue',Arial,sans-serif;font-size:12px;color:#6b7280;line-height:1.6;">
            <div style="font-weight:600;color:#111827;">CHAND WEB TECHNOLOGY PRIVATE LIMITED</div>
            <div>Karnataka, India · Incorporated 24 April 2025</div>
            <div style="margin-top:8px;">
              <a href="mailto:chandru@chandwebtechnology.com" style="color:#002FA7;text-decoration:none;">chandru@chandwebtechnology.com</a>
              &nbsp;·&nbsp;
              <a href="{public_site}" style="color:#002FA7;text-decoration:none;">{public_site.replace('https://','').replace('http://','')}</a>
            </div>
            <div style="margin-top:14px;color:#9ca3af;font-size:11px;">
              You received this email because you contacted us or booked a meeting through our website.
              If this was unexpected, simply reply to this email and we'll sort it out.
            </div>
          </td>
        </tr>
      </table>
      <div style="font-family:'Helvetica Neue',Arial,sans-serif;font-size:11px;color:#9ca3af;margin-top:16px;">© {datetime.now().year} CHAND WEB TECHNOLOGY PRIVATE LIMITED · All rights reserved.</div>
    </td>
  </tr>
</table>
</body>
</html>"""


def html_to_text(html: str) -> str:
    """Quick HTML -> plain text fallback for the multipart text part."""
    txt = re.sub(r"<br\s*/?>", "\n", html)
    txt = re.sub(r"</p>", "\n\n", txt)
    txt = re.sub(r"<[^>]+>", "", txt)
    txt = re.sub(r"\n{3,}", "\n\n", txt).strip()
    return txt


def send_email(
    to_email: str,
    subject: str,
    html_body: str,
    text_body: Optional[str] = None,
    attachments: Optional[List[Dict]] = None,  # [{filename, mime, content}]
) -> bool:
    smtp_host = os.environ.get("SMTP_HOST", "")
    smtp_port = int(os.environ.get("SMTP_PORT", "587") or 587)
    smtp_user = os.environ.get("SMTP_USER", "")
    smtp_pass = os.environ.get("SMTP_PASS", "")
    smtp_from = os.environ.get("SMTP_FROM", "noreply@chandwebtech.com")
    use_ssl = os.environ.get("SMTP_USE_SSL", "false").lower() in ("1", "true", "yes")

    if not smtp_host or not smtp_user:
        # MOCKED — log only
        logger.info(f"[EMAIL MOCK] to={to_email} subject={subject} attachments={len(attachments or [])}")
        logger.info(f"[EMAIL MOCK] body_preview={(text_body or html_body)[:200]}")
        return True

    try:
        # When there are attachments use a `mixed` container with an `alternative`
        # part inside so HTML/plain still degrade gracefully.
        outer = MIMEMultipart("mixed") if attachments else MIMEMultipart("alternative")
        outer["Subject"] = subject
        outer["From"] = f"Chand Web Technology <{smtp_from}>"
        outer["To"] = to_email
        outer["Reply-To"] = "chandru@chandwebtechnology.com"
        outer["Message-ID"] = f"<{new_id()}@chandwebtechnology.com>"
        outer["List-Unsubscribe"] = "<mailto:chandru@chandwebtechnology.com?subject=unsubscribe>"
        outer["X-Mailer"] = "Chand Web Tech Platform"
        outer["MIME-Version"] = "1.0"

        plain = text_body or html_to_text(html_body)
        if attachments:
            alt = MIMEMultipart("alternative")
            alt.attach(MIMEText(plain, "plain", "utf-8"))
            alt.attach(MIMEText(html_body, "html", "utf-8"))
            outer.attach(alt)
            for att in attachments:
                if not att or not att.get("content"):
                    continue
                mime = att.get("mime") or "application/octet-stream"
                maintype, _, subtype = mime.partition("/")
                if maintype == "application":
                    part = MIMEApplication(att["content"], _subtype=subtype or "octet-stream")
                else:
                    from email.mime.base import MIMEBase
                    from email import encoders
                    part = MIMEBase(maintype or "application", subtype or "octet-stream")
                    part.set_payload(att["content"])
                    encoders.encode_base64(part)
                part.add_header(
                    "Content-Disposition",
                    "attachment",
                    filename=att.get("filename", "attachment.bin"),
                )
                outer.attach(part)
        else:
            outer.attach(MIMEText(plain, "plain", "utf-8"))
            outer.attach(MIMEText(html_body, "html", "utf-8"))

        if use_ssl:
            with smtplib.SMTP_SSL(smtp_host, smtp_port, timeout=20) as s:
                s.login(smtp_user, smtp_pass)
                s.sendmail(smtp_from, [to_email], outer.as_string())
        else:
            with smtplib.SMTP(smtp_host, smtp_port, timeout=20) as s:
                s.ehlo()
                s.starttls()
                s.ehlo()
                s.login(smtp_user, smtp_pass)
                s.sendmail(smtp_from, [to_email], outer.as_string())
        logger.info(f"[EMAIL SENT] to={to_email} subject={subject} attachments={len(attachments or [])}")
        return True
    except Exception as e:
        logger.error(f"[EMAIL ERROR] to={to_email} :: {e}")
        return False


def send_email_async(
    to_email: str,
    subject: str,
    html_body: str,
    text_body: Optional[str] = None,
    attachments: Optional[List[Dict]] = None,
) -> None:
    """Fire-and-forget email send so HTTP responses aren't blocked by SMTP."""
    threading.Thread(
        target=send_email,
        args=(to_email, subject, html_body, text_body, attachments),
        daemon=True,
    ).start()


# ---------------------------------------------------------------------------
# PDF generation — render SVG template (bg image + svg overlay) to PDF
# ---------------------------------------------------------------------------

_TOKEN_RE = re.compile(r"\{\{\s*([a-zA-Z0-9_]+)\s*\}\}")


def _xml_escape(s) -> str:
    s = "" if s is None else str(s)
    return (
        s.replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
        .replace('"', "&quot;")
    )


def _substitute_svg(svg: str, values: Dict[str, str]) -> str:
    def repl(m):
        k = m.group(1)
        v = values.get(k)
        if v is None or v == "":
            return ""
        # Data URIs (e.g. {{QR_CODE}}) must NOT be XML-escaped
        if isinstance(v, str) and v.startswith("data:"):
            return v
        return _xml_escape(v)

    return _TOKEN_RE.sub(repl, svg or "")


def _generate_qr_data_uri(text: str) -> str:
    """Build a small PNG QR code data URI using qrcode (pure python)."""
    try:
        import qrcode
        qr = qrcode.QRCode(border=0, box_size=8, error_correction=qrcode.constants.ERROR_CORRECT_M)
        qr.add_data(text)
        qr.make(fit=True)
        img = qr.make_image(fill_color="black", back_color="white")
        buf = io.BytesIO()
        img.save(buf, format="PNG")
        return "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode("ascii")
    except Exception as e:
        logger.warning(f"QR generation failed: {e}")
        return ""


def _decode_data_uri(data_uri: str) -> Optional[bytes]:
    """Convert a base64 data URI to raw bytes, returning None on failure."""
    if not data_uri or "," not in data_uri:
        return None
    try:
        return base64.b64decode(data_uri.split(",", 1)[1])
    except Exception:
        return None


def _parse_svg_dimensions(svg: str) -> Optional[tuple]:
    """Best-effort: read width/height from viewBox or root <svg> attrs."""
    if not svg:
        return None
    vb = re.search(r'viewBox\s*=\s*["\']\s*([0-9.\-\s,]+)["\']', svg, re.IGNORECASE)
    if vb:
        nums = [float(x) for x in re.split(r"[\s,]+", vb.group(1).strip()) if x]
        if len(nums) == 4 and nums[2] > 0 and nums[3] > 0:
            return (int(nums[2]), int(nums[3]))
    svg_tag = re.search(r"<svg\b[^>]*>", svg, re.IGNORECASE)
    if svg_tag:
        w = re.search(r'\swidth\s*=\s*["\']?(\d+(?:\.\d+)?)', svg_tag.group(0), re.IGNORECASE)
        h = re.search(r'\sheight\s*=\s*["\']?(\d+(?:\.\d+)?)', svg_tag.group(0), re.IGNORECASE)
        if w and h:
            return (int(float(w.group(1))), int(float(h.group(1))))
    return None


def render_template_pdf(
    svg_pages: List[Dict], values: Dict[str, str], qr_url: Optional[str] = None
) -> Optional[bytes]:
    """
    Render a multi-page SVG template (bg image + svg overlay per page) to a
    single PDF and return the bytes. Returns None on failure / no content.
    """
    if not svg_pages:
        return None
    try:
        import cairosvg
        from PIL import Image
    except ImportError as e:
        logger.warning(f"PDF generation libs unavailable: {e}")
        return None

    # Inject the QR code data URI if the template references it.
    enriched_values = dict(values)
    placeholders = set()
    for p in svg_pages:
        placeholders.update(_TOKEN_RE.findall(p.get("svg") or ""))
    if "QR_CODE" in placeholders and qr_url and not enriched_values.get("QR_CODE"):
        enriched_values["QR_CODE"] = _generate_qr_data_uri(qr_url)

    page_images: List["Image.Image"] = []

    for page in svg_pages:
        bg_uri = page.get("background_b64") or ""
        svg_raw = page.get("svg") or ""

        # Resolve target dimensions: prefer SVG viewBox, then bg natural size
        dims = _parse_svg_dimensions(svg_raw)
        bg_bytes = _decode_data_uri(bg_uri) if bg_uri else None
        bg_img = None
        if bg_bytes:
            try:
                bg_img = Image.open(io.BytesIO(bg_bytes)).convert("RGB")
            except Exception as e:
                logger.warning(f"bg image decode failed: {e}")
                bg_img = None

        if not dims and bg_img:
            dims = bg_img.size
        if not dims:
            dims = (794, 1123)  # A4 portrait fallback

        canvas = Image.new("RGB", dims, "white")
        if bg_img:
            canvas.paste(bg_img.resize(dims, Image.LANCZOS), (0, 0))

        if svg_raw.strip():
            filled = _substitute_svg(svg_raw, enriched_values)
            try:
                # cairosvg renders the SVG at its natural dimensions; the
                # canvas already matches.
                png_bytes = cairosvg.svg2png(
                    bytestring=filled.encode("utf-8"),
                    output_width=dims[0],
                    output_height=dims[1],
                )
                overlay = Image.open(io.BytesIO(png_bytes)).convert("RGBA")
                canvas_rgba = canvas.convert("RGBA")
                canvas_rgba.alpha_composite(overlay)
                canvas = canvas_rgba.convert("RGB")
            except Exception as e:
                logger.warning(f"svg2png failed: {e}")

        page_images.append(canvas)

    if not page_images:
        return None

    out = io.BytesIO()
    first, *rest = page_images
    first.save(
        out,
        format="PDF",
        save_all=True,
        append_images=rest,
        resolution=150.0,
    )
    return out.getvalue()


async def build_offer_letter_pdf(offer: Dict, frontend_url: str) -> Optional[bytes]:
    """Pull the offer letter template + offer values, render PDF bytes."""
    tpl = await db.doc_templates.find_one({"type": "offer_letter"})
    if not tpl:
        return None
    pages = tpl.get("svg_pages") or []
    if not pages and tpl.get("svg"):
        pages = [{"background_b64": "", "svg": tpl["svg"]}]
    if not pages:
        return None
    values = _offer_letter_values(offer)
    return render_template_pdf(pages, values)


async def build_certificate_pdf(cert: Dict, frontend_url: str) -> Optional[bytes]:
    """Pull the certificate template + cert values, render PDF bytes."""
    tpl = await db.doc_templates.find_one({"type": "certificate"})
    if not tpl:
        return None
    pages = tpl.get("svg_pages") or []
    if not pages and tpl.get("svg"):
        pages = [{"background_b64": "", "svg": tpl["svg"]}]
    if not pages:
        return None
    values = _certificate_values(cert)
    qr_url = f"{frontend_url.rstrip('/')}/verify-certificate?id={cert.get('certificate_id', '')}"
    return render_template_pdf(pages, values, qr_url=qr_url)


def _friendly_date(s) -> str:
    if not s:
        return ""
    try:
        return datetime.fromisoformat(str(s).replace("Z", "+00:00")).strftime("%d %B %Y")
    except Exception:
        pass
    try:
        return datetime.strptime(str(s)[:10], "%Y-%m-%d").strftime("%d %B %Y")
    except Exception:
        return str(s)


def _certificate_values(c: Dict) -> Dict[str, str]:
    name = c.get("student_name") or ""
    cid = c.get("certificate_id") or ""
    return {
        # UPPER (matches the user's CWT SVG)
        "STUDENT_NAME": name,
        "INTERNSHIP_DOMAIN": c.get("domain") or "",
        "START_DATE": _friendly_date(c.get("start_date") or c.get("from_date")),
        "END_DATE": _friendly_date(c.get("completion_date") or c.get("till_date")),
        "CERTIFICATE_ID": cid,
        "ISSUE_DATE": _friendly_date(c.get("issue_date") or c.get("completion_date")),
        # lowercase aliases
        "name": name,
        "student_name": name,
        "id": cid,
        "certificate_id": cid,
        "domain": c.get("domain") or "",
        "duration": c.get("duration") or "",
        "from_date": _friendly_date(c.get("start_date")),
        "till_date": _friendly_date(c.get("completion_date")),
        "completion_date": _friendly_date(c.get("completion_date")),
        "issue_date": _friendly_date(c.get("issue_date") or c.get("completion_date")),
        "date": _friendly_date(c.get("issue_date") or c.get("completion_date")),
    }


def _offer_letter_values(l: Dict) -> Dict[str, str]:
    name = l.get("student_name") or ""
    oid = l.get("offer_id") or ""
    base = {
        "name": name,
        "student_name": name,
        "domain": l.get("domain") or "",
        "id": oid,
        "offer_id": oid,
        "issue_date": _friendly_date(l.get("issue_date")),
        "stipend": l.get("stipend") or "",
        "allowance": l.get("allowance") or "",
        "acceptance_date": _friendly_date(l.get("acceptance_date")),
        "start_date": _friendly_date(l.get("start_date")),
        "end_date": _friendly_date(l.get("end_date")),
        "from_date": _friendly_date(l.get("start_date")),
        "till_date": _friendly_date(l.get("end_date")),
    }
    # Merge any free-form extras saved during issuance
    for k, v in (l.get("extra_fields") or {}).items():
        base.setdefault(k, v)
    return base


# ---------------------------------------------------------------------------
# Auth Dependency
# ---------------------------------------------------------------------------

async def get_current_user(request: Request) -> dict:
    token = request.cookies.get("access_token")
    if not token:
        auth_header = request.headers.get("Authorization", "")
        if auth_header.startswith("Bearer "):
            token = auth_header[7:]
    if not token:
        raise HTTPException(status_code=401, detail="Not authenticated")
    try:
        payload = jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALGO])
        if payload.get("type") != "access":
            raise HTTPException(status_code=401, detail="Invalid token type")
        user = await db.users.find_one({"id": payload["sub"]})
        if not user:
            raise HTTPException(status_code=401, detail="User not found")
        user.pop("_id", None)
        user.pop("password_hash", None)
        return user
    except jwt.ExpiredSignatureError:
        raise HTTPException(status_code=401, detail="Token expired")
    except jwt.InvalidTokenError:
        raise HTTPException(status_code=401, detail="Invalid token")


async def require_admin(user: dict = Depends(get_current_user)) -> dict:
    if user.get("role") not in ("admin", "super_admin"):
        raise HTTPException(status_code=403, detail="Admin only")
    return user


# ---------------------------------------------------------------------------
# Pydantic Schemas
# ---------------------------------------------------------------------------

class LoginIn(BaseModel):
    email: EmailStr
    password: str
    totp_code: Optional[str] = None


class TOTPSetupVerifyIn(BaseModel):
    code: str


class TOTPDisableIn(BaseModel):
    password: str
    code: str


class WhatsAppGroupIn(BaseModel):
    domain: str
    group_link: str
    note: Optional[str] = None


class LeadIn(BaseModel):
    name: str
    email: EmailStr
    phone: Optional[str] = None
    company: Optional[str] = None
    country: Optional[str] = None
    industry: Optional[str] = None
    service: Optional[str] = None
    budget: Optional[str] = None
    message: str
    form_type: Literal["contact", "quote", "consultation"] = "contact"
    source_url: Optional[str] = None
    website_url: Optional[str] = None  # honeypot — must be empty


class ProjectIn(BaseModel):
    name: str
    industry: str
    url: str
    thumbnail: Optional[str] = None
    screenshots: List[str] = []
    description: str
    features: List[str] = []
    technologies: List[str] = []
    is_published: bool = True


class AppointmentIn(BaseModel):
    name: str
    email: EmailStr
    phone: Optional[str] = None
    company: Optional[str] = None
    country: Optional[str] = None
    timezone: str  # IANA tz e.g. "America/New_York"
    slot_utc: datetime  # the slot start time in UTC
    duration_min: int = 30
    topic: Optional[str] = None
    notes: Optional[str] = None
    website_url: Optional[str] = None  # honeypot — must be empty


class InternshipApplicationIn(BaseModel):
    name: str
    email: EmailStr
    phone: str
    college: str
    degree: str
    year: str
    domain: str
    linkedin: Optional[str] = None
    github: Optional[str] = None
    resume_url: Optional[str] = None  # paste link for MVP
    cover_note: Optional[str] = None
    website_url: Optional[str] = None  # honeypot


class CertificateIn(BaseModel):
    student_name: str
    student_email: Optional[EmailStr] = None
    domain: str
    duration: str  # e.g. "8 weeks"
    start_date: Optional[str] = None     # YYYY-MM-DD
    completion_date: str  # YYYY-MM-DD
    application_id: Optional[str] = None  # link to InternshipApplication.application_id
    offer_id: Optional[str] = None        # link to OfferLetter.offer_id (preferred entry)
    letter_recommendation: bool = False
    letter_appreciation: bool = False
    certificate_url: Optional[str] = None
    require_payment: bool = True


class BlogPostIn(BaseModel):
    title: str
    slug: Optional[str] = None
    category: str
    excerpt: str
    content: str  # markdown / html
    cover_image: Optional[str] = None
    tags: List[str] = []
    is_published: bool = True


class TestimonialIn(BaseModel):
    name: str
    role: Optional[str] = None
    company: Optional[str] = None
    avatar: Optional[str] = None
    quote: str
    rating: int = 5


class TeamMemberIn(BaseModel):
    name: str
    role: str
    bio: Optional[str] = None
    avatar: Optional[str] = None
    linkedin: Optional[str] = None
    order: int = 0


class VisitorIn(BaseModel):
    session_id: str
    page: str
    project_id: Optional[str] = None
    referrer: Optional[str] = None
    utm_source: Optional[str] = None
    utm_medium: Optional[str] = None
    utm_campaign: Optional[str] = None
    device: Optional[str] = None
    browser: Optional[str] = None
    os: Optional[str] = None
    screen: Optional[str] = None
    timezone: Optional[str] = None
    language: Optional[str] = None


class LeadStatusUpdate(BaseModel):
    status: Literal["new", "contacted", "qualified", "won", "lost"]


# Document template models (certificate + offer letter)
class FieldOverlay(BaseModel):
    key: str
    label: str
    x: float = 50.0          # % from left
    y: float = 50.0          # % from top
    font_size: int = 24
    color: str = "#0A0A0A"
    font_weight: str = "normal"   # 'normal' | 'bold'
    font_family: str = "serif"
    align: str = "center"          # 'left' | 'center' | 'right'
    max_width: float = 60.0        # % of page width
    placeholder: str = ""


class TemplatePage(BaseModel):
    image_b64: Optional[str] = None
    width: int = 1240
    height: int = 1754
    fields: List[FieldOverlay] = []


class SvgPage(BaseModel):
    background_b64: Optional[str] = None  # data:image/png;base64,... (full data URI)
    svg: Optional[str] = None             # SVG markup overlay with {{placeholder}} tokens


class DocTemplateIn(BaseModel):
    type: Literal["certificate", "offer_letter"]
    svg: Optional[str] = None            # legacy single SVG markup with {{placeholder}}
    svg_pages: List[SvgPage] = []        # NEW — multi-page (bg image + svg overlay)
    pages: List[TemplatePage] = []       # legacy


class OfferLetterIn(BaseModel):
    student_name: str
    student_email: Optional[EmailStr] = None
    domain: str
    issue_date: str
    application_id: Optional[str] = None  # link to InternshipApplication.application_id
    stipend: Optional[str] = None
    allowance: Optional[str] = None
    acceptance_date: Optional[str] = None
    start_date: Optional[str] = None
    end_date: Optional[str] = None
    extra_fields: Dict[str, str] = {}
    notes: Optional[str] = None


class CertificatePricingIn(BaseModel):
    amount_inr: int = Field(gt=0, le=100000)
    currency: str = "INR"
    title: str
    subtitle: str
    features: List[str] = []


class LegalPageIn(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    content: str = Field(min_length=1)


class PaymentOrderIn(BaseModel):
    certificate_id: str


class PaymentVerifyIn(BaseModel):
    certificate_id: str
    razorpay_order_id: str
    razorpay_payment_id: str
    razorpay_signature: str


# ---------------------------------------------------------------------------
# Auth Routes
# ---------------------------------------------------------------------------

@api.post("/auth/login")
async def login(payload: LoginIn, request: Request):
    email = payload.email.lower().strip()
    ip = client_ip(request)
    identifier = f"{ip}:{email}"

    attempt = await db.login_attempts.find_one({"identifier": identifier})
    if attempt and attempt.get("locked_until") and attempt["locked_until"] > now_utc().isoformat():
        raise HTTPException(status_code=429, detail="Too many attempts. Try later.")

    user = await db.users.find_one({"email": email})
    if not user or not verify_password(payload.password, user["password_hash"]):
        count = (attempt["count"] if attempt else 0) + 1
        update = {"count": count, "last_attempt": now_utc().isoformat()}
        if count >= 5:
            update["locked_until"] = (now_utc() + timedelta(minutes=15)).isoformat()
        await db.login_attempts.update_one({"identifier": identifier}, {"$set": update}, upsert=True)
        raise HTTPException(status_code=401, detail="Invalid email or password")

    # TOTP enforcement
    if user.get("totp_enabled") and user.get("totp_secret"):
        if not payload.totp_code:
            raise HTTPException(status_code=401, detail="totp_required")
        totp = pyotp.TOTP(user["totp_secret"])
        if not totp.verify(payload.totp_code, valid_window=1):
            raise HTTPException(status_code=401, detail="invalid_totp")

    await db.login_attempts.delete_one({"identifier": identifier})

    access = create_access_token(user["id"], user["email"], user["role"])
    refresh = create_refresh_token(user["id"])
    resp = JSONResponse({
        "user": {"id": user["id"], "email": user["email"], "name": user["name"], "role": user["role"]},
        "access_token": access,
    })
    set_auth_cookies(resp, access, refresh)
    return resp


@api.post("/auth/logout")
async def logout():
    resp = JSONResponse({"ok": True})
    clear_auth_cookies(resp)
    return resp


@api.get("/auth/me")
async def me(user: dict = Depends(get_current_user)):
    return {"id": user["id"], "email": user["email"], "name": user["name"], "role": user["role"]}


@api.post("/auth/refresh")
async def refresh_token(request: Request):
    token = request.cookies.get("refresh_token")
    if not token:
        raise HTTPException(401, "No refresh token")
    try:
        payload = jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALGO])
        if payload.get("type") != "refresh":
            raise HTTPException(401, "Invalid token")
        user = await db.users.find_one({"id": payload["sub"]})
        if not user:
            raise HTTPException(401, "User not found")
        new_access = create_access_token(user["id"], user["email"], user["role"])
        resp = JSONResponse({"access_token": new_access})
        resp.set_cookie("access_token", new_access, httponly=True, secure=True, samesite="none",
                        max_age=ACCESS_TTL_MIN * 60, path="/")
        return resp
    except jwt.InvalidTokenError:
        raise HTTPException(401, "Invalid refresh token")


# ---------------------------------------------------------------------------
# 2FA / TOTP (Google Authenticator compatible)
# ---------------------------------------------------------------------------

@api.get("/auth/2fa/status")
async def totp_status(user: dict = Depends(get_current_user)):
    db_user = await db.users.find_one({"id": user["id"]})
    return {"enabled": bool(db_user.get("totp_enabled"))}


@api.post("/auth/2fa/setup")
async def totp_setup(user: dict = Depends(get_current_user)):
    """Generate a fresh TOTP secret and return the otpauth URL for the QR code.

    The secret is stored as a 'pending' value. It only becomes active after the
    user verifies a code via /auth/2fa/enable.
    """
    secret = pyotp.random_base32()
    await db.users.update_one(
        {"id": user["id"]},
        {"$set": {"totp_pending_secret": secret, "totp_pending_at": now_utc().isoformat()}},
    )
    otpauth_url = pyotp.totp.TOTP(secret).provisioning_uri(
        name=user["email"], issuer_name="Chand Web Technology"
    )
    return {"secret": secret, "otpauth_url": otpauth_url}


@api.post("/auth/2fa/enable")
async def totp_enable(payload: TOTPSetupVerifyIn, user: dict = Depends(get_current_user)):
    db_user = await db.users.find_one({"id": user["id"]})
    secret = db_user.get("totp_pending_secret")
    if not secret:
        raise HTTPException(400, "No pending TOTP setup. Call /auth/2fa/setup first.")
    if not pyotp.TOTP(secret).verify(payload.code, valid_window=1):
        raise HTTPException(400, "Invalid TOTP code. Try the next one.")
    await db.users.update_one(
        {"id": user["id"]},
        {
            "$set": {"totp_secret": secret, "totp_enabled": True},
            "$unset": {"totp_pending_secret": "", "totp_pending_at": ""},
        },
    )
    return {"ok": True, "enabled": True}


@api.post("/auth/2fa/disable")
async def totp_disable(payload: TOTPDisableIn, user: dict = Depends(get_current_user)):
    db_user = await db.users.find_one({"id": user["id"]})
    if not verify_password(payload.password, db_user["password_hash"]):
        raise HTTPException(401, "Password incorrect")
    if db_user.get("totp_enabled") and db_user.get("totp_secret"):
        if not pyotp.TOTP(db_user["totp_secret"]).verify(payload.code, valid_window=1):
            raise HTTPException(401, "Invalid TOTP code")
    await db.users.update_one(
        {"id": user["id"]},
        {"$set": {"totp_enabled": False}, "$unset": {"totp_secret": "", "totp_pending_secret": ""}},
    )
    return {"ok": True, "enabled": False}


# ---------------------------------------------------------------------------
# Leads
# ---------------------------------------------------------------------------

@api.post("/leads")
async def create_lead(payload: LeadIn, request: Request):
    ip = client_ip(request)
    # Honeypot: bots fill the hidden field; humans never see it
    if payload.website_url:
        logger.info(f"[HONEYPOT] blocked lead from {ip}")
        return {"ok": True, "lead": {}}  # silent fake-success
    if not rate_limit(f"lead:{ip}", 5, 60):
        raise HTTPException(429, "Too many submissions. Please wait a minute.")

    doc = payload.model_dump(exclude={"website_url"})
    doc["id"] = new_id()
    doc["status"] = "new"
    doc["ip"] = ip
    doc["created_at"] = now_utc().isoformat()
    await db.leads.insert_one(doc)

    # Email to admin (using branded template)
    admin_body = (
        f"<p>A new <b>{payload.form_type}</b> lead just came in via the website.</p>"
        f"<table cellspacing='0' cellpadding='8' style='border-collapse:collapse;width:100%;margin-top:8px;font-size:14px;'>"
        f"<tr><td style='background:#f9fafb;width:130px;color:#6b7280;'>Name</td><td>{payload.name}</td></tr>"
        f"<tr><td style='background:#f9fafb;color:#6b7280;'>Email</td><td><a href='mailto:{payload.email}' style='color:#002FA7;'>{payload.email}</a></td></tr>"
        f"<tr><td style='background:#f9fafb;color:#6b7280;'>Phone</td><td>{payload.phone or '-'}</td></tr>"
        f"<tr><td style='background:#f9fafb;color:#6b7280;'>Company</td><td>{payload.company or '-'}</td></tr>"
        f"<tr><td style='background:#f9fafb;color:#6b7280;'>Country</td><td>{payload.country or '-'}</td></tr>"
        f"<tr><td style='background:#f9fafb;color:#6b7280;'>Industry</td><td>{payload.industry or '-'}</td></tr>"
        f"<tr><td style='background:#f9fafb;color:#6b7280;vertical-align:top;'>Message</td><td>{payload.message}</td></tr>"
        f"</table>"
    )
    send_email_async(
        OFFICIAL_EMAIL,
        f"New {payload.form_type} lead — {payload.name}",
        render_email_template(
            title=f"New {payload.form_type} lead",
            preheader=f"{payload.name} just reached out via the {payload.form_type} form.",
            body_html=admin_body,
            cta_label="Open Admin Panel",
            cta_url=f"{os.environ.get('FRONTEND_URL','')}/admin/leads",
        ),
    )
    # Email to client (branded confirmation)
    client_body = (
        f"<p>Hi {payload.name},</p>"
        f"<p>Thanks for reaching out to <b>CHAND WEB TECHNOLOGY</b>. We received your message and a real human from our team will reply within <b>24 hours</b> (Mon–Sat, 9 AM – 7 PM IST).</p>"
        f"<p>For something urgent, just reply to this email — it goes directly to our inbox.</p>"
        f"<p style='margin-top:24px;color:#6b7280;font-size:13px;'>— Team Chand Web Technology<br/>Bengaluru → Worldwide</p>"
    )
    send_email_async(
        payload.email,
        f"We got your message — Chand Web Technology",
        render_email_template(
            title="Thanks for reaching out",
            preheader="We've received your message and will reply within 24 hours.",
            body_html=client_body,
            cta_label="Visit our website",
            cta_url=os.environ.get("PUBLIC_SITE_URL", "https://chandwebtechnology.com"),
        ),
    )
    doc.pop("_id", None)
    return {"ok": True, "lead": doc}


@api.get("/admin/leads")
async def list_leads(_: dict = Depends(require_admin), status_f: Optional[str] = Query(None, alias="status")):
    q = {}
    if status_f:
        q["status"] = status_f
    rows = await db.leads.find(q, {"_id": 0}).sort("created_at", -1).to_list(2000)
    return rows


@api.patch("/admin/leads/{lead_id}")
async def update_lead(lead_id: str, payload: LeadStatusUpdate, _: dict = Depends(require_admin)):
    res = await db.leads.update_one({"id": lead_id}, {"$set": {"status": payload.status}})
    if res.matched_count == 0:
        raise HTTPException(404, "Lead not found")
    return {"ok": True}


@api.delete("/admin/leads/{lead_id}")
async def delete_lead(lead_id: str, _: dict = Depends(require_admin)):
    await db.leads.delete_one({"id": lead_id})
    return {"ok": True}


# ---------------------------------------------------------------------------
# Projects
# ---------------------------------------------------------------------------

@api.get("/projects")
async def public_projects(industry: Optional[str] = None):
    q = {"is_published": True}
    if industry:
        q["industry"] = industry
    rows = await db.projects.find(q, {"_id": 0}).sort("created_at", -1).to_list(500)
    return rows


@api.get("/projects/{project_id}")
async def get_project(project_id: str):
    p = await db.projects.find_one({"id": project_id}, {"_id": 0})
    if not p:
        raise HTTPException(404, "Project not found")
    return p


@api.post("/admin/projects")
async def create_project(payload: ProjectIn, _: dict = Depends(require_admin)):
    doc = payload.model_dump()
    doc["id"] = new_id()
    doc["created_at"] = now_utc().isoformat()
    doc["views"] = 0
    doc["clicks"] = 0
    await db.projects.insert_one(doc)
    doc.pop("_id", None)
    return doc


@api.put("/admin/projects/{project_id}")
async def update_project(project_id: str, payload: ProjectIn, _: dict = Depends(require_admin)):
    res = await db.projects.update_one({"id": project_id}, {"$set": payload.model_dump()})
    if res.matched_count == 0:
        raise HTTPException(404, "Project not found")
    return {"ok": True}


@api.delete("/admin/projects/{project_id}")
async def delete_project(project_id: str, _: dict = Depends(require_admin)):
    await db.projects.delete_one({"id": project_id})
    return {"ok": True}


@api.post("/projects/{project_id}/click")
async def project_click(project_id: str):
    await db.projects.update_one({"id": project_id}, {"$inc": {"clicks": 1}})
    return {"ok": True}


# ---------------------------------------------------------------------------
# Appointments
# ---------------------------------------------------------------------------
# Model: clients book in THEIR OWN local 9 AM – 5 PM window.
# Admin (in IST) accepts that some meetings will fall during their nighttime —
# this is intentional to keep the booking UX comfortable for US/EU clients.

CLIENT_START_HOUR = int(os.environ.get("CLIENT_START_HOUR", "9"))   # 9 AM
CLIENT_END_HOUR = int(os.environ.get("CLIENT_END_HOUR", "17"))      # 5 PM
COMPANY_TZ = ZoneInfo(os.environ.get("COMPANY_TIMEZONE", "Asia/Kolkata"))
SLOT_MIN = 30
CLOSED_WEEKDAYS = {6}  # Sunday closed (in client tz). Sat (5) open.


def _build_day_slots(day: date, client_tz: ZoneInfo) -> List[datetime]:
    """All possible slot starts on `day` (in client tz) between CLIENT_START_HOUR
    and CLIENT_END_HOUR, returned as UTC datetimes."""
    if day.weekday() in CLOSED_WEEKDAYS:
        return []
    slots = []
    cursor = datetime.combine(day, dtime(CLIENT_START_HOUR, 0), tzinfo=client_tz)
    end = datetime.combine(day, dtime(CLIENT_END_HOUR, 0), tzinfo=client_tz)
    while cursor < end:
        slots.append(cursor.astimezone(timezone.utc))
        cursor += timedelta(minutes=SLOT_MIN)
    return slots


@api.get("/appointments/slots")
async def available_slots(
    day: str = Query(..., description="YYYY-MM-DD in CLIENT tz"),
    tz: str = Query("Asia/Kolkata", description="IANA timezone of the booking client"),
):
    try:
        target = date.fromisoformat(day)
    except Exception:
        raise HTTPException(400, "Invalid date format")
    try:
        client_tz = ZoneInfo(tz)
    except Exception:
        client_tz = COMPANY_TZ

    # Only allow next-day or later in CLIENT tz
    today_client = datetime.now(client_tz).date()
    if target <= today_client:
        return {"day": day, "tz": tz, "slots": []}

    all_slots = _build_day_slots(target, client_tz)
    if not all_slots:
        return {"day": day, "tz": tz, "slots": [], "duration_min": SLOT_MIN}
    booked = await db.appointments.find(
        {"slot_utc": {"$gte": all_slots[0].isoformat(),
                      "$lt": (all_slots[-1] + timedelta(minutes=SLOT_MIN)).isoformat()},
         "status": {"$ne": "cancelled"}},
        {"_id": 0, "slot_utc": 1},
    ).to_list(500)
    booked_set = {b["slot_utc"] for b in booked}
    free = [s.isoformat() for s in all_slots if s.isoformat() not in booked_set]
    return {"day": day, "tz": tz, "slots": free, "duration_min": SLOT_MIN}


@api.post("/appointments")
async def book_appointment(payload: AppointmentIn, request: Request):
    ip = client_ip(request)
    if payload.website_url:
        logger.info(f"[HONEYPOT] blocked appointment from {ip}")
        return {"ok": True, "appointment": {}, "display_time": ""}
    if not rate_limit(f"appt:{ip}", 3, 60):
        raise HTTPException(429, "Too many booking attempts. Please wait a minute.")

    slot_iso = payload.slot_utc.astimezone(timezone.utc).isoformat()
    # Prevent double booking
    existing = await db.appointments.find_one({"slot_utc": slot_iso, "status": {"$ne": "cancelled"}})
    if existing:
        raise HTTPException(409, "Slot already booked. Please pick another.")

    doc = payload.model_dump(exclude={"website_url"})
    doc["id"] = new_id()
    doc["slot_utc"] = slot_iso
    doc["status"] = "confirmed"
    doc["created_at"] = now_utc().isoformat()

    # Display time in client's timezone
    try:
        client_tz = ZoneInfo(payload.timezone)
    except Exception:
        client_tz = timezone.utc
    local_time = payload.slot_utc.astimezone(client_tz).strftime("%A, %b %d, %Y · %I:%M %p %Z")

    # Try real Google Meet via connected Google Calendar
    meeting_link = ""
    event_id = None
    creds = await get_google_credentials()
    if creds:
        try:
            event = create_meet_event_sync(
                creds,
                summary=f"Consultation with {payload.name} — {COMPANY_NAME}",
                description=(
                    f"Booked via chandwebtechnology.com\n\n"
                    f"Client: {payload.name}\nEmail: {payload.email}\nPhone: {payload.phone or '-'}\n"
                    f"Company: {payload.company or '-'}\nCountry: {payload.country or '-'}\n"
                    f"Topic: {payload.topic or '-'}\n"
                    f"Client timezone: {payload.timezone}\n"
                ),
                start_utc=payload.slot_utc,
                duration_min=payload.duration_min,
                attendee_emails=[payload.email, OFFICIAL_EMAIL],
                client_tz=payload.timezone,
            )
            meeting_link = event.get("hangoutLink") or ""
            event_id = event.get("id")
        except Exception as e:
            logger.error(f"[GOOGLE] failed to create Meet event: {e}")

    if not meeting_link:
        # Fallback: static MEETING_URL env, else empty
        meeting_link = os.environ.get("MEETING_URL", "").strip()

    doc["meeting_link"] = meeting_link
    doc["google_event_id"] = event_id
    await db.appointments.insert_one(doc)

    # Email to client (branded)
    meeting_block = (
        f'<p style="margin-top:8px;"><b>Google Meet Link:</b><br/><a href="{meeting_link}" style="color:#002FA7;word-break:break-all;">{meeting_link}</a></p>'
        if meeting_link
        else '<p style="margin-top:8px;color:#6b7280;"><b>Meeting Link:</b> Our team will send the Google Meet link shortly before the call.</p>'
    )
    client_html = (
        f"<p>Hi {payload.name},</p>"
        f"<p>Your free consultation with <b>Chand Web Technology</b> is confirmed for:</p>"
        f"<div style='background:#f9fafb;border-left:3px solid #002FA7;padding:14px 18px;margin:14px 0;font-size:16px;'><b>{local_time}</b></div>"
        f"{meeting_block}"
        f"<p>We'll send a reminder 24 hours and 1 hour before the meeting. If anything changes on your side, just reply to this email.</p>"
        f"<p style='margin-top:24px;color:#6b7280;font-size:13px;'>— Chandru &amp; team<br/>Chand Web Technology</p>"
    )
    send_email_async(
        payload.email,
        f"Your consultation is confirmed — {local_time}",
        render_email_template(
            title="Booking confirmed",
            preheader=f"Your 30-min consultation is scheduled for {local_time}",
            body_html=client_html,
            cta_label="Add to calendar" if meeting_link else None,
            cta_url=meeting_link if meeting_link else None,
        ),
    )
    # Email to admin (branded)
    admin_html = (
        f"<p>A new consultation has just been booked.</p>"
        f"<table cellspacing='0' cellpadding='8' style='border-collapse:collapse;width:100%;margin-top:8px;font-size:14px;'>"
        f"<tr><td style='background:#f9fafb;width:130px;color:#6b7280;'>Client</td><td>{payload.name}</td></tr>"
        f"<tr><td style='background:#f9fafb;color:#6b7280;'>Email</td><td><a href='mailto:{payload.email}' style='color:#002FA7;'>{payload.email}</a></td></tr>"
        f"<tr><td style='background:#f9fafb;color:#6b7280;'>Phone</td><td>{payload.phone or '-'}</td></tr>"
        f"<tr><td style='background:#f9fafb;color:#6b7280;'>Country</td><td>{payload.country or '-'}</td></tr>"
        f"<tr><td style='background:#f9fafb;color:#6b7280;'>Company</td><td>{payload.company or '-'}</td></tr>"
        f"<tr><td style='background:#f9fafb;color:#6b7280;'>Time</td><td><b>{local_time}</b></td></tr>"
        f"<tr><td style='background:#f9fafb;color:#6b7280;'>Topic</td><td>{payload.topic or '-'}</td></tr>"
        f"<tr><td style='background:#f9fafb;color:#6b7280;'>Meet link</td><td>{meeting_link or '(create one before the call)'}</td></tr>"
        f"</table>"
    )
    send_email_async(
        OFFICIAL_EMAIL,
        f"New booking — {payload.name} ({payload.country or '-'})",
        render_email_template(
            title="New consultation booked",
            preheader=f"{payload.name} just booked a call for {local_time}",
            body_html=admin_html,
            cta_label="Open in admin",
            cta_url=f"{os.environ.get('FRONTEND_URL','')}/admin/appointments",
        ),
    )
    doc.pop("_id", None)
    return {"ok": True, "appointment": doc, "display_time": local_time}


@api.get("/admin/appointments")
async def list_appointments(_: dict = Depends(require_admin)):
    rows = await db.appointments.find({}, {"_id": 0}).sort("slot_utc", -1).to_list(2000)
    return rows


@api.delete("/admin/appointments/{aid}")
async def cancel_appointment(aid: str, _: dict = Depends(require_admin)):
    await db.appointments.update_one({"id": aid}, {"$set": {"status": "cancelled"}})
    return {"ok": True}


# ---------------------------------------------------------------------------
# Google Calendar + Google Meet integration
# ---------------------------------------------------------------------------

GOOGLE_CLIENT_ID = os.environ.get("GOOGLE_CLIENT_ID", "")
GOOGLE_CLIENT_SECRET = os.environ.get("GOOGLE_CLIENT_SECRET", "")
GOOGLE_REDIRECT_URI = os.environ.get("GOOGLE_REDIRECT_URI", "")
GOOGLE_SCOPES = [
    "https://www.googleapis.com/auth/calendar.events",
    "https://www.googleapis.com/auth/userinfo.email",
    "openid",
]
GOOGLE_OAUTH_KEY = "company_calendar"  # singleton identifier for the company's Google connection


def _google_client_config() -> dict:
    return {
        "web": {
            "client_id": GOOGLE_CLIENT_ID,
            "client_secret": GOOGLE_CLIENT_SECRET,
            "auth_uri": "https://accounts.google.com/o/oauth2/auth",
            "token_uri": "https://oauth2.googleapis.com/token",
            "redirect_uris": [GOOGLE_REDIRECT_URI],
        }
    }


async def google_is_connected() -> bool:
    if not (GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET and GOOGLE_REDIRECT_URI):
        return False
    row = await db.google_oauth.find_one({"key": GOOGLE_OAUTH_KEY})
    return bool(row and row.get("refresh_token"))


async def get_google_credentials() -> Optional[GoogleCredentials]:
    row = await db.google_oauth.find_one({"key": GOOGLE_OAUTH_KEY})
    if not row or not row.get("refresh_token"):
        return None
    creds = GoogleCredentials(
        token=row.get("access_token"),
        refresh_token=row.get("refresh_token"),
        token_uri="https://oauth2.googleapis.com/token",
        client_id=GOOGLE_CLIENT_ID,
        client_secret=GOOGLE_CLIENT_SECRET,
        scopes=GOOGLE_SCOPES,
    )
    if creds.expired and creds.refresh_token:
        try:
            creds.refresh(GoogleAuthRequest())
            await db.google_oauth.update_one(
                {"key": GOOGLE_OAUTH_KEY},
                {"$set": {"access_token": creds.token, "updated_at": now_utc().isoformat()}},
            )
        except Exception as e:
            logger.error(f"[GOOGLE] token refresh failed: {e}")
            return None
    return creds


def create_meet_event_sync(
    creds: GoogleCredentials,
    summary: str,
    description: str,
    start_utc: datetime,
    duration_min: int,
    attendee_emails: list,
    client_tz: str = "UTC",
) -> dict:
    """Create a Google Calendar event with conferenceData -> real Meet link."""
    service = build_google_service("calendar", "v3", credentials=creds, cache_discovery=False)
    end_utc = start_utc + timedelta(minutes=duration_min)
    event_body = {
        "summary": summary,
        "description": description,
        "start": {"dateTime": start_utc.astimezone(timezone.utc).isoformat(), "timeZone": "UTC"},
        "end": {"dateTime": end_utc.astimezone(timezone.utc).isoformat(), "timeZone": "UTC"},
        "attendees": [{"email": e} for e in attendee_emails if e],
        "conferenceData": {
            "createRequest": {
                "requestId": new_id(),
                "conferenceSolutionKey": {"type": "hangoutsMeet"},
            }
        },
        "reminders": {
            "useDefault": False,
            "overrides": [
                {"method": "email", "minutes": 24 * 60},
                {"method": "popup", "minutes": 60},
            ],
        },
    }
    return (
        service.events()
        .insert(
            calendarId="primary",
            body=event_body,
            conferenceDataVersion=1,
            sendUpdates="all",
        )
        .execute()
    )


@api.get("/google/status")
async def google_status(_: dict = Depends(require_admin)):
    connected = await google_is_connected()
    row = await db.google_oauth.find_one({"key": GOOGLE_OAUTH_KEY}) if connected else None
    return {
        "configured": bool(GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET and GOOGLE_REDIRECT_URI),
        "connected": connected,
        "account": row.get("email") if row else None,
        "connected_at": row.get("created_at") if row else None,
        "redirect_uri": GOOGLE_REDIRECT_URI,
    }


@api.post("/google/disconnect")
async def google_disconnect(_: dict = Depends(require_admin)):
    await db.google_oauth.delete_one({"key": GOOGLE_OAUTH_KEY})
    return {"ok": True}


# ---------------------------------------------------------------------------
# WhatsApp Group Links (per internship domain)
# ---------------------------------------------------------------------------

@api.get("/admin/whatsapp-groups")
async def list_whatsapp_groups(_: dict = Depends(require_admin)):
    rows = await db.whatsapp_groups.find({}, {"_id": 0}).sort("domain", 1).to_list(500)
    return rows


@api.post("/admin/whatsapp-groups")
async def create_whatsapp_group(payload: WhatsAppGroupIn, _: dict = Depends(require_admin)):
    domain = payload.domain.strip()
    if not domain:
        raise HTTPException(400, "Domain is required")
    if not payload.group_link.startswith("http"):
        raise HTTPException(400, "Group link must be a full URL (https://chat.whatsapp.com/...)")
    doc = {
        "id": new_id(),
        "domain": domain,
        "group_link": payload.group_link.strip(),
        "note": payload.note,
        "created_at": now_utc().isoformat(),
    }
    await db.whatsapp_groups.update_one(
        {"domain": domain},
        {"$set": doc},
        upsert=True,
    )
    return doc


@api.delete("/admin/whatsapp-groups/{group_id}")
async def delete_whatsapp_group(group_id: str, _: dict = Depends(require_admin)):
    await db.whatsapp_groups.delete_one({"id": group_id})
    return {"ok": True}


@api.get("/oauth/calendar/start")
async def google_oauth_start(_: dict = Depends(require_admin)):
    if not (GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET and GOOGLE_REDIRECT_URI):
        raise HTTPException(400, "Google OAuth is not configured on the server.")
    state = secrets.token_urlsafe(24)
    await db.google_oauth_states.insert_one({"state": state, "created_at": now_utc().isoformat()})
    # Build auth URL manually (no PKCE — we're a confidential web client with client_secret)
    from urllib.parse import urlencode
    params = {
        "client_id": GOOGLE_CLIENT_ID,
        "redirect_uri": GOOGLE_REDIRECT_URI,
        "response_type": "code",
        "scope": " ".join(GOOGLE_SCOPES),
        "access_type": "offline",
        "include_granted_scopes": "true",
        "prompt": "consent",
        "state": state,
    }
    auth_url = "https://accounts.google.com/o/oauth2/v2/auth?" + urlencode(params)
    return {"authorization_url": auth_url}


@api.get("/oauth/calendar/callback")
async def google_oauth_callback(code: Optional[str] = None, state: Optional[str] = None, error: Optional[str] = None):
    """Public callback hit by Google after the admin authorizes."""
    frontend = os.environ.get("FRONTEND_URL", "").rstrip("/")
    admin_integrations = f"{frontend}/manage-cwt-portal-2026/integrations"
    if error:
        return RedirectResponse(f"{admin_integrations}?google_error={error}")
    if not code or not state:
        return RedirectResponse(f"{admin_integrations}?google_error=missing_code")
    valid = await db.google_oauth_states.find_one_and_delete({"state": state})
    if not valid:
        return RedirectResponse(f"{admin_integrations}?google_error=invalid_state")

    try:
        token_resp = http_client.post(
            "https://oauth2.googleapis.com/token",
            data={
                "code": code,
                "client_id": GOOGLE_CLIENT_ID,
                "client_secret": GOOGLE_CLIENT_SECRET,
                "redirect_uri": GOOGLE_REDIRECT_URI,
                "grant_type": "authorization_code",
            },
            timeout=10,
        ).json()
        if "access_token" not in token_resp:
            logger.error(f"[GOOGLE] token exchange failed: {token_resp}")
            return RedirectResponse(f"{admin_integrations}?google_error=token_exchange")

        userinfo = http_client.get(
            "https://www.googleapis.com/oauth2/v2/userinfo",
            headers={"Authorization": f"Bearer {token_resp['access_token']}"},
            timeout=10,
        ).json()
        email = userinfo.get("email", "")

        await db.google_oauth.update_one(
            {"key": GOOGLE_OAUTH_KEY},
            {
                "$set": {
                    "key": GOOGLE_OAUTH_KEY,
                    "email": email,
                    "access_token": token_resp.get("access_token"),
                    "refresh_token": token_resp.get("refresh_token"),
                    "token_type": token_resp.get("token_type"),
                    "expiry": token_resp.get("expires_in"),
                    "scope": token_resp.get("scope"),
                    "created_at": now_utc().isoformat(),
                }
            },
            upsert=True,
        )
        return RedirectResponse(f"{admin_integrations}?google=connected&email={email}")
    except Exception as e:
        logger.exception(f"[GOOGLE] callback error: {e}")
        return RedirectResponse(f"{admin_integrations}?google_error=server")


# ---------------------------------------------------------------------------
# Internship Applications
# ---------------------------------------------------------------------------

@api.post("/internships/apply")
async def apply_internship(payload: InternshipApplicationIn, request: Request):
    ip = client_ip(request)
    if payload.website_url:
        logger.info(f"[HONEYPOT] blocked internship apply from {ip}")
        return {"ok": True, "application_id": "BLOCKED", "application": {}}
    if not rate_limit(f"intern:{ip}", 3, 300):  # 3 per 5 minutes
        raise HTTPException(429, "Too many applications. Please wait before trying again.")

    app_id = "CWT-INT-" + datetime.now(timezone.utc).strftime("%y%m") + "-" + new_id()[:6].upper()
    doc = payload.model_dump(exclude={"website_url"})
    doc["id"] = new_id()
    doc["application_id"] = app_id
    doc["status"] = "pending"
    doc["created_at"] = now_utc().isoformat()
    await db.internship_applications.insert_one(doc)

    # Lookup WhatsApp group link for this domain
    wa = await db.whatsapp_groups.find_one({"domain": payload.domain})
    wa_link = wa.get("group_link") if wa else None
    wa_block = ""
    if wa_link:
        wa_block = (
            f"<div style='background:#e7f5e8;border-left:3px solid #25D366;padding:14px 18px;margin:14px 0;'>"
            f"<div style='font-size:11px;text-transform:uppercase;letter-spacing:0.15em;color:#15803d;'>WhatsApp Group · {payload.domain}</div>"
            f"<a href='{wa_link}' style='color:#15803d;font-weight:600;word-break:break-all;'>{wa_link}</a>"
            f"<div style='font-size:12px;color:#475569;margin-top:6px;'>Join now to receive onboarding instructions, internship guidelines &amp; meet your cohort.</div>"
            f"</div>"
        )

    intern_client_html = (
        f"<p>Hi {payload.name},</p>"
        f"<p>Welcome! Your application for the <b>{payload.domain}</b> internship at Chand Web Technology has been received and logged.</p>"
        f"<div style='background:#f9fafb;border-left:3px solid #002FA7;padding:14px 18px;margin:14px 0;'>"
        f"<div style='font-size:11px;text-transform:uppercase;letter-spacing:0.15em;color:#6b7280;'>Your application ID</div>"
        f"<div style='font-family:Menlo,monospace;font-size:18px;font-weight:700;color:#0A0A0A;margin-top:4px;'>{app_id}</div>"
        f"</div>"
        f"{wa_block}"
        f"<p><b>What happens next:</b></p>"
        f"<ul style='padding-left:20px;'>"
        f"<li>Our internship team reviews your application within <b>48 hours</b>.</li>"
        f"<li>You'll receive onboarding instructions &amp; internship guidelines from <b>{INTERNSHIP_EMAIL}</b>.</li>"
        f"<li>Shortlisted candidates get a 15-minute intro call.</li>"
        f"</ul>"
        f"<p style='margin-top:24px;color:#6b7280;font-size:13px;'>— Internship Team, Chand Web Technology</p>"
    )
    send_email_async(
        payload.email,
        f"Application received — {payload.domain} Internship · {app_id}",
        render_email_template(
            title="Welcome to Chand Web Technology",
            preheader=f"Your {payload.domain} internship application has been received.",
            body_html=intern_client_html,
            cta_label="Verify your application later",
            cta_url=f"{os.environ.get('FRONTEND_URL','')}/verify-certificate?id={app_id}",
        ),
    )
    intern_admin_html = (
        f"<p>A new internship application has been submitted.</p>"
        f"<table cellspacing='0' cellpadding='8' style='border-collapse:collapse;width:100%;margin-top:8px;font-size:14px;'>"
        f"<tr><td style='background:#f9fafb;width:130px;color:#6b7280;'>App ID</td><td><b>{app_id}</b></td></tr>"
        f"<tr><td style='background:#f9fafb;color:#6b7280;'>Name</td><td>{payload.name}</td></tr>"
        f"<tr><td style='background:#f9fafb;color:#6b7280;'>Email</td><td>{payload.email}</td></tr>"
        f"<tr><td style='background:#f9fafb;color:#6b7280;'>Phone</td><td>{payload.phone}</td></tr>"
        f"<tr><td style='background:#f9fafb;color:#6b7280;'>College</td><td>{payload.college}</td></tr>"
        f"<tr><td style='background:#f9fafb;color:#6b7280;'>Degree / Year</td><td>{payload.degree} · {payload.year}</td></tr>"
        f"<tr><td style='background:#f9fafb;color:#6b7280;'>Domain</td><td>{payload.domain}</td></tr>"
        f"<tr><td style='background:#f9fafb;color:#6b7280;'>LinkedIn</td><td>{payload.linkedin or '-'}</td></tr>"
        f"<tr><td style='background:#f9fafb;color:#6b7280;'>GitHub</td><td>{payload.github or '-'}</td></tr>"
        f"<tr><td style='background:#f9fafb;color:#6b7280;'>Resume</td><td>{payload.resume_url or '-'}</td></tr>"
        f"</table>"
    )
    send_email_async(
        INTERNSHIP_EMAIL,
        f"New intern — {payload.name} · {payload.domain} · {app_id}",
        render_email_template(
            title="New internship application",
            preheader=f"{payload.name} applied for {payload.domain}.",
            body_html=intern_admin_html,
            cta_label="Open admin panel",
            cta_url=f"{os.environ.get('FRONTEND_URL','')}/admin/internships",
        ),
    )
    doc.pop("_id", None)
    return {"ok": True, "application_id": app_id, "application": doc}


@api.get("/admin/internships")
async def list_internships(_: dict = Depends(require_admin)):
    rows = await db.internship_applications.find({}, {"_id": 0}).sort("created_at", -1).to_list(2000)
    return rows


@api.patch("/admin/internships/{aid}")
async def update_internship(aid: str, body: dict, _: dict = Depends(require_admin)):
    allowed = {k: v for k, v in body.items() if k in ("status",)}
    if not allowed:
        raise HTTPException(400, "No valid fields")
    await db.internship_applications.update_one({"id": aid}, {"$set": allowed})
    return {"ok": True}


# ---------------------------------------------------------------------------
# Certificates
# ---------------------------------------------------------------------------

async def get_cert_pricing() -> dict:
    """Read the configurable certificate pricing settings (admin-managed)."""
    doc = await db.app_settings.find_one({"key": "certificate_pricing"}, {"_id": 0})
    if not doc:
        return dict(DEFAULT_CERT_PRICING)
    return {
        "amount_inr": int(doc.get("amount_inr") or DEFAULT_CERT_PRICING["amount_inr"]),
        "currency": doc.get("currency") or DEFAULT_CERT_PRICING["currency"],
        "title": doc.get("title") or DEFAULT_CERT_PRICING["title"],
        "subtitle": doc.get("subtitle") or DEFAULT_CERT_PRICING["subtitle"],
        "features": doc.get("features") or DEFAULT_CERT_PRICING["features"],
    }


@api.get("/settings/certificate-pricing")
async def public_cert_pricing():
    pricing = await get_cert_pricing()
    return {**pricing, "razorpay_key_id": RAZORPAY_KEY_ID}


@api.get("/admin/settings/certificate-pricing")
async def admin_cert_pricing(_: dict = Depends(require_admin)):
    return await get_cert_pricing()


@api.put("/admin/settings/certificate-pricing")
async def update_cert_pricing(payload: CertificatePricingIn, _: dict = Depends(require_admin)):
    data = payload.model_dump()
    data["updated_at"] = now_utc().isoformat()
    await db.app_settings.update_one(
        {"key": "certificate_pricing"},
        {"$set": data, "$setOnInsert": {"key": "certificate_pricing", "created_at": data["updated_at"]}},
        upsert=True,
    )
    return {"ok": True}


# ---------------------------------------------------------------------------
# Legal pages (Terms & Privacy) — admin editable
# ---------------------------------------------------------------------------

LEGAL_SLUGS = {"terms", "privacy"}

DEFAULT_LEGAL = {
    "terms": {
        "title": "Terms & Conditions",
        "content": (
            "<h2>1. Acceptance of Terms</h2>"
            "<p>By accessing or using the services provided by Chand Web Technology Private Limited "
            "(\"Company\", \"we\", \"us\"), you agree to be bound by these Terms & Conditions.</p>"
            "<h2>2. Services</h2>"
            "<p>We provide software development, web design, internship programs, and related "
            "consulting services. The scope of every engagement is documented separately in a "
            "proposal or statement of work.</p>"
            "<h2>3. Payments</h2>"
            "<p>Fees, milestones, and refund policy are governed by the specific agreement signed "
            "between you and the Company. Online payments are processed via Razorpay.</p>"
            "<h2>4. Intellectual Property</h2>"
            "<p>All trademarks, logos and content on this website are the property of Chand Web "
            "Technology Private Limited unless otherwise stated.</p>"
            "<h2>5. Limitation of Liability</h2>"
            "<p>To the maximum extent permitted by law, the Company shall not be liable for any "
            "indirect, incidental or consequential damages arising out of the use of our services.</p>"
            "<h2>6. Governing Law</h2>"
            "<p>These terms are governed by the laws of India. Disputes shall be subject to the "
            "exclusive jurisdiction of the courts at Bengaluru, Karnataka.</p>"
            "<h2>7. Contact</h2>"
            "<p>For any questions about these Terms, please email "
            "<a href=\"mailto:chandru@chandwebtechnology.com\">chandru@chandwebtechnology.com</a>.</p>"
        ),
    },
    "privacy": {
        "title": "Privacy Policy",
        "content": (
            "<h2>1. Information We Collect</h2>"
            "<p>We collect information you provide directly (such as name, email, phone, and "
            "details submitted via forms) and basic technical data (IP address, device, pages "
            "viewed) for analytics and security.</p>"
            "<h2>2. How We Use Information</h2>"
            "<p>Your information is used to respond to enquiries, deliver services, send "
            "transactional emails, issue certificates, and improve our offerings. We never sell "
            "your personal data.</p>"
            "<h2>3. Cookies</h2>"
            "<p>We use first-party cookies for session management and analytics. You may disable "
            "cookies via your browser settings, but some features may not work as expected.</p>"
            "<h2>4. Third-Party Services</h2>"
            "<p>We rely on trusted processors such as Razorpay (payments), Google (calendar / "
            "authentication), and SMTP providers (email). They process data only as needed.</p>"
            "<h2>5. Data Retention</h2>"
            "<p>We retain personal data only as long as necessary for the purposes for which it "
            "was collected, or as required by law.</p>"
            "<h2>6. Your Rights</h2>"
            "<p>You may request access, correction, or deletion of your personal data by writing "
            "to <a href=\"mailto:chandru@chandwebtechnology.com\">chandru@chandwebtechnology.com</a>.</p>"
            "<h2>7. Updates</h2>"
            "<p>This policy may be updated from time to time. The latest version is always "
            "available on this page.</p>"
        ),
    },
}


def _sanitize_legal_html(html: str) -> str:
    """Sanitize admin-submitted HTML for legal pages."""
    allowed_tags = [
        "p", "br", "strong", "em", "u", "s", "ul", "ol", "li", "a",
        "h1", "h2", "h3", "h4", "blockquote", "code", "pre", "hr",
        "table", "thead", "tbody", "tr", "th", "td", "span", "div",
    ]
    allowed_attrs = {
        "a": ["href", "title", "target", "rel"],
        "span": ["style"],
        "div": ["style"],
        "*": ["class"],
    }
    return bleach.clean(
        html or "",
        tags=allowed_tags,
        attributes=allowed_attrs,
        protocols=["http", "https", "mailto", "tel"],
        strip=True,
    )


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


@api.get("/legal/{slug}")
async def public_get_legal(slug: str):
    if slug not in LEGAL_SLUGS:
        raise HTTPException(status_code=404, detail="Not found")
    return await _get_legal_doc(slug)


@api.get("/admin/legal/{slug}")
async def admin_get_legal(slug: str, _: dict = Depends(require_admin)):
    if slug not in LEGAL_SLUGS:
        raise HTTPException(status_code=404, detail="Not found")
    return await _get_legal_doc(slug)


@api.put("/admin/legal/{slug}")
async def admin_update_legal(slug: str, payload: LegalPageIn, _: dict = Depends(require_admin)):
    if slug not in LEGAL_SLUGS:
        raise HTTPException(status_code=404, detail="Not found")
    sanitized = _sanitize_legal_html(payload.content)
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


def _strip_private_cert_fields(cert: dict) -> dict:
    """When a cert is locked (unpaid), expose only the bare minimum needed for
    the payment landing page — no private student details."""
    return {
        "certificate_id": cert.get("certificate_id"),
        "domain": cert.get("domain"),
        "duration": cert.get("duration"),
        "issue_date": cert.get("issue_date"),
        "completion_date": cert.get("completion_date"),
        "student_name_masked": _mask_name(cert.get("student_name") or ""),
    }


def _mask_name(name: str) -> str:
    if not name:
        return ""
    parts = name.split()
    return " ".join(p[0] + "•" * max(len(p) - 1, 1) for p in parts)


@api.get("/certificates/verify")
async def verify_certificate(cert_id: Optional[str] = None, name: Optional[str] = None):
    if not cert_id and not name:
        raise HTTPException(400, "Provide cert_id or name")
    q = {}
    if cert_id:
        q["certificate_id"] = cert_id.upper().strip()
    if name:
        q["student_name"] = {"$regex": re.escape(name.strip()), "$options": "i"}
    cert = await db.certificates.find_one(q, {"_id": 0})
    if not cert:
        return {"verified": False}

    # Locked (payment required but not yet paid) — hide private details and
    # return a payment-page payload instead.
    if cert.get("require_payment") and not cert.get("paid"):
        pricing = await get_cert_pricing()
        return {
            "verified": False,
            "locked": True,
            "certificate": _strip_private_cert_fields(cert),
            "pricing": pricing,
        }

    return {"verified": True, "certificate": cert}


@api.post("/admin/certificates")
async def create_certificate(payload: CertificateIn, _: dict = Depends(require_admin)):
    # Resolve certificate_id with preference: offer_id → application_id → auto
    offer = None
    if payload.offer_id:
        offer = await db.offer_letters.find_one({"offer_id": payload.offer_id})
        if not offer:
            raise HTTPException(404, "Offer letter not found")
        existing = await db.certificates.find_one({"offer_id": payload.offer_id})
        if existing:
            raise HTTPException(409, "A certificate already exists for this offer letter")

    if payload.application_id:
        existing = await db.certificates.find_one({"certificate_id": payload.application_id})
        if existing:
            raise HTTPException(409, "A certificate already exists for this application")
        cert_id = payload.application_id
    elif offer and offer.get("application_id"):
        # Inherit certificate_id from the underlying application when present
        cert_id = offer["application_id"]
        existing = await db.certificates.find_one({"certificate_id": cert_id})
        if existing:
            raise HTTPException(409, "A certificate already exists for this application")
    else:
        year = datetime.now(timezone.utc).strftime("%Y")
        count = await db.certificates.count_documents({"certificate_id": {"$regex": f"^CWT{year}-"}}) + 1
        cert_id = f"CWT{year}-{count:04d}"

    pricing = await get_cert_pricing()

    doc = payload.model_dump()
    doc["id"] = new_id()
    doc["certificate_id"] = cert_id
    doc["issue_date"] = now_utc().date().isoformat()
    doc["created_at"] = now_utc().isoformat()
    doc["paid"] = False
    doc["amount_inr"] = pricing["amount_inr"]
    doc["currency"] = pricing["currency"]
    if offer:
        doc.setdefault("application_id", offer.get("application_id"))
    await db.certificates.insert_one(doc)

    # Update internship application status if linked
    target_app_id = doc.get("application_id")
    if target_app_id:
        await db.internship_applications.update_one(
            {"application_id": target_app_id},
            {"$set": {"status": "certificate_issued", "certificate_id": cert_id}},
        )

    # Send the "your certificate is ready" email. We deliberately do NOT mention
    # payment here — the student just sees a friendly congratulations + a link
    # to view their certificate. The pay-to-unlock copy lives on the verify page.
    if payload.student_email:
        view_url = f"{os.environ.get('FRONTEND_URL','')}/verify-certificate?id={cert_id}"
        extras = []
        if payload.letter_recommendation:
            extras.append("Letter of Recommendation")
        if payload.letter_appreciation:
            extras.append("Letter of Appreciation")
        extras_html = ""
        if extras:
            extras_html = "<p style='margin-top:8px;'>We've also enclosed: <b>" + " &amp; ".join(extras) + "</b>.</p>"
        cert_html = (
            f"<p>Congratulations, <b>{payload.student_name}</b>!</p>"
            f"<p>You've successfully completed the <b>{payload.domain}</b> internship at Chand Web Technology. Your verifiable completion certificate is ready and waiting for you.</p>"
            f"<div style='background:#f9fafb;border-left:3px solid #E53935;padding:14px 18px;margin:14px 0;'>"
            f"<div style='font-size:11px;text-transform:uppercase;letter-spacing:0.15em;color:#6b7280;'>Certificate ID</div>"
            f"<div style='font-family:Menlo,monospace;font-size:18px;font-weight:700;color:#0A0A0A;margin-top:4px;'>{cert_id}</div>"
            f"</div>"
            f"{extras_html}"
            f"<p>Click the button below to view your certificate and download the PDF.</p>"
        )
        send_email_async(
            payload.student_email,
            f"Your certificate is ready — {cert_id}",
            render_email_template(
                title="Your certificate is ready",
                preheader=f"View and download your {payload.domain} completion certificate.",
                body_html=cert_html,
                cta_label="View your certificate",
                cta_url=view_url,
            ),
        )
    doc.pop("_id", None)
    return doc


@api.get("/admin/certificates")
async def list_certificates(_: dict = Depends(require_admin)):
    rows = await db.certificates.find({}, {"_id": 0}).sort("created_at", -1).to_list(2000)
    return rows


@api.delete("/admin/certificates/{cid}")
async def delete_certificate(cid: str, _: dict = Depends(require_admin)):
    await db.certificates.delete_one({"id": cid})
    return {"ok": True}


@api.post("/admin/certificates/{cid}/mark-paid")
async def admin_mark_paid(cid: str, _: dict = Depends(require_admin)):
    """Manual override for offline / cash payments — also emails the PDF."""
    cert = await db.certificates.find_one({"id": cid})
    if not cert:
        raise HTTPException(404, "Certificate not found")
    await db.certificates.update_one(
        {"id": cid},
        {"$set": {"paid": True, "paid_at": now_utc().isoformat(), "payment_method": "manual"}},
    )
    if cert.get("student_email"):
        latest = await db.certificates.find_one({"id": cid}) or cert
        attachments = []
        pdf_bytes = await build_certificate_pdf(latest, os.environ.get("FRONTEND_URL", ""))
        if pdf_bytes:
            safe_name = re.sub(r"[^A-Za-z0-9_-]+", "_", cert.get("student_name") or "student")
            attachments.append({
                "filename": f"Certificate_{safe_name}_{cert.get('certificate_id')}.pdf",
                "mime": "application/pdf",
                "content": pdf_bytes,
            })
        cert_html = (
            f"<p>Hi <b>{cert.get('student_name')}</b>,</p>"
            f"<p>Your verifiable completion certificate for the <b>{cert.get('domain')}</b> internship is attached to this email as a PDF.</p>"
            f"<div style='background:#f9fafb;border-left:3px solid #16a34a;padding:14px 18px;margin:14px 0;'>"
            f"<div style='font-size:11px;text-transform:uppercase;letter-spacing:0.15em;color:#6b7280;'>Certificate ID</div>"
            f"<div style='font-family:Menlo,monospace;font-size:18px;font-weight:700;color:#0A0A0A;margin-top:4px;'>{cert.get('certificate_id')}</div>"
            f"</div>"
            f"<p>You can also view and re-download it at any time from the public verification portal.</p>"
        )
        send_email_async(
            cert["student_email"],
            f"Your certificate · {cert.get('certificate_id')}",
            render_email_template(
                title="Your certificate is here",
                preheader="Your verifiable completion certificate is attached.",
                body_html=cert_html,
                cta_label="View your certificate",
                cta_url=f"{os.environ.get('FRONTEND_URL','')}/verify-certificate?id={cert.get('certificate_id')}",
            ),
            attachments=attachments,
        )
    return {"ok": True}


# ---------------------------------------------------------------------------
# Public certificate PDF download — only when unlocked (paid OR free-tier)
# ---------------------------------------------------------------------------

@api.get("/certificates/{cert_id}/pdf")
async def download_certificate_pdf(cert_id: str):
    cid = (cert_id or "").upper().strip()
    cert = await db.certificates.find_one({"certificate_id": cid})
    if not cert:
        raise HTTPException(404, "Certificate not found")
    if cert.get("require_payment") and not cert.get("paid"):
        raise HTTPException(402, "Certificate is locked — payment required")
    pdf_bytes = await build_certificate_pdf(cert, os.environ.get("FRONTEND_URL", ""))
    if not pdf_bytes:
        raise HTTPException(500, "Certificate template not configured")
    safe_name = re.sub(r"[^A-Za-z0-9_-]+", "_", cert.get("student_name") or "student")
    filename = f"Certificate_{safe_name}_{cid}.pdf"
    from fastapi.responses import Response as FastAPIResponse
    return FastAPIResponse(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


# Admin can download/print any offer letter as PDF on demand
@api.get("/admin/offer-letters/{letter_id}/pdf")
async def admin_download_offer_pdf(letter_id: str, _: dict = Depends(require_admin)):
    offer = await db.offer_letters.find_one({"id": letter_id})
    if not offer:
        raise HTTPException(404, "Offer letter not found")
    pdf_bytes = await build_offer_letter_pdf(offer, os.environ.get("FRONTEND_URL", ""))
    if not pdf_bytes:
        raise HTTPException(500, "Offer letter template not configured")
    safe_name = re.sub(r"[^A-Za-z0-9_-]+", "_", offer.get("student_name") or "student")
    filename = f"OfferLetter_{safe_name}_{offer.get('offer_id')}.pdf"
    from fastapi.responses import Response as FastAPIResponse
    return FastAPIResponse(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


# ---------------------------------------------------------------------------
# Pipeline helper endpoints
# ---------------------------------------------------------------------------

@api.get("/admin/internships/eligible-for-offer-letter")
async def eligible_for_offer_letter(_: dict = Depends(require_admin)):
    """Internship applications that haven't been issued an offer letter yet."""
    issued = await db.offer_letters.find(
        {"application_id": {"$ne": None}}, {"_id": 0, "application_id": 1}
    ).to_list(5000)
    issued_ids = {o["application_id"] for o in issued if o.get("application_id")}
    rows = await db.internship_applications.find({}, {"_id": 0}).sort("created_at", -1).to_list(5000)
    return [r for r in rows if r.get("application_id") not in issued_ids]


@api.get("/admin/offer-letters/eligible-for-certificate")
async def eligible_for_certificate(_: dict = Depends(require_admin)):
    """Offer letters that haven't been turned into a certificate yet."""
    issued = await db.certificates.find(
        {"offer_id": {"$ne": None}}, {"_id": 0, "offer_id": 1}
    ).to_list(5000)
    issued_offer_ids = {c["offer_id"] for c in issued if c.get("offer_id")}
    rows = await db.offer_letters.find({}, {"_id": 0}).sort("created_at", -1).to_list(5000)
    return [r for r in rows if r.get("offer_id") not in issued_offer_ids]


# ---------------------------------------------------------------------------
# Razorpay payments — for unlocking certificates
# ---------------------------------------------------------------------------

@api.post("/payments/create-order")
async def create_payment_order(payload: PaymentOrderIn, request: Request):
    if not razorpay_client:
        raise HTTPException(503, "Payments are not configured")
    cert = await db.certificates.find_one({"certificate_id": payload.certificate_id.upper().strip()})
    if not cert:
        raise HTTPException(404, "Certificate not found")
    if cert.get("paid"):
        return {"already_paid": True}

    pricing = await get_cert_pricing()
    amount_paise = int(pricing["amount_inr"]) * 100

    receipt = ("CWT-" + payload.certificate_id)[:40]
    order = razorpay_client.order.create({
        "amount": amount_paise,
        "currency": pricing["currency"],
        "receipt": receipt,
        "notes": {
            "certificate_id": cert["certificate_id"],
            "student_name": cert.get("student_name", ""),
            "domain": cert.get("domain", ""),
        },
    })
    # Track the order on the cert document so /verify can be quickly reconciled
    await db.certificates.update_one(
        {"id": cert["id"]},
        {"$set": {"razorpay_order_id": order["id"], "order_created_at": now_utc().isoformat()}},
    )
    return {
        "order_id": order["id"],
        "amount": order["amount"],
        "currency": order["currency"],
        "key_id": RAZORPAY_KEY_ID,
        "certificate_id": cert["certificate_id"],
        "student_name": cert.get("student_name", ""),
        "student_email": cert.get("student_email", ""),
    }


@api.post("/payments/verify")
async def verify_payment(payload: PaymentVerifyIn):
    if not razorpay_client:
        raise HTTPException(503, "Payments are not configured")
    cert = await db.certificates.find_one({"certificate_id": payload.certificate_id.upper().strip()})
    if not cert:
        raise HTTPException(404, "Certificate not found")
    # HMAC SHA256 verification per Razorpay spec
    body = f"{payload.razorpay_order_id}|{payload.razorpay_payment_id}".encode("utf-8")
    expected = hmac.new(
        RAZORPAY_KEY_SECRET.encode("utf-8"), body, hashlib.sha256
    ).hexdigest()
    if not hmac.compare_digest(expected, payload.razorpay_signature):
        raise HTTPException(400, "Payment signature verification failed")

    await db.certificates.update_one(
        {"id": cert["id"]},
        {
            "$set": {
                "paid": True,
                "paid_at": now_utc().isoformat(),
                "razorpay_payment_id": payload.razorpay_payment_id,
                "razorpay_signature": payload.razorpay_signature,
                "payment_method": "razorpay",
            }
        },
    )

    # Confirmation email — attach the certificate PDF
    if cert.get("student_email"):
        cert_html = (
            f"<p>Hi <b>{cert.get('student_name')}</b>,</p>"
            f"<p>Your verifiable completion certificate for the <b>{cert.get('domain')}</b> internship at Chand Web Technology is attached to this email as a PDF.</p>"
            f"<div style='background:#f9fafb;border-left:3px solid #16a34a;padding:14px 18px;margin:14px 0;'>"
            f"<div style='font-size:11px;text-transform:uppercase;letter-spacing:0.15em;color:#6b7280;'>Certificate ID</div>"
            f"<div style='font-family:Menlo,monospace;font-size:18px;font-weight:700;color:#0A0A0A;margin-top:4px;'>{cert.get('certificate_id')}</div>"
            f"</div>"
            f"<p>You can also view and re-download your certificate any time using the verification link below — anyone with the link can confirm its authenticity.</p>"
        )
        # Re-read the updated cert document so the PDF reflects paid + dates
        latest = await db.certificates.find_one({"id": cert["id"]}) or cert
        attachments = []
        pdf_bytes = await build_certificate_pdf(latest, os.environ.get("FRONTEND_URL", ""))
        if pdf_bytes:
            safe_name = re.sub(r"[^A-Za-z0-9_-]+", "_", cert.get("student_name") or "student")
            attachments.append({
                "filename": f"Certificate_{safe_name}_{cert.get('certificate_id')}.pdf",
                "mime": "application/pdf",
                "content": pdf_bytes,
            })

        send_email_async(
            cert["student_email"],
            f"Your certificate · {cert.get('certificate_id')}",
            render_email_template(
                title="Your certificate is here",
                preheader="Your verifiable completion certificate is attached.",
                body_html=cert_html,
                cta_label="View your certificate",
                cta_url=f"{os.environ.get('FRONTEND_URL','')}/verify-certificate?id={cert.get('certificate_id')}",
            ),
            attachments=attachments,
        )
    return {"ok": True, "certificate_id": cert.get("certificate_id")}


@api.post("/payments/webhook")
async def razorpay_webhook(request: Request):
    """Optional webhook for redundancy — Razorpay POSTs payment events here."""
    payload_bytes = await request.body()
    signature = request.headers.get("X-Razorpay-Signature", "")
    if RAZORPAY_WEBHOOK_SECRET:
        expected = hmac.new(
            RAZORPAY_WEBHOOK_SECRET.encode("utf-8"), payload_bytes, hashlib.sha256
        ).hexdigest()
        if not hmac.compare_digest(expected, signature):
            raise HTTPException(400, "Invalid webhook signature")
    try:
        import json as _json
        event = _json.loads(payload_bytes.decode("utf-8"))
        if event.get("event") in ("payment.captured", "order.paid"):
            payment = event.get("payload", {}).get("payment", {}).get("entity", {})
            notes = payment.get("notes", {})
            cert_id = notes.get("certificate_id")
            if cert_id:
                await db.certificates.update_one(
                    {"certificate_id": cert_id},
                    {"$set": {
                        "paid": True,
                        "paid_at": now_utc().isoformat(),
                        "razorpay_payment_id": payment.get("id"),
                        "payment_method": "razorpay-webhook",
                    }},
                )
    except Exception as e:
        logger.warning(f"webhook parse failed: {e}")
    return {"received": True}


# ---------------------------------------------------------------------------
# Blog
# ---------------------------------------------------------------------------

@api.get("/blog")
async def list_blog(category: Optional[str] = None):
    q = {"is_published": True}
    if category:
        q["category"] = category
    rows = await db.blog_posts.find(q, {"_id": 0}).sort("created_at", -1).to_list(500)
    return rows


@api.get("/blog/{slug}")
async def get_post(slug: str):
    p = await db.blog_posts.find_one({"slug": slug, "is_published": True}, {"_id": 0})
    if not p:
        raise HTTPException(404, "Post not found")
    return p


@api.post("/admin/blog")
async def create_post(payload: BlogPostIn, _: dict = Depends(require_admin)):
    doc = payload.model_dump()
    doc["id"] = new_id()
    doc["slug"] = doc["slug"] or slugify(doc["title"])
    doc["content"] = sanitize_html(doc["content"])
    doc["created_at"] = now_utc().isoformat()
    await db.blog_posts.insert_one(doc)
    doc.pop("_id", None)
    return doc


@api.get("/admin/blog")
async def admin_list_blog(_: dict = Depends(require_admin)):
    rows = await db.blog_posts.find({}, {"_id": 0}).sort("created_at", -1).to_list(500)
    return rows


@api.put("/admin/blog/{post_id}")
async def update_post(post_id: str, payload: BlogPostIn, _: dict = Depends(require_admin)):
    data = payload.model_dump()
    if not data["slug"]:
        data["slug"] = slugify(data["title"])
    data["content"] = sanitize_html(data["content"])
    res = await db.blog_posts.update_one({"id": post_id}, {"$set": data})
    if res.matched_count == 0:
        raise HTTPException(404, "Not found")
    return {"ok": True}


@api.delete("/admin/blog/{post_id}")
async def delete_post(post_id: str, _: dict = Depends(require_admin)):
    await db.blog_posts.delete_one({"id": post_id})
    return {"ok": True}


# ---------------------------------------------------------------------------
# Document templates (certificate + offer letter)
# ---------------------------------------------------------------------------

@api.get("/admin/doc-templates/{tpl_type}")
async def get_doc_template(tpl_type: str, _: dict = Depends(require_admin)):
    if tpl_type not in ("certificate", "offer_letter"):
        raise HTTPException(400, "Invalid template type")
    doc = await db.doc_templates.find_one({"type": tpl_type}, {"_id": 0})
    if not doc:
        return {"type": tpl_type, "pages": []}
    return doc


@api.put("/admin/doc-templates/{tpl_type}")
async def save_doc_template(tpl_type: str, payload: DocTemplateIn, _: dict = Depends(require_admin)):
    if tpl_type != payload.type:
        raise HTTPException(400, "Type mismatch")
    if tpl_type not in ("certificate", "offer_letter"):
        raise HTTPException(400, "Invalid template type")
    data = payload.model_dump()
    # Enforce single page for certificates
    if tpl_type == "certificate" and data.get("svg_pages"):
        data["svg_pages"] = data["svg_pages"][:1]
    # Keep legacy `svg` in sync (first page's svg) so older readers still work
    if data.get("svg_pages"):
        first_svg = next((p.get("svg") for p in data["svg_pages"] if p.get("svg")), None)
        if first_svg and not data.get("svg"):
            data["svg"] = first_svg
    data["updated_at"] = now_utc().isoformat()
    await db.doc_templates.update_one(
        {"type": tpl_type},
        {"$set": data, "$setOnInsert": {"id": new_id(), "created_at": data["updated_at"]}},
        upsert=True,
    )
    return {"ok": True}


# ---------------------------------------------------------------------------
# Offer Letters
# ---------------------------------------------------------------------------

@api.get("/admin/offer-letters")
async def list_offer_letters(_: dict = Depends(require_admin)):
    rows = await db.offer_letters.find({}, {"_id": 0}).sort("created_at", -1).to_list(2000)
    return rows


@api.post("/admin/offer-letters")
async def create_offer_letter(payload: OfferLetterIn, _: dict = Depends(require_admin)):
    # If linked to an application, prevent duplicate offer letters per application
    if payload.application_id:
        existing = await db.offer_letters.find_one({"application_id": payload.application_id})
        if existing:
            raise HTTPException(409, "An offer letter already exists for this application")

    doc = payload.model_dump()
    doc["id"] = new_id()
    doc["offer_id"] = f"CWT-OL-{datetime.now(COMPANY_TZ).strftime('%Y%m')}-{secrets.token_hex(3).upper()}"
    doc["created_at"] = now_utc().isoformat()
    await db.offer_letters.insert_one(doc)

    # Move the linked application along the pipeline so it's no longer eligible
    if payload.application_id:
        await db.internship_applications.update_one(
            {"application_id": payload.application_id},
            {"$set": {"status": "offer_issued", "offer_id": doc["offer_id"]}},
        )

    # Notify the student (if email present) — attach the actual PDF
    if payload.student_email:
        ol_html = (
            f"<p>Hi <b>{payload.student_name}</b>,</p>"
            f"<p>Congratulations! Your offer letter for the <b>{payload.domain}</b> internship at Chand Web Technology has been generated and is attached to this email as a PDF.</p>"
            f"<div style='background:#f9fafb;border-left:3px solid #002FA7;padding:14px 18px;margin:14px 0;'>"
            f"<div style='font-size:11px;text-transform:uppercase;letter-spacing:0.15em;color:#6b7280;'>Offer ID</div>"
            f"<div style='font-family:Menlo,monospace;font-size:18px;font-weight:700;color:#0A0A0A;margin-top:4px;'>{doc['offer_id']}</div>"
            f"</div>"
            f"<p>Please review the attached letter carefully. After accepting, your internship onboarding details will follow. We're excited to have you on the team.</p>"
        )

        attachments = []
        pdf_bytes = await build_offer_letter_pdf(doc, os.environ.get("FRONTEND_URL", ""))
        if pdf_bytes:
            safe_name = re.sub(r"[^A-Za-z0-9_-]+", "_", payload.student_name) or "student"
            attachments.append({
                "filename": f"OfferLetter_{safe_name}_{doc['offer_id']}.pdf",
                "mime": "application/pdf",
                "content": pdf_bytes,
            })

        send_email_async(
            payload.student_email,
            f"Offer Letter — {payload.domain} Internship · {doc['offer_id']}",
            render_email_template(
                title="Your offer letter is ready",
                preheader=f"{payload.domain} internship offer letter is attached.",
                body_html=ol_html,
            ),
            attachments=attachments,
        )

    doc.pop("_id", None)
    return doc


@api.get("/admin/offer-letters/{letter_id}")
async def get_offer_letter(letter_id: str, _: dict = Depends(require_admin)):
    doc = await db.offer_letters.find_one({"id": letter_id}, {"_id": 0})
    if not doc:
        raise HTTPException(404, "Not found")
    return doc


@api.delete("/admin/offer-letters/{letter_id}")
async def delete_offer_letter(letter_id: str, _: dict = Depends(require_admin)):
    await db.offer_letters.delete_one({"id": letter_id})
    return {"ok": True}


# ---------------------------------------------------------------------------
# Testimonials & Team
# ---------------------------------------------------------------------------

@api.get("/testimonials")
async def list_testimonials():
    rows = await db.testimonials.find({}, {"_id": 0}).sort("created_at", -1).to_list(200)
    return rows


@api.post("/admin/testimonials")
async def create_testimonial(payload: TestimonialIn, _: dict = Depends(require_admin)):
    doc = payload.model_dump()
    doc["id"] = new_id()
    doc["created_at"] = now_utc().isoformat()
    await db.testimonials.insert_one(doc)
    doc.pop("_id", None)
    return doc


@api.delete("/admin/testimonials/{tid}")
async def delete_testimonial(tid: str, _: dict = Depends(require_admin)):
    await db.testimonials.delete_one({"id": tid})
    return {"ok": True}


@api.get("/team")
async def list_team():
    rows = await db.team.find({}, {"_id": 0}).sort("order", 1).to_list(100)
    return rows


@api.post("/admin/team")
async def create_team(payload: TeamMemberIn, _: dict = Depends(require_admin)):
    doc = payload.model_dump()
    doc["id"] = new_id()
    doc["created_at"] = now_utc().isoformat()
    await db.team.insert_one(doc)
    doc.pop("_id", None)
    return doc


@api.delete("/admin/team/{tid}")
async def delete_team(tid: str, _: dict = Depends(require_admin)):
    await db.team.delete_one({"id": tid})
    return {"ok": True}


# ---------------------------------------------------------------------------
# Visitor Tracking & Analytics
# ---------------------------------------------------------------------------

def _parse_geo(ip: str) -> dict:
    """Look up IP -> country/region/city via ipinfo.io. Returns empty dict on failure."""
    fallback = {"country": None, "region": None, "city": None, "loc": None}
    if not ip or ip in ("127.0.0.1", "0.0.0.0", "unknown", "localhost", "::1"):
        return fallback
    token = os.environ.get("IPINFO_TOKEN", "")
    if not token:
        return fallback
    try:
        import requests
        r = requests.get(
            f"https://ipinfo.io/{ip}/json",
            headers={"Authorization": f"Bearer {token}"},
            timeout=3,
        )
        if r.status_code == 200:
            d = r.json()
            return {
                "country": d.get("country"),
                "region": d.get("region"),
                "city": d.get("city"),
                "loc": d.get("loc"),
            }
    except Exception as e:
        logger.warning(f"[GEO] lookup failed for {ip}: {e}")
    return fallback


@api.post("/visitors/track")
async def track_visitor(payload: VisitorIn, request: Request):
    # Honor X-Forwarded-For (we're behind ingress)
    xff = request.headers.get("x-forwarded-for", "")
    ip = xff.split(",")[0].strip() if xff else (request.client.host if request.client else "0.0.0.0")
    geo = _parse_geo(ip)
    doc = payload.model_dump()
    doc["id"] = new_id()
    doc["ip"] = ip
    doc.update(geo)
    doc["user_agent"] = request.headers.get("user-agent", "")
    doc["created_at"] = now_utc().isoformat()
    await db.visitors.insert_one(doc)
    if payload.project_id:
        await db.projects.update_one({"id": payload.project_id}, {"$inc": {"views": 1}})
    return {"ok": True}


@api.get("/admin/visitors")
async def list_visitors(_: dict = Depends(require_admin), limit: int = 200, skip: int = 0):
    total = await db.visitors.count_documents({})
    rows = await db.visitors.find({}, {"_id": 0}).sort("created_at", -1).skip(skip).limit(limit).to_list(limit)
    return {"total": total, "rows": rows, "limit": limit, "skip": skip}


@api.get("/admin/analytics")
async def analytics(_: dict = Depends(require_admin)):
    total = await db.visitors.count_documents({})
    usa = await db.visitors.count_documents({"country": "US"})
    sessions = await db.visitors.aggregate([
        {"$group": {"_id": "$session_id", "count": {"$sum": 1}}},
    ]).to_list(10000)
    unique = len(sessions)
    returning = sum(1 for s in sessions if s["count"] > 1)

    top_pages_cursor = db.visitors.aggregate([
        {"$group": {"_id": "$page", "count": {"$sum": 1}}},
        {"$sort": {"count": -1}},
        {"$limit": 10},
    ])
    top_pages = [{"page": r["_id"], "count": r["count"]} async for r in top_pages_cursor]

    top_countries_cursor = db.visitors.aggregate([
        {"$match": {"country": {"$ne": None}}},
        {"$group": {"_id": "$country", "count": {"$sum": 1}}},
        {"$sort": {"count": -1}},
        {"$limit": 10},
    ])
    top_countries = [{"country": r["_id"], "count": r["count"]} async for r in top_countries_cursor]

    top_cities_cursor = db.visitors.aggregate([
        {"$match": {"city": {"$ne": None}}},
        {"$group": {"_id": {"city": "$city", "country": "$country"}, "count": {"$sum": 1}}},
        {"$sort": {"count": -1}},
        {"$limit": 10},
    ])
    top_cities = [{"city": r["_id"]["city"], "country": r["_id"].get("country"), "count": r["count"]} async for r in top_cities_cursor]

    leads_count = await db.leads.count_documents({})
    conversion = round((leads_count / total * 100), 2) if total else 0

    last_7 = []
    today = datetime.now(timezone.utc).date()
    for i in range(6, -1, -1):
        d = today - timedelta(days=i)
        start = datetime.combine(d, dtime.min, tzinfo=timezone.utc).isoformat()
        end = datetime.combine(d, dtime.max, tzinfo=timezone.utc).isoformat()
        c = await db.visitors.count_documents({"created_at": {"$gte": start, "$lte": end}})
        last_7.append({"date": d.isoformat(), "visits": c})

    return {
        "total_visitors": total,
        "unique_visitors": unique,
        "returning_visitors": returning,
        "usa_visitors": usa,
        "leads_count": leads_count,
        "conversion_rate": conversion,
        "top_pages": top_pages,
        "top_countries": top_countries,
        "top_cities": top_cities,
        "last_7_days": last_7,
    }


@api.get("/admin/stats")
async def admin_stats(_: dict = Depends(require_admin)):
    leads = await db.leads.count_documents({})
    new_leads = await db.leads.count_documents({"status": "new"})
    appointments = await db.appointments.count_documents({"status": {"$ne": "cancelled"}})
    upcoming = await db.appointments.count_documents({
        "slot_utc": {"$gte": now_utc().isoformat()},
        "status": {"$ne": "cancelled"},
    })
    interns = await db.internship_applications.count_documents({})
    pending_interns = await db.internship_applications.count_documents({"status": "pending"})
    projects = await db.projects.count_documents({})
    certs = await db.certificates.count_documents({})
    posts = await db.blog_posts.count_documents({})
    visitors = await db.visitors.count_documents({})
    return {
        "leads": leads, "new_leads": new_leads,
        "appointments": appointments, "upcoming_appointments": upcoming,
        "internships": interns, "pending_internships": pending_interns,
        "projects": projects, "certificates": certs, "blog_posts": posts,
        "visitors": visitors,
    }


# ---------------------------------------------------------------------------
# Health
# ---------------------------------------------------------------------------

@api.get("/")
async def root():
    return {"service": "Chand Web Tech API", "ok": True}


# ---------------------------------------------------------------------------
# Startup
# ---------------------------------------------------------------------------

async def seed_admin():
    admin_email = os.environ["ADMIN_EMAIL"].lower()
    admin_pass = os.environ["ADMIN_PASSWORD"]
    admin_name = os.environ.get("ADMIN_NAME", "Admin")
    existing = await db.users.find_one({"email": admin_email})
    if not existing:
        await db.users.insert_one({
            "id": new_id(),
            "email": admin_email,
            "name": admin_name,
            "role": "super_admin",
            "password_hash": hash_password(admin_pass),
            "created_at": now_utc().isoformat(),
        })
        logger.info(f"Seeded admin: {admin_email}")
    elif not verify_password(admin_pass, existing["password_hash"]):
        await db.users.update_one(
            {"email": admin_email},
            {"$set": {"password_hash": hash_password(admin_pass)}},
        )
        logger.info(f"Updated admin password: {admin_email}")


async def seed_demo_content():
    if await db.testimonials.count_documents({}) == 0:
        await db.testimonials.insert_many([
            {"id": new_id(), "name": "Dr. Emily Watson", "role": "Owner", "company": "Watson Dental, NYC",
             "quote": "Chand Web Tech rebuilt our clinic site & booking flow. New patient inquiries jumped 3x in 2 months.",
             "rating": 5, "avatar": None, "created_at": now_utc().isoformat()},
            {"id": new_id(), "name": "Carlos Mendes", "role": "Founder", "company": "Mendes Auto, Miami",
             "quote": "Pixel-perfect, fast, and ranks on Google. Exactly what we needed.",
             "rating": 5, "avatar": None, "created_at": now_utc().isoformat()},
            {"id": new_id(), "name": "Priya Shah", "role": "Manager", "company": "Bloom Spa, Austin",
             "quote": "The team understood our salon brand instantly. Booking system is flawless.",
             "rating": 5, "avatar": None, "created_at": now_utc().isoformat()},
        ])
    if await db.projects.count_documents({}) == 0:
        await db.projects.insert_many([
            {"id": new_id(), "name": "Watson Dental Clinic", "industry": "Dental Clinic",
             "url": "https://example.com/watson", "thumbnail": "https://images.unsplash.com/photo-1629909613654-28e377c37b09?w=800",
             "screenshots": [], "description": "End-to-end clinic site with patient booking and intake forms.",
             "features": ["Online Booking", "Patient Intake", "Insurance Forms"],
             "technologies": ["React", "FastAPI", "MongoDB"], "is_published": True,
             "views": 0, "clicks": 0, "created_at": now_utc().isoformat()},
            {"id": new_id(), "name": "Bloom Beauty Spa", "industry": "Spa",
             "url": "https://example.com/bloom", "thumbnail": "https://images.unsplash.com/photo-1556761175-4b46a572b786?w=800",
             "screenshots": [], "description": "Spa booking platform with multi-staff calendar.",
             "features": ["Calendar Sync", "Staff Schedules", "Gift Cards"],
             "technologies": ["Next.js", "Stripe", "Postgres"], "is_published": True,
             "views": 0, "clicks": 0, "created_at": now_utc().isoformat()},
            {"id": new_id(), "name": "Mendes Auto Group", "industry": "Automotive",
             "url": "https://example.com/mendes", "thumbnail": "https://images.unsplash.com/photo-1497366811353-6870744d04b2?w=800",
             "screenshots": [], "description": "Auto dealership site with inventory & test-drive booking.",
             "features": ["Inventory Sync", "Test Drive Booking", "Finance Calculator"],
             "technologies": ["React", "Node", "MongoDB"], "is_published": True,
             "views": 0, "clicks": 0, "created_at": now_utc().isoformat()},
        ])
    if await db.blog_posts.count_documents({}) == 0:
        await db.blog_posts.insert_one({
            "id": new_id(),
            "title": "Why Your USA Clinic Needs Online Booking in 2026",
            "slug": "usa-clinic-online-booking-2026",
            "category": "Business Growth",
            "excerpt": "Clinics that adopt 24/7 booking see 2-3x more first-time patients. Here's why.",
            "content": "<p>Most patients now expect to book online, day or night. If your front desk is the only path in, you're losing leads.</p><p>Modern booking systems integrate calendars, send reminders, and reduce no-shows by up to 40%.</p>",
            "cover_image": "https://images.unsplash.com/photo-1629909613654-28e377c37b09?w=1200",
            "tags": ["clinics", "booking", "growth"],
            "is_published": True,
            "created_at": now_utc().isoformat(),
        })


async def seed_legal_pages():
    """Insert default Terms & Privacy if they don't exist (admin can edit later)."""
    for slug, default in DEFAULT_LEGAL.items():
        existing = await db.legal_pages.find_one({"slug": slug})
        if not existing:
            now_iso = now_utc().isoformat()
            await db.legal_pages.insert_one({
                "slug": slug,
                "title": default["title"],
                "content": default["content"],
                "created_at": now_iso,
                "updated_at": now_iso,
            })


@app.on_event("startup")
async def on_start():
    await db.users.create_index("email", unique=True)
    await db.leads.create_index("created_at")
    await db.projects.create_index("industry")
    await db.appointments.create_index("slot_utc")
    await db.certificates.create_index("certificate_id", unique=True)
    await db.blog_posts.create_index("slug", unique=True)
    await db.visitors.create_index("created_at")
    await db.legal_pages.create_index("slug", unique=True)
    await seed_admin()
    await seed_demo_content()
    await seed_legal_pages()


# Mount router & middleware
app.include_router(api)


# Security headers (added on every response)
@app.middleware("http")
async def security_headers(request: Request, call_next):
    resp = await call_next(request)
    resp.headers["X-Content-Type-Options"] = "nosniff"
    resp.headers["X-Frame-Options"] = "SAMEORIGIN"
    resp.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    resp.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=(), payment=()"
    resp.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
    resp.headers["X-XSS-Protection"] = "0"  # Modern browsers — disable legacy filter
    return resp


frontend_url = os.environ.get("FRONTEND_URL", "")
if frontend_url:
    app.add_middleware(
        CORSMiddleware,
        allow_origins=[frontend_url],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )
else:
    # Fallback (no FRONTEND_URL set): wildcard origins WITHOUT credentials
    app.add_middleware(
        CORSMiddleware,
        allow_origins=["*"],
        allow_credentials=False,
        allow_methods=["*"],
        allow_headers=["*"],
    )


@app.on_event("shutdown")
async def on_stop():
    client.close()
