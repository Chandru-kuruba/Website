"""Iteration 4 tests: referrals, task visibility, offer-letter PDF fallback, mobile nav.
Covers backend feature batch:
 - Internships settings + apply
 - Referrals: can_refer toggle, lookup, UPI save, stats
 - Admin referrals: list + leaderboard
 - Tasks: visibility flag, scheduled_open_at, unlock filtering, file gated by visibility
 - Admin offer-letter PDF (fpdf2 fallback when cairosvg missing)
"""
import os
import datetime as dt
import requests
import pytest

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL", "https://fourth-push-build.preview.emergentagent.com").rstrip("/")
ADMIN_EMAIL = "admin@chandwebtech.com"
ADMIN_PASS = "ChandAdmin@2026"
OFFER_ID = os.environ.get("TEST_OFFER_ID", "CWT-OL-202606-FED595")


# ---------- fixtures ----------
@pytest.fixture(scope="session")
def admin_token():
    r = requests.post(f"{BASE_URL}/api/auth/login", json={"email": ADMIN_EMAIL, "password": ADMIN_PASS}, timeout=30)
    assert r.status_code == 200, r.text
    return r.json()["access_token"]


@pytest.fixture(scope="session")
def admin_headers(admin_token):
    return {"Authorization": f"Bearer {admin_token}"}


# ---------- Internships ----------
class TestInternships:
    def test_settings_ok(self):
        r = requests.get(f"{BASE_URL}/api/internships/settings", timeout=15)
        assert r.status_code == 200
        body = r.json()
        assert "is_open" in body

    def test_apply_without_ref(self):
        payload = {
            "name": "TEST Referral Tester",
            "email": "test_ref_apply@example.com",
            "phone": "9999999991",
            "domain": "Frontend Development",
            "duration": "4 weeks",
            "education": "B.Tech",
            "college": "Test College",
            "degree": "B.Tech",
            "year": "3rd",
        }
        r = requests.post(f"{BASE_URL}/api/internships/apply", json=payload, timeout=30)
        assert r.status_code in (200, 201), r.text
        body = r.json()
        assert "application_id" in body or "id" in body


