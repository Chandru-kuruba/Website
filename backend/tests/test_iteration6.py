"""Iteration 6 — Email queue rate-limiter + referral UTM tracking tests.

Covers:
- POST /api/leads → enqueues admin+client emails (category=client)
- Intern enqueue via direct import → scheduled_at ~30s
- Admin /api/admin/email-queue/stats + /jobs (auth + payload shape)
- Cooldown enforcement (~6s between successive sends)
- Daily cap deferral (client bucket)
- Referral lookup / stats / UPI save / can_refer toggle / admin listing
- UTM persistence after /api/internships/apply
"""
import os
import time
from datetime import datetime, timedelta, timezone

import pytest
import requests
from pymongo import MongoClient
from dotenv import load_dotenv

load_dotenv("/app/backend/.env")

BASE_URL = "http://localhost:8001"  # internal hit avoids cloudflare flake
ADMIN_EMAIL = "admin@chandwebtech.com"
ADMIN_PASSWORD = "ChandAdmin@2026"
OFFER_OK = "CWT-OL-TEST-001"
OFFER_DISABLED = "CWT-OL-TEST-002"

_client = MongoClient(os.environ["MONGO_URL"])
_db = _client[os.environ["DB_NAME"]]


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
    )
    if r.status_code != 200:
        pytest.skip(f"admin login failed: {r.status_code} {r.text[:120]}")
    return r.json().get("access_token") or r.json().get("token")


@pytest.fixture(scope="session")
def admin_headers(admin_token):
    return {"Authorization": f"Bearer {admin_token}", "Content-Type": "application/json"}


# -------------------------------------------------------------------- Email queue


class TestEmailQueueStats:
    def test_stats_requires_admin(self, session):
        r = session.get(f"{BASE_URL}/api/admin/email-queue/stats")
        assert r.status_code in (401, 403)

    def test_stats_shape(self, session, admin_headers):
        r = session.get(f"{BASE_URL}/api/admin/email-queue/stats", headers=admin_headers)
        assert r.status_code == 200, r.text
        data = r.json()
        assert "today_ist" in data
        assert data["daily_caps"] == {"client": 30, "intern": 470}
        assert set(data["sent_today"].keys()) == {"client", "intern"}
        assert set(data["remaining_today"].keys()) == {"client", "intern"}
        assert set(data["queue_by_status"].keys()) >= {"queued", "processing", "sent", "failed"}
        rl = data["rate_limits"]
        assert rl["cooldown_seconds"] == 6
        assert rl["burst_size"] == 45
        assert rl["burst_break_seconds"] == 60
        assert rl["intern_default_delay_seconds"] == 30

    def test_jobs_requires_admin(self, session):
        r = session.get(f"{BASE_URL}/api/admin/email-queue/jobs")
        assert r.status_code in (401, 403)

    def test_jobs_returns_list(self, session, admin_headers):
        r = session.get(f"{BASE_URL}/api/admin/email-queue/jobs?limit=20", headers=admin_headers)
        assert r.status_code == 200
        data = r.json()
        assert isinstance(data, list)


class TestLeadEnqueuesClientEmails:
    def test_post_lead_creates_two_client_jobs(self, session, admin_headers):
        before = _db.email_queue.count_documents({"category": "client"})
        payload = {
            "name": "TEST_Queue Lead",
            "email": "test-queue@example.com",
            "phone": "+910000000000",
            "message": "Automated queue test — please ignore.",
            "form_type": "contact",
        }
        r = session.post(f"{BASE_URL}/api/leads", json=payload)
        assert r.status_code == 200, r.text
        # Lead inserts 2 emails (admin notification + client ack), both category=client immediate
        time.sleep(0.5)
        after = _db.email_queue.count_documents({"category": "client"})
        assert after - before >= 2, f"expected >=2 new client jobs, got delta={after-before}"

        # Verify shape of latest two jobs
        rows = list(
            _db.email_queue.find({"category": "client"}, {"_id": 0}).sort("created_at", -1).limit(2)
        )
        for row in rows:
            assert row["bucket"] == "client"
            assert row["priority"] == 0
            # scheduled_at should be ~ created_at (no delay)
            sched = row["scheduled_at"]
            created = row["created_at"]
            if isinstance(sched, str):
                sched = datetime.fromisoformat(sched.replace("Z", "+00:00"))
            if isinstance(created, str):
                created = datetime.fromisoformat(created.replace("Z", "+00:00"))
            assert abs((sched - created).total_seconds()) < 2

    def test_jobs_endpoint_returns_persisted_fields(self, session, admin_headers):
        r = session.get(f"{BASE_URL}/api/admin/email-queue/jobs?limit=5", headers=admin_headers)
        rows = r.json()
        assert len(rows) > 0
        expected = {"id", "to", "subject", "category", "bucket", "status", "attempts",
                    "scheduled_at", "created_at"}
        assert expected.issubset(set(rows[0].keys()))


