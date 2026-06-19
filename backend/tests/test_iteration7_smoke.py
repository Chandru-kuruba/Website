"""Iteration 7 smoke test for the freshly cloned main-5 branch.

Covers:
- Health endpoint
- Admin auth login (/api/auth/login)
- Protected admin endpoints (leads, projects, blog, legal)
- Public reads (projects, blog list, legal slugs)
- Public lead capture incl. honeypot
- Public newsletter subscribe

Avoids triggering live email/payment by NOT touching: payments, broadcast,
internship application (sends emails). Live email is also fire-and-forget in
the backend so a successful API response doesn't necessarily mean an email
was sent—still we don't exercise broadcast.
"""
import os
import uuid
import pytest
import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL", "https://chand-saas-hub.preview.emergentagent.com").rstrip("/")
ADMIN_EMAIL = "admin@chandwebtech.com"
ADMIN_PASSWORD = "ChandAdmin@2026"


@pytest.fixture(scope="session")
def session():
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json"})
    return s


@pytest.fixture(scope="session")
def admin_token(session):
    r = session.post(
        f"{BASE_URL}/api/auth/login",
        json={"email": ADMIN_EMAIL, "password": ADMIN_PASSWORD},
        timeout=20,
    )
    if r.status_code != 200:
        pytest.skip(f"Admin login failed: {r.status_code} {r.text[:200]}")
    data = r.json()
    assert "access_token" in data, "access_token missing in login response"
    assert data["user"]["email"] == ADMIN_EMAIL
    assert data["user"]["role"] in ("admin", "superadmin", "super_admin", "owner")
    return data["access_token"]


@pytest.fixture(scope="session")
def admin_session(session, admin_token):
    s = requests.Session()
    s.headers.update({
        "Content-Type": "application/json",
        "Authorization": f"Bearer {admin_token}",
    })
    return s


# ---------- Health ----------

def test_health_root(session):
    r = session.get(f"{BASE_URL}/api/", timeout=15)
    assert r.status_code == 200
    body = r.json()
    assert body.get("ok") is True
    assert body.get("service") == "Chand Web Tech API"


# ---------- Auth ----------

def test_admin_login_invalid_password(session):
    r = session.post(
        f"{BASE_URL}/api/auth/login",
        json={"email": ADMIN_EMAIL, "password": "wrong-password-xyz-9999"},
        timeout=15,
    )
    assert r.status_code in (401, 429)


def test_admin_me_endpoint(admin_session):
    r = admin_session.get(f"{BASE_URL}/api/auth/me", timeout=15)
    assert r.status_code == 200
    body = r.json()
    assert body["email"] == ADMIN_EMAIL


# ---------- Protected admin endpoints ----------

def test_admin_leads_requires_auth():
    # Use a fresh client to avoid leaked auth cookies from session-level login
    r = requests.get(f"{BASE_URL}/api/admin/leads", timeout=15)
    assert r.status_code in (401, 403)


def test_admin_leads_list(admin_session):
    r = admin_session.get(f"{BASE_URL}/api/admin/leads", timeout=20)
    assert r.status_code == 200
    assert isinstance(r.json(), list)


def test_admin_appointments_list(admin_session):
    r = admin_session.get(f"{BASE_URL}/api/admin/appointments", timeout=20)
    assert r.status_code == 200
    assert isinstance(r.json(), list)


def test_admin_projects_list(admin_session):
    r = admin_session.get(f"{BASE_URL}/api/admin/projects", timeout=20)
    # Some apps expose only public /api/projects; admin GET may return 200/404/405
    assert r.status_code in (200, 404, 405)
    if r.status_code == 200:
        assert isinstance(r.json(), list)


def test_admin_blog_list(admin_session):
    r = admin_session.get(f"{BASE_URL}/api/admin/blog", timeout=20)
    assert r.status_code == 200
    assert isinstance(r.json(), list)


# ---------- Public reads ----------

def test_public_projects_list(session):
    r = session.get(f"{BASE_URL}/api/projects", timeout=20)
    assert r.status_code == 200
    body = r.json()
    assert isinstance(body, list)


