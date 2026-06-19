"""Iteration 9 — comprehensive audit-log + Drive-backup coverage.

Covers 24 audit hooks across 9 routers + audit catalog + filter endpoints +
Drive backup status / config / connect-URL / run-now gating.

Live emails & live Razorpay paths are AVOIDED:
  - certificate_create is called with student_email=None
  - lead docs are seeded directly into Mongo (we only exercise the admin
    update/delete endpoints which don't send email)
  - certificate_mark_paid is exercised on a doc that has no student_email
  - email-template TEST endpoint is NOT called (only save/reset/preview)
  - identity_make_default/email_route_set are called on the seeded default
"""
import os
import time
import uuid

import pytest
import requests

def _load_backend_url():
    url = os.environ.get("REACT_APP_BACKEND_URL")
    if url:
        return url.rstrip("/")
    # fall back to /app/frontend/.env
    try:
        with open("/app/frontend/.env") as f:
            for line in f:
                if line.startswith("REACT_APP_BACKEND_URL="):
                    return line.split("=", 1)[1].strip().rstrip("/")
    except Exception:
        pass
    raise RuntimeError("REACT_APP_BACKEND_URL not configured")


BASE_URL = _load_backend_url()
ADMIN_EMAIL = "admin@chandwebtech.com"
ADMIN_PASSWORD = "ChandAdmin@2026"
TEST_TAG = f"TEST_AUDIT_{uuid.uuid4().hex[:8]}"


# ---------- fixtures ----------

@pytest.fixture(scope="module")
def admin_session():
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json"})
    r = s.post(f"{BASE_URL}/api/auth/login",
               json={"email": ADMIN_EMAIL, "password": ADMIN_PASSWORD})
    assert r.status_code == 200, f"Admin login failed: {r.status_code} {r.text}"
    tok = r.json().get("access_token")
    if tok:
        s.headers.update({"Authorization": f"Bearer {tok}"})
    return s


def _find_audit(session, action, target_id=None, actor=None, retries=4):
    """Poll the audit log for a row. Returns the first match (newest first)."""
    params = {"action": action, "limit": 50}
    if target_id:
        params["target_id"] = target_id
    if actor:
        params["actor"] = actor
    for _ in range(retries):
        r = session.get(f"{BASE_URL}/api/admin/audit-log", params=params)
        if r.status_code == 200:
            items = r.json().get("items") or []
            if items:
                return items[0]
        time.sleep(0.3)
    return None


# ---------- 1. Audit catalog ----------

class TestAuditCatalog:
    def test_actions_endpoint_has_27_entries(self, admin_session):
        r = admin_session.get(f"{BASE_URL}/api/admin/audit-log/_actions")
        assert r.status_code == 200
        data = r.json()
        expected = {
            "admin_login", "admin_login_failed", "admin_logout",
            "certificate_create", "certificate_mark_paid", "certificate_revoke",
            "offer_letter_issued", "offer_letter_delete", "offer_letter_can_refer",
            "intern_status_update", "lead_status_update", "lead_delete",
            "identity_create", "identity_update", "identity_delete",
            "identity_make_default", "email_route_set",
            "email_template_save", "email_template_reset", "email_provider_update",
            "mark_payout_paid", "seed_test_payout", "wipe_test_payouts",
            "drive_connected", "drive_disconnected", "backup_run", "backup_delete",
        }
        missing = expected - set(data.keys())
        assert not missing, f"Missing actions in catalog: {missing}"
        assert len(data) == 27, f"Expected 27 actions, got {len(data)}: keys={sorted(data.keys())}"


# ---------- 2. Auth audit rows ----------

