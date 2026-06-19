"""Admin endpoints to browse & filter the audit log."""
from typing import Optional

from fastapi import APIRouter, Depends, Query

from app.db import db
from app.services.audit import ACTIONS
from app.services.security import require_admin

router = APIRouter(prefix="/api")


@router.get("/admin/audit-log")
async def list_audit_log(
    action: Optional[str] = None,
    actor: Optional[str] = None,
    target_id: Optional[str] = None,
    q: Optional[str] = None,
    limit: int = Query(200, le=2000),
    _: dict = Depends(require_admin),
):
    flt: dict = {}
    if action:
        flt["action"] = action
    if actor:
        flt["actor_email"] = {"$regex": actor, "$options": "i"}
    if target_id:
        flt["target_id"] = target_id
    if q:
        flt["$or"] = [
            {"actor_email": {"$regex": q, "$options": "i"}},
            {"action": {"$regex": q, "$options": "i"}},
            {"target_id": {"$regex": q, "$options": "i"}},
            {"path": {"$regex": q, "$options": "i"}},
        ]
    rows = await db.audit_log.find(flt, {"_id": 0}).sort("ts", -1).to_list(int(limit))
    return {
        "actions_catalog": ACTIONS,
        "count": len(rows),
        "items": rows,
    }


@router.get("/admin/audit-log/_actions")
async def list_actions(_: dict = Depends(require_admin)):
    return ACTIONS
