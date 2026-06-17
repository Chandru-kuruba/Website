"""End-to-end backend API tests for Chand Web Tech."""
import os
import time
import uuid
from datetime import datetime, timedelta, timezone, date

import pytest
import requests

BASE = os.environ.get("REACT_APP_BACKEND_URL", "https://chand-saas-platform.preview.emergentagent.com").rstrip("/")
API = f"{BASE}/api"
ADMIN_EMAIL = "admin@chandwebtech.com"
ADMIN_PASS = "ChandAdmin@2026"

# Shared state across tests
state = {}


@pytest.fixture(scope="session")
def admin_token():
    r = requests.post(f"{API}/auth/login", json={"email": ADMIN_EMAIL, "password": ADMIN_PASS}, timeout=20)
    assert r.status_code == 200, f"Login failed: {r.status_code} {r.text}"
    data = r.json()
    assert "access_token" in data and "user" in data
    assert data["user"]["email"] == ADMIN_EMAIL
    assert data["user"]["role"] in ("admin", "super_admin")
    # cookies set
    assert "access_token" in r.cookies or r.headers.get("set-cookie")
    return data["access_token"]


@pytest.fixture(scope="session")
def admin_headers(admin_token):
    return {"Authorization": f"Bearer {admin_token}"}


# --- Health ---
def test_root():
    r = requests.get(f"{API}/", timeout=15)
    assert r.status_code == 200
    assert r.json().get("ok") is True


# --- Auth ---
def test_me_with_bearer(admin_headers):
    r = requests.get(f"{API}/auth/me", headers=admin_headers, timeout=15)
    assert r.status_code == 200
    assert r.json()["email"] == ADMIN_EMAIL


def test_me_unauthenticated():
    r = requests.get(f"{API}/auth/me", timeout=15)
    assert r.status_code == 401


def test_logout_clears_cookies():
    s = requests.Session()
    r = s.post(f"{API}/auth/login", json={"email": ADMIN_EMAIL, "password": ADMIN_PASS}, timeout=15)
    assert r.status_code == 200
    r2 = s.post(f"{API}/auth/logout", timeout=15)
    assert r2.status_code == 200
    # Cookies should be cleared (Max-Age=0 or empty)
    set_cookie = r2.headers.get("set-cookie", "")
    assert "access_token" in set_cookie.lower()


def test_admin_routes_require_auth():
    endpoints = ["/admin/leads", "/admin/appointments", "/admin/internships",
                 "/admin/certificates", "/admin/analytics", "/admin/stats"]
    for ep in endpoints:
        r = requests.get(f"{API}{ep}", timeout=15)
        assert r.status_code == 401, f"{ep} should require auth, got {r.status_code}"


# --- Leads ---
def test_create_lead_public():
    payload = {
        "name": "TEST_LeadUser", "email": "TEST_lead@example.com", "phone": "+1-555-0100",
        "company": "TestCo", "country": "US", "message": "Need a website",
        "form_type": "contact",
    }
    r = requests.post(f"{API}/leads", json=payload, timeout=15)
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["ok"] is True
    assert body["lead"]["email"] == "TEST_lead@example.com"
    assert body["lead"]["status"] == "new"
    state["lead_id"] = body["lead"]["id"]


def test_list_leads_admin(admin_headers):
    r = requests.get(f"{API}/admin/leads", headers=admin_headers, timeout=15)
    assert r.status_code == 200
    rows = r.json()
    assert isinstance(rows, list)
    assert any(l["id"] == state.get("lead_id") for l in rows)


def test_update_and_delete_lead(admin_headers):
    lid = state.get("lead_id")
    r = requests.patch(f"{API}/admin/leads/{lid}", json={"status": "contacted"}, headers=admin_headers, timeout=15)
    assert r.status_code == 200
    rows = requests.get(f"{API}/admin/leads", headers=admin_headers, timeout=15).json()
    target = next((l for l in rows if l["id"] == lid), None)
    assert target and target["status"] == "contacted"
    r2 = requests.delete(f"{API}/admin/leads/{lid}", headers=admin_headers, timeout=15)
    assert r2.status_code == 200


# --- Projects ---
def test_list_projects():
    r = requests.get(f"{API}/projects", timeout=15)
    assert r.status_code == 200
    rows = r.json()
    assert isinstance(rows, list) and len(rows) >= 1
    state["project_id"] = rows[0]["id"]


