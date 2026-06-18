# Chand Web Tech — Cloned & Running

## Original Problem Statement
> https://github.com/Chandru-kuruba/Website/tree/fourth-Pus
> clone this and run this public run this if any error fix it

## What was done (2026-06-18)
- Cloned branch `fourth-Pus` of `Chandru-kuruba/Website` into `/app`.
- Created `/app/backend/.env` from the user-provided values.
- Created `/app/frontend/.env` with `REACT_APP_BACKEND_URL` set to the actual preview URL of this container (`https://b127240f-2ee8-4653-aad9-9b5776ae3482.preview.emergentagent.com`).
- Installed Python deps via `pip install -r requirements.txt` (skipped the unsatisfiable `litellm` URL pin — it is already pre-installed in the container).
- Installed JS deps via `yarn install`.
- **Bug fix**: `/app/frontend/src/pages/public/Tasks.jsx` had 5 orphan lines (440-444) after the component body that caused a Babel parse error `Unexpected token (440:6)`. Removed them; webpack now compiles successfully.
- Updated `FRONTEND_URL` and `GOOGLE_REDIRECT_URI` in `backend/.env` to the live preview URL of this container.
- Restarted backend & frontend via supervisor; both services are RUNNING.

## Verified
- `GET /` → 200, full home page renders.
- `POST /api/auth/login` with admin credentials → returns JWT + super_admin user.
- `GET /api/projects` → 200 with seeded demo projects.

## Architecture
- Backend: FastAPI (`/app/backend/server.py`) — many routers under `/api/*`.
- Frontend: React 19 + CRACO + Tailwind, deep multi-page site.
- DB: MongoDB at `mongodb://localhost:27017` (db: `chand_web_tech`).
- Seeds on startup: admin user, demo projects, legal pages.

## Next Action Items
- Run the full testing agent across public site + admin dashboard if you want end-to-end validation.
- Razorpay/Google OAuth/SMTP secrets are LIVE — handle with care.
- The hard-coded URL `https://tech-hub-chand.preview.emergentagent.com` exists in some places (e.g. `.env`, possibly inside seeded data). I only updated `.env`. If you re-clone, remember the actual container preview URL is `https://b127240f-2ee8-4653-aad9-9b5776ae3482.preview.emergentagent.com`.
