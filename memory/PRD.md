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

### Iteration 6 — Application form upload + "Where did you hear" + sitemap cleanup (2026-06-18)
1. **Internship application form** (`Internships.jsx`):
   - Replaced the text-only "Resume URL" field with a real **file upload** (PDF / DOC / DOCX, 2 MB cap). Frontend base64-encodes the file and sends it as `resume_b64` + `resume_filename`.
   - The Drive/Dropbox URL field is kept as a fallback for files larger than 2 MB.
   - New **"Where did you hear about us?"** select with 6 options: Social media · College / placement cell · Friends or family · Search engine · Friend's referral link · Other (with free-text follow-up).
2. **Backend**: `InternshipApplicationIn` schema accepts `heard_from`, `heard_from_other`, `resume_filename`, `resume_b64`.
3. **Admin list endpoint** (`GET /api/admin/internships`) now strips `resume_b64` to keep payloads small.
4. **New download endpoint** `GET /api/admin/internships/{aid}/resume` streams the uploaded file with correct media-type + Content-Disposition (admin-only).
5. **Sitemap cleanup**:
   - `public/sitemap.xml` — added `/quote`, `/cookies`, `/refund`, `/internship-policy`. Now 15 public routes.
   - `public/robots.txt` — added Disallow for `/tasks`, `/reschedule/`, `/unsubscribe`, `/feedback/` (token-or-private routes).

### Iteration 5 — Editable email template registry + admin editor (2026-06-18)
1. **Template registry** (`app/services/email_templates.py`) — all 21 events have default `subject` / `title` / `preheader` / `body_html` / `cta_label` / `cta_url` extracted into editable templates using `{{var}}` placeholders. 125 declared variables total.
2. **Override store**: `email_templates` Mongo collection — per-event overrides keyed by `event_key`. Default falls through cleanly when no override exists.
3. **Render helpers**:
   - `render_event(event_key, ctx)` returns `(subject, full_branded_html)`.
   - `preview(event_key, ctx_override, template_override)` for live-editing previews — accepts in-flight (unsaved) template edits.
4. **Admin REST API** (`/api/admin/email-templates`):
   - `GET /` — list all 21 with category, label, override status, variable catalogue
   - `GET /{event_key}` — fetch one with sample_context for previewing
   - `PUT /{event_key}` — save partial override (any subset of fields)
   - `POST /{event_key}/reset` — drop override, fall back to default
   - `POST /{event_key}/preview` — render with sample data + optional in-flight edits, returns rendered subject + full HTML
   - `POST /{event_key}/test-send` — send the rendered email to a chosen address (bypasses the queue)
5. **Admin UI** at `/manage-cwt-portal-2026/email-templates` — three-pane layout:
   - LEFT: filterable list of all 21 templates (shows category chip + "Edited" badge if overridden)
   - CENTER: subject/title/preheader/body_html/cta editor with Save / Reset / Save&Test buttons
   - RIGHT: live preview iframe (rendered HTML), toggle to source view, plus a clickable "Available variables" panel (click any `{{var}}` to copy)
6. Sidebar gets a 4th Email entry: "Email · Templates".

### Iteration 4 — Multi-identity senders + per-event routing (2026-06-18)
1. **Event registry** (`app/services/email_events.py`) — central list of 21 event keys with label/category/description. Every `send_email_async` call now passes an `event_key`.
2. **Identities service** (`app/services/email_identities.py`):
   - Collection `email_identities` — one doc per sender mailbox (SMTP **or** Resend), with own `daily_quota`, `cooldown_seconds`, `burst_size`, `burst_break_seconds`, masked-on-read credentials.
   - Collection `email_event_routes` — maps each event_key → identity_id.
   - Per-identity in-process throttle state (cooldown / burst), per-identity quota in Mongo, automatic failover to default identity on failure or quota-exhaustion.
   - Auto-seeds a `godaddy-smtp` identity from .env on first request.
3. **Queue worker refactored** (`app/services/email_queue.py`) — picks identity from event_key, applies that identity's throttle/quota, stamps `identity_id` + `identity_name` on the sent job, falls back to default identity if primary fails.
4. **Admin REST API** (`app/routers/email_identities_admin.py`):
   - `GET/POST /api/admin/email-identities`
   - `PUT/DELETE /api/admin/email-identities/{id}`
   - `POST /api/admin/email-identities/{id}/make-default`
   - `POST /api/admin/email-identities/{id}/test` — bypasses queue, sends now
   - `GET /api/admin/email-events`
   - `PUT /api/admin/email-events/{event_key}` (use `"__default__"` to clear override)
5. **Admin UI**:
   - `/manage-cwt-portal-2026/email-identities` — card grid of identities (add / edit / delete / make-default / test send), full SMTP & Resend cred form in a modal.
   - `/manage-cwt-portal-2026/email-routing` — table of 21 events grouped by category (client / intern / newsletter), per-row identity dropdown.
   - Existing `/email-provider` "quick switch" page retained as a shortcut.
6. **Migration**: dropped the legacy `date_ist_1` unique index on `email_quota` to allow the new compound `(date_ist, identity_id)` schema. Idempotent on every startup.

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
