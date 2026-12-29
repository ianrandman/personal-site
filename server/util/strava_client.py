from __future__ import annotations

import os
import time
from datetime import datetime, timedelta
from typing import Any
from urllib.parse import urlencode

import requests

from util.rides_config import RIDES
from util.store import DataStore, load_sensitive_info_file

STRAVA_API_BASE = "https://www.strava.com/api/v3"
STRAVA_TOKEN_URL = "https://www.strava.com/oauth/token"


def _get_strava_client_creds() -> tuple[str, str]:
    client_id = os.environ.get("STRAVA_CLIENT_ID")
    client_secret = os.environ.get("STRAVA_CLIENT_SECRET")
    if not client_id or not client_secret:
        info = load_sensitive_info_file()
        client_id = client_id or str(info.get("strava_client_id", ""))
        client_secret = client_secret or str(info.get("strava_client_secret", ""))
    if not client_id or not client_secret:
        raise RuntimeError("Missing Strava client credentials")
    return client_id, client_secret


def get_valid_access_token(store: DataStore) -> str:
    tokens = store.get_strava_tokens()
    expires_at = int(tokens.get("expires_at", 0))
    access_token = str(tokens.get("access_token", ""))
    refresh_token = str(tokens.get("refresh_token", ""))

    if access_token and time.time() < expires_at - 60:
        return access_token

    client_id, client_secret = _get_strava_client_creds()
    resp = requests.post(
        STRAVA_TOKEN_URL,
        data={
            "client_id": client_id,
            "client_secret": client_secret,
            "grant_type": "refresh_token",
            "refresh_token": refresh_token,
        },
        timeout=15,
    )
    resp.raise_for_status()
    payload = resp.json()
    new_access = payload["access_token"]
    new_refresh = payload["refresh_token"]
    new_expires = int(payload["expires_at"])
    store.save_strava_tokens(new_access, new_refresh, new_expires)
    return new_access


def _parse_start_date(iso_str: str) -> int:
    return int(datetime.fromisoformat(iso_str.replace("Z", "+00:00")).timestamp())


def _fetch_activity_media(access_token: str, activity_id: int) -> list[dict[str, Any]]:
    headers = {
        "accept": "application/json",
        "authorization": f"Bearer {access_token}",
    }
    small_resp = requests.get(
        f"{STRAVA_API_BASE}/activities/{activity_id}/photos",
        params={"photo_sources": True, "size": 100},
        headers=headers,
        timeout=15,
    )
    small_resp.raise_for_status()
    small_list = small_resp.json() or []

    media_by_id: dict[str, dict[str, Any]] = {}
    media_list: list[dict[str, Any]] = []
    for i, m in enumerate(small_list):
        uid = str(m["unique_id"])
        item = {
            "id": uid,
            "order_num": i,
            "activity_id": int(m["activity_id"]),
            "is_video": bool("video_url" in m and m.get("video_url")),
            "default_photo": bool(m.get("default_photo", False)),
            "video_url": m.get("video_url"),
            "small_image_url": m["urls"]["100"],
            "large_image_url": m["urls"]["100"],
            "location": str(m.get("location")),
        }
        media_by_id[uid] = item
        media_list.append(item)

    if media_list:
        large_resp = requests.get(
            f"{STRAVA_API_BASE}/activities/{activity_id}/photos",
            params={"photo_sources": True, "size": 10000},
            headers=headers,
            timeout=15,
        )
        large_resp.raise_for_status()
        for m in large_resp.json() or []:
            uid = str(m["unique_id"])
            if uid in media_by_id:
                media_by_id[uid]["large_image_url"] = m["urls"]["10000"]

    return media_list


