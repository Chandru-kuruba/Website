# Chand Web Technology — Platform PRD

## Tech Stack
FastAPI + Motor (Mongo) + React (CRA/craco) + Tailwind + shadcn/ui

## Session 6 (2026-06-18) — LinkedIn + Daily Reminders + Newsletter

### A. "Add to LinkedIn" button in Offer Letter email
- `templates.py` build the official LinkedIn "Add to Profile" deep-link:
  `https://www.linkedin.com/profile/add?startTask=CERTIFICATION_NAME&name=<Domain>%20Internship&organizationName=<COMPANY_NAME>&issueYear=&issueMonth=&expirationYear=&expirationMonth=&certId=<offer_id>&certUrl=<verify-url>`
- Rendered as a blue LinkedIn-branded CTA inside the offer-letter email, alongside the PDF attachment
- Also includes the intern's tasks portal URL with their offer ID hint

### B. Daily task reminders to interns
- Extended `app/services/reminders.py` with `_send_daily_task_reminders()` (added to the existing 5-min loop)
- For every issued offer letter (active domain config), find the **lowest week** that has a task uploaded but NOT yet submitted by that intern → send a reminder
- Tone varies by `days_since_task_opened`: Day 0 = "Start now!", Day 1 = "Complete today", Day 2+ = "Pending — submit ASAP"
- Throttled via `task_reminder_log` collection: only 1 email per (intern, week) per ~20 hours
- Verified end-to-end: 1st pass sends, 2nd pass throttled, submission stops emails for that week, W2 task opening triggers new reminder series

### C. Newsletter system
- **Backend** (`app/routers/newsletter.py`)
  - `POST /api/newsletter/subscribe` (email, name?, subscriber_type=student|client|other, source) — honeypot + rate-limit
  - `GET /api/newsletter/unsubscribe?token=...` (one-click)
  - Admin: `GET /admin/newsletter/subscribers` (filters: type, include_unsubscribed), `/stats`, `DELETE`, `POST /broadcast` (audience: student|client|all, subject, body_html, optional cta), `/broadcasts` (history)
  - Every broadcast email auto-appends unsubscribe footer
- **Frontend**
  - Public: `<NewsletterSignup />` component in PublicLayout footer with "I'm a Student / I'm a Client" toggle
  - Public: `/unsubscribe?token=…` page (Unsubscribe.jsx)
  - Admin: `/{admin}/newsletter` 3-tab page (Subscribers / Compose Broadcast / Broadcast History) with stats cards, CSV export, audience-targeted composer
  - Sidebar entry: *Newsletter*

**Verified**: subscribe (student + client), re-subscribe idempotent, list/filter, broadcast→delivers, unsubscribe→toggles, stats reflect correctly.

## Earlier sessions
- S1 Bootstrap · S2 Open/Close (replaced) · S3 Domain×Week tasks · S4 Work submissions · S5 Appointment reminders+reschedule

## Test Credentials
See `/app/memory/test_credentials.md`

## Backlog
- Email intern on submission status change
- Optional: broadcast send-progress streaming (currently fires-and-forgets via async)
- Razorpay webhook secret empty
- Production domain switch
