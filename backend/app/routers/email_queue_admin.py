"""Admin-only email queue inspector."""
from typing import Optional

from fastapi import APIRouter, Depends

from app.services.email_queue import queue_stats, recent_jobs
from app.services.security import require_admin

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
