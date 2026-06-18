# Chand Web Technology — Platform PRD

## Tech Stack
FastAPI + Motor (Mongo) + React (CRA/craco) + Tailwind + shadcn/ui

## Sessions

### Session 5 (2026-06-18) — Appointment Reminders + Reschedule
**Backend**
- New `app/services/reminders.py`: asyncio background loop (every 5 min) sends `24h-before` and `1h-before` reminder emails for confirmed appointments. Idempotent via `reminder_24h_sent` / `reminder_1h_sent` flags persisted in Mongo. Has a "missed window" catch-up branch so a restart never skips reminders.
- Reminder loop kicked off from `server.py` `on_start` via `asyncio.create_task(reminders_loop())`.
- Appointment booking now generates `reschedule_token` (UUID) + initialises reminder flags. Confirmation email (and both reminder emails) embed a yellow **"Reschedule this meeting"** CTA → `/reschedule/{token}`.
- New endpoints:
  - `GET /api/appointments/reschedule/{token}` → returns current appt (404 invalid, 410 past/cancelled)
  - `POST /api/appointments/reschedule/{token}` → moves the slot, recreates Google Meet event (best-effort), resets reminder_*_sent flags, sends confirmation emails to client + admin

**Frontend**
- New public route `/reschedule/:token` (`Reschedule.jsx`): identity strip + date/timezone picker + slot grid + confirm flow, success state with new time

**Verified**
- 24h pass with curl + scripted appt @ +24h: `[REMINDERS] 24h pass sent 1 email(s)`, flag persisted
- 1h pass: same, flag persisted
- Reschedule end-to-end: booked → got token → GET → POST new slot → DB updated, flags reset, same-slot rejected, invalid token rejected
- Screenshot of reschedule page confirms picker + preview + confirm CTA all functional

## Earlier Sessions
- S1: Repo bootstrap
- S2: Open/Close internship applications + first task tracks (replaced in S3)
- S3: Domain × Week task model
- S4: Work submissions (ZIP-only) + admin Intern Works

## Test Credentials
See `/app/memory/test_credentials.md`

## Backlog
- Email intern on submission status change (status reflects, just no email yet)
- Razorpay webhook signature (empty in env)
- Production deploy to `chandwebtechnology.com`
- Consider expiring reschedule tokens 24h after meeting end (currently only blocked when slot already passed)
