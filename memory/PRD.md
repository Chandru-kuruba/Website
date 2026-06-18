# Chand Web Technology — Platform PRD

## Session 7 (2026-06-18) — Post-meeting Follow-up + Self-serve Quote Builder

### A. Post-meeting follow-up (`app/routers/followup.py` + `app/services/reminders.py`)
- Background loop sends a single follow-up email ~30 min after each confirmed appointment ends (capped at 7 days back)
- Email contains 3 CTAs:
  1. 👍 / 👎 one-click vote → `/feedback/<reschedule_token>?vote=up|down` auto-records
  2. **"Lock the project"** — if admin set `payment_link` on the appointment + `quoted_amount_inr` + `deposit_percent`, the CTA shows the calculated deposit amount (e.g. "Pay 25% deposit (₹50,000)"). Falls back to admin's `cta_lock_in_url` or `/quote`.
  3. **"Leave a Google review"** — only shown when admin sets `google_review_url`
- Persisted via `followup_sent` flag on appointment doc so it fires once
- Verified: appointment with slot_utc=1h ago → follow-up fires, flag set
- New public `/feedback/:token` page (Feedback.jsx): identity card + thumbs picker + comment box; or success state with the 3 CTAs
- New backend endpoints: `GET/POST /api/appointments/feedback/{token}`, admin `GET /api/admin/feedback`, admin `PUT /api/admin/appointments/{id}/meta` (set quoted_amount, payment_link, deposit_percent)

### B. Self-serve Quote Builder with dynamic admin-set pricing
- New `app/routers/quotes.py`:
  - `GET /api/quote/config` (public) returns admin's project_types/tiers/addons
  - `POST /api/quote/submit` validates, computes total (base_price × tier multiplier + addon prices), stores in `quote_requests`, emails customer + admin
  - Admin: `GET/PUT /api/admin/quote/config` (full pricing matrix), `GET /admin/quotes` (filter by status), `PUT /admin/quotes/{id}` (status, admin_notes), `DELETE`
- Seeded 3 default tiers (Starter×1.0 / Growth×2.0 / Enterprise×4.0), 6 project types, 8 add-ons
- Public `/quote` page (Quote.jsx): 4-step picker (project → tier → add-ons → contact form) with live sticky estimate
- Admin `/{admin}/quotes` page (AdminQuotes.jsx): 3 tabs — Submissions (status pipeline), Pricing Config (inline table editor for tiers/projects/addons), Post-meeting Follow-up settings (toggle + Google review URL + default deposit %)
- New nav entry **"Get a Quote"** in public navbar
- New admin sidebar entry **"Quotes & Pricing"**

**Verified end-to-end**: SaaS/Growth + 3 add-ons → ₹2,85,000 (correctly applies tier multiplier + addons), customer auto-reply email, admin notification, status update in admin pipeline.

## Earlier Sessions
S1 Bootstrap · S2 Open/Close (replaced) · S3 Domain×Week tasks · S4 Work submissions · S5 Appt reminders+reschedule · S6 LinkedIn+daily reminders+newsletter · S6.5 Razorpay webhook hardening

## Test Credentials
See `/app/memory/test_credentials.md`

## Backlog
- Submission status email to intern
- Auto-issue completion certificate when all weeks approved + "Wall of Builds"
- AI chat widget on services pages (Universal LLM key)
- Razorpay payment links integration per quote (one-click pay)
