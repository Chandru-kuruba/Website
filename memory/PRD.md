# Chand Web Tech — Cloned, Running & Feature-extended

## Original Problem Statement
> https://github.com/Chandru-kuruba/Website/tree/fourth-Pus
> clone this and run this public run this if any error fix it

## Session timeline (2026-06-18)

### Phase 1 — Clone & boot (done)
- Cloned `Chandru-kuruba/Website#fourth-Pus` into `/app`.
- Created `/app/backend/.env` (live keys provided by user).
- Created `/app/frontend/.env` pointing to the active container preview URL (`https://fourth-push-build.preview.emergentagent.com`).
- Installed Python deps (`pip install -r requirements.txt`, skipped litellm wheel — already pre-installed in image) and JS deps (`yarn install`).
- **Bug fix**: removed 5 orphan trailing lines in `frontend/src/pages/public/Tasks.jsx` that caused Babel parse error.
- Broadened backend CORS via `allow_origin_regex=r"https://.*\.preview\.emergentagent\.com"`.
- Email `OFFICIAL_EMAIL` / `COMPANY_EMAIL` set to `info@chandwebtechnology.com` (was `chandru@…`). Email footer + Reply-To updated to use this.

### Phase 2 — Feature batch (done)
1. **Offer letter PDF always sent via email** — `cairosvg` + `fpdf2` installed; added `_build_offer_letter_fallback_pdf` so admins always get a PDF attachment even before configuring the SVG template.
2. **Task open/close + schedule** — Added `is_open` boolean and `scheduled_open_at` (ISO datetime) fields on `tasks`. New admin endpoint `PUT /api/admin/tasks/{id}/visibility`. Public unlock + downloads now filter on visibility. Reminder loop calls `open_scheduled_tasks()` every 5 min to auto-publish scheduled tasks and send "task is ready" emails. Legacy task docs are backfilled via `_strip()`.
3. **Intern referrals UI** on `/tasks`:
   - Big "Refer & Earn" panel (only shown when admin has enabled `can_refer` on the offer letter).
   - Share link (one-click Copy / WhatsApp / LinkedIn).
   - UPI ID input with explicit note: "Payout is 10% of certificate fee for each referral who successfully completes their internship".
   - Recent referrals (first name + masked email + status badge).
4. **Admin referrals page** (`/manage-cwt-portal-2026/referrals`):
   - Leaderboard (intern, domain, offer ID, UPI ID, referrals count, approved count) with a per-row "Can refer?" toggle.
   - All referred applications list with referrer name + UPI shown.
5. **Per-offer-letter `can_refer` toggle** also added inline on `AdminOfferLetters` table.
6. **Mobile nav cleanup** — Removed Internships / Intern Tasks / Verify Certificate / Blog / Contact from mobile menu (still in footer).

### Final test
- Testing agent iteration 5: **backend 100% (15/15 pytest)**, **frontend 100%**, zero blocking issues.
- Verified e2e via curl: lookup gated on `can_refer`, UPI save, application tagging with `referred_by`, leaderboard aggregation, task visibility toggle, scheduled open, public unlock filtering.

## Live URLs
- Public site / API: `https://fourth-push-build.preview.emergentagent.com`
- Admin: `https://fourth-push-build.preview.emergentagent.com/manage-cwt-portal-2026/login`

## Next Action Items
- (Low) Replace browser-default `<input type="datetime-local">` on the admin Tasks schedule field with a shadcn Calendar/datetime picker.
- The actual mailer requires `SMTP_PASS` from the user's `.env` — emails will work but verify deliverability with a real test.
- Razorpay / Google OAuth secrets are LIVE — handle with care. Whitelist `https://fourth-push-build.preview.emergentagent.com/api/oauth/calendar/callback` in your Google Cloud console if you want calendar OAuth to round-trip.
