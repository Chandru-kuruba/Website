"""Startup seeders: admin, demo content, legal pages."""
from app.config import ADMIN_EMAIL, ADMIN_PASSWORD, ADMIN_NAME
from app.db import db, logger
from app.services.helpers import new_id, now_utc
from app.services.security import hash_password, verify_password
from app.services.legal_defaults import DEFAULT_LEGAL


async def seed_admin():
    if not ADMIN_EMAIL or not ADMIN_PASSWORD:
        return
    admin_email = ADMIN_EMAIL.lower()
    admin_pass = ADMIN_PASSWORD
    admin_name = ADMIN_NAME or "Admin"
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
    """Demo content seed — DISABLED for production.

    Admins manage projects/blog/testimonials from the admin panel:
      - /manage-cwt-portal-2026/projects
      - /manage-cwt-portal-2026/blog
      - /manage-cwt-portal-2026/testimonials
    To re-enable for a fresh-start staging env, simply remove this `return`.
    """
    return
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
