"""Admin-only email queue inspector."""
from typing import Optional

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, Field

from app.services.email_queue import (
    queue_stats,
    recent_jobs,
    get_category_caps,
    set_category_caps,
)
from app.services.security import require_admin
from app.services.audit import audit_log

router = APIRouter(prefix="/api")


@router.get("/admin/email-queue/stats")
async def get_stats(_: dict = Depends(require_admin)):
    return queue_stats()


@router.get("/admin/email-queue/jobs")
async def get_jobs(
    limit: int = 100,
    status: Optional[str] = None,
    _: dict = Depends(require_admin),
):
    return recent_jobs(limit=limit, status=status)


# ---------------------------------------------------------------------------
# Category-level daily caps (the 470 / 30 rule)
# ---------------------------------------------------------------------------

class CategoryCapsIn(BaseModel):
    client: Optional[int] = Field(default=None, ge=0, le=1_000_000)
    intern: Optional[int] = Field(default=None, ge=0, le=1_000_000)


@router.get("/admin/email-limits/category-caps")
async def get_caps(_: dict = Depends(require_admin)):
    return get_category_caps()


@router.put("/admin/email-limits/category-caps")
async def put_caps(
    payload: CategoryCapsIn,
    request: Request,
    actor: dict = Depends(require_admin),
):
    before = get_category_caps()
    after = set_category_caps(client=payload.client, intern=payload.intern)
    try:
        await audit_log(
            admin=actor,
            action="email_category_caps_update",
            target_type="email_settings",
            target_id="category_caps",
            before=before,
            after=after,
            request=request,
        )
    except Exception:
        pass
    return after
