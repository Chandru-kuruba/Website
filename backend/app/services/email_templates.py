"""Editable email templates — registry of defaults + override store.

Each of the 21 transactional emails has a default template here. Admins can
override the **subject**, **title**, **preheader**, **body_html**, **cta_label**
and **cta_url** for any event via the admin panel; overrides live in the
``email_templates`` Mongo collection.

Templates use simple ``{{ var }}`` placeholders that are substituted at send
time using a context dict. Unknown placeholders render as empty strings so
templates never crash on missing data.
"""
from __future__ import annotations

import re
from datetime import datetime, timezone
from typing import Dict, List, Optional, Tuple

from pymongo import MongoClient

from app.config import MONGO_URL, DB_NAME
from app.db import logger
from app.services.email import render_email_template
from app.services.email_events import EMAIL_EVENTS, event_by_key

_sync_client = MongoClient(MONGO_URL)
_sync_db = _sync_client[DB_NAME]
_tpl_col = _sync_db["email_templates"]
try:
    _tpl_col.create_index("event_key", unique=True)
except Exception:
    pass


# ---------------------------------------------------------------------------
# Variable catalogue — what's available to each event's template
# ---------------------------------------------------------------------------

class VarDef(Dict):
    pass


def _v(name: str, description: str, example: str = "") -> Dict:
    return {"name": name, "description": description, "example": example}


# ---------------------------------------------------------------------------
# DEFAULTS — every event's out-of-the-box template
# ---------------------------------------------------------------------------

