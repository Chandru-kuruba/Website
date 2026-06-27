"""Auth & 2FA routes."""
from datetime import timedelta

import jwt
import pyotp
from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

from app.config import JWT_SECRET, JWT_ALGO, ACCESS_TTL_MIN
from app.db import db
from app.schemas import LoginIn, TOTPSetupVerifyIn, TOTPDisableIn
from app.services.audit import audit_log
from app.services.helpers import client_ip, now_utc
from app.services.security import (
    create_access_token,
    create_refresh_token,
    set_auth_cookies,
    clear_auth_cookies,
    get_current_user,
    verify_password,
)

router = APIRouter(prefix="/api")


@router.post("/auth/login")
async def login(payload: LoginIn, request: Request):
    email = payload.email.lower().strip()
    ip = client_ip(request)
    identifier = f"{ip}:{email}"

    attempt = await db.login_attempts.find_one({"identifier": identifier})
    if attempt and attempt.get("locked_until") and attempt["locked_until"] > now_utc().isoformat():
        raise HTTPException(status_code=429, detail="Too many attempts. Try later.")

    user = await db.users.find_one({"email": email})
    if not user or not verify_password(payload.password, user["password_hash"]):
        count = (attempt["count"] if attempt else 0) + 1
        update = {"count": count, "last_attempt": now_utc().isoformat()}
        if count >= 5:
            update["locked_until"] = (now_utc() + timedelta(minutes=15)).isoformat()
        await db.login_attempts.update_one({"identifier": identifier}, {"$set": update}, upsert=True)
        await audit_log(
            {"email": email}, "admin_login_failed",
            target_type="user", target_id=email,
            extra={"attempt_count": count}, request=request,
        )
        raise HTTPException(status_code=401, detail="Invalid email or password")

    if user.get("enabled") is False:
        raise HTTPException(status_code=403, detail="Account disabled. Contact admin.")

    if user.get("totp_enabled") and user.get("totp_secret"):
        if not payload.totp_code:
            raise HTTPException(status_code=401, detail="totp_required")
        totp = pyotp.TOTP(user["totp_secret"])
        if not totp.verify(payload.totp_code, valid_window=1):
            raise HTTPException(status_code=401, detail="invalid_totp")

    await db.login_attempts.delete_one({"identifier": identifier})

    access = create_access_token(user["id"], user["email"], user["role"])
    refresh = create_refresh_token(user["id"])
    resp = JSONResponse({
        "user": {
            "id": user["id"],
            "email": user["email"],
            "name": user["name"],
            "role": user["role"],
            "permissions": user.get("permissions") or [],
            "must_setup_totp": bool(user.get("must_setup_totp")) and user.get("role") == "staff",
            "must_reset_password": bool(user.get("must_reset_password")),
        },
        "access_token": access,
    })
    set_auth_cookies(resp, access, refresh)
    await audit_log(
        {"id": user["id"], "email": user["email"], "role": user["role"]},
        "admin_login", target_type="user", target_id=user["email"], request=request,
    )
    return resp


@router.post("/auth/logout")
async def logout(request: Request):
    resp = JSONResponse({"ok": True})
    clear_auth_cookies(resp)
    try:
        user = await get_current_user(request)
        await audit_log(user, "admin_logout", target_type="user",
                        target_id=user.get("email"), request=request)
    except Exception:
        pass
    return resp


@router.get("/auth/me")
async def me(user: dict = Depends(get_current_user)):
    return {
        "id": user["id"],
        "email": user["email"],
        "name": user["name"],
        "role": user["role"],
        "permissions": user.get("permissions") or [],
        "must_setup_totp": bool(user.get("must_setup_totp")) and user.get("role") == "staff",
        "must_reset_password": bool(user.get("must_reset_password")),
        "totp_enabled": bool(user.get("totp_enabled")),
    }


class PasswordChangeIn(BaseModel):
    current_password: str
    new_password: str = Field(min_length=8, max_length=128)


