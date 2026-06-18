"""WhatsApp groups CRUD + Google Calendar OAuth flow."""
import secrets
from typing import Optional
from urllib.parse import urlencode

import requests as http_client
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import RedirectResponse

from app.config import (
    GOOGLE_CLIENT_ID,
    GOOGLE_CLIENT_SECRET,
    GOOGLE_REDIRECT_URI,
    FRONTEND_URL,
)
from app.db import db, logger
from app.schemas import WhatsAppGroupIn
from app.services.google import GOOGLE_OAUTH_KEY, GOOGLE_SCOPES
from app.services.helpers import new_id, now_utc
from app.services.security import require_admin

router = APIRouter(prefix="/api")


@router.get("/admin/whatsapp-groups")
async def list_whatsapp_groups(_: dict = Depends(require_admin)):
    rows = await db.whatsapp_groups.find({}, {"_id": 0}).sort("domain", 1).to_list(500)
    return rows


@router.post("/admin/whatsapp-groups")
async def create_whatsapp_group(payload: WhatsAppGroupIn, _: dict = Depends(require_admin)):
    domain = payload.domain.strip()
    if not domain:
        raise HTTPException(400, "Domain is required")
    if not payload.group_link.startswith("http"):
        raise HTTPException(400, "Group link must be a full URL (https://chat.whatsapp.com/...)")
    doc = {
        "id": new_id(),
        "domain": domain,
        "group_link": payload.group_link.strip(),
        "note": payload.note,
        "created_at": now_utc().isoformat(),
    }
    await db.whatsapp_groups.update_one({"domain": domain}, {"$set": doc}, upsert=True)
    return doc


@router.delete("/admin/whatsapp-groups/{group_id}")
async def delete_whatsapp_group(group_id: str, _: dict = Depends(require_admin)):
    await db.whatsapp_groups.delete_one({"id": group_id})
    return {"ok": True}


# ---- Google OAuth (Calendar) ----

@router.get("/oauth/calendar/start")
async def google_oauth_start(_: dict = Depends(require_admin)):
    if not (GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET and GOOGLE_REDIRECT_URI):
        raise HTTPException(400, "Google OAuth is not configured on the server.")
    state = secrets.token_urlsafe(24)
    await db.google_oauth_states.insert_one({"state": state, "created_at": now_utc().isoformat()})
    params = {
        "client_id": GOOGLE_CLIENT_ID,
        "redirect_uri": GOOGLE_REDIRECT_URI,
        "response_type": "code",
        "scope": " ".join(GOOGLE_SCOPES),
        "access_type": "offline",
        "include_granted_scopes": "true",
        "prompt": "consent",
        "state": state,
    }
    auth_url = "https://accounts.google.com/o/oauth2/v2/auth?" + urlencode(params)
    return {"authorization_url": auth_url}


@router.get("/oauth/calendar/callback")
async def google_oauth_callback(
    code: Optional[str] = None, state: Optional[str] = None, error: Optional[str] = None
):
    frontend = (FRONTEND_URL or "").rstrip("/")
    admin_integrations = f"{frontend}/manage-cwt-portal-2026/integrations"
    if error:
        return RedirectResponse(f"{admin_integrations}?google_error={error}")
    if not code or not state:
        return RedirectResponse(f"{admin_integrations}?google_error=missing_code")
    valid = await db.google_oauth_states.find_one_and_delete({"state": state})
    if not valid:
        return RedirectResponse(f"{admin_integrations}?google_error=invalid_state")

    try:
        token_resp = http_client.post(
            "https://oauth2.googleapis.com/token",
            data={
                "code": code,
                "client_id": GOOGLE_CLIENT_ID,
                "client_secret": GOOGLE_CLIENT_SECRET,
                "redirect_uri": GOOGLE_REDIRECT_URI,
                "grant_type": "authorization_code",
            },
            timeout=10,
        ).json()
        if "access_token" not in token_resp:
            logger.error(f"[GOOGLE] token exchange failed: {token_resp}")
            return RedirectResponse(f"{admin_integrations}?google_error=token_exchange")

        userinfo = http_client.get(
            "https://www.googleapis.com/oauth2/v2/userinfo",
            headers={"Authorization": f"Bearer {token_resp['access_token']}"},
            timeout=10,
        ).json()
        email = userinfo.get("email", "")

        await db.google_oauth.update_one(
            {"key": GOOGLE_OAUTH_KEY},
            {
                "$set": {
                    "key": GOOGLE_OAUTH_KEY,
                    "email": email,
                    "access_token": token_resp.get("access_token"),
                    "refresh_token": token_resp.get("refresh_token"),
                    "token_type": token_resp.get("token_type"),
                    "expiry": token_resp.get("expires_in"),
                    "scope": token_resp.get("scope"),
                    "created_at": now_utc().isoformat(),
                }
            },
            upsert=True,
        )
        return RedirectResponse(f"{admin_integrations}?google=connected&email={email}")
    except Exception as e:
        logger.exception(f"[GOOGLE] callback error: {e}")
        return RedirectResponse(f"{admin_integrations}?google_error=server")
