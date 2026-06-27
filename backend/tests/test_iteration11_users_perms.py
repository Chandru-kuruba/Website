"""Iteration 11 — Staff users, permissions, force-flows, ZeptoMail provider.

Covers:
- Permissions catalog
- Staff user CRUD lifecycle (create, list, patch perms, disable, reset pw, reset totp, delete)
- Staff login flags (must_setup_totp, must_reset_password, role, JWT)
- /auth/change-password flips must_reset_password
- Super-admin guard (staff cannot hit /admin/users)
- Disabled account login -> 403
- super_admin cannot be deleted
- Email-provider: GET shows zepto fields; PUT persists zepto; provider switches
- POST /admin/email-provider/test with provider_override=zepto returns 200|502 (not 404/500)
"""
import os
import pytest
import requests


def _load_backend_url() -> str:
    url = os.environ.get("REACT_APP_BACKEND_URL", "").strip()
    if not url:
        # Read from frontend .env
        try:
            with open("/app/frontend/.env", "r", encoding="utf-8") as fh:
                for line in fh:
                    if line.startswith("REACT_APP_BACKEND_URL="):
                        url = line.split("=", 1)[1].strip()
                        break
        except FileNotFoundError:
            pass
    return url.rstrip("/")


BASE_URL = _load_backend_url()
assert BASE_URL.startswith("http"), f"BASE_URL must be a full URL, got {BASE_URL!r}"
ADMIN_EMAIL = "admin@chandwebtech.com"
ADMIN_PASSWORD = "ChandAdmin@2026"


# ---------- fixtures ----------

@pytest.fixture(scope="session")
def admin_session():
    s = requests.Session()
    r = s.post(
        f"{BASE_URL}/api/auth/login",
        json={"email": ADMIN_EMAIL, "password": ADMIN_PASSWORD},
        timeout=20,
    )
    assert r.status_code == 200, f"admin login failed: {r.status_code} {r.text}"
    data = r.json()
    s.headers.update({"Authorization": f"Bearer {data['access_token']}"})
    return s


@pytest.fixture(scope="session")
def original_provider(admin_session):
    """Capture original provider so we can restore after the test run."""
    r = admin_session.get(f"{BASE_URL}/api/admin/email-provider", timeout=15)
    return r.json() if r.status_code == 200 else {"provider": "smtp"}


@pytest.fixture(scope="session", autouse=True)
def _cleanup(admin_session, original_provider):
    """Sweep test staff users + restore provider after the run."""
    yield
    # cleanup any TEST_ prefixed users
    try:
        r = admin_session.get(f"{BASE_URL}/api/admin/users", timeout=15)
        for u in (r.json() or []):
            if (u.get("email") or "").startswith("test_iter11_"):
                admin_session.delete(f"{BASE_URL}/api/admin/users/{u['id']}", timeout=15)
    except Exception:
        pass
    # restore provider to smtp (the safe default)
    try:
        admin_session.put(
            f"{BASE_URL}/api/admin/email-provider",
            json={"provider": original_provider.get("provider") or "smtp"},
            timeout=15,
        )
    except Exception:
        pass


# ---------- Permission catalog ----------

def test_permissions_catalog_returns_31_keys(admin_session):
    r = admin_session.get(f"{BASE_URL}/api/admin/permissions/_catalog", timeout=15)
    assert r.status_code == 200, r.text
    catalog = r.json()
    assert isinstance(catalog, list)
    assert len(catalog) == 31, f"expected 31 perms, got {len(catalog)}"
    for item in catalog:
        assert "key" in item and "label" in item
    keys = {c["key"] for c in catalog}
    for must in ("leads", "appointments", "audit-log", "email-provider"):
        assert must in keys


# ---------- Staff user lifecycle ----------

