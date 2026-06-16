# PRD — CHAND WEB TECHNOLOGY PVT LTD Platform

## Original Problem Statement
Build a production-ready SaaS-grade website and admin panel for CHAND WEB TECHNOLOGY PRIVATE LIMITED. The platform acts as company website, lead-gen system, CRM, global appointment booking with Google Meet, internship portal, certificate verification, visitor analytics, email automation, project showcase & blog.

## Architecture
- **Backend**: FastAPI + Motor (MongoDB), JWT auth + 2FA TOTP (pyotp), bcrypt password hashing, GoDaddy SMTP with branded HTML templates, Google Calendar/Meet OAuth, IPinfo geolocation, zoneinfo for timezone-aware booking, bleach HTML sanitizer for blog content.
- **Frontend**: React 19 + React Router, Tailwind + custom Swiss/high-contrast design system (Space Grotesk + IBM Plex Sans + JetBrains Mono), Sonner toasts, axios with cookie + bearer fallback, TipTap rich-text editor for blog admin, qrcode.react for certificate QR codes.
- **DB collections**: users (admins), leads, projects, appointments, internship_applications, certificates, blog_posts, testimonials, team, visitors, login_attempts, whatsapp_groups, google_oauth, google_oauth_states.

## Personas
- USA / global SMB owner (clinic, salon, restaurant, gym) → contact / quote / consultation
- USA / global customer → book appointment in their local 9 AM – 5 PM time
- Indian student → apply for internship, verify certificate later
- Admin / super_admin → CRM, projects, content, analytics

## Critical Notes
- **Admin route is `/manage-cwt-portal-2026` (obfuscated). DO NOT use `/admin` — returns dummy 404.**
- Admin login requires email + password + TOTP code. Recovery via TOTP secret in `users` collection.
- `ADMIN_BASE` must be imported from `/app/frontend/src/lib/adminPath.js` (NOT from App.js — causes circular import).
- Google OAuth uses manual URL exchange without PKCE.
- Bleach HTML sanitizer allowlist now includes `<s>` and `<strike>` for TipTap strikethrough.

## Implemented (as of Feb 2026)
### Public site
- Home, Services, Projects (grid + iframe gallery detail with traffic-light header + "Open in new tab" + screenshot lightbox), About, Contact (3-tab forms with honeypot + rate limit), Appointment booking, Internships (categorised — 5 tracks, 52 domains), Certificate Verification (real scannable QR code), Blog (category filter + post detail with rich rendering)
- Cookie banner, security headers, security middlewares

### Document templates — SVG-based (Feb 16 2026 NEW)
- **Certificate Template** page (`/manage-cwt-portal-2026/certificate-template`): admin uploads single `.svg` file with `{{placeholder}}` tokens. Placeholders are auto-detected. Live preview with sample values.
- **CWT default certificate template pre-loaded**: SVG uses `/cwt-cert-bg.png` (1.4MB CWT-branded frame in `/app/frontend/public/`). Recognised tokens: `{{STUDENT_NAME}}`, `{{INTERNSHIP_DOMAIN}}`, `{{START_DATE}}`, `{{END_DATE}}`, `{{CERTIFICATE_ID}}`, `{{ISSUE_DATE}}`, `{{QR_CODE}}`. Editor auto-rewrites legacy `href="C.png"` to `/cwt-cert-bg.png` on upload.
- **{{QR_CODE}} is special**: `SvgRenderer` generates a QR data URI via `qrcode` library for the verification URL (`${origin}/verify-certificate?id=...`) and substitutes it into the SVG's `image href`. Data URIs are not HTML-escaped.
- **Offer Letters** page (`/manage-cwt-portal-2026/offer-letters`): 2 tabs — Template (SVG upload, same flow as cert) + Issued (CRUD records). For 6-page offer letters, user stacks 6 A4 pages vertically inside one SVG.
- Per-record print: `DocPrintPreview` modal substitutes `{{tokens}}` and offers `window.print()`. Auto-derived tokens: `name`, `domain`, `id`/`offer_id`/`certificate_id`, `issue_date`, `from_date`, `till_date`, `completion_date`, `duration`, `date`. Any custom `{{token}}` in the SVG becomes a dynamic input field on the New record form.
- Backend: `GET/PUT /api/admin/doc-templates/{type}` (type ∈ {certificate, offer_letter}), `GET/POST/GET-one/DELETE /api/admin/offer-letters`.
- Storage: single SVG string per type in `doc_templates` collection; offer letters in `offer_letters` collection with auto-generated `CWT-OL-YYYYMM-XXXXXX` IDs.

