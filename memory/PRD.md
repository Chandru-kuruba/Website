# Chand Web Technology - Project Setup

## Source
Cloned from: https://github.com/Chandru-kuruba/Website/tree/4-push (branch: `4-push`)

## Status
- Backend (FastAPI on :8001) running via supervisor — admin seeded, reminders loop active, **email queue worker active**.
- Frontend (React/CRA on :3000) running via supervisor.
- MongoDB running locally; DB: `chand_web_tech`.

## Environment
- `/app/backend/.env` — exact values from user (Mongo, JWT, GoDaddy SMTP, Razorpay LIVE keys, Google OAuth, IPInfo, FRONTEND_URL).
- `/app/frontend/.env` — `REACT_APP_BACKEND_URL`, `REACT_APP_PUBLIC_SITE_URL`.

## Admin credentials
- Email: `admin@chandwebtech.com`
- Password: `ChandAdmin@2026`

### Iteration 3 — Pluggable email provider (SMTP ⇄ Resend) admin panel (2026-06-18)
1. **DB-backed provider config** (`/app/backend/app/services/email_provider.py`):
   - Singleton in Mongo collection `email_provider_config` — `{provider, resend_api_key, resend_from, resend_reply_to}`.
   - 10-sec in-process cache, hot-swap on save (no restart needed).
   - `send_email()` checks the active provider on every call. If Resend send fails (bad key, unverified domain, …) it auto-falls-back to SMTP for that one email.
2. **`resend==2.32.2`** added to `requirements.txt` (installed via `--no-deps`).
3. **Admin endpoints**:
   - `GET /api/admin/email-provider` — returns config with API key masked.
   - `PUT /api/admin/email-provider` — saves; leaving `resend_api_key` blank keeps the existing key.
   - `POST /api/admin/email-provider/test` — sends a real test email NOW (bypasses queue), supports `provider_override` to test either lane.
4. **Admin UI** at `/admin/email-provider` (`AdminEmailProvider.jsx`):
   - Toggle: SMTP / Resend, with each card showing per-provider quotas (500/day SMTP · 3k-mo free / 50k-mo $20 Resend).
   - Inputs for API key (password type, never re-populated), From address, Reply-To.
   - Test-send panel with three buttons: Active / SMTP / Resend.
   - Quick reference card.

## What's been implemented

### Iteration 1 — Initial clone & boot (2026-06-18)
- Cloned `4-push` branch, installed deps (`pip install --no-deps` to bypass litellm pin), built `.env` files.
- Both services running; homepage verified by screenshot.

### Iteration 2 — Referral tracker + rate-limited email queue (2026-06-18)
1. **Persistent email queue** (`/app/backend/app/services/email_queue.py`):
   - **Client emails** → immediate (priority 0). Lead acks, quotes, appointments, payments, application acknowledgements.
   - **Intern emails** → 30-sec delay (priority 1). Offer letters, certificates, task reminders, payout notifications.
   - **Newsletter** → slow lane (priority 2), shares the intern daily bucket.
   - 6-sec cooldown between every send.
   - After 45 consecutive sends → 60-sec break.
   - Daily caps (IST): **30 client + 470 intern/newsletter = 500/day**. Items deferred to next IST midnight on cap-hit.
   - 3-attempt retry with backoff.
   - Persisted in MongoDB `email_queue` collection; counters in `email_quota`.
2. **Admin queue inspector**:
   - `GET /api/admin/email-queue/stats` — caps, counters, queue status, rate-limit config.
   - `GET /api/admin/email-queue/jobs?limit=N&status=...`
3. **Referral tracker on `/tasks`** (intern dashboard):
   - Share buttons: Copy / WhatsApp / LinkedIn / X-Twitter / Email — all with **UTM-tagged links** (`utm_source/medium/campaign/content`).
   - `utm_breakdown` chips on the panel showing per-channel referral counts.
4. **UTM persistence**:
   - `InternshipApplicationIn` schema accepts `utm_source/medium/campaign/content`.
   - `/internships?ref=<offer_id>&utm_*=...` form submission persists them on the application.
   - `GET /api/referrals/stats` returns `utm_breakdown` dict so the intern sees channel attribution live.

## Notes / Highlights
- ⚠️ **Razorpay keys are LIVE** (`rzp_live_...`) — any payment is real money.
- SMTP uses GoDaddy with the user's actual credentials. All emails are deliverable.
- Pending tests recommend that the burst-break (60s sleep) doesn't yield to incoming higher-priority client emails. Acceptable for now per testing agent comments.

## Backlog / P1
- Surface the email queue dashboard inside the admin UI (only the API exists today; no React page yet).
- (P2) Allow the burst-break to be interrupted by a fresh client email.
- (P2) Show UTM breakdown on the AdminReferrals page too.
