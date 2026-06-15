"""Security & hardening tests for Chand Web Tech (iteration 2).

Covers: security headers, rate limiting, honeypot field, HTML sanitisation,
business hours (IST Mon-Sat 9-19), and email routing.
"""
import os
import time
import uuid
from datetime import date, timedelta

import pytest
import requests

BASE = os.environ.get(
    "REACT_APP_BACKEND_URL", "https://chand-saas-platform.preview.emergentagent.com"
).rstrip("/")
API = f"{BASE}/api"
ADMIN_EMAIL = "admin@chandwebtech.com"
ADMIN_PASS = "ChandAdmin@2026"


@pytest.fixture(scope="session")
def admin_headers():
    r = requests.post(f"{API}/auth/login",
                      json={"email": ADMIN_EMAIL, "password": ADMIN_PASS}, timeout=20)
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


# ---------- 1. Security headers ----------
class TestSecurityHeaders:
    def _check(self, h):
        assert h.get("X-Content-Type-Options", "").lower() == "nosniff"
        assert h.get("X-Frame-Options", "").upper() == "SAMEORIGIN"
        assert h.get("Referrer-Policy") == "strict-origin-when-cross-origin"
        assert "Strict-Transport-Security" in h
        assert "Permissions-Policy" in h

    def test_root_has_security_headers(self):
        r = requests.get(f"{API}/", timeout=15)
        assert r.status_code == 200
        self._check(r.headers)

    def test_public_endpoint_has_security_headers(self):
        r = requests.get(f"{API}/projects", timeout=15)
        assert r.status_code == 200
        self._check(r.headers)

    def test_unauth_endpoint_has_security_headers(self):
        # 401 should still carry security headers
        r = requests.get(f"{API}/auth/me", timeout=15)
        assert r.status_code == 401
        self._check(r.headers)


# ---------- 2. Honeypot ----------
class TestHoneypot:
    def test_lead_honeypot_silent_block(self, admin_headers):
        suffix = uuid.uuid4().hex[:8]
        marker_email = f"TEST_honeypot_{suffix}@example.com"
        payload = {
            "name": f"TEST_HoneypotBot_{suffix}",
            "email": marker_email,
            "phone": "+1-555-9999",
            "company": "BotCo",
            "country": "US",
            "message": "spam",
            "form_type": "contact",
            "website_url": "http://spammer.example.com",  # honeypot filled
        }
        r = requests.post(f"{API}/leads", json=payload, timeout=15)
        # Silent success: 200 OK, no record inserted
        assert r.status_code == 200
        # Verify no record in DB
        rows = requests.get(f"{API}/admin/leads", headers=admin_headers, timeout=15).json()
        assert not any(l.get("email") == marker_email for l in rows), \
            "Honeypot lead should NOT have been inserted"

    def test_appointment_honeypot_silent_block(self, admin_headers):
        suffix = uuid.uuid4().hex[:8]
        marker_email = f"TEST_apphoney_{suffix}@example.com"
        # Get a valid slot first
        future = (date.today() + timedelta(days=2)).isoformat()
        slots = requests.get(f"{API}/appointments/slots",
                             params={"day": future}, timeout=15).json()
        slot_list = slots.get("slots") if isinstance(slots, dict) else slots
        if not slot_list:
            pytest.skip("No slots available")
        payload = {
            "name": f"TEST_ApptBot_{suffix}",
            "email": marker_email,
            "phone": "+1-555-8888",
            "country": "US",
            "timezone": "Asia/Kolkata",
            "slot_utc": slot_list[0],
            "topic": "spam",
            "website_url": "http://bot.example.com",
        }
        r = requests.post(f"{API}/appointments", json=payload, timeout=15)
        assert r.status_code == 200
        rows = requests.get(f"{API}/admin/appointments",
                            headers=admin_headers, timeout=15).json()
        assert not any(a.get("email") == marker_email for a in rows)

    def test_internship_honeypot_silent_block(self, admin_headers):
        suffix = uuid.uuid4().hex[:8]
        marker_email = f"TEST_internhoney_{suffix}@example.com"
        payload = {
            "name": f"TEST_InternBot_{suffix}",
            "email": marker_email,
            "phone": "+15550199",
            "college": "X",
            "degree": "BTech",
            "year": "2026",
            "domain": "Full Stack",
            "resume_url": "https://example.com/r.pdf",
            "website_url": "http://spammer.example.com",
        }
        r = requests.post(f"{API}/internships/apply", json=payload, timeout=15)
        assert r.status_code == 200
        rows = requests.get(f"{API}/admin/internships",
                            headers=admin_headers, timeout=15).json()
        assert not any(a.get("email") == marker_email for a in rows)


