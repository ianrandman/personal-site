from __future__ import annotations

from datetime import datetime

from fastapi import APIRouter, Query

from util.rides_config import RIDES

router = APIRouter()


@router.get("/rides")
def get_ride_status(ride_codename: str | None = Query(default=None)) -> dict[str, bool]:
    if not ride_codename or ride_codename not in RIDES:
        return {"is_current": False}
    local_tz = datetime.now().astimezone().tzinfo
    current_date = datetime.now(local_tz)
    start_date = RIDES[ride_codename]["start_date"].astimezone(local_tz)
    end_date = RIDES[ride_codename]["end_date"].astimezone(local_tz)
    return {"is_current": start_date <= current_date <= end_date}
