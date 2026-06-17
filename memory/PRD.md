# Chand Web Technology — Platform PRD

## Tech Stack
FastAPI + Motor (Mongo) + React (CRA/craco) + Tailwind + shadcn/ui

## Sessions

### Session 1 (2026-06-17) — Bootstrap
Cloned repo, configured `.env`, restored `frontend/.env`, services running on supervisor.

### Session 2 — Open/Close + Task Tracks (later refactored)

### Session 3 — Domain × Week task model
- `domain_configs`: {domain, duration_weeks, is_open, dates, description}
- `tasks`: {domain, week_number, title, description, pdf_b64}
- Public `/tasks`: single-step unlock by Offer Letter ID → W01..WN cards
- Admin `/{admin}/tasks`: domain rail + W01..WN grid with Upload/Replace/Delete
- Internship applications open/close (separate setting, applied on POST /api/internships/apply)

### Session 4 (2026-06-17) — Work Submissions
**Data model**
- `work_submissions`: {id, offer_letter_id, student_name, student_email, domain, week_number, filename, size_bytes, notes, zip_b64, status, admin_notes, submitted_at, updated_at}
- Status enum: `pending | approved | changes_requested | rejected`
- One submission per intern × week (re-upload replaces)

**Backend** (`/app/backend/app/routers/tasks.py`)
- `POST /api/tasks/submit-work` (multipart): offer_letter_id + week_number + notes? + zip_file
  - Validates: offer letter exists; domain config exists & is_open; week ≤ duration; ZIP magic bytes; size ≤ 50MB
- `GET /api/tasks/my-submissions?offer_letter_id=…` (intern lists own submissions)
- `GET /api/admin/submissions` (with filters: domain, offer_letter_id, status)
- `GET /api/admin/submissions/grouped` (grouped by intern with `duration_weeks`)
- `PUT /api/admin/submissions/{id}` (status + admin_notes)
- `DELETE /api/admin/submissions/{id}`
- `GET /api/admin/submissions/{id}/download` (ZIP)

**Frontend**
- Public `/tasks`: each released week card shows "Submit Work" (yellow) / "Re-submit Work" (outlined) → modal with .zip-only file picker + hint about bundling files; submission status badge + mentor admin_notes shown
- Admin `/{admin}/intern-works`: status totals strip; search/domain/status filters; expandable per-intern groups; each intern shows W01..W_duration grid; per-week ZIP download + Review modal (status buttons + admin notes textarea)
- Sidebar entry: *Intern Works*

**Verified end-to-end**
- ZIP-only validation (PDF rejected with clear "bundle into .zip" message)
- Week limited to domain duration (W5 rejected for 4-week intern)
- Closed domain → submissions blocked
- Submission appears in admin grouped view with intern + duration
- Status update (changes_requested + mentor note) visible to intern instantly

## Test Credentials
See `/app/memory/test_credentials.md`

## Backlog
- Email intern on status change (use existing SMTP)
- Razorpay webhook signature
- Bulk-issue offer letters from internship applications
- Production deploy to `chandwebtechnology.com`
