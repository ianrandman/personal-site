from __future__ import annotations

import hmac
import os
import traceback
from typing import Any

from fastapi import APIRouter, Request, Response

from util.cloudfront_invalidator import invalidate_api_cache
from util.common import is_running_in_lambda
from util.github_dispatch import dispatch_workflow
from util.location_service import (
    normalize_google_share_url,
    resolve_google_share_link_http,
    resolve_google_share_link_with_browser,
    update_location_from_response,
    update_location_zoleo,
)
from util.store import DataStore, load_sensitive_info_file
from util.strava_client import (
    fetch_new_strava_activities,
    normalize_activity_id,
    update_strava_activity,
)

router = APIRouter()


def _get_admin_password() -> str:
    pw = os.environ.get("ADMIN_PASSWORD")
    if pw is not None and pw != "":
        return pw
    return str(load_sensitive_info_file().get("password", ""))


@router.post("/admin")
async def post_admin(request: Request, response: Response) -> dict[str, Any]:
    response.headers["Cache-Control"] = "no-store"
    active_store: DataStore = request.app.state.store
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
            result: dict[str, Any] = {"success": True}
            if is_running_in_lambda():
                inv_ok, _ = invalidate_api_cache(["/*"])
                result["cache_invalidated"] = inv_ok
            return result

        if request_type == "update_location_zoleo":
            target_ride = str(ride_codename) if ride_codename else "florida-to-alaska"
            update_location_zoleo(active_store, str(update_location_zoleo_msg), target_ride)
            result = {"success": True}
            if is_running_in_lambda():
                inv_ok, _ = invalidate_api_cache(["/*"])
                result["cache_invalidated"] = inv_ok
            return result

        if request_type == "fetch_new_strava_activities":
            if not ride_codename:
                return {"success": False, "reason": "no ride codename supplied"}
            added = fetch_new_strava_activities(active_store, str(ride_codename))
            result = {"success": True, "added": added}
            if is_running_in_lambda() and added > 0:
                inv_ok, _ = invalidate_api_cache(["/*"])
                result["cache_invalidated"] = inv_ok
                ok, detail = dispatch_workflow("rebuild-sitemap.yml")
                result["sitemap_rebuild_triggered"] = ok
                if not ok:
                    result["sitemap_rebuild_detail"] = detail
            elif is_running_in_lambda():
                result["cache_invalidated"] = False
                result["sitemap_rebuild_triggered"] = False
            return result

        if request_type == "update_strava_activity":
            if not strava_activity_id:
                return {"success": False, "reason": "no strava activity id supplied"}
            update_strava_activity(active_store, strava_activity_id)
            result = {"success": True}
            if is_running_in_lambda():
                inv_ok, _ = invalidate_api_cache(["/*"])
                result["cache_invalidated"] = inv_ok
            return result

        if request_type == "delete_strava_activity":
            if not strava_activity_id:
                return {"success": False, "reason": "no strava activity id supplied"}
            aid = normalize_activity_id(strava_activity_id)
            deleted = active_store.delete_activity(aid)
            if not deleted:
                return {"success": False, "reason": f"activity {aid} not found"}
            result = {"success": True}
            if is_running_in_lambda():
                inv_ok, _ = invalidate_api_cache(["/*"])
                result["cache_invalidated"] = inv_ok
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
                inv_ok, _ = invalidate_api_cache(["/*"])
                result["cache_invalidated"] = inv_ok
                ok, detail = dispatch_workflow("rebuild-sitemap.yml")
                result["sitemap_rebuild_triggered"] = ok
                if not ok:
                    result["sitemap_rebuild_detail"] = detail
            return result

        return {"success": False, "reason": f"unknown request_type: {request_type}"}
    except Exception as e:
        traceback.print_exc()
        return {"success": False, "reason": str(e)}
