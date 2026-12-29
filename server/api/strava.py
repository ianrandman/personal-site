from __future__ import annotations

import traceback
from typing import Any

from fastapi import APIRouter, Query, Request

from util.common import parse_bool
from util.store import DataStore

router = APIRouter()


@router.get("/strava")
def get_strava(
    request: Request,
    ride_codename: str | None = Query(default=None),
    get_all: str | None = Query(default=None),
    get_polyline: str | None = Query(default=None),
    get_summary_polyline: str | None = Query(default=None),
    get_media: str | None = Query(default=None),
    id: str | None = Query(default=None),
) -> Any:
    active_store: DataStore = request.app.state.store
    want_all = parse_bool(get_all)
    want_polyline = parse_bool(get_polyline)
    want_summary = parse_bool(get_summary_polyline)
    want_media = parse_bool(get_media)

    try:
        if want_all:
            return active_store.get_activities(
                ride_codename,
                polyline=want_polyline,
                summary_polyline=want_summary,
                media=want_media,
            )
        if id is not None:
            return active_store.get_activity(
                int(id),
                polyline=want_polyline,
                summary_polyline=want_summary,
                media=want_media,
            )
        return None
    except Exception:
        traceback.print_exc()
        return [] if id is None else None