def test_get_project_one():
    pid = state["project_id"]
    r = requests.get(f"{API}/projects/{pid}", timeout=15)
    assert r.status_code == 200
    assert r.json()["id"] == pid


def test_project_click_increments():
    pid = state["project_id"]
    before = requests.get(f"{API}/projects/{pid}", timeout=15).json().get("clicks", 0)
    requests.post(f"{API}/projects/{pid}/click", timeout=15)
    after = requests.get(f"{API}/projects/{pid}", timeout=15).json().get("clicks", 0)
    assert after == before + 1


def test_admin_create_project(admin_headers):
    payload = {
        "name": "TEST_Project", "industry": "Dental Clinic", "url": "https://example.com/test",
        "description": "Test", "features": ["a"], "technologies": ["React"], "is_published": True,
    }
    r = requests.post(f"{API}/admin/projects", json=payload, headers=admin_headers, timeout=15)
    assert r.status_code == 200
    pid = r.json()["id"]
    state["new_project_id"] = pid
    # cleanup
    requests.delete(f"{API}/admin/projects/{pid}", headers=admin_headers, timeout=15)


# --- Appointments ---
def test_appointment_slots_past_returns_empty():
    yesterday = (date.today() - timedelta(days=1)).isoformat()
    r = requests.get(f"{API}/appointments/slots", params={"day": yesterday}, timeout=15)
    assert r.status_code == 200
    body = r.json()
    # Either {"day":..., "slots":[]} or empty array
    slots = body.get("slots", body) if isinstance(body, dict) else body
    assert slots == [] or slots == [] or len(slots) == 0


def test_appointment_slots_future_returns_list():
    future = (date.today() + timedelta(days=3)).isoformat()
    r = requests.get(f"{API}/appointments/slots", params={"day": future}, timeout=15)
    assert r.status_code == 200
    body = r.json()
    slots = body.get("slots") if isinstance(body, dict) else body
    assert isinstance(slots, list) and len(slots) > 0
    state["future_slot"] = slots[0]


def test_book_appointment_and_conflict(admin_headers):
    slot_iso = state["future_slot"]
    payload = {
        "name": "TEST_Booker", "email": "TEST_book@example.com", "phone": "+1-555-0101",
        "country": "US", "timezone": "America/New_York", "slot_utc": slot_iso,
        "topic": "Test booking",
    }
    r = requests.post(f"{API}/appointments", json=payload, timeout=15)
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["ok"] and "meeting_link" in body["appointment"]
    assert "display_time" in body
    state["appt_id"] = body["appointment"]["id"]

    # Second book → 409
    r2 = requests.post(f"{API}/appointments", json=payload, timeout=15)
    assert r2.status_code == 409

    # list as admin
    r3 = requests.get(f"{API}/admin/appointments", headers=admin_headers, timeout=15)
    assert r3.status_code == 200
    assert any(a["id"] == state["appt_id"] for a in r3.json())

    # cancel
    r4 = requests.delete(f"{API}/admin/appointments/{state['appt_id']}", headers=admin_headers, timeout=15)
    assert r4.status_code == 200


# --- Internships ---
def test_internship_apply_and_admin(admin_headers):
    payload = {
        "name": "TEST_Intern", "email": "TEST_intern@example.com", "phone": "+15550102",
        "college": "MIT", "degree": "BTech", "year": "2026", "domain": "Full Stack",
        "linkedin": "https://linkedin.com/x", "github": "https://github.com/x",
        "resume_url": "https://example.com/resume.pdf",
    }
    r = requests.post(f"{API}/internships/apply", json=payload, timeout=15)
    assert r.status_code == 200
    body = r.json()
    assert body["application_id"].startswith("CWT-INT-")
    state["intern_id"] = body["application"]["id"]

    rows = requests.get(f"{API}/admin/internships", headers=admin_headers, timeout=15).json()
    assert any(a["id"] == state["intern_id"] for a in rows)

    r2 = requests.patch(f"{API}/admin/internships/{state['intern_id']}", json={"status": "approved"},
                       headers=admin_headers, timeout=15)
    assert r2.status_code == 200


