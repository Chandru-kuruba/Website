# Chand Web Technology - Site Preview

## Problem Statement
Clone and run https://github.com/Chandru-kuruba/Website as-is in the preview environment.

## Status
- Cloned repo to /app
- Installed backend deps (excluding emergentintegrations/litellm conflict)
- Installed missing frontend deps: @tiptap/*, qrcode, qrcode.react
- Backend running on :8001, Frontend on :3000 (via supervisor)
- Admin seeded: admin@chandwebtech.com

## Tech Stack
- FastAPI + MongoDB (motor) backend
- React (CRA + craco) frontend with TailwindCSS

## Admin Credentials
See /app/memory/test_credentials.md
