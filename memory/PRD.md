# Chand Web Technology - Project Setup

## Source
Cloned from: https://github.com/Chandru-kuruba/Website/tree/4-push (branch: `4-push`)

## Status
- Backend (FastAPI) running on :8001 via supervisor — startup OK, admin seeded, reminders loop started.
- Frontend (React/CRA) running on :3000 via supervisor — home page renders with hero, marquee, cookies banner.
- MongoDB running locally; DB: `chand_web_tech`.

## Environment
- `/app/backend/.env` — populated with exact values from the user's spec (Mongo, JWT, SMTP GoDaddy, Razorpay LIVE keys, Google OAuth, IPInfo, FRONTEND_URL).
- `/app/frontend/.env` — `REACT_APP_BACKEND_URL=https://fourth-push-build.preview.emergentagent.com`, `REACT_APP_PUBLIC_SITE_URL=https://chandwebtechnology.com`.

## Setup steps performed
1. Cloned repo into `/tmp/Website` and copied `backend/`, `frontend/`, `memory/`, `test_reports/`, `tests/`, `README.md`, `test_result.md` into `/app` (preserving `.git`/`.emergent`).
2. Created `.env` files with provided values.
3. `pip install --no-deps -r requirements.txt` (used `--no-deps` to bypass pinned-litellm conflict against emergentintegrations).
4. `yarn install` in frontend.
5. `supervisorctl restart backend frontend` — both RUNNING.

## Admin credentials (from .env)
- Email: `admin@chandwebtech.com`
- Password: `ChandAdmin@2026`

## Notes
- Razorpay credentials in `.env` are LIVE keys — any real payment flow will charge real money.
- SMTP uses GoDaddy (`smtpout.secureserver.net:465` SSL).
- Google OAuth redirect is set to `/api/oauth/calendar/callback` on the preview URL.

## Next Action Items
- User can browse the site at https://fourth-push-build.preview.emergentagent.com.
- If specific flows (auth, appointments, payments, internships, certificates) need verification, run end-to-end tests.
