"""Google OAuth + Calendar helpers (no FastAPI routes — those live in routers/oauth.py)."""
from datetime import datetime, timedelta, timezone
from typing import Optional

from google.oauth2.credentials import Credentials as GoogleCredentials
from google.auth.transport.requests import Request as GoogleAuthRequest
from googleapiclient.discovery import build as build_google_service

from app.config import GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REDIRECT_URI
from app.db import db, logger
from app.services.helpers import new_id, now_utc

GOOGLE_SCOPES = [
    "https://www.googleapis.com/auth/calendar.events",
    "https://www.googleapis.com/auth/userinfo.email",
    "openid",
]
GOOGLE_OAUTH_KEY = "company_calendar"


def google_client_config() -> dict:
    return {
        "web": {
            "client_id": GOOGLE_CLIENT_ID,
            "client_secret": GOOGLE_CLIENT_SECRET,
            "auth_uri": "https://accounts.google.com/o/oauth2/auth",
            "token_uri": "https://oauth2.googleapis.com/token",
            "redirect_uris": [GOOGLE_REDIRECT_URI],
        }
    }


async def google_is_connected() -> bool:
    if not (GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET and GOOGLE_REDIRECT_URI):
        return False
    row = await db.google_oauth.find_one({"key": GOOGLE_OAUTH_KEY})
    return bool(row and row.get("refresh_token"))


async def get_google_credentials() -> Optional[GoogleCredentials]:
    row = await db.google_oauth.find_one({"key": GOOGLE_OAUTH_KEY})
    if not row or not row.get("refresh_token"):
        return None
    creds = GoogleCredentials(
        token=row.get("access_token"),
        refresh_token=row.get("refresh_token"),
        token_uri="https://oauth2.googleapis.com/token",
        client_id=GOOGLE_CLIENT_ID,
        client_secret=GOOGLE_CLIENT_SECRET,
        scopes=GOOGLE_SCOPES,
    )
    if creds.expired and creds.refresh_token:
        try:
            creds.refresh(GoogleAuthRequest())
            await db.google_oauth.update_one(
                {"key": GOOGLE_OAUTH_KEY},
                {"$set": {"access_token": creds.token, "updated_at": now_utc().isoformat()}},
            )
        except Exception as e:
            logger.error(f"[GOOGLE] token refresh failed: {e}")
            return None
    return creds


def create_meet_event_sync(
    creds: GoogleCredentials,
    summary: str,
    description: str,
    start_utc: datetime,
    duration_min: int,
    attendee_emails: list,
    client_tz: str = "UTC",
) -> dict:
    """Create a Google Calendar event with conferenceData -> real Meet link."""
    service = build_google_service("calendar", "v3", credentials=creds, cache_discovery=False)
    end_utc = start_utc + timedelta(minutes=duration_min)
    event_body = {
        "summary": summary,
        "description": description,
        "start": {"dateTime": start_utc.astimezone(timezone.utc).isoformat(), "timeZone": "UTC"},
        "end": {"dateTime": end_utc.astimezone(timezone.utc).isoformat(), "timeZone": "UTC"},
        "attendees": [{"email": e} for e in attendee_emails if e],
        "conferenceData": {
            "createRequest": {
                "requestId": new_id(),
                "conferenceSolutionKey": {"type": "hangoutsMeet"},
            }
        },
        "reminders": {
            "useDefault": False,
            "overrides": [
                {"method": "email", "minutes": 24 * 60},
                {"method": "popup", "minutes": 60},
            ],
        },
    }
    return (
        service.events()
        .insert(
            calendarId="primary",
            body=event_body,
            conferenceDataVersion=1,
            sendUpdates="all",
        )
        .execute()
    )
