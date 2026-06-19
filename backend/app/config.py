"""Centralised configuration loaded from environment variables.

Importing this module triggers `load_dotenv` so it MUST be imported before
any other app module that reads env vars at import time.
"""
from dotenv import load_dotenv
from pathlib import Path
import os

ROOT_DIR = Path(__file__).resolve().parent.parent  # /app/backend
load_dotenv(ROOT_DIR / ".env")

# Mongo
MONGO_URL = os.environ["MONGO_URL"]
DB_NAME = os.environ["DB_NAME"]

# JWT
JWT_SECRET = os.environ["JWT_SECRET"]
JWT_ALGO = "HS256"
ACCESS_TTL_MIN = 60 * 24  # 24h
REFRESH_TTL_DAYS = 7

# Company / branding
COMPANY_EMAIL = os.environ.get("COMPANY_EMAIL", "info@chandwebtechnology.com")
COMPANY_NAME = os.environ.get("COMPANY_NAME", "CHAND WEB TECHNOLOGY PRIVATE LIMITED")
OFFICIAL_EMAIL = os.environ.get("OFFICIAL_EMAIL", COMPANY_EMAIL)
SUPPORT_EMAIL = os.environ.get("SUPPORT_EMAIL", COMPANY_EMAIL)
INTERNSHIP_EMAIL = os.environ.get("INTERNSHIP_EMAIL", COMPANY_EMAIL)
PUBLIC_SITE_URL = os.environ.get("PUBLIC_SITE_URL", "https://chandwebtechnology.com")
FRONTEND_URL = os.environ.get("FRONTEND_URL", "")
LOGO_URL = os.environ.get("LOGO_URL", "")
COMPANY_TIMEZONE = os.environ.get("COMPANY_TIMEZONE", "Asia/Kolkata")
WORK_START_HOUR = int(os.environ.get("WORK_START_HOUR", "9"))
WORK_END_HOUR = int(os.environ.get("WORK_END_HOUR", "19"))

# Admin seed
ADMIN_EMAIL = os.environ.get("ADMIN_EMAIL", "")
ADMIN_PASSWORD = os.environ.get("ADMIN_PASSWORD", "")
ADMIN_NAME = os.environ.get("ADMIN_NAME", "Admin")

# SMTP
SMTP_HOST = os.environ.get("SMTP_HOST", "")
SMTP_PORT = int(os.environ.get("SMTP_PORT", "0") or 0)
SMTP_USER = os.environ.get("SMTP_USER", "")
SMTP_PASS = os.environ.get("SMTP_PASS", "")
SMTP_FROM = os.environ.get("SMTP_FROM", SMTP_USER)
SMTP_USE_SSL = (os.environ.get("SMTP_USE_SSL", "false").lower() == "true")

# Google OAuth (Calendar)
GOOGLE_CLIENT_ID = os.environ.get("GOOGLE_CLIENT_ID", "")
GOOGLE_CLIENT_SECRET = os.environ.get("GOOGLE_CLIENT_SECRET", "")
GOOGLE_REDIRECT_URI = os.environ.get("GOOGLE_REDIRECT_URI", "")
MEETING_URL = os.environ.get("MEETING_URL", "")

# Razorpay
RAZORPAY_KEY_ID = os.environ.get("RAZORPAY_KEY_ID", "")
RAZORPAY_KEY_SECRET = os.environ.get("RAZORPAY_KEY_SECRET", "")
RAZORPAY_WEBHOOK_SECRET = os.environ.get("RAZORPAY_WEBHOOK_SECRET", "")
RAZORPAY_MERCHANT_ID = os.environ.get("RAZORPAY_MERCHANT_ID", "")

# IP info
IPINFO_TOKEN = os.environ.get("IPINFO_TOKEN", "")

# Misc
HONEYPOT_FIELD = "website_url"

DEFAULT_CERT_PRICING = {
    "amount_inr": 499,
    "currency": "INR",
    "title": "Unlock Your Verifiable Certificate",
    "subtitle": (
        "A single payment covers every cost — technical infrastructure, "
        "certificate generation, lifetime verification & blockchain-style proof."
    ),
    "features": [
        "Verifiable certificate with unique ID and QR code",
        "Permanent record on our public verification portal",
        "PDF download + email delivery",
        "Letter of Recommendation (if included)",
        "Lifetime access — verify any time, from anywhere",
        "Covers all technical, hosting & administrative costs",
    ],
}

# Razorpay client (None if keys absent)
import razorpay as _razorpay
razorpay_client = (
    _razorpay.Client(auth=(RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET))
    if RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET
    else None
)
