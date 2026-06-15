# PRD — Chand Web Technology Pvt Ltd Platform

## Original Problem Statement
Build a production-ready SaaS-grade website and admin panel for CHAND WEB TECHNOLOGY PRIVATE LIMITED. The platform acts as company website, lead-gen system, CRM, USA appointment booking, internship portal, certificate verification, visitor analytics, email automation, project showcase & blog.

## Architecture
- **Backend**: FastAPI + Motor (MongoDB), JWT auth, bcrypt password hashing, MOCKED SMTP email helper (replace by setting SMTP_* envs), zoneinfo for USA timezone-aware booking.
- **Frontend**: React 19 + React Router, Tailwind + custom Swiss/high-contrast design system (Space Grotesk + IBM Plex Sans + JetBrains Mono), Sonner toasts, axios with cookie + bearer fallback.
- **DB collections**: users, leads, projects, appointments, internship_applications, certificates, blog_posts, testimonials, team, visitors, login_attempts.

## Personas
- USA SMB owner (clinic, salon, restaurant, gym) → contact / quote / consultation
- USA / global customer → book appointment
- Indian student → apply for internship, verify certificate later
- Admin / super_admin → CRM, projects, content, analytics

## Implemented (Feb 2026 — Phase 1 MVP)
- JWT auth + super_admin seed + brute-force lockout
- Public site: Home (bento industries, hero, testimonials, CTA), Services (16 industries with detail), Projects grid + iframe/gallery detail page with click tracking, About, Contact (3-tab forms), Appointment (timezone-aware slot picker, no-double-book), Internships (30+ domains, application flow, success ID), Certificate Verification (search by ID/name with QR placeholder), Blog (categories + post detail)
- Lead capture: contact / quote / consultation → MOCKED dual emails
- Appointment booking with company TZ (America/New_York) + next-day-only + slot blocking + meeting link mock
- Internship application with auto-generated CWT-INT-... application ID
- Certificate auto-numbering CWT2026-NNNN + public verification
- Admin panel: Dashboard KPIs, Leads CRM w/ status workflow, Appointments table, Internships table w/ status updates, Certificates create/list/delete, Projects CRUD, Blog CRUD, Testimonials CRUD, Team CRUD, Visitor Analytics (last 7 days chart, top pages, USA / unique / returning)
- Visitor tracking hook fires on every public route change

## Deferred (Phase 2)
- Google Calendar / Meet / Gmail
- Real SMTP / Resend (helper in place, plug envs in)
- Twilio SMS, WhatsApp Business
- Meta Pixel, GA4, Search Console verification
- Cloudflare Turnstile
- AWS S3 / Cloudinary file uploads (resume upload is URL-only for now)
- LinkedIn integration
- Stripe / Razorpay / PayPal
- Calendly fallback
- Real IP geolocation (visitor.country/state/city are placeholders)
- QR code rendering (currently icon placeholder)
- Heatmap analytics
- SEO sitemap / robots / schema markup endpoints
- Audit logs collection

## Backlog Priorities
- **P0**: Real SMTP env wiring, real QR code (qrcode lib), Google Calendar OAuth flow
- **P1**: GA4 + Pixel + Turnstile, S3 resume uploads, schema markup, sitemap.xml
- **P2**: Stripe checkout for paid plans, WhatsApp & Twilio, heatmap, LinkedIn share, audit log UI
