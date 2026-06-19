"""Iteration 8: Intern internship freeze feature tests.

Validates that once an intern has a PAID certificate (`certificates.paid==True`)
for their offer letter id, the public /tasks endpoints freeze:
  - POST /api/tasks/unlock returns completed=true, tasks=[], certificate={...}
  - POST /api/tasks/submit-work returns 403 with body mentioning "completed"
  - GET  /api/tasks/file/{task_id}?offer_letter_id=... returns 403 ("completed")
  - Even brand-new admin-added tasks for that domain MUST NOT leak through
  - Referral endpoints remain unaffected by the freeze

Test data is created directly in Mongo to avoid live SMTP/Razorpay side
effects, and cleaned up afterwards. All seeded ids use a TEST_ prefix.
"""
import base64
import os
from datetime import datetime, timezone

import pytest
import requests
from pymongo import MongoClient

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL", "https://chand-saas-hub.preview.emergentagent.com").rstrip("/")
MONGO_URL = os.environ.get("MONGO_URL", "mongodb://localhost:27017")
DB_NAME = os.environ.get("DB_NAME", "chand_web_tech")

# TEST_ prefixed unique sentinel values
TEST_OFFER_ID_BASELINE = "CWT-OL-TEST98-BASE"
TEST_OFFER_ID_FREEZE = "CWT-OL-TEST99-FREEZE"
TEST_DOMAIN = "TEST_FREEZE_DOMAIN"
TEST_CERT_ID = "CWT2026-TEST99"


@pytest.fixture(scope="module")
def mongo():
    client = MongoClient(MONGO_URL)
    db = client[DB_NAME]
    yield db
    # Cleanup all TEST_ data
    db.offer_letters.delete_many({"offer_id": {"$in": [TEST_OFFER_ID_BASELINE, TEST_OFFER_ID_FREEZE]}})
    db.certificates.delete_many({"certificate_id": TEST_CERT_ID})
    db.certificates.delete_many({"offer_id": {"$in": [TEST_OFFER_ID_BASELINE, TEST_OFFER_ID_FREEZE]}})
    db.domain_configs.delete_many({"domain": TEST_DOMAIN})
    db.tasks.delete_many({"domain": TEST_DOMAIN})
    db.work_submissions.delete_many({"offer_letter_id": {"$in": [TEST_OFFER_ID_BASELINE, TEST_OFFER_ID_FREEZE]}})
    client.close()


@pytest.fixture(scope="module")
def seed(mongo):
    """Seed two offer letters (baseline + freeze), one open domain config,
    and one open task."""
    now_iso = datetime.now(timezone.utc).isoformat()

    # Offer letters
    mongo.offer_letters.delete_many({"offer_id": {"$in": [TEST_OFFER_ID_BASELINE, TEST_OFFER_ID_FREEZE]}})
    mongo.offer_letters.insert_many([
        {
            "id": "test-ol-baseline",
            "offer_id": TEST_OFFER_ID_BASELINE,
            "student_name": "TEST Baseline Intern",
            "student_email": "test_baseline@example.com",
            "domain": TEST_DOMAIN,
            "start_date": "2026-01-01",
            "end_date": "2026-03-01",
            "can_refer": True,
            "created_at": now_iso,
        },
        {
            "id": "test-ol-freeze",
            "offer_id": TEST_OFFER_ID_FREEZE,
            "student_name": "TEST Frozen Intern",
            "student_email": "test_frozen@example.com",
            "domain": TEST_DOMAIN,
            "start_date": "2026-01-01",
            "end_date": "2026-03-01",
            "can_refer": True,
            "created_at": now_iso,
        },
    ])

    # Domain config (open)
    mongo.domain_configs.delete_many({"domain": TEST_DOMAIN})
    mongo.domain_configs.insert_one({
        "id": "test-dc",
        "domain": TEST_DOMAIN,
        "duration_weeks": 4,
        "is_open": True,
        "description": "TEST domain for freeze tests",
        "created_at": now_iso,
        "updated_at": now_iso,
    })

    # One open task with valid PDF
    pdf_bytes = b"%PDF-1.4\n%\xe2\xe3\xcf\xd3\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF"
    mongo.tasks.delete_many({"domain": TEST_DOMAIN})
    task_id = "test-task-w1"
    mongo.tasks.insert_one({
        "id": task_id,
        "domain": TEST_DOMAIN,
        "week_number": 1,
        "title": "TEST Week 1",
        "description": "test task",
        "filename": "test.pdf",
        "size_bytes": len(pdf_bytes),
        "pdf_b64": base64.b64encode(pdf_bytes).decode("ascii"),
        "is_open": True,
        "scheduled_open_at": None,
        "created_at": now_iso,
    })

    yield {"task_id": task_id, "pdf_bytes": pdf_bytes}


# =============================================================================
# BASELINE: non-completed intern flow (proves freeze doesn't break normal path)
# =============================================================================