DEFAULTS: Dict[str, Dict] = {

    # ----- CLIENT lane -----

    "lead_ack": {
        "subject": "We got your message — Chand Web Technology",
        "title": "Thanks for reaching out",
        "preheader": "We've received your message and will reply within 24 hours.",
        "body_html": (
            "<p>Hi {{name}},</p>"
            "<p>Thanks for reaching out to <b>CHAND WEB TECHNOLOGY</b>. We received your "
            "message and a real human from our team will reply within <b>24 hours</b> "
            "(Mon–Sat, 9 AM – 7 PM IST).</p>"
            "<p>For something urgent, just reply to this email — it goes directly to our inbox.</p>"
            "<p style='margin-top:24px;color:#6b7280;font-size:13px;'>— Team Chand Web Technology<br/>Bengaluru → Worldwide</p>"
        ),
        "cta_label": "Visit our website",
        "cta_url": "{{public_site_url}}",
        "variables": [
            _v("name", "Person's name", "Aarav"),
            _v("email", "Their email address", "aarav@example.com"),
            _v("public_site_url", "Marketing site URL", "https://chandwebtechnology.com"),
        ],
    },

    "lead_admin_notify": {
        "subject": "New {{form_type}} lead — {{name}}",
        "title": "New {{form_type}} lead",
        "preheader": "{{name}} just reached out via the {{form_type}} form.",
        "body_html": (
            "<p>A new <b>{{form_type}}</b> lead just came in via the website.</p>"
            "<table cellspacing='0' cellpadding='8' style='border-collapse:collapse;width:100%;margin-top:8px;font-size:14px;'>"
            "<tr><td style='background:#f9fafb;width:130px;color:#6b7280;'>Name</td><td>{{name}}</td></tr>"
            "<tr><td style='background:#f9fafb;color:#6b7280;'>Email</td><td><a href='mailto:{{email}}' style='color:#002FA7;'>{{email}}</a></td></tr>"
            "<tr><td style='background:#f9fafb;color:#6b7280;'>Phone</td><td>{{phone}}</td></tr>"
            "<tr><td style='background:#f9fafb;color:#6b7280;'>Company</td><td>{{company}}</td></tr>"
            "<tr><td style='background:#f9fafb;color:#6b7280;'>Country</td><td>{{country}}</td></tr>"
            "<tr><td style='background:#f9fafb;color:#6b7280;'>Industry</td><td>{{industry}}</td></tr>"
            "<tr><td style='background:#f9fafb;color:#6b7280;vertical-align:top;'>Message</td><td>{{message}}</td></tr>"
            "</table>"
        ),
        "cta_label": "Open Admin Panel",
        "cta_url": "{{admin_leads_url}}",
        "variables": [
            _v("name", "Lead's name", "Aarav"),
            _v("email", "Lead's email"),
            _v("phone", "Phone (or '-')"),
            _v("company", "Company name"),
            _v("country", "Country"),
            _v("industry", "Industry vertical"),
            _v("message", "Message text"),
            _v("form_type", "Which form was used", "contact"),
            _v("admin_leads_url", "Direct link to admin"),
        ],
    },

    "quote_ack": {
        "subject": "Your estimate from Chand Web Technology · {{amount}}",
        "title": "Your project estimate",
        "preheader": "Rough total: {{amount}}",
        "body_html": (
            "<p>Hi {{customer_name}},</p>"
            "<p>Thanks for using our self-serve quote builder. Here's your rough estimate:</p>"
            "<div style='background:#f9fafb;border-left:3px solid #002FA7;padding:14px 18px;margin:14px 0;'>"
            "<div style='font-size:11px;text-transform:uppercase;letter-spacing:0.15em;color:#6b7280;'>Estimated total</div>"
            "<div style='font-size:32px;font-weight:800;color:#0A0A0A;margin-top:4px;'>{{amount}}</div>"
            "<div style='font-size:13px;color:#4B5563;margin-top:6px;'>{{project_name}} · {{tier_name}} tier · {{currency}}</div>"
            "</div>"
            "<p><b>Breakdown</b></p>"
            "<ul style='padding-left:18px;color:#4B5563;font-size:14px;'>{{breakdown_lines}}</ul>"
            "<p style='margin-top:14px;'>This is a rough range to set expectations. Chandru will reach out shortly with a tailored proposal — we usually shave 10-20% off when we can find smart shortcuts.</p>"
        ),
        "cta_label": "Book a free consultation",
        "cta_url": "{{appointment_url}}",
        "variables": [
            _v("customer_name", "Customer name"),
            _v("amount", "Formatted estimate", "₹85,000"),
            _v("project_name", "Project type", "Custom website"),
            _v("tier_name", "Selected tier", "Standard"),
            _v("currency", "Currency code", "INR"),
            _v("breakdown_lines", "HTML <li> items for the line breakdown"),
            _v("appointment_url", "Booking page URL"),
        ],
    },

    "quote_admin_notify": {
        "subject": "New quote · {{amount}} · {{customer_name}}",
        "title": "New quote request",
        "preheader": "{{project_name}} ({{tier_name}}) → {{amount}}",
        "body_html": (
            "<p><b>{{customer_name}}</b> ({{customer_email}}) submitted a quote request.</p>"
            "<p><b>Total: {{amount}}</b> ({{currency}} · country {{country}})<br/>"
            "Project: {{project_name}} ({{tier_name}})<br/>"
            "Phone: {{customer_phone}}<br/>Company: {{company}}</p>"
            "<p><b>Add-ons:</b></p><ul>{{breakdown_lines}}</ul>"
            "{{message_block}}"
        ),
        "cta_label": "Open admin",
        "cta_url": "{{admin_quotes_url}}",
        "variables": [
            _v("customer_name", "Customer name"),
            _v("customer_email", "Customer email"),
            _v("customer_phone", "Customer phone"),
            _v("company", "Company"),
            _v("amount", "Formatted total"),
            _v("currency", "Currency code"),
            _v("country", "Country code"),
            _v("project_name", "Project type"),
            _v("tier_name", "Tier name"),
            _v("breakdown_lines", "Add-on <li> HTML"),
            _v("message_block", "<p> with the customer's message, or empty"),
            _v("admin_quotes_url", "Admin link"),
        ],
    },

    "appointment_confirmation": {
        "subject": "Your consultation is confirmed — {{local_time}}",
        "title": "Booking confirmed",
        "preheader": "Your 30-min consultation is scheduled for {{local_time}}",
        "body_html": (
            "<p>Hi {{name}},</p>"
            "<p>Your free consultation with <b>Chand Web Technology</b> is confirmed for:</p>"
            "<div style='background:#f9fafb;border-left:3px solid #002FA7;padding:14px 18px;margin:14px 0;font-size:16px;'><b>{{local_time}}</b></div>"
            "{{meeting_block}}"
            "{{reschedule_block}}"
            "<p>We'll send a reminder 24 hours and 1 hour before the meeting.</p>"
            "<p style='margin-top:24px;color:#6b7280;font-size:13px;'>— Chandru &amp; team<br/>Chand Web Technology</p>"
        ),
        "cta_label": "Add to calendar",
        "cta_url": "{{meeting_link}}",
        "variables": [
            _v("name", "Client name"),
            _v("local_time", "Localised time string"),
            _v("meeting_link", "Meeting URL (Meet/Zoom)"),
            _v("meeting_block", "Pre-rendered meeting-link HTML block"),
            _v("reschedule_block", "Pre-rendered reschedule HTML block"),
        ],
    },

    "appointment_admin_notify": {
        "subject": "New booking — {{name}} ({{country}})",
        "title": "New consultation booked",
        "preheader": "{{name}} just booked a call for {{local_time}}",
        "body_html": (
            "<p>A new consultation has just been booked.</p>"
            "<table cellspacing='0' cellpadding='8' style='border-collapse:collapse;width:100%;margin-top:8px;font-size:14px;'>"
            "<tr><td style='background:#f9fafb;width:130px;color:#6b7280;'>Client</td><td>{{name}}</td></tr>"
            "<tr><td style='background:#f9fafb;color:#6b7280;'>Email</td><td><a href='mailto:{{email}}' style='color:#002FA7;'>{{email}}</a></td></tr>"
            "<tr><td style='background:#f9fafb;color:#6b7280;'>Phone</td><td>{{phone}}</td></tr>"
            "<tr><td style='background:#f9fafb;color:#6b7280;'>Country</td><td>{{country}}</td></tr>"
            "<tr><td style='background:#f9fafb;color:#6b7280;'>Company</td><td>{{company}}</td></tr>"
            "<tr><td style='background:#f9fafb;color:#6b7280;'>Time</td><td><b>{{local_time}}</b></td></tr>"
            "<tr><td style='background:#f9fafb;color:#6b7280;'>Topic</td><td>{{topic}}</td></tr>"
            "<tr><td style='background:#f9fafb;color:#6b7280;'>Meet link</td><td>{{meeting_link_or_note}}</td></tr>"
            "</table>"
        ),
        "cta_label": "Open in admin",
        "cta_url": "{{admin_appointments_url}}",
        "variables": [
            _v("name", "Client name"), _v("email", "Client email"),
            _v("phone", "Client phone"), _v("country", "Country"),
            _v("company", "Company"), _v("local_time", "Booking time string"),
            _v("topic", "Discussion topic"),
            _v("meeting_link_or_note", "Meet URL or '(create one before the call)'"),
            _v("admin_appointments_url", "Admin URL"),
        ],
    },

    "appointment_reschedule": {
        "subject": "Your consultation has been rescheduled — {{local_time}}",
        "title": "Rescheduled",
        "preheader": "New time: {{local_time}}",
        "body_html": (
            "<p>Hi {{name}},</p>"
            "<p>Your consultation has been <b>rescheduled</b>. The new time is:</p>"
            "<div style='background:#f9fafb;border-left:3px solid #002FA7;padding:14px 18px;margin:14px 0;font-size:16px;'><b>{{local_time}}</b></div>"
            "{{meeting_block}}"
            "<p style='margin-top:18px;'>Need to change it again? <a href='{{reschedule_url}}' style='color:#002FA7;'>Use the same link</a> to pick another slot.</p>"
            "<p style='margin-top:24px;color:#6b7280;font-size:13px;'>— Chandru &amp; team<br/>Chand Web Technology</p>"
        ),
        "cta_label": "Add to calendar",
        "cta_url": "{{meeting_link}}",
        "variables": [
            _v("name", "Client name"), _v("local_time", "New time"),
            _v("meeting_link", "Meet URL"), _v("meeting_block", "Meeting HTML block"),
            _v("reschedule_url", "Self-serve reschedule URL"),
        ],
    },

    "appointment_reschedule_admin": {
        "subject": "Rescheduled — {{name}} ({{country}})",
        "title": "Booking rescheduled",
        "preheader": "{{name}} moved their call to {{local_time}}",
        "body_html": (
            "<p><b>{{name}}</b> rescheduled their consultation.</p>"
            "<p>New time: <b>{{local_time}}</b></p>"
            "<p>Email: <a href='mailto:{{email}}'>{{email}}</a></p>"
        ),
        "cta_label": "Open in admin",
        "cta_url": "{{admin_appointments_url}}",
        "variables": [
            _v("name", "Client name"), _v("country", "Country"),
            _v("local_time", "New time"), _v("email", "Client email"),
            _v("admin_appointments_url", "Admin URL"),
        ],
    },

    "appointment_reminder": {
        "subject": "Reminder · Your consultation is {{when_label}}",
        "title": "Friendly reminder",
        "preheader": "Your call with Chand Web Technology is {{when_label}}.",
        "body_html": (
            "<p>Hi {{name}},</p>"
            "<p>Just a quick reminder — your consultation with <b>Chand Web Technology</b> is {{when_label}}.</p>"
            "<div style='background:#f9fafb;border-left:3px solid #002FA7;padding:14px 18px;margin:14px 0;font-size:16px;'><b>{{local_time}}</b></div>"
            "{{meeting_block}}"
            "<p style='margin-top:24px;color:#6b7280;font-size:13px;'>— Chand Web Technology</p>"
        ),
        "cta_label": "Join the meeting",
        "cta_url": "{{meeting_link}}",
        "variables": [
            _v("name", "Client name"), _v("when_label", "in 24 hours / in 1 hour"),
            _v("local_time", "Time string"), _v("meeting_link", "Meet URL"),
            _v("meeting_block", "Meeting HTML block"),
        ],
    },

    "appointment_followup": {
        "subject": "Thanks for your time today, {{first_name}} — quick follow-up",
        "title": "Thanks for your time today",
        "preheader": "One-click feedback + next steps inside",
        "body_html": (
            "<p>Hi {{name}},</p>"
            "<p>Thanks so much for the call today. It was great learning about your project.</p>"
            "{{feedback_block}}"
            "{{review_block}}"
            "<p style='margin-top:24px;color:#6b7280;font-size:13px;'>— Chandru &amp; team<br/>Chand Web Technology</p>"
        ),
        "cta_label": "",
        "cta_url": "",
        "variables": [
            _v("name", "Client name"), _v("first_name", "First name only"),
            _v("feedback_block", "👍 / 👎 + lock-in buttons HTML"),
            _v("review_block", "Optional Google review block HTML"),
        ],
    },

    "application_ack": {
        "subject": "Application received — {{domain}} Internship · {{app_id}}",
        "title": "Welcome to Chand Web Technology",
        "preheader": "Your {{domain}} internship application has been received.",
        "body_html": (
            "<p>Hi {{name}},</p>"
            "<p>Thanks for applying to our <b>{{domain}}</b> internship. We've received your application and our team will review it within 48 hours.</p>"
            "<div style='background:#f9fafb;border-left:3px solid #002FA7;padding:14px 18px;margin:14px 0;'>"
            "<div style='font-size:11px;text-transform:uppercase;letter-spacing:0.15em;color:#6b7280;'>Your application ID</div>"
            "<div style='font-family:Menlo,monospace;font-size:18px;font-weight:700;color:#0A0A0A;margin-top:4px;'>{{app_id}}</div>"
            "</div>"
            "{{wa_block}}"
            "<p><b>What happens next:</b></p>"
            "<ul style='padding-left:20px;'>"
            "<li>Our internship team reviews your application within <b>48 hours</b>.</li>"
            "<li>You'll receive onboarding instructions &amp; internship guidelines from <b>{{internship_email}}</b>.</li>"
            "<li>Shortlisted candidates get a 15-minute intro call.</li>"
            "</ul>"
            "<p style='margin-top:24px;color:#6b7280;font-size:13px;'>— Internship Team, Chand Web Technology</p>"
        ),
        "cta_label": "Verify your application later",
        "cta_url": "{{verify_url}}",
        "variables": [
            _v("name", "Applicant name"), _v("domain", "Internship domain"),
            _v("app_id", "Application ID"), _v("internship_email", "Internship inbox"),
            _v("wa_block", "WhatsApp invite HTML block (or empty)"),
            _v("verify_url", "Application verify URL"),
        ],
    },

    "application_admin_notify": {
        "subject": "New intern — {{name}} · {{domain}} · {{app_id}}",
        "title": "New internship application",
        "preheader": "{{name}} applied for {{domain}}.",
        "body_html": (
            "<p>A new internship application has been submitted.</p>"
            "<table cellspacing='0' cellpadding='8' style='border-collapse:collapse;width:100%;margin-top:8px;font-size:14px;'>"
            "<tr><td style='background:#f9fafb;width:130px;color:#6b7280;'>App ID</td><td><b>{{app_id}}</b></td></tr>"
            "<tr><td style='background:#f9fafb;color:#6b7280;'>Name</td><td>{{name}}</td></tr>"
            "<tr><td style='background:#f9fafb;color:#6b7280;'>Email</td><td>{{email}}</td></tr>"
            "<tr><td style='background:#f9fafb;color:#6b7280;'>Phone</td><td>{{phone}}</td></tr>"
            "<tr><td style='background:#f9fafb;color:#6b7280;'>College</td><td>{{college}}</td></tr>"
            "<tr><td style='background:#f9fafb;color:#6b7280;'>Degree / Year</td><td>{{degree}} · {{year}}</td></tr>"
            "<tr><td style='background:#f9fafb;color:#6b7280;'>Domain</td><td>{{domain}}</td></tr>"
            "<tr><td style='background:#f9fafb;color:#6b7280;'>LinkedIn</td><td>{{linkedin}}</td></tr>"
            "<tr><td style='background:#f9fafb;color:#6b7280;'>GitHub</td><td>{{github}}</td></tr>"
            "<tr><td style='background:#f9fafb;color:#6b7280;'>Resume</td><td>{{resume_url}}</td></tr>"
            "</table>"
        ),
        "cta_label": "Open admin panel",
        "cta_url": "{{admin_internships_url}}",
        "variables": [
            _v("app_id", "Application ID"), _v("name", "Name"),
            _v("email", "Email"), _v("phone", "Phone"),
            _v("college", "College"), _v("degree", "Degree"),
            _v("year", "Year"), _v("domain", "Internship domain"),
            _v("linkedin", "LinkedIn URL"), _v("github", "GitHub URL"),
            _v("resume_url", "Resume URL"),
            _v("admin_internships_url", "Admin link"),
        ],
    },

    # ----- INTERN lane -----

    "offer_letter_issued": {
        "subject": "Offer Letter — {{domain}} Internship · {{offer_id}}",
        "title": "Your offer letter is ready",
        "preheader": "{{domain}} internship offer letter is attached.",
        "body_html": (
            "<p>Hi <b>{{student_name}}</b>,</p>"
            "<p>Congratulations — your offer letter for the <b>{{domain}}</b> internship is attached as a PDF.</p>"
            "<div style='background:#f9fafb;border-left:3px solid #002FA7;padding:14px 18px;margin:14px 0;'>"
            "<div style='font-size:11px;text-transform:uppercase;letter-spacing:0.15em;color:#6b7280;'>Offer ID</div>"
            "<div style='font-family:Menlo,monospace;font-size:18px;font-weight:700;color:#0A0A0A;margin-top:4px;'>{{offer_id}}</div>"
            "</div>"
            "<p>Save this PDF — you'll need the Offer ID to unlock your tasks on the intern portal.</p>"
        ),
        "cta_label": "",
        "cta_url": "",
        "variables": [
            _v("student_name", "Intern name"), _v("domain", "Domain"),
            _v("offer_id", "Offer letter ID"),
        ],
    },

    "certificate_ready": {
        "subject": "Your certificate is ready — {{cert_id}}",
        "title": "Your certificate is ready",
        "preheader": "View and download your {{domain}} completion certificate.",
        "body_html": (
            "<p>Congratulations, <b>{{student_name}}</b>!</p>"
            "<p>You've successfully completed the <b>{{domain}}</b> internship at Chand Web Technology. Your verifiable completion certificate is ready and waiting for you.</p>"
            "<div style='background:#f9fafb;border-left:3px solid #E53935;padding:14px 18px;margin:14px 0;'>"
            "<div style='font-size:11px;text-transform:uppercase;letter-spacing:0.15em;color:#6b7280;'>Certificate ID</div>"
            "<div style='font-family:Menlo,monospace;font-size:18px;font-weight:700;color:#0A0A0A;margin-top:4px;'>{{cert_id}}</div>"
            "</div>"
            "{{extras_html}}"
            "<p>Click the button below to view your certificate and download the PDF.</p>"
        ),
        "cta_label": "View your certificate",
        "cta_url": "{{view_url}}",
        "variables": [
            _v("student_name", "Intern name"), _v("domain", "Domain"),
            _v("cert_id", "Certificate ID"),
            _v("extras_html", "Optional extras line (LoR etc.) HTML"),
            _v("view_url", "Public verify URL"),
        ],
    },

    "certificate_paid_admin": {
        "subject": "Your certificate · {{cert_id}}",
        "title": "Your certificate is here",
        "preheader": "Your verifiable completion certificate is attached.",
        "body_html": (
            "<p>Hi <b>{{student_name}}</b>,</p>"
            "<p>Your verifiable completion certificate for the <b>{{domain}}</b> internship is attached to this email as a PDF.</p>"
            "<div style='background:#f9fafb;border-left:3px solid #16a34a;padding:14px 18px;margin:14px 0;'>"
            "<div style='font-size:11px;text-transform:uppercase;letter-spacing:0.15em;color:#6b7280;'>Certificate ID</div>"
            "<div style='font-family:Menlo,monospace;font-size:18px;font-weight:700;color:#0A0A0A;margin-top:4px;'>{{cert_id}}</div>"
            "</div>"
            "<p>You can also view and re-download it any time from the public verification portal.</p>"
        ),
        "cta_label": "View your certificate",
        "cta_url": "{{view_url}}",
        "variables": [
            _v("student_name", "Intern name"), _v("domain", "Domain"),
            _v("cert_id", "Certificate ID"), _v("view_url", "Verify URL"),
        ],
    },

    "certificate_paid_razorpay": {
        "subject": "Your certificate · {{cert_id}}",
        "title": "Your certificate is here",
        "preheader": "Your verifiable completion certificate is attached.",
        "body_html": (
            "<p>Hi <b>{{student_name}}</b>,</p>"
            "<p>Your verifiable completion certificate for the <b>{{domain}}</b> internship at Chand Web Technology is attached to this email as a PDF.</p>"
            "<div style='background:#f9fafb;border-left:3px solid #16a34a;padding:14px 18px;margin:14px 0;'>"
            "<div style='font-size:11px;text-transform:uppercase;letter-spacing:0.15em;color:#6b7280;'>Certificate ID</div>"
            "<div style='font-family:Menlo,monospace;font-size:18px;font-weight:700;color:#0A0A0A;margin-top:4px;'>{{cert_id}}</div>"
            "</div>"
            "<p>You can also view and re-download your certificate any time using the verification link below — anyone with the link can confirm its authenticity.</p>"
        ),
        "cta_label": "View your certificate",
        "cta_url": "{{view_url}}",
        "variables": [
            _v("student_name", "Intern name"), _v("domain", "Domain"),
            _v("cert_id", "Certificate ID"), _v("view_url", "Verify URL"),
        ],
    },

    "task_week_opened": {
        "subject": "Week {{week}} task is live — let's start, {{student_name}}!",
        "title": "Week {{week}} task is live — let's start, {{student_name}}!",
        "preheader": "Week {{week}} task is now live for {{domain}}",
        "body_html": (
            "<p>Hi {{student_name}},</p>"
            "<p>Great news — your <b>Week {{week}}</b> task for <b>{{domain}}</b> is now open. "
            "Open the brief below and start working on it today.</p>"
            "<div style='background:#f9fafb;border-left:3px solid #002FA7;padding:14px 18px;margin:14px 0;'>"
            "<div style='font-size:11px;text-transform:uppercase;letter-spacing:0.15em;color:#6b7280;'>Task</div>"
            "<div style='font-weight:700;color:#0A0A0A;margin-top:4px;'>Week {{week}} — {{task_title}}</div>"
            "{{task_description_block}}"
            "</div>"
            "<p style='margin-top:10px;'>Open your task portal, download the brief, and submit your work as a single <b>.zip</b> file.</p>"
            "<p style='color:#6b7280;font-size:12px;'>Offer ID: <span style='font-family:Menlo,monospace;'>{{offer_id}}</span></p>"
        ),
        "cta_label": "Open Task Portal",
        "cta_url": "{{tasks_url}}",
        "variables": [
            _v("student_name", "Intern name"), _v("domain", "Domain"),
            _v("week", "Week number"), _v("task_title", "Task title"),
            _v("task_description_block", "Optional <div> with task description"),
            _v("offer_id", "Offer letter ID"), _v("tasks_url", "Intern task portal URL"),
        ],
    },

    "task_reminder_pending": {
        "subject": "Reminder · Complete Week {{week}} today",
        "title": "Reminder · Complete Week {{week}} today",
        "preheader": "Week {{week}} task is pending for {{domain}}",
        "body_html": (
            "<p>Hi {{student_name}},</p>"
            "<p>This is a friendly reminder — please complete your <b>Week {{week}}</b> task for <b>{{domain}}</b> today. Submitting early gives your mentor time to review.</p>"
            "<div style='background:#f9fafb;border-left:3px solid #002FA7;padding:14px 18px;margin:14px 0;'>"
            "<div style='font-size:11px;text-transform:uppercase;letter-spacing:0.15em;color:#6b7280;'>Task</div>"
            "<div style='font-weight:700;color:#0A0A0A;margin-top:4px;'>Week {{week}} — {{task_title}}</div>"
            "{{task_description_block}}"
            "</div>"
            "<p style='margin-top:10px;'>Open your task portal, download the brief, and submit your work as a single <b>.zip</b> file.</p>"
            "<p style='color:#6b7280;font-size:12px;'>Offer ID: <span style='font-family:Menlo,monospace;'>{{offer_id}}</span></p>"
        ),
        "cta_label": "Open Task Portal",
        "cta_url": "{{tasks_url}}",
        "variables": [
            _v("student_name", "Intern name"), _v("domain", "Domain"),
            _v("week", "Week number"), _v("task_title", "Task title"),
            _v("task_description_block", "Description HTML block (optional)"),
            _v("offer_id", "Offer letter ID"), _v("tasks_url", "Task portal URL"),
        ],
    },

    "referral_payout_sent": {
        "subject": "Your ₹{{amount}} referral payout has been sent",
        "title": "Referral payout sent",
        "preheader": "You've earned {{amount_str}} for referring {{referred_name}}",
        "body_html": (
            "<p>Hi {{referrer_name}},</p>"
            "<p>Great news — your <b>{{amount_str}}</b> referral payout has just been sent to your UPI.</p>"
            "<div style='background:#f0fdf4;border-left:3px solid #16a34a;padding:14px 18px;margin:14px 0;'>"
            "<div style='font-size:11px;text-transform:uppercase;letter-spacing:0.15em;color:#15803d;'>Payout</div>"
            "<div style='font-family:Menlo,monospace;font-size:20px;font-weight:700;color:#0A0A0A;margin-top:4px;'>{{amount_str}}</div>"
            "<div style='font-size:12px;color:#475569;margin-top:6px;'>For referring <b>{{referred_name}}</b> · Certificate {{cert_id}}</div>"
            "<div style='font-size:12px;color:#475569;margin-top:4px;'>Sent to UPI: <b style='font-family:Menlo,monospace;'>{{upi_id}}</b></div>"
            "</div>"
            "<p>Thank you for spreading the word about Chand Web Technology. Keep referring — every successful completion = 10% of the certificate fee.</p>"
        ),
        "cta_label": "See your referrals",
        "cta_url": "{{tasks_url}}",
        "variables": [
            _v("referrer_name", "Referrer's name"), _v("referred_name", "Referred student's name"),
            _v("amount", "Payout amount (digits only)", "499"),
            _v("amount_str", "Formatted amount", "₹499.00"),
            _v("cert_id", "Certificate ID"), _v("upi_id", "Recipient UPI ID"),
            _v("tasks_url", "Tasks portal URL"),
        ],
    },

    # ----- NEWSLETTER lane -----

    "newsletter_broadcast": {
        "subject": "{{subject}}",
        "title": "{{title}}",
        "preheader": "{{preheader}}",
        "body_html": "{{body_html}}",
        "cta_label": "{{cta_label}}",
        "cta_url": "{{cta_url}}",
        "variables": [
            _v("subject", "Newsletter subject line"),
            _v("title", "Newsletter headline"),
            _v("preheader", "Inbox preview text"),
            _v("body_html", "Full HTML body"),
            _v("cta_label", "Optional CTA button label"),
            _v("cta_url", "Optional CTA URL"),
        ],
    },

    # ----- ADMIN test -----

    "admin_test_send": {
        "subject": "Test email · Chand Web Technology",
        "title": "It works.",
        "preheader": "Provider test — if you can read this, the pipe is open.",
        "body_html": (
            "<p>This is a test message from the admin panel.</p>"
            "<p>If you got this, your configuration is good.</p>"
        ),
        "cta_label": "",
        "cta_url": "",
        "variables": [],
    },
}


