# Chand Web Technology — Marketing & Ops Platform

## Tech Stack
FastAPI + Motor (Mongo) + React (CRA/craco) + Tailwind + shadcn/ui.

## What's Implemented (latest)

### Session 3 (2026-06-17) — Domain × Week Task Model (refactor)
Replaced the prior "tracks" concept with a cleaner **domain-centric** model:

**Data model**
- `internship_settings` (singleton) — applications open/close + dates + closed_message
- `domain_configs` — { domain, duration_weeks, is_open, open_date, close_date, description }
- `tasks` — { id, domain, week_number (1..N), title, description, filename, pdf_b64, size_bytes, created_at }
- Uploading a task auto-replaces any existing task at the same `domain+week_number`

**Backend** (`/app/backend/app/routers/tasks.py`)
- Public: `GET /api/internships/settings`, `POST /api/tasks/unlock` (offer letter ID only — returns intern + config + tasks), `GET /api/tasks/file/{id}?offer_letter_id=…` (gated)
- Admin: `GET/PUT/DELETE /api/admin/domain-configs[/{domain}]`, `GET/POST/DELETE /api/admin/tasks[/{id}]`, `GET /api/admin/tasks/{id}/pdf`, `GET/PUT /api/admin/internships/settings`
- Internship apply (`POST /api/internships/apply`) blocked with 403 when applications closed

**Frontend**
- Public `/tasks` — single input "Enter Offer Letter ID" → unlock → renders intern strip + W01…WN grid (filled = View/Download, empty = "Coming soon")
- Admin `/{admin}/tasks` — Left: domain rail with Open/Close + per-domain task count; Right: W01..WN grid with per-week Upload/Replace/Delete; "Configure Domain" form with duration presets (4w/6w/8w/10w/12w)
- Admin `/{admin}/internship-settings` — Big OPEN/CLOSE toggle + dates + closed-message
- Public `/internships` — green/red status banner; Apply buttons lock when closed
- Sidebar entries: *Application Window*, *Tasks & Tracks*

**Verified end-to-end**
- Configure Frontend Development = 4 weeks, OPEN → uploaded W1 + W2
- Configure Backend Development = 6 weeks, OPEN → uploaded W1
- Intern with Frontend offer letter unlocks → sees ONLY 2/4 Frontend tasks (Backend hidden)
- Closed domain → 403 on unlock
- Invalid offer letter → 404
- Replace flow: re-uploading same domain+week swaps the PDF cleanly

## Earlier Sessions
- Session 1: Cloned repo, configured env (Mongo/JWT/Razorpay/Google OAuth/SMTP), services running.
- Session 2: First implementation of open/close + tracks (now replaced by domain-centric model in Session 3).

## Test Credentials
See `/app/memory/test_credentials.md`

## Backlog
- Email intern when a new week task is uploaded for their domain (existing SMTP wired)
- Razorpay webhook signature (empty in env)
- Production deployment to `chandwebtechnology.com`