# ---------- 3. HTML sanitisation in blog ----------
class TestHtmlSanitisation:
    def test_blog_strips_script_tags(self, admin_headers):
        suffix = uuid.uuid4().hex[:6]
        payload = {
            "title": f"TEST XSS Post {suffix}",
            "slug": "",
            "category": "Test",
            "excerpt": "x",
            "content": "<p>Hello</p><script>alert(1)</script><img src=x onerror=alert(2) />",
            "tags": ["t"],
            "is_published": True,
        }
        r = requests.post(f"{API}/admin/blog", json=payload,
                          headers=admin_headers, timeout=15)
        assert r.status_code == 200
        post = r.json()
        assert "<script" not in post["content"].lower()
        assert "onerror" not in post["content"].lower()
        assert "<p>hello</p>" in post["content"].lower()
        # Cleanup
        requests.delete(f"{API}/admin/blog/{post['id']}",
                        headers=admin_headers, timeout=15)

    def test_blog_update_also_sanitises(self, admin_headers):
        suffix = uuid.uuid4().hex[:6]
        payload = {
            "title": f"TEST XSS Update {suffix}",
            "slug": "",
            "category": "Test",
            "excerpt": "x",
            "content": "<p>clean</p>",
            "tags": ["t"],
            "is_published": True,
        }
        r = requests.post(f"{API}/admin/blog", json=payload,
                          headers=admin_headers, timeout=15)
        post_id = r.json()["id"]
        payload["content"] = "<p>upd</p><script>bad()</script>"
        r2 = requests.put(f"{API}/admin/blog/{post_id}", json=payload,
                          headers=admin_headers, timeout=15)
        assert r2.status_code == 200
        # Fetch via public to verify persisted
        slug = r.json()["slug"]
        r3 = requests.get(f"{API}/blog/{slug}", timeout=15)
        assert r3.status_code == 200
        assert "<script" not in r3.json()["content"].lower()
        requests.delete(f"{API}/admin/blog/{post_id}",
                        headers=admin_headers, timeout=15)


# ---------- 4. Business hours (IST Mon-Sat 9-19) ----------
class TestBusinessHours:
    def _next_weekday(self, target_weekday: int) -> str:
        d = date.today() + timedelta(days=1)
        while d.weekday() != target_weekday:
            d += timedelta(days=1)
        return d.isoformat()

    def test_sunday_returns_empty_slots(self):
        sunday = self._next_weekday(6)  # 6 = Sunday
        r = requests.get(f"{API}/appointments/slots",
                         params={"day": sunday}, timeout=15)
        assert r.status_code == 200
        body = r.json()
        slots = body.get("slots") if isinstance(body, dict) else body
        assert slots == [], f"Expected empty slots on Sunday, got {len(slots)}"

    def test_tuesday_returns_business_hours_slots(self):
        tuesday = self._next_weekday(1)  # 1 = Tuesday
        r = requests.get(f"{API}/appointments/slots",
                         params={"day": tuesday}, timeout=15)
        assert r.status_code == 200
        body = r.json()
        slots = body.get("slots") if isinstance(body, dict) else body
        assert isinstance(slots, list)
        # 9:00-19:00 in IST = 20 half-hour slots (9:00..18:30)
        assert 18 <= len(slots) <= 22, f"Expected ~20 slots, got {len(slots)}"

    def test_saturday_open(self):
        saturday = self._next_weekday(5)
        r = requests.get(f"{API}/appointments/slots",
                         params={"day": saturday}, timeout=15)
        assert r.status_code == 200
        body = r.json()
        slots = body.get("slots") if isinstance(body, dict) else body
        assert isinstance(slots, list) and len(slots) > 0


# ---------- 5. Rate limiting (runs LAST — consumes buckets) ----------
class TestRateLimit:
    """Per-IP, in-memory. Test names sorted so this class runs last via z_ prefix."""

    def _make_lead(self, suffix: str):
        return {
            "name": f"TEST_RL_{suffix}",
            "email": f"TEST_rl_{suffix}@example.com",
            "phone": "+15550000",
            "country": "US",
            "message": "rl",
            "form_type": "contact",
        }

    def test_z_lead_rate_limit_returns_429(self, admin_headers):
        # Wait long enough for any previous bucket usage to expire (60s window)
        time.sleep(62)
        codes = []
        ids_to_clean = []
        for i in range(6):
            r = requests.post(f"{API}/leads",
                              json=self._make_lead(f"{uuid.uuid4().hex[:6]}_{i}"),
                              timeout=15)
            codes.append(r.status_code)
            if r.status_code == 200 and r.json().get("lead", {}).get("id"):
                ids_to_clean.append(r.json()["lead"]["id"])
        # First 5 must succeed, 6th must be 429
        assert codes[:5] == [200] * 5, f"First 5 leads should pass: {codes}"
        assert codes[5] == 429, f"6th lead should be 429: {codes}"
        # Cleanup
        for lid in ids_to_clean:
            requests.delete(f"{API}/admin/leads/{lid}",
                            headers=admin_headers, timeout=10)

    def test_z_appointment_rate_limit(self, admin_headers):
        time.sleep(62)  # reset appt bucket
        future = (date.today() + timedelta(days=4)).isoformat()
        slots = requests.get(f"{API}/appointments/slots",
                             params={"day": future}, timeout=15).json()
        slot_list = slots.get("slots") if isinstance(slots, dict) else slots
        if len(slot_list) < 4:
            pytest.skip("Not enough slots")
        codes = []
        appt_ids = []
        for i in range(4):
            payload = {
                "name": f"TEST_RL_Appt_{i}",
                "email": f"TEST_rl_appt_{uuid.uuid4().hex[:6]}_{i}@example.com",
                "phone": "+15550000",
                "country": "US",
                "timezone": "Asia/Kolkata",
                "slot_utc": slot_list[i],
                "topic": "rl test",
            }
            r = requests.post(f"{API}/appointments", json=payload, timeout=15)
            codes.append(r.status_code)
            if r.status_code == 200:
                appt_ids.append(r.json()["appointment"]["id"])
        assert codes[:3] == [200] * 3, f"First 3 should pass: {codes}"
        assert codes[3] == 429, f"4th appt should be 429: {codes}"
        for aid in appt_ids:
            requests.delete(f"{API}/admin/appointments/{aid}",
                            headers=admin_headers, timeout=10)
