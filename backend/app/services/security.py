"""Authentication & authorisation primitives: bcrypt, JWT, cookies, deps."""
from datetime import timedelta

import bcrypt
import jwt
from fastapi import Depends, HTTPException, Request, Response

from app.config import JWT_SECRET, JWT_ALGO, ACCESS_TTL_MIN, REFRESH_TTL_DAYS
from app.db import db
from app.services.helpers import now_utc


# ---- Password hashing ----

def hash_password(pw: str) -> str:
    return bcrypt.hashpw(pw.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")


def verify_password(pw: str, hashed: str) -> bool:
    try:
        return bcrypt.checkpw(pw.encode("utf-8"), hashed.encode("utf-8"))
    except Exception:
        return False


# ---- JWT ----

def create_access_token(user_id: str, email: str, role: str) -> str:
    payload = {
        "sub": user_id,
        "email": email,
        "role": role,
        "type": "access",
        "exp": now_utc() + timedelta(minutes=ACCESS_TTL_MIN),
    }
    return jwt.encode(payload, JWT_SECRET, algorithm=JWT_ALGO)


def create_refresh_token(user_id: str) -> str:
    payload = {
        "sub": user_id,
        "type": "refresh",
        "exp": now_utc() + timedelta(days=REFRESH_TTL_DAYS),
    }
    return jwt.encode(payload, JWT_SECRET, algorithm=JWT_ALGO)


# ---- Cookies ----

def set_auth_cookies(resp: Response, access: str, refresh: str):
    resp.set_cookie("access_token", access, httponly=True, secure=True, samesite="none",
                    max_age=ACCESS_TTL_MIN * 60, path="/")
    resp.set_cookie("refresh_token", refresh, httponly=True, secure=True, samesite="none",
                    max_age=REFRESH_TTL_DAYS * 86400, path="/")


def clear_auth_cookies(resp: Response):
    resp.delete_cookie("access_token", path="/")
    resp.delete_cookie("refresh_token", path="/")


# ---- Dependencies ----

async def get_current_user(request: Request) -> dict:
    token = request.cookies.get("access_token")
    if not token:
        auth_header = request.headers.get("Authorization", "")
        if auth_header.startswith("Bearer "):
            token = auth_header[7:]
    if not token:
        raise HTTPException(status_code=401, detail="Not authenticated")
    try:
        payload = jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALGO])
        if payload.get("type") != "access":
            raise HTTPException(status_code=401, detail="Invalid token type")
        user = await db.users.find_one({"id": payload["sub"]})
        if not user:
            raise HTTPException(status_code=401, detail="User not found")
        user.pop("_id", None)
        user.pop("password_hash", None)
        return user
    except jwt.ExpiredSignatureError:
        raise HTTPException(status_code=401, detail="Token expired")
    except jwt.InvalidTokenError:
        raise HTTPException(status_code=401, detail="Invalid token")


async def require_admin(user: dict = Depends(get_current_user)) -> dict:
    if user.get("role") not in ("admin", "super_admin", "staff"):
        raise HTTPException(status_code=403, detail="Admin/staff only")
    return user


async def require_super_admin(user: dict = Depends(get_current_user)) -> dict:
    """Only super_admin can manage users + permissions."""
    if user.get("role") not in ("admin", "super_admin"):
        raise HTTPException(status_code=403, detail="Super admin only")
    return user


def require_permission(perm: str):
    """Dependency factory — gate an endpoint on a per-module permission.

    super_admin / admin → always pass.
    staff → must have `perm` in their `permissions` list.
    """
    async def _dep(user: dict = Depends(get_current_user)) -> dict:
        role = user.get("role")
        if role in ("admin", "super_admin"):
            return user
        if role == "staff":
            perms = user.get("permissions") or []
            if perm in perms or "*" in perms:
                return user
        raise HTTPException(status_code=403, detail=f"Permission required: {perm}")
    return _dep
