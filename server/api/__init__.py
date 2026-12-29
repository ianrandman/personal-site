from __future__ import annotations

from fastapi import APIRouter

from api.admin import router as admin_router
from api.maps import router as maps_router
from api.rides import router as rides_router
from api.strava import router as strava_router

api_router = APIRouter()
api_router.include_router(rides_router)
api_router.include_router(strava_router)
api_router.include_router(maps_router)
api_router.include_router(admin_router)

__all__ = ["api_router", "admin_router", "maps_router", "rides_router", "strava_router"]