class TestStaffUserLifecycle:
    def test_full_lifecycle(self, admin_session):
        email = "test_iter11_staff@example.com"
        # cleanup leftover
        rl = admin_session.get(f"{BASE_URL}/api/admin/users", timeout=15)
        for u in rl.json() or []:
            if u.get("email") == email:
                admin_session.delete(f"{BASE_URL}/api/admin/users/{u['id']}", timeout=15)

        # CREATE
        r = admin_session.post(
            f"{BASE_URL}/api/admin/users",
            json={
                "name": "TEST Iter11 Staff",
                "email": email,
                "permissions": ["leads", "appointments"],
                "send_invite": False,
            }, timeout=20,
        )
        assert r.status_code == 200, r.text
        body = r.json()
        assert body["ok"] is True
        temp_pw = body["temp_password"]
        assert isinstance(temp_pw, str) and len(temp_pw) >= 8
        u = body["user"]
        assert u["role"] == "staff"
        assert u["must_setup_totp"] is True
        assert u["must_reset_password"] is True
        assert set(u["permissions"]) == {"leads", "appointments"}
        assert "password_hash" not in u and "totp_secret" not in u
        user_id = u["id"]

        # LIST via super_admin includes it
        r = admin_session.get(f"{BASE_URL}/api/admin/users", timeout=15)
        assert r.status_code == 200
        assert any(x.get("email") == email for x in r.json())

        # LOGIN as staff returns the right flags + JWT
        s2 = requests.Session()
        r = s2.post(
            f"{BASE_URL}/api/auth/login",
            json={"email": email, "password": temp_pw}, timeout=15,
        )
        assert r.status_code == 200, r.text
        ldata = r.json()
        assert ldata["user"]["role"] == "staff"
        assert ldata["user"]["must_setup_totp"] is True
        assert ldata["user"]["must_reset_password"] is True
        assert ldata.get("access_token")
        staff_token = ldata["access_token"]
        s2.headers.update({"Authorization": f"Bearer {staff_token}"})

        # Staff CANNOT hit /admin/users (super_admin only)
        r = s2.get(f"{BASE_URL}/api/admin/users", timeout=15)
        assert r.status_code == 403, f"expected 403 got {r.status_code} {r.text}"

        # Change password
        new_pw = "NewStrongPw#2026"
        r = s2.post(
            f"{BASE_URL}/api/auth/change-password",
            json={"current_password": temp_pw, "new_password": new_pw}, timeout=15,
        )
        assert r.status_code == 200, r.text
        # /auth/me now shows must_reset_password=False
        r = s2.get(f"{BASE_URL}/api/auth/me", timeout=15)
        assert r.status_code == 200
        me = r.json()
        assert me["must_reset_password"] is False
        assert me["role"] == "staff"
        assert set(me["permissions"]) == {"leads", "appointments"}

        # PATCH permissions
        r = admin_session.patch(
            f"{BASE_URL}/api/admin/users/{user_id}",
            json={"permissions": ["leads"]}, timeout=15,
        )
        assert r.status_code == 200
        r = admin_session.get(f"{BASE_URL}/api/admin/users", timeout=15)
        row = next(x for x in r.json() if x["id"] == user_id)
        assert row["permissions"] == ["leads"]

        # PATCH reset_password -> new temp + must_reset_password True
        r = admin_session.patch(
            f"{BASE_URL}/api/admin/users/{user_id}",
            json={"reset_password": True}, timeout=15,
        )
        assert r.status_code == 200
        rp = r.json()
        assert rp.get("temp_password")
        new_temp = rp["temp_password"]

        # PATCH reset_totp
        r = admin_session.patch(
            f"{BASE_URL}/api/admin/users/{user_id}",
            json={"reset_totp": True}, timeout=15,
        )
        assert r.status_code == 200

        # New login with new temp -> must_reset_password True again
        r = requests.post(
            f"{BASE_URL}/api/auth/login",
            json={"email": email, "password": new_temp}, timeout=15,
        )
        assert r.status_code == 200, r.text
        assert r.json()["user"]["must_reset_password"] is True
        assert r.json()["user"]["must_setup_totp"] is True

        # PATCH enabled=False -> disabled login blocked
        r = admin_session.patch(
            f"{BASE_URL}/api/admin/users/{user_id}",
            json={"enabled": False}, timeout=15,
        )
        assert r.status_code == 200
        r = requests.post(
            f"{BASE_URL}/api/auth/login",
            json={"email": email, "password": new_temp}, timeout=15,
        )
        assert r.status_code == 403, f"expected 403 got {r.status_code} {r.text}"
        assert "disabled" in r.json().get("detail", "").lower()

        # DELETE
        r = admin_session.delete(
            f"{BASE_URL}/api/admin/users/{user_id}", timeout=15,
        )
        assert r.status_code == 200
        # Verify removal
        r = admin_session.get(f"{BASE_URL}/api/admin/users", timeout=15)
        assert not any(x["id"] == user_id for x in r.json())