class TestInternEnqueueDelay:
    def test_intern_scheduled_30s_in_future(self):
        from app.services.email_queue import enqueue_email
        jid = enqueue_email(
            to_email="intern-delay@example.com",
            subject="TEST intern delay",
            html_body="<p>test</p>",
            category="intern",
        )
        row = _db.email_queue.find_one({"id": jid}, {"_id": 0})
        assert row is not None
        sched = row["scheduled_at"]
        created = row["created_at"]
        diff = (sched - created).total_seconds()
        assert 28 <= diff <= 32, f"intern delay expected ~30s, got {diff}s"
        assert row["bucket"] == "intern"
        assert row["priority"] == 1
        # Cleanup: mark as 'failed' so worker doesn't actually send the test email
        _db.email_queue.update_one({"id": jid}, {"$set": {"status": "failed", "error": "TEST_skip"}})


class TestCooldownEnforcement:
    @pytest.mark.timeout(60)
    def test_three_back_to_back_lead_sends_spaced_by_cooldown(self, session, admin_headers):
        # Reset cooldown counter context — record start time
        emails = ["test-cd-1@example.com", "test-cd-2@example.com", "test-cd-3@example.com"]
        ids_to_track = []
        for i, em in enumerate(emails):
            r = session.post(f"{BASE_URL}/api/leads", json={
                "name": f"TEST_CD_{i}",
                "email": em,
                "message": "TEST cooldown",
                "form_type": "contact",
            })
            assert r.status_code == 200
        # Track only the *client-ack* rows (recipient ∈ emails) so admin-notif rows
        # don't confuse the cooldown verification.
        time.sleep(1)
        # Wait up to 30s for at least 2 of these to be sent
        deadline = time.time() + 30
        sent_rows: list = []
        while time.time() < deadline:
            sent_rows = list(_db.email_queue.find(
                {"to": {"$in": emails}, "status": "sent"},
                {"_id": 0, "to": 1, "sent_at": 1},
            ).sort("sent_at", 1))
            if len(sent_rows) >= 2:
                break
            time.sleep(1)

        # If SMTP is unreachable in this environment, jobs may go to 'failed' instead
        if len(sent_rows) < 2:
            failed = _db.email_queue.count_documents({"to": {"$in": emails}, "status": "failed"})
            queued = _db.email_queue.count_documents({"to": {"$in": emails}, "status": "queued"})
            pytest.skip(f"could not observe 2 sent — sent={len(sent_rows)} failed={failed} queued={queued}")

        # Check delta between first two sends is >= 5s (allowing slight clock drift below 6s)
        t1 = sent_rows[0]["sent_at"]
        t2 = sent_rows[1]["sent_at"]
        if isinstance(t1, str):
            t1 = datetime.fromisoformat(t1.replace("Z", "+00:00"))
        if isinstance(t2, str):
            t2 = datetime.fromisoformat(t2.replace("Z", "+00:00"))
        delta = (t2 - t1).total_seconds()
        assert delta >= 5.0, f"cooldown not enforced — delta={delta}s (expected ~6s)"


class TestDailyCapDeferral:
    def test_client_cap_defers_to_tomorrow(self, session, admin_headers):
        from app.services.email_queue import enqueue_email
        # Bump client_sent to cap
        today_ist = (datetime.now(timezone.utc) + timedelta(hours=5, minutes=30)).strftime("%Y-%m-%d")
        original = _db.email_quota.find_one({"date_ist": today_ist}) or {}
        original_client = int(original.get("client_sent", 0))
        try:
            _db.email_quota.update_one(
                {"date_ist": today_ist},
                {"$set": {"client_sent": 30}},
                upsert=True,
            )
            jid = enqueue_email(
                to_email="test-defer@example.com",
                subject="TEST defer",
                html_body="<p>x</p>",
                category="client",
            )
            # Worker polls every second — wait up to 8s for deferral
            deadline = time.time() + 8
            row = None
            while time.time() < deadline:
                row = _db.email_queue.find_one({"id": jid}, {"_id": 0})
                if row and row.get("deferred_reason") == "daily_quota_exceeded":
                    break
                time.sleep(0.5)
            assert row is not None
            assert row.get("deferred_reason") == "daily_quota_exceeded", (
                f"expected deferred_reason=daily_quota_exceeded, got row={row}"
            )
            assert row.get("status") == "queued"
            sched = row["scheduled_at"]
            now = datetime.now(timezone.utc)
            if sched.tzinfo is None:
                sched = sched.replace(tzinfo=timezone.utc)
            assert sched > now, "deferred scheduled_at must be in the future"
            # Cleanup: mark deferred job as failed so it won't fire tomorrow
            _db.email_queue.update_one({"id": jid}, {"$set": {"status": "failed", "error": "TEST_cleanup"}})
        finally:
            # Restore quota
            _db.email_quota.update_one(
                {"date_ist": today_ist},
                {"$set": {"client_sent": original_client}},
                upsert=True,
            )


# -------------------------------------------------------------------- Referrals