class TestBaselineNonCompleted:
    def test_unlock_returns_tasks_and_completed_false(self, seed):
        r = requests.post(f"{BASE_URL}/api/tasks/unlock",
                          json={"offer_letter_id": TEST_OFFER_ID_BASELINE}, timeout=15)
        assert r.status_code == 200, r.text
        data = r.json()
        assert data.get("completed") is False
        assert isinstance(data.get("tasks"), list)
        assert len(data["tasks"]) == 1
        assert data["tasks"][0]["week_number"] == 1
        assert data["intern"]["offer_id"] == TEST_OFFER_ID_BASELINE
        assert "certificate" not in data or data.get("certificate") is None

    def test_baseline_can_download_task(self, seed):
        r = requests.get(
            f"{BASE_URL}/api/tasks/file/{seed['task_id']}",
            params={"offer_letter_id": TEST_OFFER_ID_BASELINE}, timeout=15)
        assert r.status_code == 200
        assert r.headers.get("content-type", "").startswith("application/pdf")


# =============================================================================
# FREEZE: paid certificate inserted -> intern's portal is frozen
# =============================================================================

class TestFrozenIntern:
    @pytest.fixture(autouse=True)
    def _insert_paid_cert(self, mongo):
        mongo.certificates.delete_many({"offer_id": TEST_OFFER_ID_FREEZE})
        mongo.certificates.insert_one({
            "id": "test-cert-frozen",
            "certificate_id": TEST_CERT_ID,
            "offer_id": TEST_OFFER_ID_FREEZE,
            "student_name": "TEST Frozen Intern",
            "student_email": "test_frozen@example.com",
            "domain": TEST_DOMAIN,
            "duration": "8 weeks",
            "issue_date": "2026-01-15",
            "completion_date": "2026-01-15",
            "paid": True,
            "paid_at": "2026-01-15T10:00:00+00:00",
            "amount_inr": 999,
            "currency": "INR",
            "created_at": "2026-01-15T10:00:00+00:00",
        })

    def test_unlock_returns_completed_with_certificate(self, seed):
        r = requests.post(f"{BASE_URL}/api/tasks/unlock",
                          json={"offer_letter_id": TEST_OFFER_ID_FREEZE}, timeout=15)
        assert r.status_code == 200, r.text
        data = r.json()
        assert data.get("completed") is True
        assert data.get("tasks") == []
        cert = data.get("certificate")
        assert cert is not None
        assert cert.get("certificate_id") == TEST_CERT_ID
        assert cert.get("issue_date") == "2026-01-15"
        assert cert.get("paid_at") is not None

    def test_submit_work_blocked_with_403(self, seed):
        files = {"zip_file": ("w.zip", b"PK\x03\x04dummy", "application/zip")}
        data = {"offer_letter_id": TEST_OFFER_ID_FREEZE, "week_number": "1", "notes": "x"}
        r = requests.post(f"{BASE_URL}/api/tasks/submit-work", data=data, files=files, timeout=15)
        assert r.status_code == 403, r.text
        assert "completed" in r.text.lower()

    def test_submission_not_persisted(self, seed, mongo):
        # No new submission must have been written for the frozen intern
        cnt = mongo.work_submissions.count_documents({"offer_letter_id": TEST_OFFER_ID_FREEZE})
        assert cnt == 0

    def test_file_download_blocked_with_403(self, seed):
        r = requests.get(
            f"{BASE_URL}/api/tasks/file/{seed['task_id']}",
            params={"offer_letter_id": TEST_OFFER_ID_FREEZE}, timeout=15)
        assert r.status_code == 403, r.text
        assert "completed" in r.text.lower()

    def test_admin_adds_new_task_still_invisible(self, seed, mongo):
        """After freeze, even brand-new tasks added by admin must not appear."""
        new_task_id = "test-task-w2-after-freeze"
        mongo.tasks.insert_one({
            "id": new_task_id,
            "domain": TEST_DOMAIN,
            "week_number": 2,
            "title": "TEST Late W2",
            "description": "added after freeze",
            "filename": "w2.pdf",
            "size_bytes": 10,
            "pdf_b64": base64.b64encode(b"%PDF-1.4 dummy").decode("ascii"),
            "is_open": True,
            "scheduled_open_at": None,
            "created_at": datetime.now(timezone.utc).isoformat(),
        })
        try:
            r = requests.post(f"{BASE_URL}/api/tasks/unlock",
                              json={"offer_letter_id": TEST_OFFER_ID_FREEZE}, timeout=15)
            assert r.status_code == 200
            data = r.json()
            assert data["completed"] is True
            assert data["tasks"] == []
        finally:
            mongo.tasks.delete_one({"id": new_task_id})

    def test_referral_stats_still_works(self, seed):
        r = requests.get(
            f"{BASE_URL}/api/referrals/stats",
            params={"offer_letter_id": TEST_OFFER_ID_FREEZE}, timeout=15)
        assert r.status_code == 200, r.text
        body = r.json()
        # Referral endpoint must respond normally; we only assert it didn't 403.
        assert isinstance(body, dict)