# ---------- Referrals ----------
class TestReferrals:
    def test_toggle_can_refer_true(self, admin_headers):
        r = requests.put(
            f"{BASE_URL}/api/admin/offer-letters/{OFFER_ID}/can-refer",
            json={"can_refer": True},
            headers=admin_headers,
            timeout=20,
        )
        assert r.status_code == 200, r.text
        # body may include offer letter; just smoke check JSON
        assert isinstance(r.json(), dict)

    def test_lookup_when_enabled(self):
        r = requests.get(f"{BASE_URL}/api/referrals/lookup", params={"code": OFFER_ID}, timeout=15)
        assert r.status_code == 200
        body = r.json()
        assert body.get("valid") is True
        assert body.get("referrer_name")

    def test_toggle_can_refer_false_then_lookup_invalid(self, admin_headers):
        rput = requests.put(
            f"{BASE_URL}/api/admin/offer-letters/{OFFER_ID}/can-refer",
            json={"can_refer": False},
            headers=admin_headers,
            timeout=20,
        )
        assert rput.status_code == 200
        r = requests.get(f"{BASE_URL}/api/referrals/lookup", params={"code": OFFER_ID}, timeout=15)
        assert r.status_code == 200
        body = r.json()
        assert body.get("valid") is False
        # re-enable for downstream tests
        requests.put(
            f"{BASE_URL}/api/admin/offer-letters/{OFFER_ID}/can-refer",
            json={"can_refer": True},
            headers=admin_headers,
            timeout=20,
        )

    def test_upi_save_requires_can_refer(self, admin_headers):
        # Disable
        requests.put(
            f"{BASE_URL}/api/admin/offer-letters/{OFFER_ID}/can-refer",
            json={"can_refer": False},
            headers=admin_headers,
            timeout=20,
        )
        r = requests.post(
            f"{BASE_URL}/api/referrals/upi",
            json={"offer_letter_id": OFFER_ID, "upi_id": "test@upi"},
            timeout=15,
        )
        # Re-enable
        requests.put(
            f"{BASE_URL}/api/admin/offer-letters/{OFFER_ID}/can-refer",
            json={"can_refer": True},
            headers=admin_headers,
            timeout=20,
        )
        assert r.status_code == 403, f"expected 403, got {r.status_code} {r.text}"

    def test_upi_save_when_enabled_and_stats(self, admin_headers):
        # ensure enabled
        requests.put(
            f"{BASE_URL}/api/admin/offer-letters/{OFFER_ID}/can-refer",
            json={"can_refer": True},
            headers=admin_headers,
            timeout=20,
        )
        upi = "tester@upi"
        r = requests.post(
            f"{BASE_URL}/api/referrals/upi",
            json={"offer_letter_id": OFFER_ID, "upi_id": upi},
            timeout=15,
        )
        assert r.status_code == 200, r.text
        # Verify via stats
        s = requests.get(f"{BASE_URL}/api/referrals/stats", params={"offer_letter_id": OFFER_ID}, timeout=15)
        assert s.status_code == 200
        body = s.json()
        assert "intern" in body and "items" in body
        assert body["intern"].get("upi_id") == upi
        assert body["intern"].get("can_refer") is True

    def test_apply_with_referral_then_admin_list_and_leaderboard(self, admin_headers):
        payload = {
            "name": "TEST Referred Candidate",
            "email": "test_ref_referred@example.com",
            "phone": "9999999992",
            "domain": "Frontend Development",
            "duration": "4 weeks",
            "education": "B.Tech",
            "college": "Test College",
            "degree": "B.Tech",
            "year": "3rd",
            "referred_by": OFFER_ID,
        }
        r = requests.post(f"{BASE_URL}/api/internships/apply", json=payload, timeout=30)
        assert r.status_code in (200, 201), r.text

        listing = requests.get(f"{BASE_URL}/api/admin/referrals", headers=admin_headers, timeout=20)
        assert listing.status_code == 200, listing.text
        data = listing.json()
        # accept list or {items:[]}
        items = data if isinstance(data, list) else data.get("items", [])
        emails = [(it.get("email") or it.get("applicant_email") or "") for it in items]
        assert any("test_ref_referred@example.com" == e for e in emails), f"missing referral in admin list. emails={emails[:5]}"
        # check fields present on at least one row
        sample = next((it for it in items if (it.get("email") or it.get("applicant_email")) == "test_ref_referred@example.com"), items[0] if items else {})
        assert any(k in sample for k in ("referrer_name", "referrer", "referrer_offer_id"))

        lb = requests.get(f"{BASE_URL}/api/admin/referrals/leaderboard", headers=admin_headers, timeout=20)
        assert lb.status_code == 200, lb.text
        lbdata = lb.json()
        rows = lbdata if isinstance(lbdata, list) else lbdata.get("items", [])
        assert any((row.get("total_referrals", 0) or row.get("count", 0)) >= 1 for row in rows)