# ---------- Edge cases ----------

def test_super_admin_cannot_be_deleted(admin_session):
    r = admin_session.get(f"{BASE_URL}/api/admin/users", timeout=15)
    super_row = next((x for x in r.json() if x.get("role") == "super_admin"), None)
    assert super_row, "no super_admin found"
    r = admin_session.delete(f"{BASE_URL}/api/admin/users/{super_row['id']}", timeout=15)
    assert r.status_code == 400, f"expected 400, got {r.status_code}"


def test_duplicate_email_rejected(admin_session):
    email = "test_iter11_dup@example.com"
    payload = {"name": "T Dup", "email": email, "permissions": [], "send_invite": False}
    r1 = admin_session.post(f"{BASE_URL}/api/admin/users", json=payload, timeout=15)
    assert r1.status_code == 200
    r2 = admin_session.post(f"{BASE_URL}/api/admin/users", json=payload, timeout=15)
    assert r2.status_code == 400


# ---------- Email provider ZeptoMail ----------

class TestEmailProviderZepto:
    def test_get_exposes_zepto_fields(self, admin_session):
        r = admin_session.get(f"{BASE_URL}/api/admin/email-provider", timeout=15)
        assert r.status_code == 200
        cfg = r.json()
        for k in ("zepto_token_set", "zepto_from", "zepto_reply_to", "zepto_region"):
            assert k in cfg, f"missing zepto field {k}"

    def test_put_persists_zepto_and_switches_provider(self, admin_session):
        r = admin_session.put(
            f"{BASE_URL}/api/admin/email-provider",
            json={
                "provider": "zepto",
                "zepto_token": "Zoho-enczapikey TESTKEY12345",
                "zepto_from": "no-reply@chandwebtechnology.com",
                "zepto_region": "in",
            },
            timeout=15,
        )
        assert r.status_code == 200, r.text
        r = admin_session.get(f"{BASE_URL}/api/admin/email-provider", timeout=15)
        cfg = r.json()
        assert cfg["provider"] == "zepto"
        assert cfg["zepto_token_set"] is True
        assert cfg["zepto_token_masked"].startswith("Zoho-en"), cfg["zepto_token_masked"]
        assert cfg["zepto_region"] == "in"
        assert cfg["zepto_from"] == "no-reply@chandwebtechnology.com"

    def test_test_send_route_wired_zepto(self, admin_session):
        """Route should not 404/500. 200|502 are both acceptable signals."""
        r = admin_session.post(
            f"{BASE_URL}/api/admin/email-provider/test",
            json={"to_email": "noreply_test@chandwebtechnology.com", "provider_override": "zepto"},
            timeout=30,
        )
        assert r.status_code in (200, 502), f"got {r.status_code} {r.text}"
        if r.status_code == 502:
            assert "zepto" in r.json().get("detail", "").lower() or "send failed" in r.json().get("detail", "").lower()
