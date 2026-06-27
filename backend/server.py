"""Chand Web Tech API — slim FastAPI bootstrap.

All endpoints live under app/routers/*.
All shared infrastructure lives under app/services/* and app/config.py / app/db.py.
"""
# ---------------------------------------------------------------------------
# IMPORTANT: app.config calls load_dotenv() — must be imported first so all
# downstream modules see the environment variables.
# ---------------------------------------------------------------------------
from app.config import FRONTEND_URL  # noqa: F401  (side-effect: load_dotenv)
from app.db import client

from fastapi import FastAPI, Request
from starlette.middleware.cors import CORSMiddleware

from app.routers.auth import router as auth_router
from app.routers.leads import router as leads_router
from app.routers.projects import router as projects_router
from app.routers.appointments import router as appointments_router
from app.routers.oauth_whatsapp import router as oauth_whatsapp_router
from app.routers.internships import router as internships_router
from app.routers.certificates import router as certificates_router
from app.routers.payments import router as payments_router
from app.routers.blog import router as blog_router
from app.routers.templates import router as templates_router
from app.routers.people import router as people_router
from app.routers.analytics import router as analytics_router
from app.routers.legal import router as legal_router
from app.routers.seo import router as seo_router, sitemap_router
from app.routers.health import router as health_router
from app.routers.tasks import router as tasks_router
from app.routers.newsletter import router as newsletter_router
from app.routers.followup import router as followup_router
from app.routers.quotes import router as quotes_router
from app.routers.referrals import router as referrals_router
from app.routers.email_queue_admin import router as email_queue_admin_router
from app.routers.email_provider_admin import router as email_provider_admin_router
from app.routers.email_identities_admin import router as email_identities_admin_router
from app.routers.email_templates_admin import router as email_templates_admin_router
from app.routers.audit_admin import router as audit_admin_router
from app.routers.drive_admin import router as drive_admin_router
from app.routers.utils_admin import router as utils_admin_router
from app.routers.users_admin import router as users_admin_router

from app.services.seed import seed_admin, seed_demo_content, seed_legal_pages
from app.services.reminders import reminders_loop
from app.services.email_queue import start_worker as start_email_worker
from app.db import db
import asyncio

app = FastAPI(title="Chand Web Tech API")

# Mount every router (each has prefix="/api")
for r in (
    auth_router, leads_router, projects_router, appointments_router,
    oauth_whatsapp_router, internships_router, certificates_router,
    payments_router, blog_router, templates_router, people_router,
    analytics_router, legal_router, seo_router, health_router,
    tasks_router,
    newsletter_router,
    followup_router,
    quotes_router,
    referrals_router,
    email_queue_admin_router,
    email_provider_admin_router,
    email_identities_admin_router,
    email_templates_admin_router,
    audit_admin_router,
    drive_admin_router,
    utils_admin_router,
    users_admin_router,
    sitemap_router,
):
    app.include_router(r)


# ---------------------------------------------------------------------------
# Startup / Shutdown
# ---------------------------------------------------------------------------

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
    # Kick off background reminder loop (24h / 1h appointment reminders)
    asyncio.create_task(reminders_loop())
    # Kick off the rate-limited, persistent email queue worker
    start_email_worker()
    # Kick off the daily Google-Drive backup scheduler (no-op if not connected)
    from app.services.drive_backup import start_scheduler as start_backup_scheduler
    start_backup_scheduler()


@app.on_event("shutdown")
async def on_stop():
    client.close()


# ---------------------------------------------------------------------------
# Middleware
# ---------------------------------------------------------------------------

@app.middleware("http")
async def security_headers(request: Request, call_next):
    resp = await call_next(request)
    resp.headers["X-Content-Type-Options"] = "nosniff"
    resp.headers["X-Frame-Options"] = "SAMEORIGIN"
    resp.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    resp.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=(), payment=()"
    resp.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
    resp.headers["X-XSS-Protection"] = "0"
    return resp


if FRONTEND_URL:
    app.add_middleware(
        CORSMiddleware,
        allow_origins=[FRONTEND_URL],
        allow_origin_regex=r"https://.*\.preview\.emergentagent\.com",
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )
else:
    app.add_middleware(
        CORSMiddleware,
        allow_origins=["*"],
        allow_credentials=False,
        allow_methods=["*"],
        allow_headers=["*"],
    )