# ---------- Tasks visibility ----------
class TestTasksVisibility:
    @pytest.fixture(scope="class")
    def task_id(self, admin_headers):
        r = requests.get(f"{BASE_URL}/api/admin/tasks", headers=admin_headers, timeout=20)
        assert r.status_code == 200, r.text
        data = r.json()
        items = data if isinstance(data, list) else data.get("items", [])
        assert items, "No tasks present in admin tasks listing"
        # Prefer a task that already has the visibility fields (newer document)
        with_fields = [it for it in items if "is_open" in it and "scheduled_open_at" in it]
        sample = with_fields[0] if with_fields else items[0]
        return sample.get("id") or sample.get("task_id") or sample.get("_id")

    def test_admin_tasks_fields(self, admin_headers):
        r = requests.get(f"{BASE_URL}/api/admin/tasks", headers=admin_headers, timeout=20)
        assert r.status_code == 200
        data = r.json()
        items = data if isinstance(data, list) else data.get("items", [])
        # All task records must expose visibility fields; some legacy docs miss them.
        missing = [it.get("id") for it in items if "is_open" not in it or "scheduled_open_at" not in it]
        assert not missing, f"Tasks missing visibility fields: {missing}"

    def test_open_task_then_unlock_returns_it(self, admin_headers, task_id):
        r = requests.put(
            f"{BASE_URL}/api/admin/tasks/{task_id}/visibility",
            json={"is_open": True},
            headers=admin_headers,
            timeout=20,
        )
        assert r.status_code == 200, r.text
        unlock = requests.post(
            f"{BASE_URL}/api/tasks/unlock",
            json={"offer_letter_id": OFFER_ID},
            timeout=20,
        )
        assert unlock.status_code == 200, unlock.text
        data = unlock.json()
        tasks_list = data if isinstance(data, list) else (data.get("tasks") or data.get("items") or [])
        ids = [t.get("id") or t.get("task_id") or t.get("_id") for t in tasks_list]
        assert task_id in ids, f"open task not in unlock response. ids={ids}"

    def test_close_task_excluded_from_unlock(self, admin_headers, task_id):
        # close it: is_open false and clear schedule
        r = requests.put(
            f"{BASE_URL}/api/admin/tasks/{task_id}/visibility",
            json={"is_open": False, "scheduled_open_at": ""},
            headers=admin_headers,
            timeout=20,
        )
        assert r.status_code == 200, r.text
        unlock = requests.post(f"{BASE_URL}/api/tasks/unlock", json={"offer_letter_id": OFFER_ID}, timeout=20)
        assert unlock.status_code == 200
        data = unlock.json()
        tasks_list = data if isinstance(data, list) else (data.get("tasks") or data.get("items") or [])
        ids = [t.get("id") or t.get("task_id") or t.get("_id") for t in tasks_list]
        assert task_id not in ids

    def test_file_403_when_closed(self, admin_headers, task_id):
        # still closed from previous test
        r = requests.get(
            f"{BASE_URL}/api/tasks/file/{task_id}",
            params={"offer_letter_id": OFFER_ID},
            timeout=20,
            allow_redirects=False,
        )
        assert r.status_code == 403, f"expected 403 got {r.status_code} body={r.text[:200]}"

    def test_file_200_when_open(self, admin_headers, task_id):
        requests.put(
            f"{BASE_URL}/api/admin/tasks/{task_id}/visibility",
            json={"is_open": True},
            headers=admin_headers,
            timeout=20,
        )
        r = requests.get(
            f"{BASE_URL}/api/tasks/file/{task_id}",
            params={"offer_letter_id": OFFER_ID},
            timeout=30,
            allow_redirects=False,
        )
        assert r.status_code == 200, r.text[:300]

    def test_schedule_clears_when_empty_string(self, admin_headers, task_id):
        future = (dt.datetime.utcnow() + dt.timedelta(days=1)).isoformat() + "Z"
        # schedule
        r = requests.put(
            f"{BASE_URL}/api/admin/tasks/{task_id}/visibility",
            json={"is_open": False, "scheduled_open_at": future},
            headers=admin_headers,
            timeout=20,
        )
        assert r.status_code == 200
        # clear
        r2 = requests.put(
            f"{BASE_URL}/api/admin/tasks/{task_id}/visibility",
            json={"scheduled_open_at": ""},
            headers=admin_headers,
            timeout=20,
        )
        assert r2.status_code == 200
        # verify
        all_r = requests.get(f"{BASE_URL}/api/admin/tasks", headers=admin_headers, timeout=20)
        items = all_r.json() if isinstance(all_r.json(), list) else all_r.json().get("items", [])
        match = next((it for it in items if (it.get("id") or it.get("task_id") or it.get("_id")) == task_id), None)
        assert match is not None
        assert not match.get("scheduled_open_at"), f"schedule not cleared: {match.get('scheduled_open_at')}"


# ---------- Offer letter PDF ----------
class TestOfferLetterPDF:
    def test_admin_offer_letter_pdf(self, admin_headers):
        # Get the document id for the offer letter
        listing = requests.get(f"{BASE_URL}/api/admin/offer-letters", headers=admin_headers, timeout=20)
        assert listing.status_code == 200, listing.text
        items = listing.json() if isinstance(listing.json(), list) else listing.json().get("items", [])
        match = next((it for it in items if it.get("offer_id") == OFFER_ID), None)
        assert match, f"Offer letter {OFFER_ID} not found in listing"
        letter_id = match.get("id")
        r = requests.get(
            f"{BASE_URL}/api/admin/offer-letters/{letter_id}/pdf",
            headers=admin_headers,
            timeout=60,
        )
        assert r.status_code == 200, r.text[:300]
        ctype = r.headers.get("content-type", "")
        assert "application/pdf" in ctype, f"content-type={ctype}"
        assert r.content[:4] == b"%PDF", f"not a pdf body: starts={r.content[:8]!r}"
