# Chand Web Technology — Marketing & Ops Platform

## Original Problem Statement
Clone and run the repo `https://github.com/Chandru-kuruba/Website/tree/third-push` with the provided `.env` configuration.

## Goal
Get the existing full-stack codebase (FastAPI + React + MongoDB) running end-to-end in the preview environment with the supplied environment variables and admin seed.

## Tech Stack
- Backend: FastAPI (Python 3.11), Motor (Mongo async), JWT auth, slowapi, Razorpay, Google OAuth, SMTP, emergentintegrations
- Frontend: React (CRA + craco), Tailwind, shadcn/ui components, lucide-react
- DB: MongoDB (local, db = `chand_web_tech`)

## What's Implemented (this session — 2026-06-17)
- Cloned `third-push` branch from `Chandru-kuruba/Website` into `/app`
- Wrote `/app/backend/.env` with provided keys (Mongo, JWT, Admin, SMTP, Razorpay live keys, Google OAuth)
- Adjusted `FRONTEND_URL` and `GOOGLE_REDIRECT_URI` to the current preview domain (`https://tech-hub-chand.preview.emergentagent.com`) since user said deployment to own domain happens later
- Installed backend deps (litellm + emergentintegrations were already preinstalled — skipped to avoid conflict)
- Installed frontend deps via yarn
- Restarted supervisor; both `backend` and `frontend` services running
- Verified `POST /api/auth/login` returns JWT for seeded admin
- Verified homepage renders (title: "Websites, CRMs & AI tools for small businesses · Chand Web Technology")

## Backend Routers Available (under /api)
auth, leads, projects, appointments, oauth_whatsapp, internships, certificates, payments, blog, templates, people, analytics, legal, seo, health

## Seeded Data on Startup
- Admin user (super_admin)
- Demo content
- Legal pages

## Next Action Items
- User to verify desired flows (Razorpay payments, Google Calendar OAuth, SMTP email) — these depend on live external keys
- Deploy to production domain `https://chandwebtechnology.com` later (user mentioned)

## Backlog / Future
- Production deployment + custom domain wiring
- Razorpay webhook secret (empty in env)
- End-to-end testing of payments, OAuth, SMTP
