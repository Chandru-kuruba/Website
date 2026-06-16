# Chand Web Technology Site

## Problem Statement
Original: Clone https://github.com/Chandru-kuruba/Website and run it. Then iterative feature additions for the internship → offer letter → certificate pipeline with payments.

## Status
- Cloned repo to /app, supervisor running backend (FastAPI) + frontend (React)
- Razorpay LIVE payments integrated for pay-to-unlock certificates
- SMTP, ipinfo, Google Calendar all wired

## Tech Stack
- FastAPI + MongoDB (motor) backend (Python 3)
- React (CRA + craco) frontend + Tailwind + Radix
- Razorpay live mode for INR payments
- Razorpay Live keys in backend/.env (RAZORPAY_KEY_ID / SECRET)

## Pipeline (newly wired)
1. Student applies → internship_applications
2. Admin issues Offer Letter from app → offer_letters (application status -> offer_issued)
3. Admin issues Certificate from Offer Letter → certificates (require_payment defaults true)
4. Student clicks email link → /verify-certificate?id=X → sees LOCKED page with pricing
5. Razorpay checkout → /api/payments/verify (HMAC SHA256) → cert.paid=true
6. Confirmation email + cert publicly verifiable

## Features Implemented
- SVG template editor: bg image + SVG overlay code, multi-page for offer letters, single page for certificates
- Available-placeholder click-to-copy chips in editor
- AdminOfferLetters: application dropdown auto-fills student details + explicit stipend / allowance / acceptance_date fields
- AdminCertificates: offer letter dropdown + "require_payment" toggle + Mark-Paid manual override
- VerifyCertificate public page: locked-state with convincing pricing copy and Razorpay checkout
- AdminIntegrations: live editor for amount, title, subtitle, feature bullets (admin-configurable pricing)

## Admin Credentials
See /app/memory/test_credentials.md

## Future / Backlog
- Razorpay webhook secret (set RAZORPAY_WEBHOOK_SECRET to enable webhook signature verification)
- "Onboarding kit" PDF auto-attached to offer letter email
- Bulk-issue certificates from cohort completion
