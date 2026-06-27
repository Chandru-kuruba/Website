# Chand Web Tech — PRD

## Original Problem Statement
Clone the public repo https://github.com/Chandru-kuruba/Website (branch `main-5`),
set it up with the provided `.env` configuration (live SMTP/Razorpay/Google keys),
and remove all comments from every frontend page/component (`.js`, `.jsx`, `.css`).

## Architecture
- **Backend**: FastAPI (`/app/backend`) with modular routers under `app/routers/*`, services under `app/services/*`, config in `app/config.py`, Motor MongoDB driver.
- **Frontend**: React 19 + CRACO + Tailwind + Radix UI + react-router-dom 7 (`/app/frontend`).
- **DB**: MongoDB at `mongodb://localhost:27017`, database `chand_web_tech`.
- **Infra**: Supervisor manages `backend` (uvicorn, port 8001) and `frontend` (craco start, port 3000). Public access via REACT_APP_BACKEND_URL.

## Personas
1. **Public visitor** — browses services/projects/blog, books appointments, requests quotes, applies for internships, verifies certificates.
2. **Admin (`admin@chandwebtech.com`)** — full management dashboard at `/manage-cwt-portal-2026` (leads, appointments, internships, tasks, blog, certificates, payments, email, audit, backup, etc.).
3. **Intern** — receives offer letters, completes tasks, submits work, gets certificates.

## Core Requirements
- All public + admin routes from `App.js` work behind ProtectedRoute for admin.
- Background jobs: appointment reminders, email queue worker, Google-Drive backup scheduler.
- Integrations: Razorpay payments, Google Calendar OAuth, SMTP (GoDaddy), Resend (optional), IPInfo.
- Seeds run on startup: admin user, demo content, legal pages.

## Implemented (Jun 2026)
- ✅ **Email Limits — category caps (Feb 26, 2026, "470 for intern / 30 for client")**:
  - Made the hardcoded `DAILY_CAP_CLIENT` / `DAILY_CAP_INTERN` (470 / 30) DB-configurable via a singleton doc `email_queue_settings/category_caps`.
  - New endpoints `GET /api/admin/email-limits/category-caps` and `PUT /api/admin/email-limits/category-caps` (audited as `email_category_caps_update`).
  - `email_queue._cap_for_bucket()` + `queue_stats()` now read live caps from DB.
  - `AdminEmailLimits.jsx` rewritten: primary card lets admin set Intern + Client buckets with progress bars and 3 one-click presets. Per-identity throttle moved to "Advanced".
- ✅ Cloned `main-5` branch into `/app/{backend,frontend}` (overwrote existing scaffolding).
- ✅ Installed Python deps (filtered out emergentintegrations/litellm — not used by app code).
- ✅ Installed frontend deps via `yarn`.
- ✅ Wrote provided `.env` to `/app/backend/.env` (FRONTEND_URL + GOOGLE_REDIRECT_URI updated to actual preview host `chand-saas-hub.preview.emergentagent.com`).
- ✅ Backend boots, seeds admin, starts reminder/email/backup background loops.
- ✅ Frontend builds and serves homepage successfully.
- ✅ Stripped all comments from 59 frontend `.js`/`.jsx`/`.css` files using a Babel-parser-based safe stripper that preserves strings/regex/JSX (no false-positive on `http://` in template literals).
- ✅ **Intern post-certificate freeze (Jun 19)** — once an intern's certificate is `paid: true`, their `/tasks` page is frozen:
   - Backend `/api/tasks/unlock` returns `completed:true, tasks:[]` + the certificate metadata.
   - Backend `/api/tasks/submit-work` and `/api/tasks/file/{id}` return 403 with `"completed"` message.
   - Frontend renders `<CompletedBanner>` (cert ID + verify link), hides week list and submit buttons, blocks the SubmitWorkModal.
   - Admin add/delete of tasks post-freeze is invisible to that intern.
   - The Refer & Earn panel stays fully interactive.
- ✅ **Audit log — full admin write coverage (Jun 19)** — 27-action catalog wired into 9 router files:
   - `auth.py`: admin_login, admin_login_failed, admin_logout (logout is best-effort, never 500s).
   - `leads.py`: lead_status_update, lead_delete.
   - `certificates.py`: certificate_create, certificate_mark_paid, certificate_revoke.
   - `templates.py`: offer_letter_issued, offer_letter_delete.
   - `internships.py`: intern_status_update.
   - `referrals.py`: offer_letter_can_refer, mark_payout_paid, seed_test_payout, wipe_test_payouts.
   - `email_identities_admin.py`: identity_create/update/delete/make_default + email_route_set.
   - `email_templates_admin.py`: email_template_save, email_template_reset.
   - `email_provider_admin.py`: email_provider_update.
   - `drive_admin.py`: drive_connected, drive_disconnected, backup_run, backup_delete.
   - Each row stores actor (id/email/role), action, target_id, before/after snapshots (secret-redacted, 400-char truncated), IP, user-agent, path/method. Browseable at admin `/audit-log` with q/actor/action filters.