### Appointment booking (timezone-aware — Feb 16 2026 update)
- Slots are generated **in the client's selected timezone, 9 AM – 5 PM**, in 30-min increments.
- Saturday open, Sunday closed.
- A US client sees 9 AM – 5 PM EDT slots that land in admin's IST nighttime — admin accepted.
- Date picker `min` and `defaultDay` computed against the client's selected TZ (not browser local).
- Backend `/api/appointments/slots?day=YYYY-MM-DD&tz=IANA` returns UTC ISO timestamps; frontend renders them in client TZ.

### Blog system (Feb 16 2026 update)
- Public list filters drafts. Public post detail also returns 404 for drafts (fixed leak).
- Admin: TipTap WYSIWYG editor (bold, italic, strike, H1/H2/H3, lists, blockquote, code block, link, image, hr, undo/redo).
- Admin: Create + Edit + Delete + Draft/Publish toggle.
- Admin: New endpoint `GET /api/admin/blog` returns drafts + published (auth required).

### Internships (Feb 16 2026 update)
- Page fixed (was crashing). Now renders 5 categorised tracks (Technology 27 domains, Design 5, Marketing 6, Business & Management 8, Commerce & MBA Friendly 6) totalling 52 domains.
- Search filter works across categorised structure.

### Admin panel
- Dashboard KPIs, Leads CRM w/ status workflow
- Appointments table (with Google Meet link)
- Internships table w/ status updates
- Certificates create/list/delete + auto-numbering CWT2026-NNNN
- Blog (rich editor + draft system)
- Projects, Testimonials, Team CRUD
- Visitor Analytics with IPinfo geolocation (country/state/city/device/browser)
- WhatsApp groups → internship domain mapping
- 2FA setup/verify pages

### Auth & security
- JWT + httpOnly cookies + bearer fallback
- TOTP 2FA mandatory for super_admin
- Brute force lockout
- Rate limiting + honeypot fields + security headers

### Integrations
- GoDaddy SMTP (branded HTML templates)
- Google Calendar + Meet OAuth (manual URL exchange, no PKCE)
- IPinfo geolocation

## Backlog Priorities
- **P0**: Project showcase polish (live iframe preview gallery)
- **P1**: Twilio SMS / WhatsApp Business integration
- **P2**: Email deliverability (SPF/DKIM/DMARC on GoDaddy DNS — requires user)
- **P2**: Refactor `server.py` (1771 LOC) into routers (auth/blog/internships/appointments/certificates)
- **Deferred**: Canva integration (user said "do later")
- **Future**: Stripe payments, audit logs, heatmap analytics, schema markup endpoints

## Areas needing improvement
- `data-testid="apply-<slug>"` on Internships apply buttons currently uses `domain-apply-<slug>` — automation testers may search for the shorter prefix.
- Pre-existing lint warnings (3 unescaped apostrophes in Appointment.jsx, 2 f-string-no-placeholder in server.py) — non-blocking.

## Critical Endpoints
- Public: `/api/leads`, `/api/projects`, `/api/appointments/slots?day=Y-M-D&tz=IANA`, `/api/appointments`, `/api/internships/apply`, `/api/certificates/verify?cert_id=...&name=...`, `/api/blog`, `/api/blog/{slug}`, `/api/testimonials`, `/api/team`, `/api/visitors/track`
- Admin: `/api/admin/leads`, `/api/admin/blog` (list+CRUD), `/api/admin/appointments`, `/api/admin/internships`, `/api/admin/certificates`, `/api/admin/projects`, `/api/admin/team`, `/api/admin/analytics`, `/api/admin/stats`, `/api/admin/whatsapp-groups`
- Auth: `/api/auth/login`, `/api/auth/refresh`, `/api/auth/logout`, `/api/auth/me`, `/api/auth/2fa/setup`, `/api/auth/2fa/verify`
- Integrations: `/api/oauth/google/url`, `/api/oauth/calendar/callback`

## Working Hours Config
- `CLIENT_START_HOUR=9`, `CLIENT_END_HOUR=17` (env-overridable in `/app/backend/.env`)
- `COMPANY_TIMEZONE=Asia/Kolkata` (only used as fallback for appointments without tz)
- `SLOT_MIN=30`
- Sunday closed; Mon–Sat open
