from __future__ import annotations

import time
import traceback
from typing import Any

from fastapi import APIRouter, Query, Request

from util.common import parse_bool
from util.location_service import refresh_location_using_inner
from util.store import DataStore

REFRESH_COOLDOWN_SECONDS = 15.0
_last_location_refresh: dict[str, float] = {}

router = APIRouter()


@router.get("/location")
def get_location(
    request: Request,
    ride_codename: str | None = Query(default=None),
    do_refresh: str | None = Query(default=None),
) -> dict[str, Any] | None:
    if not ride_codename:
        return None
    active_store: DataStore = request.app.state.store
    should_refresh = parse_bool(do_refresh)

    try:
        if should_refresh:
            now = time.monotonic()
            last = _last_location_refresh.get(ride_codename, 0.0)
            if now - last >= REFRESH_COOLDOWN_SECONDS:
                _last_location_refresh[ride_codename] = now
                try:
                    refresh_location_using_inner(active_store, ride_codename)
                except Exception:
                    traceback.print_exc()
        return active_store.get_location(ride_codename)
    except Exception:
        traceback.print_exc()
        return None