# ---------------------------------------------------------------------------
# Sample contexts — for the "Preview" feature in the admin UI
# ---------------------------------------------------------------------------

SAMPLE_CONTEXT: Dict[str, Dict] = {
    "lead_ack":               {"name": "Aarav Kumar", "email": "aarav@example.com", "public_site_url": "https://chandwebtechnology.com"},
    "lead_admin_notify":      {"name": "Aarav Kumar", "email": "aarav@example.com", "phone": "+91 98xxxxxxxx",
                               "company": "Acme Co.", "country": "India", "industry": "Retail",
                               "message": "Looking for a new website.", "form_type": "contact",
                               "admin_leads_url": "https://chand-saas-build.preview.emergentagent.com/manage-cwt-portal-2026/leads"},
    "quote_ack":              {"customer_name": "Aarav", "amount": "₹85,000", "project_name": "Custom website",
                               "tier_name": "Standard", "currency": "INR",
                               "breakdown_lines": "<li>Custom website (Standard) — ₹70,000</li><li>SEO setup — ₹15,000</li>",
                               "appointment_url": "https://chandwebtechnology.com/appointment"},
    "quote_admin_notify":     {"customer_name": "Aarav", "customer_email": "aarav@example.com",
                               "customer_phone": "+91 98xxxxxxxx", "company": "Acme Co.",
                               "amount": "₹85,000", "currency": "INR", "country": "IN",
                               "project_name": "Custom website", "tier_name": "Standard",
                               "breakdown_lines": "<li>SEO add-on — ₹15,000</li>",
                               "message_block": "<p><b>Message:</b> Tight deadline</p>",
                               "admin_quotes_url": "https://chand-saas-build.preview.emergentagent.com/manage-cwt-portal-2026/quotes"},
    "appointment_confirmation": {"name": "Aarav", "local_time": "Mon, 20 Jan 2026 · 11:00 AM IST",
                                 "meeting_link": "https://meet.google.com/abc-defg-hij",
                                 "meeting_block": "<p><b>Google Meet Link:</b><br/><a href='https://meet.google.com/abc-defg-hij'>https://meet.google.com/abc-defg-hij</a></p>",
                                 "reschedule_block": "<p style='margin-top:8px;color:#6b7280;font-size:13px;'>Need to reschedule? <a href='#'>Use this link</a>.</p>"},
    "appointment_admin_notify": {"name": "Aarav", "email": "aarav@example.com", "phone": "+91 98xxxxxxxx",
                                 "country": "IN", "company": "Acme Co.",
                                 "local_time": "Mon, 20 Jan 2026 · 11:00 AM IST",
                                 "topic": "Website redesign",
                                 "meeting_link_or_note": "https://meet.google.com/abc-defg-hij",
                                 "admin_appointments_url": "https://chand-saas-build.preview.emergentagent.com/manage-cwt-portal-2026/appointments"},
    "appointment_reschedule":  {"name": "Aarav", "local_time": "Wed, 22 Jan · 4:00 PM IST",
                                "meeting_link": "https://meet.google.com/abc-defg-hij",
                                "meeting_block": "<p><b>Google Meet Link:</b><br/>https://meet.google.com/abc</p>",
                                "reschedule_url": "https://chand-saas-build.preview.emergentagent.com/reschedule/sample-token"},
    "appointment_reschedule_admin": {"name": "Aarav", "country": "IN",
                                     "local_time": "Wed, 22 Jan · 4:00 PM IST",
                                     "email": "aarav@example.com",
                                     "admin_appointments_url": "https://chand-saas-build.preview.emergentagent.com/manage-cwt-portal-2026/appointments"},
    "appointment_reminder":   {"name": "Aarav", "when_label": "in 1 hour",
                               "local_time": "Today · 11:00 AM IST",
                               "meeting_link": "https://meet.google.com/abc-defg-hij",
                               "meeting_block": "<p><b>Meet:</b> https://meet.google.com/abc</p>"},
    "appointment_followup":   {"name": "Aarav", "first_name": "Aarav",
                               "feedback_block": "<p>👍 👎 buttons go here</p>",
                               "review_block": "<p>Optional Google review CTA.</p>"},
    "application_ack":        {"name": "Aarav", "domain": "Web Development",
                               "app_id": "CWT-INT-2601-ABCDEF",
                               "internship_email": "chandru@chandwebtechnology.com",
                               "wa_block": "<div style='background:#e7f5e8;padding:14px;'>Join the WhatsApp group: https://chat.whatsapp.com/XYZ</div>",
                               "verify_url": "https://chand-saas-build.preview.emergentagent.com/verify-certificate?id=CWT-INT-2601-ABCDEF"},
    "application_admin_notify": {"app_id": "CWT-INT-2601-ABCDEF", "name": "Aarav",
                                 "email": "aarav@example.com", "phone": "+91 98xxxxxxxx",
                                 "college": "IIT Delhi", "degree": "B.Tech", "year": "3rd",
                                 "domain": "Web Development",
                                 "linkedin": "https://linkedin.com/in/aarav",
                                 "github": "https://github.com/aarav",
                                 "resume_url": "https://example.com/resume.pdf",
                                 "admin_internships_url": "https://chand-saas-build.preview.emergentagent.com/manage-cwt-portal-2026/internships"},
    "offer_letter_issued":    {"student_name": "Aarav Kumar", "domain": "Web Development",
                               "offer_id": "CWT-OL-2601-ABC123"},
    "certificate_ready":      {"student_name": "Aarav Kumar", "domain": "Web Development",
                               "cert_id": "CWT-CERT-2601-XYZ",
                               "extras_html": "<p style='margin-top:8px;'>We've also enclosed: <b>Letter of Recommendation</b>.</p>",
                               "view_url": "https://chand-saas-build.preview.emergentagent.com/verify-certificate?id=CWT-CERT-2601-XYZ"},
    "certificate_paid_admin": {"student_name": "Aarav Kumar", "domain": "Web Development",
                               "cert_id": "CWT-CERT-2601-XYZ",
                               "view_url": "https://chand-saas-build.preview.emergentagent.com/verify-certificate?id=CWT-CERT-2601-XYZ"},
    "certificate_paid_razorpay": {"student_name": "Aarav Kumar", "domain": "Web Development",
                                  "cert_id": "CWT-CERT-2601-XYZ",
                                  "view_url": "https://chand-saas-build.preview.emergentagent.com/verify-certificate?id=CWT-CERT-2601-XYZ"},
    "task_week_opened":       {"student_name": "Aarav", "domain": "Web Development", "week": "2",
                               "task_title": "Build a responsive landing page",
                               "task_description_block": "<div style='color:#4B5563;margin-top:4px;font-size:13px;'>Use only HTML &amp; CSS, no frameworks.</div>",
                               "offer_id": "CWT-OL-2601-ABC123",
                               "tasks_url": "https://chand-saas-build.preview.emergentagent.com/tasks"},
    "task_reminder_pending":  {"student_name": "Aarav", "domain": "Web Development", "week": "2",
                               "task_title": "Build a responsive landing page",
                               "task_description_block": "",
                               "offer_id": "CWT-OL-2601-ABC123",
                               "tasks_url": "https://chand-saas-build.preview.emergentagent.com/tasks"},
    "referral_payout_sent":   {"referrer_name": "Aarav", "referred_name": "Priya",
                               "amount": "499", "amount_str": "₹499.00",
                               "cert_id": "CWT-CERT-2601-XYZ", "upi_id": "aarav@upi",
                               "tasks_url": "https://chand-saas-build.preview.emergentagent.com/tasks"},
    "newsletter_broadcast":   {"subject": "Sample broadcast subject",
                               "title": "Sample broadcast title",
                               "preheader": "Sample preview text",
                               "body_html": "<p>Hello newsletter subscriber.</p>",
                               "cta_label": "Read more",
                               "cta_url": "https://chandwebtechnology.com"},
    "admin_test_send":        {},
}