- ✅ **Mongo → Google Drive backup (Jun 19, "yes default")**:
   - Daily mongodump (gzipped) of `chand_web_tech` at 03:00 IST (configurable), retention=30 (configurable).
   - One-time Drive OAuth from admin `/backup` page using existing GOOGLE_CLIENT_ID/SECRET + new redirect `/api/oauth/drive/callback` with `drive.file` scope; refresh token stored.
   - Admin UI: connect/disconnect, folder ID, retention, schedule hour, enabled toggle, last-run status, file list, per-file download, run-now button.
   - Filename pattern `chand_web_tech__YYYY-MM-DD__HH-MM.gz`.
   - 2 consecutive failures → email `admin@chandwebtech.com` (best-effort).
- ✅ **Deployment-readiness cross-check (Jun 19)**:
   - Mapped all 161 backend endpoints against 140 frontend `api.*` calls — closed the 3 production-blocker gaps:
     - **AdminEmailQueue.jsx** (`/manage-cwt-portal-2026/email-queue`) — calls `GET /admin/email-queue/{stats,jobs}`, 8 stat cards, status filter pills.
     - **AdminFeedback.jsx** (`/manage-cwt-portal-2026/feedback`) — calls `GET /admin/feedback`, 4 stat cards, table.
     - **Appointment-meta modal** in `AdminAppointments.jsx` — pencil button per row → 4-field form → `PUT /admin/appointments/{id}/meta` (quoted_amount_inr, deposit_percent, payment_link, notes); now also writes an `appointment_meta_update` row to the audit log.
   - Sidebar gained "Email Queue" + "Feedback" entries.
   - `deployment_agent` PASS: no hardcoded secrets, env vars properly loaded, CORS valid, supervisor config valid, MongoDB-only, no ML/blockchain deps.

## Backlog (P0/P1/P2)
- P1: End-to-end functional testing of admin auth, lead capture, appointment booking, certificate verification, payment flow (sandbox).
- P2: Review live Razorpay keys — recommend switching to test mode for QA.
- P2: ESLint cleanup of pre-existing warnings (unescaped entities, empty blocks, calendar nested components).

## Implemented (Feb 2026)
- ✅ **Production domain swap (Feb 26, 2026)** — flipped all preview URLs to `chandwebtechnology.com`:
  - `frontend/.env`: `REACT_APP_BACKEND_URL=https://chandwebtechnology.com`
  - `backend/.env`: `FRONTEND_URL=https://chandwebtechnology.com`, `GOOGLE_REDIRECT_URI=https://chandwebtechnology.com/api/oauth/calendar/callback`
  - Drive OAuth redirect (`_drive_redirect_uri()`) derives from `FRONTEND_URL` → automatically `https://chandwebtechnology.com/api/oauth/drive/callback`.
  - Admin login changed to `Chandru@chandwebtechnology.com / Hanumantha@1972` (super_admin role seeded on boot).
  - Cleaned `chand-saas-build.preview.emergentagent.com` placeholders out of `email_templates.py` SAMPLE_CONTEXT.
  - Verified: backend boots, admin login succeeds, codebase grep for any preview URL across `frontend/src` + `backend/app` returns empty.
  - Made the hardcoded `DAILY_CAP_CLIENT` / `DAILY_CAP_INTERN` (470 / 30) DB-configurable via a singleton doc `email_queue_settings/category_caps`.
  - New endpoints `GET /api/admin/email-limits/category-caps` and `PUT /api/admin/email-limits/category-caps` (audited as `email_category_caps_update`).
  - `email_queue._cap_for_bucket()` + `queue_stats()` now read live caps from DB.
  - `AdminEmailLimits.jsx` rewritten: primary card lets admin set the **Intern bucket** (offer letters / certs / task reminders / referrals / newsletter / staff invites) and **Client bucket** (leads / quotes / appointments / admin tests). Includes today's usage progress bars and 3 one-click presets (Daily Default 470/30, Light 100/20, Burst 900/100). Per-identity throttle moved to an "Advanced" section.

## Next Action Items
- Verify on production VPS (`chandwebtechnology.com`) that the new Email · Limits route is reachable after deploy.
- Optional: full E2E regression via testing agent covering staff users + ZeptoMail + Email Limits flows.