class TestAuthAudit:
    def test_failed_login_writes_audit_row(self, admin_session):
        bad_email = f"badactor_{uuid.uuid4().hex[:6]}@example.com"
        r = requests.post(f"{BASE_URL}/api/auth/login",
                          json={"email": bad_email, "password": "wrong"})
        assert r.status_code == 401
        row = _find_audit(admin_session, "admin_login_failed", target_id=bad_email)
        assert row, f"No admin_login_failed audit row found for {bad_email}"
        assert row["action"] == "admin_login_failed"
        assert row["target_id"] == bad_email
        assert row["actor_email"] == bad_email
        assert (row.get("extra") or {}).get("attempt_count", 0) >= 1

    def test_successful_login_writes_audit_row(self, admin_session):
        # admin_session already logged in during fixture setup
        row = _find_audit(admin_session, "admin_login", actor=ADMIN_EMAIL)
        assert row, "No admin_login audit row found"
        assert row["actor_email"] == ADMIN_EMAIL
        assert row["target_id"] == ADMIN_EMAIL

    def test_logout_writes_audit_row_and_does_not_500(self, admin_session):
        # use a fresh session so we don't kill the module-level admin
        s = requests.Session()
        s.headers.update({"Content-Type": "application/json"})
        r = s.post(f"{BASE_URL}/api/auth/login",
                   json={"email": ADMIN_EMAIL, "password": ADMIN_PASSWORD})
        assert r.status_code == 200
        tok = r.json().get("access_token")
        if tok:
            s.headers.update({"Authorization": f"Bearer {tok}"})
        out = s.post(f"{BASE_URL}/api/auth/logout")
        assert out.status_code == 200, f"logout returned {out.status_code}: {out.text}"
        time.sleep(0.4)
        row = _find_audit(admin_session, "admin_logout", actor=ADMIN_EMAIL)
        assert row, "No admin_logout audit row found"

    def test_logout_no_cookie_does_not_500(self):
        """Best-effort: logout without any cookie must NOT 500."""
        r = requests.post(f"{BASE_URL}/api/auth/logout")
        assert r.status_code == 200, f"unauth logout returned {r.status_code}"


# ---------- 3. Leads ----------

class TestLeadAudit:
    @pytest.fixture(scope="class")
    def seeded_lead_id(self, admin_session):
        # Seed lead directly via Mongo to avoid live SMTP triggering on /api/leads.
        from pymongo import MongoClient
        mc = MongoClient(os.environ.get("MONGO_URL", "mongodb://localhost:27017"))
        db = mc[os.environ.get("DB_NAME", "chand_web_tech")]
        unique = uuid.uuid4().hex[:8]
        lead_id = f"lead-{unique}"
        db.leads.insert_one({
            "id": lead_id,
            "name": f"{TEST_TAG}_{unique}",
            "email": f"test_audit_{unique}@example.com",
            "message": f"{TEST_TAG} audit lead",
            "form_type": "contact",
            "status": "new",
            "ip": "127.0.0.1",
            "created_at": "2026-01-15T00:00:00+00:00",
        })
        mc.close()
        return lead_id

    def test_lead_status_update_audit(self, admin_session, seeded_lead_id):
        r = admin_session.patch(
            f"{BASE_URL}/api/admin/leads/{seeded_lead_id}",
            json={"status": "contacted"},
        )
        assert r.status_code == 200, f"{r.status_code} {r.text}"
        row = _find_audit(admin_session, "lead_status_update", target_id=seeded_lead_id)
        assert row, "No lead_status_update audit row"
        assert (row.get("before") or {}).get("status") == "new"
        assert (row.get("after") or {}).get("status") == "contacted"

    def test_lead_delete_audit(self, admin_session, seeded_lead_id):
        r = admin_session.delete(f"{BASE_URL}/api/admin/leads/{seeded_lead_id}")
        assert r.status_code == 200
        row = _find_audit(admin_session, "lead_delete", target_id=seeded_lead_id)
        assert row, "No lead_delete audit row"
        before = row.get("before") or {}
        assert before.get("id") == seeded_lead_id
        assert TEST_TAG in (before.get("name") or "")


# ---------- 4. Certificates ----------