# --- Certificates ---
def test_certificate_create_and_verify(admin_headers):
    suffix = uuid.uuid4().hex[:6]
    payload = {
        "student_name": f"TEST_Student_{suffix}",
        "student_email": "TEST_stu@example.com",
        "domain": "Full Stack", "duration": "8 weeks",
        "completion_date": "2026-01-15", "grade": "A",
    }
    r = requests.post(f"{API}/admin/certificates", json=payload, headers=admin_headers, timeout=15)
    assert r.status_code == 200
    cert = r.json()
    assert cert["certificate_id"].startswith("CWT2026-")
    state["cert_id"] = cert["certificate_id"]
    state["cert_name"] = payload["student_name"]

    # Verify valid
    r2 = requests.get(f"{API}/certificates/verify", params={"cert_id": cert["certificate_id"]}, timeout=15)
    assert r2.status_code == 200
    assert r2.json()["verified"] is True

    # Verify by name
    r3 = requests.get(f"{API}/certificates/verify", params={"name": payload["student_name"]}, timeout=15)
    assert r3.status_code == 200
    assert r3.json()["verified"] is True

    # Invalid id
    r4 = requests.get(f"{API}/certificates/verify", params={"cert_id": "CWT2026-9999999"}, timeout=15)
    assert r4.status_code == 200
    assert r4.json()["verified"] is False


# --- Blog ---
def test_blog_public_list():
    r = requests.get(f"{API}/blog", timeout=15)
    assert r.status_code == 200
    rows = r.json()
    assert isinstance(rows, list) and len(rows) >= 1
    state["blog_slug"] = rows[0]["slug"]


def test_blog_get_by_slug():
    r = requests.get(f"{API}/blog/{state['blog_slug']}", timeout=15)
    assert r.status_code == 200
    assert r.json()["slug"] == state["blog_slug"]


def test_blog_admin_crud(admin_headers):
    suffix = uuid.uuid4().hex[:6]
    payload = {
        "title": f"TEST Post {suffix}", "slug": "",  # empty → autogen
        "category": "Test", "excerpt": "x", "content": "<p>hi</p>",
        "tags": ["t"], "is_published": True,
    }
    r = requests.post(f"{API}/admin/blog", json=payload, headers=admin_headers, timeout=15)
    assert r.status_code == 200
    post = r.json()
    assert post["slug"]  # auto-generated
    pid = post["id"]

    r2 = requests.put(f"{API}/admin/blog/{pid}",
                      json={**payload, "title": f"TEST Updated {suffix}", "slug": ""},
                      headers=admin_headers, timeout=15)
    assert r2.status_code == 200

    r3 = requests.delete(f"{API}/admin/blog/{pid}", headers=admin_headers, timeout=15)
    assert r3.status_code == 200


# --- Testimonials & Team ---
def test_testimonials_public():
    r = requests.get(f"{API}/testimonials", timeout=15)
    assert r.status_code == 200
    assert isinstance(r.json(), list)


def test_team_public():
    r = requests.get(f"{API}/team", timeout=15)
    assert r.status_code == 200
    assert isinstance(r.json(), list)


# --- Visitor Tracking ---
def test_visitor_tracking_no_auth():
    payload = {"session_id": f"TEST_{uuid.uuid4().hex[:8]}", "page": "/test"}
    r = requests.post(f"{API}/visitors/track", json=payload, timeout=15)
    assert r.status_code == 200
    assert r.json().get("ok") is True


def test_admin_analytics(admin_headers):
    r = requests.get(f"{API}/admin/analytics", headers=admin_headers, timeout=15)
    assert r.status_code == 200
    body = r.json()
    for k in ("total_visitors", "unique_visitors", "returning_visitors", "usa_visitors", "top_pages", "last_7_days"):
        assert k in body
    assert isinstance(body["last_7_days"], list) and len(body["last_7_days"]) == 7


def test_admin_stats(admin_headers):
    r = requests.get(f"{API}/admin/stats", headers=admin_headers, timeout=15)
    assert r.status_code == 200
    body = r.json()
    for k in ("leads", "appointments", "internships", "projects", "certificates", "blog_posts", "visitors"):
        assert k in body


# --- Brute force lockout (LAST — uses bogus email so admin keeps working) ---
def test_brute_force_lockout():
    bogus = f"TEST_brute_{uuid.uuid4().hex[:6]}@example.com"
    for i in range(5):
        r = requests.post(f"{API}/auth/login", json={"email": bogus, "password": "wrong"}, timeout=15)
        assert r.status_code == 401
    r6 = requests.post(f"{API}/auth/login", json={"email": bogus, "password": "wrong"}, timeout=15)
    assert r6.status_code == 429
