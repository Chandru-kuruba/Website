"""Root health/identity endpoint."""
from fastapi import APIRouter

router = APIRouter(prefix="/api")


@router.get("/")
async def root():
    return {"service": "Chand Web Tech API", "ok": True}