# ---------------------------------------------------------------------------
# Render helpers
# ---------------------------------------------------------------------------

_PLACEHOLDER_RE = re.compile(r"{{\s*([a-zA-Z_][a-zA-Z0-9_]*)\s*}}")


def substitute(tpl: str, ctx: Dict) -> str:
    if not tpl:
        return ""
    def repl(m: re.Match) -> str:
        v = ctx.get(m.group(1))
        if v is None or v == "":
            return ""
        return str(v)
    return _PLACEHOLDER_RE.sub(repl, tpl)


def _load_effective(event_key: str) -> Dict:
    """Returns merged template (DB override on top of default)."""
    default = DEFAULTS.get(event_key)
    if not default:
        raise ValueError(f"unknown event_key: {event_key}")
    override = _tpl_col.find_one({"event_key": event_key}, {"_id": 0}) or {}
    merged = dict(default)
    for k in ("subject", "title", "preheader", "body_html", "cta_label", "cta_url"):
        if override.get(k) is not None:
            merged[k] = override[k]
    merged["_has_override"] = bool(override)
    merged["_overridden_at"] = override.get("updated_at")
    merged["_overridden_by"] = override.get("updated_by")
    return merged


def render_event(event_key: str, ctx: Dict) -> Tuple[str, str]:
    """Render the full email (subject, html_with_shell) for an event."""
    tpl = _load_effective(event_key)
    subject = substitute(tpl["subject"], ctx)
    title = substitute(tpl["title"], ctx)
    preheader = substitute(tpl["preheader"], ctx)
    body_html = substitute(tpl["body_html"], ctx)
    cta_label = substitute(tpl.get("cta_label") or "", ctx) or None
    cta_url = substitute(tpl.get("cta_url") or "", ctx) or None
    if cta_label is None or cta_url is None:
        cta_label = cta_url = None
    full = render_email_template(
        title=title,
        preheader=preheader,
        body_html=body_html,
        cta_label=cta_label,
        cta_url=cta_url,
    )
    return subject, full


