from __future__ import annotations

import hmac
import os
import time
import traceback
from datetime import datetime
from pathlib import Path
from typing import Any

from fastapi import FastAPI, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from github_dispatch import dispatch_workflow
from location_service import (
    normalize_google_share_url,
    refresh_location_using_inner,
    resolve_google_share_link_http,
    resolve_google_share_link_with_browser,
    update_location_from_response,
    update_location_zoleo,
)
from rides_config import RIDES
from store import DataStore, create_default_store, load_sensitive_info_file
from strava_client import (
    fetch_new_strava_activities,
    normalize_activity_id,
    update_strava_activity,
)

SERVER_DIR = Path(__file__).resolve().parent
STATIC_DIR = SERVER_DIR / "static"
REFRESH_COOLDOWN_SECONDS = 15.0
_last_location_refresh: dict[str, float] = {}


def is_running_in_lambda() -> bool:
    return bool(os.environ.get("AWS_LAMBDA_FUNCTION_NAME"))


def parse_bool(value: str | bool | None) -> bool:
    if isinstance(value, bool):
        return value
    if value is None:
        return False
    return value.strip().lower() in {"true", "1", "yes"}


def _get_admin_password() -> str:
    pw = os.environ.get("ADMIN_PASSWORD")
    if pw is not None and pw != "":
        return pw
    return str(load_sensitive_info_file().get("password", ""))


def create_app(store: DataStore | None = None) -> FastAPI:
    app = FastAPI(title="personal-site-backend")
    app.state.store = store if store is not None else create_default_store()

    # In Lambda, CORS is handled exclusively by the Lambda Function URL to prevent
    # duplicate Access-Control-Allow-Origin headers.
    if not is_running_in_lambda():
        app.add_middleware(
            CORSMiddleware,
            allow_origins=["*"],
            allow_headers=["Content-Type", "Authorization"],
            allow_methods=["GET", "PUT", "POST", "DELETE", "OPTIONS"],
        )
        if STATIC_DIR.exists():
            app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")

    @app.get("/health")
    def health() -> dict[str, str]:
        return {"status": "ok"}

    @app.get("/rides")
    def get_ride_status(ride_codename: str | None = Query(default=None)) -> dict[str, bool]:
        if not ride_codename or ride_codename not in RIDES:
            return {"is_current": False}
        local_tz = datetime.now().astimezone().tzinfo
        current_date = datetime.now(local_tz)
        start_date = RIDES[ride_codename]["start_date"].astimezone(local_tz)
        end_date = RIDES[ride_codename]["end_date"].astimezone(local_tz)
        return {"is_current": start_date <= current_date <= end_date}

    @app.get("/strava")
    def get_strava(
        ride_codename: str | None = Query(default=None),
        get_all: str | None = Query(default=None),
        get_polyline: str | None = Query(default=None),
        get_summary_polyline: str | None = Query(default=None),
        get_media: str | None = Query(default=None),
        id: str | None = Query(default=None),
    ) -> Any:
        active_store: DataStore = app.state.store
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

    @app.get("/location")
    def get_location(
        ride_codename: str | None = Query(default=None),
        do_refresh: str | None = Query(default=None),
    ) -> dict[str, Any] | None:
        if not ride_codename:
            return None
        active_store: DataStore = app.state.store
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

    @app.post("/admin")
    async def post_admin(request: Request) -> dict[str, Any]:
        active_store: DataStore = app.state.store
        content = await request.json()
        if not isinstance(content, dict):
            return {"success": False, "reason": "invalid json payload"}

        request_type = content.get("request_type")
        ride_codename = content.get("ride_codename")
        password = str(content.get("password") or "")
        google_location_share_link = content.get("google_location_share_link") or ""
        update_location_zoleo_msg = content.get("update_location_zoleo") or ""
        strava_activity_id = content.get("strava_activity_id") or ""

        expected_password = _get_admin_password()
        if not expected_password or not hmac.compare_digest(password, expected_password):
            return {"success": False, "reason": "wrong password"}

        try:
            if request_type == "update_google_location_share_link":
                if not ride_codename:
                    return {"success": False, "reason": "no ride codename supplied"}
                share_url = normalize_google_share_url(str(google_location_share_link))

                try:
                    inner_url, body = resolve_google_share_link_http(share_url)
                except Exception:
                    if is_running_in_lambda():
                        raise
                    inner_url, body = resolve_google_share_link_with_browser(share_url)

                active_store.upsert_location_url(ride_codename, share_url, inner_link=inner_url)
                update_location_from_response(active_store, body, share_url, str(ride_codename))
                return {"success": True}

            if request_type == "update_location_zoleo":
                target_ride = str(ride_codename) if ride_codename else "florida-to-alaska"
                update_location_zoleo(active_store, str(update_location_zoleo_msg), target_ride)
                return {"success": True}

            if request_type == "fetch_new_strava_activities":
                if not ride_codename:
                    return {"success": False, "reason": "no ride codename supplied"}
                added = fetch_new_strava_activities(active_store, str(ride_codename))
                result: dict[str, Any] = {"success": True, "added": added}
                if is_running_in_lambda() and added > 0:
                    ok, detail = dispatch_workflow("rebuild-sitemap.yml")
                    result["sitemap_rebuild_triggered"] = ok
                    if not ok:
                        result["sitemap_rebuild_detail"] = detail
                elif is_running_in_lambda():
                    result["sitemap_rebuild_triggered"] = False
                return result

            if request_type == "update_strava_activity":
                if not strava_activity_id:
                    return {"success": False, "reason": "no strava activity id supplied"}
                update_strava_activity(active_store, strava_activity_id)
                return {"success": True}

            if request_type == "delete_strava_activity":
                if not strava_activity_id:
                    return {"success": False, "reason": "no strava activity id supplied"}
                aid = normalize_activity_id(strava_activity_id)
                deleted = active_store.delete_activity(aid)
                if not deleted:
                    return {"success": False, "reason": f"activity {aid} not found"}
                result = {"success": True}
                if is_running_in_lambda():
                    ok, detail = dispatch_workflow("rebuild-sitemap.yml")
                    result["sitemap_rebuild_triggered"] = ok
                    if not ok:
                        result["sitemap_rebuild_detail"] = detail
                return result

            if request_type == "delete_recent_strava_activity":
                deleted_item = active_store.delete_recent_activity(
                    str(ride_codename) if ride_codename else None
                )
                if deleted_item is None:
                    return {"success": False, "reason": "no activity found to delete"}
                result = {"success": True, "deleted_id": deleted_item["id"]}
                if is_running_in_lambda():
                    ok, detail = dispatch_workflow("rebuild-sitemap.yml")
                    result["sitemap_rebuild_triggered"] = ok
                    if not ok:
                        result["sitemap_rebuild_detail"] = detail
                return result

            return {"success": False, "reason": f"unknown request_type: {request_type}"}
        except Exception as e:
            traceback.print_exc()
            return {"success": False, "reason": str(e)}

    return app


app = create_app()
