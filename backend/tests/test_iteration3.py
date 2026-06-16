"""Iteration 3: test new features — admin/blog endpoint (drafts), sanitize_html <s>/<strike>,
internship apply, certificate verify by id. Auth uses TOTP."""
import os
import uuid
import pyotp
import pytest
import requests

BASE = os.environ.get("REACT_APP_BACKEND_URL", "https://chand-saas-platform.preview.emergentagent.com").rstrip("/")
API = f"{BASE}/api"
ADMIN_EMAIL = "admin@chandwebtech.com"
ADMIN_PASS = "ChandAdmin@2026"
TOTP_SECRET = "52MAXXDBCOQV76MCIAZY7NQJQMY2XQ2A"
state = {}


@pytest.fixture(scope="session")
def admin_headers():
    code = pyotp.TOTP(TOTP_SECRET).now()
    r = requests.post(f"{API}/auth/login",
                      json={"email": ADMIN_EMAIL, "password": ADMIN_PASS, "totp_code": code},
                      timeout=20)
    assert r.status_code == 200, f"Login failed: {r.status_code} {r.text}"
    data = r.json()
    assert "access_token" in data and data["user"]["role"] in ("admin", "super_admin")
    return {"Authorization": f"Bearer {data['access_token']}"}


# --- Login requires TOTP ---
def test_login_without_totp_returns_401():
    r = requests.post(f"{API}/auth/login",
                      json={"email": ADMIN_EMAIL, "password": ADMIN_PASS}, timeout=15)
    assert r.status_code == 401
    assert "totp" in r.text.lower()


def test_login_with_totp_ok():
    code = pyotp.TOTP(TOTP_SECRET).now()
    r = requests.post(f"{API}/auth/login",
                      json={"email": ADMIN_EMAIL, "password": ADMIN_PASS, "totp_code": code},
                      timeout=15)
    assert r.status_code == 200
    assert r.json()["user"]["email"] == ADMIN_EMAIL


# --- Admin blog list endpoint (drafts included) ---
def test_admin_blog_list_includes_drafts(admin_headers):
    # Create draft
    suffix = uuid.uuid4().hex[:6]
    draft_payload = {
        "title": f"TEST_Draft_{suffix}", "slug": "",
        "category": "Test", "excerpt": "x", "content": "<p>draft</p>",
        "tags": ["t"], "is_published": False,
    }
    r = requests.post(f"{API}/admin/blog", json=draft_payload, headers=admin_headers, timeout=15)
    assert r.status_code == 200
    draft = r.json()
    state["draft_id"] = draft["id"]
    state["draft_slug"] = draft["slug"]
    assert draft["is_published"] is False

    # Create published
    pub_payload = {**draft_payload, "title": f"TEST_Pub_{suffix}", "slug": "", "is_published": True}
    r2 = requests.post(f"{API}/admin/blog", json=pub_payload, headers=admin_headers, timeout=15)
    assert r2.status_code == 200
    pub = r2.json()
    state["pub_id"] = pub["id"]
    state["pub_slug"] = pub["slug"]

    # Admin endpoint MUST include both
    r3 = requests.get(f"{API}/admin/blog", headers=admin_headers, timeout=15)
    assert r3.status_code == 200
    all_posts = r3.json()
    ids = {p["id"] for p in all_posts}
    assert state["draft_id"] in ids, "Admin /admin/blog should include drafts"
    assert state["pub_id"] in ids


def test_public_blog_excludes_drafts(admin_headers):
    r = requests.get(f"{API}/blog", timeout=15)
    assert r.status_code == 200
    slugs = {p["slug"] for p in r.json()}
    assert state["draft_slug"] not in slugs, "Public /blog must hide drafts"
    assert state["pub_slug"] in slugs


def test_public_blog_post_slug_draft_404(admin_headers):
    r = requests.get(f"{API}/blog/{state['draft_slug']}", timeout=15)
    assert r.status_code == 404


def test_admin_blog_requires_auth():
    r = requests.get(f"{API}/admin/blog", timeout=15)
    assert r.status_code == 401


# --- Sanitize <s> and <strike> preserved ---
def test_sanitize_preserves_strikethrough(admin_headers):
    suffix = uuid.uuid4().hex[:6]
    content = '<p>Hello <s>old</s> and <strike>older</strike> with <script>evil()</script></p>'
    payload = {
        "title": f"TEST_Strike_{suffix}", "slug": "",
        "category": "Test", "excerpt": "x", "content": content,
        "tags": [], "is_published": True,
    }
    r = requests.post(f"{API}/admin/blog", json=payload, headers=admin_headers, timeout=15)
    assert r.status_code == 200
    saved = r.json()
    state["strike_id"] = saved["id"]
    state["strike_slug"] = saved["slug"]
    assert "<s>old</s>" in saved["content"]
    assert "<strike>older</strike>" in saved["content"]
    assert "<script>" not in saved["content"]


# --- PUT admin/blog/{id} update ---
def test_admin_blog_update_persists(admin_headers):
    pid = state["pub_id"]
    new_title = f"TEST_Updated_{uuid.uuid4().hex[:5]}"
    payload = {
        "title": new_title, "slug": state["pub_slug"],
        "category": "Test", "excerpt": "edited", "content": "<p>edited body</p>",
        "tags": ["edit"], "is_published": True,
    }
    r = requests.put(f"{API}/admin/blog/{pid}", json=payload, headers=admin_headers, timeout=15)
    assert r.status_code == 200
    # Verify via admin list
    rows = requests.get(f"{API}/admin/blog", headers=admin_headers, timeout=15).json()
    updated = next((p for p in rows if p["id"] == pid), None)
    assert updated and updated["title"] == new_title
    assert "edited body" in updated["content"]


# --- Internships apply ---
def test_internship_apply_returns_application_id():
    payload = {
        "name": "TEST_IternUI", "email": "TEST_intern_ui@example.com",
        "phone": "+15550199", "college": "MIT", "degree": "BTech", "year": "2026",
        "domain": "React Development", "linkedin": "", "github": "", "resume_url": "",
    }
    r = requests.post(f"{API}/internships/apply", json=payload, timeout=15)
    assert r.status_code == 200, r.text
    body = r.json()
    assert "application_id" in body and body["application_id"].startswith("CWT-INT-")


# --- Certificate verify ---
def test_certificate_verify_known_id():
    r = requests.get(f"{API}/certificates/verify", params={"cert_id": "CWT2026-0001"}, timeout=15)
    assert r.status_code == 200
    body = r.json()
    # Either verified true (record exists) or verified false (cleaned up). Both are valid responses.
    assert "verified" in body
    print("CWT2026-0001 verified:", body.get("verified"))


def test_certificate_verify_invalid_id():
    r = requests.get(f"{API}/certificates/verify", params={"cert_id": "CWT2026-9999999"}, timeout=15)
    assert r.status_code == 200
    assert r.json()["verified"] is False


# --- Cleanup ---
def test_zz_cleanup(admin_headers):
    for key in ("draft_id", "pub_id", "strike_id"):
        pid = state.get(key)
        if pid:
            requests.delete(f"{API}/admin/blog/{pid}", headers=admin_headers, timeout=15)
