from __future__ import annotations

import traceback
from typing import Any

from fastapi import APIRouter, Query, Request, Response

from util.common import parse_bool
from util.store import DataStore

router = APIRouter()


@router.get("/strava")
def get_strava(
    request: Request,
    response: Response,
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
            result = active_store.get_activities(
                ride_codename,
                polyline=want_polyline,
                summary_polyline=want_summary,
                media=want_media,
            )
            if result:
                response.headers["Cache-Control"] = (
                    "public, max-age=300, s-maxage=86400, stale-while-revalidate=60"
                )
            else:
                response.headers["Cache-Control"] = "no-store"
            return result
        if id is not None:
            result = active_store.get_activity(
                int(id),
                polyline=want_polyline,
                summary_polyline=want_summary,
                media=want_media,
            )
            if result is not None:
                response.headers["Cache-Control"] = (
                    "public, max-age=300, s-maxage=86400, stale-while-revalidate=60"
                )
            else:
                response.headers["Cache-Control"] = "no-store"
            return result
        response.headers["Cache-Control"] = "no-store"
        return None
    except Exception:
        traceback.print_exc()
        response.headers["Cache-Control"] = "no-store"
        return [] if id is None else None