def fetch_activity_record(
    access_token: str, activity_id: int, ride_codename: str
) -> dict[str, Any]:
    headers = {
        "accept": "application/json",
        "authorization": f"Bearer {access_token}",
    }
    resp = requests.get(
        f"{STRAVA_API_BASE}/activities/{int(activity_id)}",
        headers=headers,
        timeout=15,
    )
    resp.raise_for_status()
    a = resp.json()
    media = _fetch_activity_media(access_token, int(a["id"]))
    activity_map = a.get("map") or {}
    return {
        "id": int(a["id"]),
        "name": a["name"],
        "description": a.get("description") or "",
        "distance": float(a["distance"]),
        "total_elevation_gain": float(a["total_elevation_gain"]),
        "moving_time": str(timedelta(seconds=int(a["moving_time"]))),
        "elapsed_time": str(timedelta(seconds=int(a["elapsed_time"]))),
        "start_latlng": str(list(a.get("start_latlng") or [])),
        "end_latlng": str(list(a.get("end_latlng") or [])),
        "start_date": _parse_start_date(a["start_date"]),
        "polyline": activity_map.get("polyline") or "",
        "summary_polyline": activity_map.get("summary_polyline") or "",
        "ride_codename": ride_codename,
        "media": media,
    }


def fetch_new_strava_activities(store: DataStore, ride_codename: str) -> int:
    if ride_codename not in RIDES:
        raise ValueError(f"Unknown ride_codename: {ride_codename}")
    access_token = get_valid_access_token(store)
    ride_dates = RIDES[ride_codename]
    after_ts = int(ride_dates["start_date"].timestamp())
    before_ts = int((ride_dates["end_date"] + timedelta(days=1)).timestamp())

    headers = {
        "accept": "application/json",
        "authorization": f"Bearer {access_token}",
    }
    summaries: list[dict[str, Any]] = []
    page = 1
    while True:
        resp = requests.get(
            f"{STRAVA_API_BASE}/athlete/activities",
            params={
                "after": after_ts,
                "before": before_ts,
                "page": page,
                "per_page": 100,
            },
            headers=headers,
            timeout=15,
        )
        resp.raise_for_status()
        batch = resp.json() or []
        summaries.extend(batch)
        if len(batch) < 100:
            break
        page += 1

    existing_ids = {int(a["id"]) for a in store.get_activities(ride_codename)}
    added = 0
    for summary in summaries:
        aid = int(summary["id"])
        if aid in existing_ids:
            continue
        record = fetch_activity_record(access_token, aid, ride_codename)
        store.put_activity(record)
        added += 1
    return added


def normalize_activity_id(raw_id: str | int) -> int:
    s = str(raw_id).strip()
    if "blog" in s:
        s = s.rstrip("/").split("/")[-1]
    return int(s)


def update_strava_activity(store: DataStore, raw_activity_id: str | int) -> dict[str, Any]:
    activity_id = normalize_activity_id(raw_activity_id)
    existing = store.get_activity(activity_id)
    if existing is None:
        raise ValueError(f"Activity {activity_id} not found")
    ride_codename = existing["ride_codename"]
    access_token = get_valid_access_token(store)
    record = fetch_activity_record(access_token, activity_id, ride_codename)
    store.put_activity(record)
    return record


def get_authorization_url(
    redirect_uri: str = "http://localhost/exchange_token",
    scope: tuple[str, ...] = ("read_all", "profile:read_all", "activity:read_all"),
) -> str:
    """Build the one-time Strava OAuth authorization URL."""
    client_id, _ = _get_strava_client_creds()
    params = urlencode(
        {
            "client_id": client_id,
            "redirect_uri": redirect_uri,
            "response_type": "code",
            "scope": ",".join(scope),
        }
    )
    return f"https://www.strava.com/oauth/authorize?{params}"


def exchange_code_for_token(code: str) -> dict[str, Any]:
    """Exchange a one-time Strava OAuth authorization code for tokens."""
    client_id, client_secret = _get_strava_client_creds()
    resp = requests.post(
        STRAVA_TOKEN_URL,
        data={
            "client_id": client_id,
            "client_secret": client_secret,
            "code": code,
            "grant_type": "authorization_code",
        },
        timeout=15,
    )
    resp.raise_for_status()
    return resp.json()