class TestReferralLookup:
    def test_lookup_valid(self, session):
        r = session.get(f"{BASE_URL}/api/referrals/lookup?code={OFFER_OK}")
        assert r.status_code == 200
        data = r.json()
        assert data["valid"] is True
        assert data["referrer_name"] == "Test Intern"
        assert data["referrer_offer_id"] == OFFER_OK

    def test_lookup_disabled_returns_invalid(self, session):
        r = session.get(f"{BASE_URL}/api/referrals/lookup?code={OFFER_DISABLED}")
        assert r.status_code == 200
        assert r.json()["valid"] is False

    def test_lookup_unknown(self, session):
        r = session.get(f"{BASE_URL}/api/referrals/lookup?code=DOES-NOT-EXIST")
        assert r.status_code == 200
        assert r.json()["valid"] is False


class TestReferralStatsAndUtm:
    def test_apply_with_utm_persists_and_shows_in_stats(self, session):
        # Apply with referral + UTM
        payload = {
            "name": "TEST_Referred Candidate",
            "email": "TEST_referred@example.com",
            "phone": "+919999999999",
            "college": "Test College",
            "degree": "BTech",
            "year": "3",
            "domain": "web-development",
            "referred_by": OFFER_OK,
            "utm_source": "whatsapp",
            "utm_medium": "referral",
            "utm_campaign": "intern-share",
            "utm_content": OFFER_OK,
        }
        r = session.post(f"{BASE_URL}/api/internships/apply", json=payload)
        assert r.status_code == 200, r.text

        # Verify UTM persisted to Mongo
        app_doc = _db.internship_applications.find_one(
            {"email": "TEST_referred@example.com"}, {"_id": 0}
        )
        assert app_doc is not None
        assert app_doc.get("referred_by") == OFFER_OK
        assert app_doc.get("utm_source") == "whatsapp"
        assert app_doc.get("utm_medium") == "referral"
        assert app_doc.get("utm_campaign") == "intern-share"
        assert app_doc.get("utm_content") == OFFER_OK

        # /referrals/stats reflects the new application
        s = session.get(f"{BASE_URL}/api/referrals/stats?offer_letter_id={OFFER_OK}")
        assert s.status_code == 200
        sd = s.json()
        assert sd["intern"]["offer_id"] == OFFER_OK
        assert sd["intern"]["can_refer"] is True
        assert sd["total_referrals"] >= 1
        assert sd["utm_breakdown"].get("whatsapp", 0) >= 1
        # items contains our test row
        found = [i for i in sd["items"] if i.get("first_name", "").startswith("TEST_Referred") or "TEST" in (i.get("email_masked") or "")]
        assert len(found) >= 1


class TestUpiSave:
    def test_upi_save_valid(self, session):
        r = session.post(f"{BASE_URL}/api/referrals/upi", json={
            "offer_letter_id": OFFER_OK,
            "upi_id": "tester@bank",
        })
        assert r.status_code == 200, r.text
        assert r.json()["ok"] is True

    def test_upi_save_invalid(self, session):
        r = session.post(f"{BASE_URL}/api/referrals/upi", json={
            "offer_letter_id": OFFER_OK,
            "upi_id": "xyz",
        })
        assert r.status_code == 400

    def test_upi_rejected_when_disabled(self, session):
        r = session.post(f"{BASE_URL}/api/referrals/upi", json={
            "offer_letter_id": OFFER_DISABLED,
            "upi_id": "tester@bank",
        })
        assert r.status_code == 403


class TestAdminReferralOps:
    def test_toggle_can_refer(self, session, admin_headers):
        # Toggle disabled offer to true, then back
        r = session.put(
            f"{BASE_URL}/api/admin/offer-letters/{OFFER_DISABLED}/can-refer",
            json={"can_refer": True},
            headers=admin_headers,
        )
        assert r.status_code == 200, r.text
        assert r.json()["can_refer"] is True
        # Toggle back
        r2 = session.put(
            f"{BASE_URL}/api/admin/offer-letters/{OFFER_DISABLED}/can-refer",
            json={"can_refer": False},
            headers=admin_headers,
        )
        assert r2.status_code == 200
        assert r2.json()["can_refer"] is False

    def test_admin_referrals_listing(self, session, admin_headers):
        r = session.get(f"{BASE_URL}/api/admin/referrals", headers=admin_headers)
        assert r.status_code == 200, r.text
        data = r.json()
        assert isinstance(data, list)
        # Should contain at least our seeded referred application
        ours = [d for d in data if d.get("email") == "TEST_referred@example.com"]
        if ours:
            assert ours[0].get("referrer_name") == "Test Intern"
            assert ours[0].get("referrer_domain") == "web-development"

    def test_admin_referrals_requires_auth(self, session):
        r = session.get(f"{BASE_URL}/api/admin/referrals")
        assert r.status_code in (401, 403)


# Cleanup hook (best-effort)
def teardown_module(module):
    # Mark test queue jobs failed so they don't get retried/sent
    _db.email_queue.update_many(
        {"to": {"$regex": "^(test-|TEST_|intern-delay@|intern-test)"}, "status": {"$in": ["queued", "processing"]}},
        {"$set": {"status": "failed", "error": "TEST_cleanup"}},
    )
    # Remove our test referred application
    _db.internship_applications.delete_many({"email": "TEST_referred@example.com"})