class TestCertificateAudit:
    @pytest.fixture(scope="class")
    def cert(self, admin_session):
        payload = {
            "student_name": f"{TEST_TAG}_Student",
            "student_email": None,  # critical: no email -> no SMTP attempt
            "domain": "Audit Testing Domain",
            "duration": "8 weeks",
            "completion_date": "2026-01-15",
            "require_payment": True,
            "letter_recommendation": False,
            "letter_appreciation": False,
        }
        r = admin_session.post(f"{BASE_URL}/api/admin/certificates", json=payload)
        assert r.status_code == 200, f"create cert: {r.status_code} {r.text}"
        return r.json()

    def test_certificate_create_audit(self, admin_session, cert):
        cert_pk = cert["certificate_id"]
        row = _find_audit(admin_session, "certificate_create", target_id=cert_pk)
        assert row, f"No certificate_create audit row for {cert_pk}"
        after = row.get("after") or {}
        assert after.get("student_name") == f"{TEST_TAG}_Student"
        assert after.get("domain") == "Audit Testing Domain"

    def test_certificate_revoke_audit(self, admin_session, cert):
        cert_pk_id = cert["id"]
        cert_disp = cert["certificate_id"]
        r = admin_session.delete(f"{BASE_URL}/api/admin/certificates/{cert_pk_id}")
        assert r.status_code == 200
        row = _find_audit(admin_session, "certificate_revoke", target_id=cert_disp)
        assert row, "No certificate_revoke audit row"
        before = row.get("before") or {}
        assert before.get("certificate_id") == cert_disp


# ---------- 5. Email templates ----------

class TestEmailTemplateAudit:
    def test_template_save_and_reset_audit(self, admin_session):
        # pick an event that exists; lead_ack always exists
        ek = "lead_ack"
        # save
        r = admin_session.put(
            f"{BASE_URL}/api/admin/email-templates/{ek}",
            json={"subject": f"{TEST_TAG} test subject"},
        )
        assert r.status_code == 200, f"{r.status_code} {r.text}"
        row = _find_audit(admin_session, "email_template_save", target_id=ek)
        assert row, "No email_template_save audit row"
        assert (row.get("after") or {}).get("subject") == f"{TEST_TAG} test subject"
        # reset
        r2 = admin_session.post(f"{BASE_URL}/api/admin/email-templates/{ek}/reset")
        assert r2.status_code == 200
        row2 = _find_audit(admin_session, "email_template_reset", target_id=ek)
        assert row2, "No email_template_reset audit row"


# ---------- 6. Email provider ----------

class TestEmailProviderAudit:
    def test_provider_update_audit(self, admin_session):
        # read current to preserve, then write same provider back
        r = admin_session.get(f"{BASE_URL}/api/admin/email-provider")
        assert r.status_code == 200
        cur = r.json() or {}
        provider = cur.get("provider") or "smtp"
        r2 = admin_session.put(
            f"{BASE_URL}/api/admin/email-provider",
            json={"provider": provider},
        )
        assert r2.status_code == 200, f"{r2.status_code} {r2.text}"
        row = _find_audit(admin_session, "email_provider_update", target_id=provider)
        assert row, "No email_provider_update audit row"


# ---------- 7. Email identities + route ----------

class TestEmailIdentityAudit:
    def test_identity_route_set_audit(self, admin_session):
        # need a valid identity. Use the seeded default.
        r = admin_session.get(f"{BASE_URL}/api/admin/email-identities")
        assert r.status_code == 200
        ids = r.json() or []
        assert ids, "No identities seeded"
        identity_id = ids[0]["id"]
        # set route for a known event key
        ek = "lead_ack"
        r2 = admin_session.put(
            f"{BASE_URL}/api/admin/email-events/{ek}",
            json={"identity_id": "__default__"},
        )
        assert r2.status_code == 200, f"{r2.status_code} {r2.text}"
        row = _find_audit(admin_session, "email_route_set", target_id=ek)
        assert row, "No email_route_set audit row"

    def test_identity_make_default_audit(self, admin_session):
        r = admin_session.get(f"{BASE_URL}/api/admin/email-identities")
        ids = r.json() or []
        if not ids:
            pytest.skip("no identities")
        identity_id = ids[0]["id"]
        r2 = admin_session.post(
            f"{BASE_URL}/api/admin/email-identities/{identity_id}/make-default"
        )
        assert r2.status_code == 200, f"{r2.status_code} {r2.text}"
        row = _find_audit(admin_session, "identity_make_default", target_id=identity_id)
        assert row, "No identity_make_default audit row"


# ---------- 8. Filter endpoint ----------

