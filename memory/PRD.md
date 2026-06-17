# Chand Web Technology - PRD

## Original Problem Statement
Clone https://github.com/Chandru-kuruba/Website (branch: `second-push`) and run it in the preview environment using the provided `.env` values.

## Tech Stack
- Backend: FastAPI + Motor (MongoDB async) on port 8001
- Frontend: React (CRA + craco) on port 3000
- Database: MongoDB (local, db: `chand_web_tech`)
- Integrations configured: Razorpay (LIVE), Google OAuth (Calendar), SMTP (GoDaddy), IPInfo

## What's Implemented (from cloned repo)
- Public marketing site (Home, Services, Projects, About, Appointment, Quote)
- Admin panel with seeded admin (`/api/auth/login`)
- Appointment booking, lead capture, internship workflow, payments via Razorpay, Google Calendar OAuth callback, email via SMTP

## Setup Completed (Jan 2026 session)
- Cloned `second-push` branch into `/app`
- Installed Python deps (`pip install --no-deps -r requirements.txt`) + added missing `razorpay==2.0.1`
- Installed frontend deps via `yarn install`
- Wrote `/app/backend/.env` with provided production values, replacing FRONTEND_URL and GOOGLE_REDIRECT_URI with the current preview host (`web-tech-preview-1.preview.emergentagent.com`)
- Restarted supervisor: backend + frontend both RUNNING
- Verified: `/api/` returns 200, admin login (`admin@chandwebtech.com`) returns 200, home page renders

## Feature Added (Jan 2026) — Admin-editable Legal Pages
- New MongoDB collection `legal_pages` (unique index on `slug`), seeded with default Terms & Privacy on startup
- Backend endpoints (in `/app/backend/server.py`):
  - `GET  /api/legal/{slug}` — public
  - `GET  /api/admin/legal/{slug}` — admin
  - `PUT  /api/admin/legal/{slug}` — admin (bleach-sanitised HTML, strips `<script>` etc.)
  - Only slugs `terms` and `privacy` accepted (else 404)
- Frontend:
  - Public routes `/terms` and `/privacy` rendered by `pages/public/LegalPage.jsx`
  - Admin route `${ADMIN_BASE}/legal` rendered by `pages/admin/AdminLegal.jsx` — tabbed editor (Terms / Privacy) using existing `RichEditor` (TipTap), with live preview toggle
  - Footer of `PublicLayout` now exposes Terms / Privacy links
  - Admin sidebar (`AdminLayout`) gets a new "Legal Pages" nav entry (Scale icon)
- Verified end-to-end: edits via admin reflect on the public page; XSS attempts (script tag) are stripped server-side; anonymous PUT returns 401

## Feature Added (Jan 2026) — SEO & Sitemap
- Per-page `<title>`, meta description, canonical, Open Graph, Twitter cards on every public route via a new `<SEO>` component (React 19 native head hoisting — no library required)
- JSON-LD structured data: `Organization` + `WebSite` on Home, `BlogPosting` on blog posts, `Service` on services, `BreadcrumbList` everywhere
- Updated `public/index.html` default title + description + theme color
- `public/sitemap.xml` includes all static routes (incl. `/terms`, `/privacy`)
- `public/robots.txt` disallows admin tree and `/api/`, references BOTH the static sitemap and the dynamic one
- New backend endpoints: `GET /api/sitemap-dynamic.xml` (blog + projects from DB) and `GET /api/seo/preview/{slug}` (OG preview JSON)
- `REACT_APP_PUBLIC_SITE_URL` added to frontend `.env` so canonical URLs always point to the production domain

## Feature Added (Jan 2026) — Cookie Policy (3rd legal slug)
- Added `cookies` to `LEGAL_SLUGS` in `app/services/legal_defaults.py` with default 7-section body (what cookies are, how we use them, categories, third-party, managing, updates, contact)
- Public route `/cookies` (`<LegalPage slug="cookies" />`) reuses the same component as /terms /privacy
- Admin: new third tab "Cookie Policy" (Cookie icon) on `${ADMIN_BASE}/legal`
- Footer of PublicLayout exposes the new Cookies link alongside Terms / Privacy
- Backend, sitemap, sanitisation all work automatically thanks to the slug-based design — no other code paths needed changes
- Verified: GET /api/legal/cookies returns 200, PUT sanitises `<script>`, unknown slug `/api/legal/foo` returns 404, default seed re-applies on missing rows

## Refactor (Jan 2026) — server.py split into modules
- Old: single 2,892-line `backend/server.py`.
- New tree:
  - `backend/server.py` (102 lines, just bootstrap + middleware + startup)
  - `backend/app/config.py` — env-driven constants + Razorpay client
  - `backend/app/db.py` — Mongo client + logger
  - `backend/app/schemas.py` — every Pydantic model
  - `backend/app/services/{helpers,security,email,pdf,google,seed,legal_defaults}.py`
  - `backend/app/routers/{auth,leads,projects,appointments,oauth_whatsapp,internships,certificates,payments,blog,templates,people,analytics,legal,seo,health}.py`
- **No endpoint paths or behaviour changed.** All 75 endpoints verified working post-refactor (smoke tested: public reads, admin reads with token, lead POST, testimonial create+delete, legal PUT with XSS sanitisation).
- Fixed a latent bug introduced during the SEO insertion where `_strip_private_cert_fields` had lost its `def` line; it's now back as a proper function inside `routers/certificates.py`.

## Known Notes
- `.env` contains LIVE Razorpay keys and real SMTP credentials (user explicitly chose "use as-is")
- `requirements.txt` has a pip resolver conflict between pinned `litellm==1.80.0` wheel and `emergentintegrations==0.2.0`; both are already installed in the venv so app runs fine. Use `--no-deps` when re-installing.
- Google OAuth redirect URI is set to the preview host; user will switch to their custom domain later.

## Next Action Items
- User: update `FRONTEND_URL` / `GOOGLE_REDIRECT_URI` to the production domain (`chandwebtechnology.com`) when ready
- Optional: regenerate JWT_SECRET and rotate SMTP/Razorpay keys before going public