@router.post("/auth/change-password")
async def change_password(
    payload: PasswordChangeIn, request: Request,
    user: dict = Depends(get_current_user),
):
    full = await db.users.find_one({"id": user["id"]})
    if not full or not verify_password(payload.current_password, full["password_hash"]):
        raise HTTPException(401, "Current password is incorrect")
    from app.services.security import hash_password
    await db.users.update_one(
        {"id": user["id"]},
        {"$set": {
            "password_hash": hash_password(payload.new_password),
            "must_reset_password": False,
            "password_changed_at": now_utc().isoformat(),
        }},
    )
    await audit_log(user, "password_change", target_type="user",
                    target_id=user.get("email"), request=request)
    return {"ok": True}


@router.post("/auth/refresh")
async def refresh_token(request: Request):
    token = request.cookies.get("refresh_token")
    if not token:
        raise HTTPException(401, "No refresh token")
    try:
        payload = jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALGO])
        if payload.get("type") != "refresh":
            raise HTTPException(401, "Invalid token")
        user = await db.users.find_one({"id": payload["sub"]})
        if not user:
            raise HTTPException(401, "User not found")
        new_access = create_access_token(user["id"], user["email"], user["role"])
        resp = JSONResponse({"access_token": new_access})
        resp.set_cookie("access_token", new_access, httponly=True, secure=True, samesite="none",
                        max_age=ACCESS_TTL_MIN * 60, path="/")
        return resp
    except jwt.InvalidTokenError:
        raise HTTPException(401, "Invalid refresh token")


# ---- 2FA ----

@router.get("/auth/2fa/status")
async def totp_status(user: dict = Depends(get_current_user)):
    db_user = await db.users.find_one({"id": user["id"]})
    return {"enabled": bool(db_user.get("totp_enabled"))}


@router.post("/auth/2fa/setup")
async def totp_setup(user: dict = Depends(get_current_user)):
    secret = pyotp.random_base32()
    await db.users.update_one(
        {"id": user["id"]},
        {"$set": {"totp_pending_secret": secret, "totp_pending_at": now_utc().isoformat()}},
    )
    otpauth_url = pyotp.totp.TOTP(secret).provisioning_uri(
        name=user["email"], issuer_name="Chand Web Technology"
    )
    return {"secret": secret, "otpauth_url": otpauth_url}


@router.post("/auth/2fa/enable")
async def totp_enable(payload: TOTPSetupVerifyIn, user: dict = Depends(get_current_user)):
    db_user = await db.users.find_one({"id": user["id"]})
    secret = db_user.get("totp_pending_secret")
    if not secret:
        raise HTTPException(400, "No pending TOTP setup. Call /auth/2fa/setup first.")
    if not pyotp.TOTP(secret).verify(payload.code, valid_window=1):
        raise HTTPException(400, "Invalid TOTP code. Try the next one.")
    await db.users.update_one(
        {"id": user["id"]},
        {
            "$set": {"totp_secret": secret, "totp_enabled": True},
            "$unset": {"totp_pending_secret": "", "totp_pending_at": ""},
        },
    )
    return {"ok": True, "enabled": True}


@router.post("/auth/2fa/disable")
async def totp_disable(payload: TOTPDisableIn, user: dict = Depends(get_current_user)):
    db_user = await db.users.find_one({"id": user["id"]})
    if not verify_password(payload.password, db_user["password_hash"]):
        raise HTTPException(401, "Password incorrect")
    if db_user.get("totp_enabled") and db_user.get("totp_secret"):
        if not pyotp.TOTP(db_user["totp_secret"]).verify(payload.code, valid_window=1):
            raise HTTPException(401, "Invalid TOTP code")
    await db.users.update_one(
        {"id": user["id"]},
        {"$set": {"totp_enabled": False}, "$unset": {"totp_secret": "", "totp_pending_secret": ""}},
    )
    return {"ok": True, "enabled": False}
