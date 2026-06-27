"""Central registry of every transactional email event the app can emit.

Each ``send_email_async`` call site is tagged with an ``event_key`` from this
file. The admin then picks which sender identity handles each event.
"""
from __future__ import annotations

from typing import Dict, List, TypedDict


class EmailEventDef(TypedDict):
    key: str
    label: str
    category: str       # client | intern | newsletter
    description: str


EMAIL_EVENTS: List[EmailEventDef] = [
    # --- CLIENT lane ---
    {"key": "lead_ack",                  "label": "Lead form acknowledgement",       "category": "client",  "description": "Visitor submits the contact form"},
    {"key": "lead_admin_notify",         "label": "New lead → admin notification",   "category": "client",  "description": "Internal alert when a lead arrives"},
    {"key": "quote_ack",                 "label": "Quote estimate to customer",      "category": "client",  "description": "Visitor uses the quote builder"},
    {"key": "quote_admin_notify",        "label": "New quote → admin notification",  "category": "client",  "description": "Internal alert when a quote is requested"},
    {"key": "appointment_confirmation",  "label": "Appointment confirmation",        "category": "client",  "description": "Booking confirmed to client"},
    {"key": "appointment_admin_notify",  "label": "New booking → admin notification","category": "client",  "description": "Internal alert when a booking is made"},
    {"key": "appointment_reschedule",    "label": "Appointment reschedule confirm",  "category": "client",  "description": "Client uses reschedule link"},
    {"key": "appointment_reschedule_admin","label":"Reschedule → admin notification","category": "client",  "description": "Internal alert on reschedule"},
    {"key": "appointment_reminder",      "label": "Appointment reminder (24h/1h)",   "category": "client",  "description": "Cron reminder before a meeting"},
    {"key": "appointment_followup",      "label": "Post-meeting follow-up",          "category": "client",  "description": "30 min after the meeting ends"},
    {"key": "application_ack",           "label": "Intern application acknowledgement","category":"intern", "description": "Sent IMMEDIATELY when student applies"},
    {"key": "application_admin_notify",  "label": "New application → admin",         "category": "intern",  "description": "Internal alert on new application"},

    # --- INTERN lane (30s delay default) ---
    {"key": "offer_letter_issued",       "label": "Offer letter (PDF)",              "category": "intern",  "description": "Admin issues offer letter to intern"},
    {"key": "certificate_ready",         "label": "Certificate ready link",          "category": "intern",  "description": "Certificate created, awaiting payment"},
    {"key": "certificate_paid_admin",    "label": "Certificate (admin-marked paid)", "category": "intern",  "description": "Admin manually marks certificate paid"},
    {"key": "certificate_paid_razorpay", "label": "Certificate (Razorpay verified)", "category": "intern",  "description": "Certificate delivered after Razorpay payment"},
    {"key": "task_week_opened",          "label": "Weekly task opened",              "category": "intern",  "description": "Admin opens a new week's task"},
    {"key": "task_reminder_pending",     "label": "Pending-task reminder (cron)",    "category": "intern",  "description": "Daily reminder if intern hasn't submitted"},
    {"key": "referral_payout_sent",      "label": "Referral payout sent",            "category": "intern",  "description": "Admin marks payout as paid"},

    # --- NEWSLETTER lane (slow) ---
    {"key": "newsletter_broadcast",      "label": "Newsletter broadcast",            "category": "newsletter", "description": "Admin sends mass newsletter"},

    # --- ADMIN UI test sends ---
    {"key": "admin_test_send",           "label": "Admin test send",                 "category": "client",  "description": "From the Email admin panel"},
    {"key": "staff_invite",              "label": "Staff user invitation",           "category": "intern",  "description": "Sent when admin creates a new staff user"},
]


def all_events() -> List[EmailEventDef]:
    return EMAIL_EVENTS


def event_by_key(key: str) -> Dict | None:
    for e in EMAIL_EVENTS:
        if e["key"] == key:
            return dict(e)
    return None


def category_for(key: str) -> str:
    e = event_by_key(key)
    return (e or {}).get("category") or "client"
