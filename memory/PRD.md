# Chand Web Technology — Marketing & Ops Platform

## Original Problem Statement
Clone and run repo `Chandru-kuruba/Website` (third-push branch). Then add:
1. Open/Close toggle for the Internship application page (with dates), admin-controlled
2. Public Tasks pages by duration (1/2/4/5 weeks, Ongoing). Admin uploads PDF tasks per domain.
   Interns enter their Offer Letter ID → see ONLY tasks for their domain in OPEN tracks.

## Tech Stack
FastAPI + Motor (Mongo) + React (CRA/craco) + Tailwind + shadcn/ui.

## What's Implemented

### Session 1 (2026-06-17) — Bootstrap
- Cloned repo into `/app`, configured `.env` (Mongo, JWT, Admin, SMTP, Razorpay, Google OAuth)
- Restored `/app/frontend/.env` with REACT_APP_BACKEND_URL
- Backend + frontend running via supervisor, admin seeded

### Session 2 (2026-06-17) — Open/Close + Task Tracks
**Backend (`/app/backend/app/routers/tasks.py`)** — new router with:
- `GET /api/internships/settings` (public) — returns `is_open`, `open_date`, `close_date`, `closed_message`
- `GET/PUT /api/admin/internships/settings` — admin toggle + dates + custom closed message
- `POST /api/internships/apply` — now blocked with 403 + custom message when `is_open=false`
- `GET /api/tasks/tracks` (public) — only OPEN tracks visible
- `GET/POST/PUT/DELETE /api/admin/task-tracks` — admin track CRUD + open/close toggle
- `GET/POST/DELETE /api/admin/tasks` — admin upload PDF (multipart, max 15MB, validates `%PDF` header), list, delete
- `GET /api/admin/tasks/{id}/pdf` — admin preview download
- `POST /api/tasks/access` — public gated endpoint: verifies offer letter ID, returns ONLY tasks matching intern's domain, blocks if track closed
- `GET /api/tasks/file/{task_id}?offer_letter_id=…` — gated PDF download (validates offer letter + domain + track open)

**Frontend**
- `/internships` (public) — status banner shows OPEN/CLOSED + dates; "Apply" buttons disabled with lock icon when closed
- `/tasks` (public) — new intern portal: pick track → enter Offer Letter ID → see only your-domain tasks
- Admin → `Application Window` page (`/{admin}/internship-settings`) with big OPEN/CLOSE toggle
- Admin → `Tasks & Tracks` page (`/{admin}/tasks`) — left rail of tracks (with per-track Open/Close button), right pane of task PDFs per track, drag-list of upload form
- Sidebar shows "Application Window" and "Tasks & Tracks" entries
- Footer shows "Intern Tasks" public link

**Verified end-to-end** with curl:
- Settings persist; closing applications returns 403 with custom message on POST /internships/apply
- Creating offer letter for Frontend Development domain
- Uploading 2 PDFs (Frontend + Backend) to a "1 Week" track
- Intern Ravi K (Frontend Development offer) → /tasks/access returns ONLY the Frontend task
- Invalid offer letter ID → 404
- Closing a track → public /tasks/tracks returns []; access returns 403

## Seed Data on Startup
- Super admin user (admin@chandwebtech.com)
- Demo content, legal pages

## Test Credentials
See `/app/memory/test_credentials.md`

## Future / Backlog
- Email intern when a task is uploaded for their domain
- Razorpay webhook signature (empty in env)
- Track total tasks completed per intern
- Bulk-issue offer letters from internship applications
- Production deployment to `chandwebtechnology.com`