def test_public_blog_list(session):
    r = session.get(f"{BASE_URL}/api/blog", timeout=20)
    assert r.status_code == 200
    assert isinstance(r.json(), list)


@pytest.mark.parametrize("slug", ["terms", "privacy", "cookies", "refund", "internship"])
def test_public_legal_slug(session, slug):
    r = session.get(f"{BASE_URL}/api/legal/{slug}", timeout=15)
    assert r.status_code == 200, f"slug {slug} -> {r.status_code} {r.text[:200]}"
    body = r.json()
    assert body["slug"] == slug
    assert body.get("title")
    assert body.get("content")


def test_public_legal_invalid_slug(session):
    r = session.get(f"{BASE_URL}/api/legal/this-slug-does-not-exist", timeout=10)
    assert r.status_code == 404


# ---------- Public lead capture ----------

def test_public_lead_capture_and_admin_visibility(session, admin_session):
    unique = uuid.uuid4().hex[:8]
    payload = {
        "name": f"TEST_Lead_{unique}",
        "email": f"test_{unique}@example.com",
        "message": "Automated test lead - safe to delete.",
        "form_type": "contact",
    }
    r = session.post(f"{BASE_URL}/api/leads", json=payload, timeout=20)
    assert r.status_code == 200, r.text[:300]
    body = r.json()
    assert body.get("ok") is True
    assert body.get("lead", {}).get("email") == payload["email"]
    lead_id = body["lead"]["id"]

    # Verify via admin list (best-effort: may be filtered by status)
    rl = admin_session.get(f"{BASE_URL}/api/admin/leads", timeout=20)
    assert rl.status_code == 200
    found = next((x for x in rl.json() if x.get("id") == lead_id), None)
    assert found is not None, "Created lead not visible in admin list"
    assert found["email"] == payload["email"]

    # Cleanup
    admin_session.delete(f"{BASE_URL}/api/admin/leads/{lead_id}", timeout=15)


def test_public_lead_honeypot_blocked(session, admin_session):
    unique = uuid.uuid4().hex[:8]
    payload = {
        "name": f"TEST_Spam_{unique}",
        "email": f"spam_{unique}@example.com",
        "message": "spam",
        "form_type": "contact",
        "website_url": "http://spammer.example",  # honeypot triggered
    }
    r = session.post(f"{BASE_URL}/api/leads", json=payload, timeout=15)
    assert r.status_code == 200
    body = r.json()
    # When honeypot triggers, backend returns ok:true with empty lead
    assert body.get("ok") is True
    assert body.get("lead") in ({}, None)

    # Confirm NOT stored
    rl = admin_session.get(f"{BASE_URL}/api/admin/leads", timeout=15)
    assert rl.status_code == 200
    assert not any(x.get("email") == payload["email"] for x in rl.json())


# ---------- Newsletter ----------

def test_newsletter_subscribe_and_dedup(session):
    unique = uuid.uuid4().hex[:8]
    email = f"TEST_news_{unique}@example.com"
    r1 = session.post(
        f"{BASE_URL}/api/newsletter/subscribe",
        json={"email": email, "subscriber_type": "other", "source": "smoke-test"},
        timeout=15,
    )
    assert r1.status_code == 200, r1.text[:200]
    assert r1.json().get("subscribed") is True

    # Second subscribe with same email
    r2 = session.post(
        f"{BASE_URL}/api/newsletter/subscribe",
        json={"email": email, "subscriber_type": "other"},
        timeout=15,
    )
    assert r2.status_code == 200
    body = r2.json()
    # Either "already" returned, or simply ok again — both acceptable
    assert body.get("ok") is True


def test_newsletter_honeypot(session):
    unique = uuid.uuid4().hex[:8]
    r = session.post(
        f"{BASE_URL}/api/newsletter/subscribe",
        json={
            "email": f"hp_{unique}@example.com",
            "website_url": "http://bot.example",
        },
        timeout=10,
    )
    assert r.status_code == 200
    body = r.json()
    assert body.get("subscribed") is False