# ---------------------------------------------------------------------------
# Admin CRUD
# ---------------------------------------------------------------------------

def list_all() -> List[Dict]:
    out = []
    for ev in EMAIL_EVENTS:
        key = ev["key"]
        if key not in DEFAULTS:
            continue
        eff = _load_effective(key)
        out.append({
            "event_key": key,
            "label": ev["label"],
            "category": ev["category"],
            "description": ev["description"],
            "subject": eff["subject"],
            "title": eff["title"],
            "preheader": eff["preheader"],
            "body_html": eff["body_html"],
            "cta_label": eff.get("cta_label") or "",
            "cta_url": eff.get("cta_url") or "",
            "variables": DEFAULTS[key].get("variables", []),
            "has_override": eff["_has_override"],
            "overridden_at": eff["_overridden_at"],
            "overridden_by": eff["_overridden_by"],
        })
    return out


def get_one(event_key: str) -> Dict:
    if event_key not in DEFAULTS:
        raise ValueError("unknown event_key")
    eff = _load_effective(event_key)
    ev = event_by_key(event_key) or {}
    return {
        "event_key": event_key,
        "label": ev.get("label"),
        "category": ev.get("category"),
        "description": ev.get("description"),
        "subject": eff["subject"],
        "title": eff["title"],
        "preheader": eff["preheader"],
        "body_html": eff["body_html"],
        "cta_label": eff.get("cta_label") or "",
        "cta_url": eff.get("cta_url") or "",
        "variables": DEFAULTS[event_key].get("variables", []),
        "default": {k: DEFAULTS[event_key].get(k, "") for k in
                    ("subject", "title", "preheader", "body_html", "cta_label", "cta_url")},
        "sample_context": SAMPLE_CONTEXT.get(event_key, {}),
        "has_override": eff["_has_override"],
        "overridden_at": eff["_overridden_at"],
        "overridden_by": eff["_overridden_by"],
    }


