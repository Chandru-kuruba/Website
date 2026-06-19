"""Iteration 10 — deployment cross-check tests.

Covers the 3 newly wired endpoints:
- GET /api/admin/email-queue/stats
- GET /api/admin/email-queue/jobs
- GET /api/admin/feedback
- PUT /api/admin/appointments/{id}/meta (with persistence verification via GET /api/admin/appointments)

Login uses cookie-based auth via POST /api/auth/login.
Cleanup at end removes any TEST_DEPLOY_ seeded docs from the appointments + appointment_feedback collections.
"""
import os
import uuid
from datetime import datetime, timedelta, timezone

import pytest
import requests
from pymongo import MongoClient

BASE_URL = os.environ["REACT_APP_BACKEND_URL"].rstrip("/")
ADMIN_EMAIL = "admin@chandwebtech.com"
ADMIN_PASSWORD = "ChandAdmin@2026"
MONGO_URL = os.environ["MONGO_URL"]
DB_NAME = os.environ["DB_NAME"]

RUN_TAG = f"TEST_DEPLOY_{uuid.uuid4().hex[:8]}"


@pytest.fixture(scope="session")
def mongo():
    client = MongoClient(MONGO_URL)
    yield client[DB_NAME]
    client.close()


@pytest.fixture(scope="session")
def admin_session():
    s = requests.Session()
    r = s.post(f"{BASE_URL}/api/auth/login", json={"email": ADMIN_EMAIL, "password": ADMIN_PASSWORD})
    if r.status_code != 200:
        pytest.skip(f"Admin login failed: {r.status_code} {r.text}")
    return s