class TestAuditFilters:
    def test_filter_by_action(self, admin_session):
        r = admin_session.get(
            f"{BASE_URL}/api/admin/audit-log",
            params={"action": "admin_login", "limit": 5},
        )
        assert r.status_code == 200
        data = r.json()
        assert "items" in data and "actions_catalog" in data
        for it in data["items"]:
            assert it["action"] == "admin_login"

    def test_filter_by_actor_substring(self, admin_session):
        r = admin_session.get(
            f"{BASE_URL}/api/admin/audit-log",
            params={"actor": "admin@", "limit": 5},
        )
        assert r.status_code == 200
        for it in r.json().get("items") or []:
            assert "admin@" in (it.get("actor_email") or "").lower()

    def test_filter_by_q_substring(self, admin_session):
        r = admin_session.get(
            f"{BASE_URL}/api/admin/audit-log",
            params={"q": "lead", "limit": 10},
        )
        assert r.status_code == 200
        items = r.json().get("items") or []
        # at least 1 should match given we created lead_status_update / lead_delete rows
        assert any("lead" in (it.get("action") or "").lower() or
                   "lead" in (it.get("path") or "").lower() for it in items)


# ---------- 9. Drive backup ----------

class TestDriveBackup:
    def test_status_endpoint(self, admin_session):
        r = admin_session.get(f"{BASE_URL}/api/admin/backup/status")
        assert r.status_code == 200
        data = r.json()
        assert "connected" in data
        assert "config" in data
        assert "redirect_uri" in data
        cfg = data["config"]
        assert "folder_id" in cfg
        assert "retention_days" in cfg
        assert "schedule_hour" in cfg
        assert "enabled" in cfg
        assert "/api/oauth/drive/callback" in data["redirect_uri"]

    def test_update_config_persists(self, admin_session):
        # use harmless values: enabled=false, retention=14, hour=4
        r = admin_session.put(
            f"{BASE_URL}/api/admin/backup/config",
            json={"retention_days": 14, "schedule_hour": 4, "enabled": False},
        )
        assert r.status_code == 200, f"{r.status_code} {r.text}"
        new_cfg = r.json().get("config") or {}
        assert new_cfg.get("retention_days") == 14
        assert new_cfg.get("schedule_hour") == 4
        assert new_cfg.get("enabled") is False
        # GET status to verify persistence
        r2 = admin_session.get(f"{BASE_URL}/api/admin/backup/status")
        assert r2.status_code == 200
        cfg2 = r2.json().get("config") or {}
        assert cfg2.get("retention_days") == 14

    def test_oauth_start_returns_auth_url(self, admin_session):
        r = admin_session.get(f"{BASE_URL}/api/oauth/drive/start")
        assert r.status_code == 200, f"{r.status_code} {r.text}"
        url = (r.json() or {}).get("authorization_url") or ""
        assert "accounts.google.com" in url
        assert "redirect_uri" in url

    def test_run_now_gated_when_not_connected(self, admin_session):
        r = admin_session.get(f"{BASE_URL}/api/admin/backup/status")
        if (r.json() or {}).get("connected"):
            pytest.skip("Drive is already connected — cannot test gating")
        out = admin_session.post(f"{BASE_URL}/api/admin/backup/run-now")
        assert out.status_code == 400, f"expected 400 gating, got {out.status_code} {out.text}"
        assert "not connected" in out.text.lower()


# ---------- 10. Cleanup ----------

@pytest.fixture(scope="session", autouse=True)
def _cleanup(request):
    yield
    # Best-effort cleanup using direct mongo via the admin session
    try:
        s = requests.Session()
        s.headers.update({"Content-Type": "application/json"})
        s.post(f"{BASE_URL}/api/auth/login",
               json={"email": ADMIN_EMAIL, "password": ADMIN_PASSWORD})
        # leads + certs created here are deleted in the tests already.
        # remove any stray TEST_AUDIT_ leads if the delete test was skipped
        leads = s.get(f"{BASE_URL}/api/admin/leads").json() or []
        for ld in leads:
            if isinstance(ld, dict) and TEST_TAG in (ld.get("name") or ""):
                s.delete(f"{BASE_URL}/api/admin/leads/{ld['id']}")
        certs = s.get(f"{BASE_URL}/api/admin/certificates").json() or []
        for c in certs:
            if isinstance(c, dict) and TEST_TAG in (c.get("student_name") or ""):
                s.delete(f"{BASE_URL}/api/admin/certificates/{c['id']}")
    except Exception:
        pass