def upsert_override(event_key: str, payload: Dict, updated_by: str) -> None:
    if event_key not in DEFAULTS:
        raise ValueError("unknown event_key")
    doc = {
        "event_key": event_key,
        "updated_at": datetime.now(timezone.utc).isoformat(),
        "updated_by": updated_by,
    }
    for k in ("subject", "title", "preheader", "body_html", "cta_label", "cta_url"):
        if k in payload and payload[k] is not None:
            doc[k] = str(payload[k])
    _tpl_col.update_one({"event_key": event_key}, {"$set": doc}, upsert=True)
    logger.info(f"[EMAIL TPL] override saved for {event_key} by {updated_by}")


def reset_override(event_key: str) -> None:
    _tpl_col.delete_one({"event_key": event_key})
    logger.info(f"[EMAIL TPL] override cleared for {event_key}")


def preview(event_key: str, ctx_override: Optional[Dict] = None,
            template_override: Optional[Dict] = None) -> Dict:
    """Render an event with sample data (and optional in-flight template
    overrides — useful for the admin "live preview" while editing)."""
    if event_key not in DEFAULTS:
        raise ValueError("unknown event_key")
    ctx = {**SAMPLE_CONTEXT.get(event_key, {}), **(ctx_override or {})}

    tpl = _load_effective(event_key)
    if template_override:
        for k in ("subject", "title", "preheader", "body_html", "cta_label", "cta_url"):
            if k in template_override and template_override[k] is not None:
                tpl[k] = template_override[k]

    subject = substitute(tpl["subject"], ctx)
    title = substitute(tpl["title"], ctx)
    preheader = substitute(tpl["preheader"], ctx)
    body_html = substitute(tpl["body_html"], ctx)
    cta_label = substitute(tpl.get("cta_label") or "", ctx) or None
    cta_url = substitute(tpl.get("cta_url") or "", ctx) or None
    if cta_label is None or cta_url is None:
        cta_label = cta_url = None

    full_html = render_email_template(
        title=title, preheader=preheader, body_html=body_html,
        cta_label=cta_label, cta_url=cta_url,
    )
    return {
        "subject": subject,
        "title": title,
        "preheader": preheader,
        "body_html": body_html,
        "cta_label": cta_label,
        "cta_url": cta_url,
        "full_html": full_html,
    }