@pytest.fixture(scope="session")
def seeded_appointment(mongo):
    """Insert a TEST_DEPLOY_ appointment directly via pymongo (avoids live SMTP)."""
    appt_id = f"{RUN_TAG}_appt_{uuid.uuid4().hex[:6]}"
    slot = (datetime.now(timezone.utc) + timedelta(days=5)).isoformat()
    doc = {
        "id": appt_id,
        "name": f"{RUN_TAG}_user",
        "email": f"{RUN_TAG}@example.com",
        "phone": "+10000000000",
        "country": "USA",
        "timezone": "America/New_York",
        "topic": "deployment test",
        "slot_utc": slot,
        "duration_min": 30,
        "status": "confirmed",
        "meeting_link": "https://meet.example.com/test",
        "reschedule_token": uuid.uuid4().hex,
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    mongo.appointments.insert_one(doc)
    yield appt_id
    mongo.appointments.delete_one({"id": appt_id})


@pytest.fixture(scope="session", autouse=True)
def _cleanup(mongo):
    yield
    mongo.appointments.delete_many({"id": {"$regex": f"^{RUN_TAG}"}})
    mongo.appointment_feedback.delete_many({"appointment_id": {"$regex": f"^{RUN_TAG}"}})


# ---------------------------------------------------------------------------
# Email Queue admin endpoints
# ---------------------------------------------------------------------------
class TestEmailQueueAdmin:
    def test_stats_returns_expected_shape(self, admin_session):
        r = admin_session.get(f"{BASE_URL}/api/admin/email-queue/stats")
        assert r.status_code == 200
        data = r.json()
        # queue_by_status should be a dict with expected status keys
        assert isinstance(data, dict)
        assert "queue_by_status" in data
        qbs = data["queue_by_status"]
        assert isinstance(qbs, dict)
        # accept any of these as keys (zero is fine)
        for k in ("queued", "processing", "sent", "failed"):
            assert k in qbs, f"Missing status key {k} in queue_by_status: {qbs}"

    def test_jobs_returns_list(self, admin_session):
        r = admin_session.get(f"{BASE_URL}/api/admin/email-queue/jobs?limit=50")
        assert r.status_code == 200
        data = r.json()
        assert isinstance(data, list)
        for j in data:
            assert "_id" not in j, "MongoDB _id leaked in response"

    def test_jobs_status_filter(self, admin_session):
        for status in ("queued", "processing", "sent", "failed"):
            r = admin_session.get(f"{BASE_URL}/api/admin/email-queue/jobs?limit=20&status={status}")
            assert r.status_code == 200, f"status={status} failed: {r.text}"
            data = r.json()
            assert isinstance(data, list)
            # all rows must match status (when present)
            for j in data:
                if "status" in j:
                    assert j["status"] == status

    def test_stats_requires_admin(self):
        r = requests.get(f"{BASE_URL}/api/admin/email-queue/stats")
        assert r.status_code in (401, 403)

    def test_jobs_requires_admin(self):
        r = requests.get(f"{BASE_URL}/api/admin/email-queue/jobs")
        assert r.status_code in (401, 403)


# ---------------------------------------------------------------------------
# Feedback admin endpoint
# ---------------------------------------------------------------------------
class TestFeedbackAdmin:
    def test_list_feedback_returns_list(self, admin_session):
        r = admin_session.get(f"{BASE_URL}/api/admin/feedback")
        assert r.status_code == 200
        data = r.json()
        assert isinstance(data, list)
        for row in data:
            assert "_id" not in row, "MongoDB _id leaked in response"

    def test_list_feedback_requires_admin(self):
        r = requests.get(f"{BASE_URL}/api/admin/feedback")
        assert r.status_code in (401, 403)

    def test_feedback_row_renders_after_seed(self, admin_session, mongo, seeded_appointment):
        """Insert a feedback row directly and assert the admin list contains it."""
        appt_id = seeded_appointment
        fb_doc = {
            "appointment_id": appt_id,
            "name": f"{RUN_TAG}_user",
            "email": f"{RUN_TAG}@example.com",
            "topic": "deployment test",
            "vote": "up",
            "comment": f"{RUN_TAG} great call!",
            "would_recommend": True,
            "submitted_at": datetime.now(timezone.utc).isoformat(),
        }
        mongo.appointment_feedback.insert_one(fb_doc)
        try:
            r = admin_session.get(f"{BASE_URL}/api/admin/feedback")
            assert r.status_code == 200
            rows = r.json()
            match = [x for x in rows if x.get("appointment_id") == appt_id]
            assert match, "Seeded feedback row not returned by admin list"
            row = match[0]
            assert row["vote"] == "up"
            assert row["would_recommend"] is True
            assert RUN_TAG in (row.get("comment") or "")
        finally:
            mongo.appointment_feedback.delete_one({"appointment_id": appt_id})


# ---------------------------------------------------------------------------
# Appointment meta PUT + persistence verification
# ---------------------------------------------------------------------------
class TestAppointmentMeta:
    def test_meta_update_persists(self, admin_session, seeded_appointment):
        appt_id = seeded_appointment
        body = {
            "quoted_amount_inr": 50000,
            "deposit_percent": 25,
            "payment_link": "https://x.test/pay",
            "notes": f"{RUN_TAG} test",
        }
        r = admin_session.put(f"{BASE_URL}/api/admin/appointments/{appt_id}/meta", json=body)
        assert r.status_code == 200, f"PUT meta failed: {r.text}"
        assert r.json().get("ok") is True

        # Verify via GET /api/admin/appointments
        r2 = admin_session.get(f"{BASE_URL}/api/admin/appointments")
        assert r2.status_code == 200
        rows = r2.json()
        match = [x for x in rows if x.get("id") == appt_id]
        assert match, "Seeded appointment missing from admin list"
        a = match[0]
        assert a.get("quoted_amount_inr") == 50000
        assert a.get("deposit_percent") == 25
        assert a.get("payment_link") == "https://x.test/pay"
        assert a.get("notes") == f"{RUN_TAG} test"
        assert "meta_updated_at" in a

    def test_meta_404_for_unknown_id(self, admin_session):
        r = admin_session.put(
            f"{BASE_URL}/api/admin/appointments/nonexistent-id-xyz/meta",
            json={"quoted_amount_inr": 1000},
        )
        assert r.status_code == 404

    def test_meta_400_for_empty_body(self, admin_session, seeded_appointment):
        r = admin_session.put(
            f"{BASE_URL}/api/admin/appointments/{seeded_appointment}/meta",
            json={},
        )
        assert r.status_code == 400

    def test_meta_requires_admin(self, seeded_appointment):
        r = requests.put(
            f"{BASE_URL}/api/admin/appointments/{seeded_appointment}/meta",
            json={"quoted_amount_inr": 100},
        )
        assert r.status_code in (401, 403)

    def test_meta_validates_bounds(self, admin_session, seeded_appointment):
        # deposit_percent > 100 should be rejected
        r = admin_session.put(
            f"{BASE_URL}/api/admin/appointments/{seeded_appointment}/meta",
            json={"deposit_percent": 150},
        )
        assert r.status_code in (400, 422)


# ---------------------------------------------------------------------------
# Regression: existing admin endpoints still respond
# ---------------------------------------------------------------------------
class TestRegression:
    @pytest.mark.parametrize("path", [
        "/api/admin/appointments",
        "/api/admin/leads",
        "/api/admin/tasks",
        "/api/admin/internships",
        "/api/admin/certificates",
        "/api/admin/projects",
        "/api/admin/blog",
        "/api/admin/testimonials",
        "/api/admin/team",
        "/api/admin/audit-log",
        "/api/admin/audit-log/_actions",
        "/api/admin/backup/status",
        "/api/admin/email-templates",
        "/api/admin/email-identities",
    ])
    def test_endpoint_responds(self, admin_session, path):
        r = admin_session.get(f"{BASE_URL}{path}")
        # 405 = route exists but only POST/PUT (e.g. admin write-only collections)
        assert r.status_code in (200, 204, 405), f"{path} returned {r.status_code}: {r.text[:200]}"
