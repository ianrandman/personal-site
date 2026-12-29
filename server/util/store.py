from __future__ import annotations

import os
import re
import sqlite3
import time
from decimal import Decimal
from pathlib import Path
from typing import Any, Protocol

from util.rides_config import RIDES

SERVER_DIR = Path(__file__).resolve().parent.parent
DEFAULT_DB_PATH = SERVER_DIR / "database.db"
SENSITIVE_INFO_PATH = SERVER_DIR / "sensitive_info.yml"


def load_sensitive_info_file(path: Path = SENSITIVE_INFO_PATH) -> dict[str, Any]:
    """Read key: value pairs from sensitive_info.yml (uses PyYAML if available)."""
    if not path.exists():
        return {}
    text = path.read_text(encoding="utf-8")
    try:
        import yaml  # type: ignore

        data = yaml.safe_load(text)
        return data if isinstance(data, dict) else {}
    except ImportError:
        result: dict[str, Any] = {}
        for raw_line in text.splitlines():
            line = raw_line.strip()
            if not line or line.startswith("#"):
                continue
            m = re.match(r"^([A-Za-z0-9_]+)\s*:\s*(.*)$", line)
            if not m:
                continue
            key, val = m.group(1), m.group(2).strip()
            if (val.startswith("'") and val.endswith("'")) or (
                val.startswith('"') and val.endswith('"')
            ):
                val = val[1:-1]
            elif re.fullmatch(r"-?\d+", val):
                result[key] = int(val)
                continue
            elif re.fullmatch(r"-?\d+\.\d+", val):
                result[key] = float(val)
                continue
            result[key] = val
        return result


def save_sensitive_info_tokens(
    access_token: str,
    refresh_token: str,
    expires_at: int,
    path: Path = SENSITIVE_INFO_PATH,
) -> None:
    """Update only Strava OAuth token keys in sensitive_info.yml while preserving others."""
    data = load_sensitive_info_file(path)
    data["strava_access_token"] = access_token
    data["strava_refresh_token"] = refresh_token
    data["strava_expires_at"] = int(expires_at)
    try:
        import yaml  # type: ignore

        path.write_text(yaml.safe_dump(data, sort_keys=False), encoding="utf-8")
    except ImportError:
        lines = [f"{k}: {repr(v) if isinstance(v, str) else v}" for k, v in data.items()]
        path.write_text("\n".join(lines) + "\n", encoding="utf-8")


def _format_activity(
    row: dict[str, Any],
    *,
    polyline: bool = False,
    summary_polyline: bool = False,
    media: bool = False,
) -> dict[str, Any]:
    out: dict[str, Any] = {
        "id": int(row["id"]),
        "name": row["name"],
        "description": row.get("description"),
        "distance": float(row["distance"]),
        "total_elevation_gain": float(row["total_elevation_gain"]),
        "moving_time": row["moving_time"],
        "elapsed_time": row["elapsed_time"],
        "start_latlng": row["start_latlng"],
        "end_latlng": row["end_latlng"],
        "start_date": int(row["start_date"]),
        "ride_codename": row["ride_codename"],
    }
    if polyline:
        out["polyline"] = row.get("polyline", "")
    if summary_polyline:
        out["summary_polyline"] = row.get("summary_polyline", "")
    if media:
        raw_media = row.get("media") or []
        sorted_media = sorted(raw_media, key=lambda m: int(m["order_num"]))
        out["media"] = [
            {
                "id": str(m["id"]),
                "order_num": int(m["order_num"]),
                "activity_id": int(m["activity_id"]),
                "is_video": bool(m["is_video"]),
                "default_photo": bool(m["default_photo"]),
                "video_url": m.get("video_url"),
                "small_image_url": m["small_image_url"],
                "large_image_url": m["large_image_url"],
                "location": m.get("location"),
            }
            for m in sorted_media
        ]
    return out


def _to_ddb(value: Any) -> Any:
    if isinstance(value, bool):
        return value
    if isinstance(value, float):
        return Decimal(str(value))
    if isinstance(value, dict):
        return {k: _to_ddb(v) for k, v in value.items()}
    if isinstance(value, list):
        return [_to_ddb(v) for v in value]
    return value


def _from_ddb(value: Any) -> Any:
    if isinstance(value, Decimal):
        if value % 1 == 0:
            return int(value)
        return float(value)
    if isinstance(value, dict):
        return {k: _from_ddb(v) for k, v in value.items()}
    if isinstance(value, list):
        return [_from_ddb(v) for v in value]
    return value


class DataStore(Protocol):
    def get_activities(
        self,
        ride_codename: str | None,
        polyline: bool = False,
        summary_polyline: bool = False,
        media: bool = False,
    ) -> list[dict[str, Any]]: ...

    def get_activity(
        self,
        activity_id: int,
        polyline: bool = False,
        summary_polyline: bool = False,
        media: bool = False,
    ) -> dict[str, Any] | None: ...

    def put_activity(self, activity: dict[str, Any]) -> None: ...

    def delete_activity(self, activity_id: int) -> bool: ...

    def delete_recent_activity(
        self, ride_codename: str | None = None
    ) -> dict[str, Any] | None: ...

    def get_location(self, ride_codename: str) -> dict[str, Any] | None: ...

    def upsert_location(
        self,
        ride_codename: str,
        lat: float,
        lon: float,
        recorded_time: int,
        url: str,
        is_google: bool,
    ) -> None: ...

    def get_location_url(self, ride_codename: str) -> dict[str, Any] | None: ...

    def upsert_location_url(
        self,
        ride_codename: str,
        google_share_link: str,
        inner_link: str | None = None,
    ) -> None: ...

    def get_strava_tokens(self) -> dict[str, Any]: ...

    def save_strava_tokens(
        self, access_token: str, refresh_token: str, expires_at: int
    ) -> None: ...


class SqliteStore:
    def __init__(self, db_path: str | Path | None = None) -> None:
        self.db_path = Path(db_path or os.environ.get("SQLITE_DB_PATH") or DEFAULT_DB_PATH)

    def _connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(str(self.db_path))
        conn.row_factory = sqlite3.Row
        return conn

    def _load_media(self, conn: sqlite3.Connection, activity_ids: list[int]) -> dict[int, list[dict[str, Any]]]:
        if not activity_ids:
            return {}
        placeholders = ",".join("?" for _ in activity_ids)
        rows = conn.execute(
            f'SELECT * FROM media WHERE activity_id IN ({placeholders}) ORDER BY order_num ASC',
            activity_ids,
        ).fetchall()
        grouped: dict[int, list[dict[str, Any]]] = {}
        for r in rows:
            d = dict(r)
            grouped.setdefault(int(d["activity_id"]), []).append(d)
        return grouped

    def get_activities(
        self,
        ride_codename: str | None,
        polyline: bool = False,
        summary_polyline: bool = False,
        media: bool = False,
    ) -> list[dict[str, Any]]:
        with self._connect() as conn:
            if ride_codename is None:
                rows = conn.execute(
                    "SELECT * FROM activity ORDER BY start_date ASC"
                ).fetchall()
            else:
                rows = conn.execute(
                    "SELECT * FROM activity WHERE ride_codename = ? ORDER BY start_date ASC",
                    (ride_codename,),
                ).fetchall()
            dicts = [dict(r) for r in rows]
            if media and dicts:
                media_map = self._load_media(conn, [int(d["id"]) for d in dicts])
                for d in dicts:
                    d["media"] = media_map.get(int(d["id"]), [])
            return [
                _format_activity(
                    d,
                    polyline=polyline,
                    summary_polyline=summary_polyline,
                    media=media,
                )
                for d in dicts
            ]

    def get_activity(
        self,
        activity_id: int,
        polyline: bool = False,
        summary_polyline: bool = False,
        media: bool = False,
    ) -> dict[str, Any] | None:
        with self._connect() as conn:
            row = conn.execute(
                "SELECT * FROM activity WHERE id = ?",
                (int(activity_id),),
            ).fetchone()
            if row is None:
                return None
            d = dict(row)
            if media:
                media_map = self._load_media(conn, [int(d["id"])])
                d["media"] = media_map.get(int(d["id"]), [])
            return _format_activity(
                d,
                polyline=polyline,
                summary_polyline=summary_polyline,
                media=media,
            )

    def put_activity(self, activity: dict[str, Any]) -> None:
        with self._connect() as conn:
            conn.execute(
                """
                INSERT OR REPLACE INTO activity (
                    id, name, description, distance, total_elevation_gain,
                    moving_time, elapsed_time, start_latlng, end_latlng,
                    start_date, polyline, summary_polyline, ride_codename
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    int(activity["id"]),
                    activity["name"],
                    activity.get("description"),
                    float(activity["distance"]),
                    float(activity["total_elevation_gain"]),
                    str(activity["moving_time"]),
                    str(activity["elapsed_time"]),
                    str(activity["start_latlng"]),
                    str(activity["end_latlng"]),
                    int(activity["start_date"]),
                    activity.get("polyline", ""),
                    activity.get("summary_polyline", ""),
                    activity["ride_codename"],
                ),
            )
            conn.execute("DELETE FROM media WHERE activity_id = ?", (int(activity["id"]),))
            for m in activity.get("media") or []:
                conn.execute(
                    """
                    INSERT OR REPLACE INTO media (
                        id, order_num, activity_id, is_video, default_photo,
                        video_url, small_image_url, large_image_url, location
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        str(m["id"]),
                        int(m["order_num"]),
                        int(activity["id"]),
                        int(bool(m["is_video"])),
                        int(bool(m["default_photo"])),
                        m.get("video_url"),
                        m["small_image_url"],
                        m["large_image_url"],
                        m.get("location"),
                    ),
                )
            conn.commit()

    def delete_activity(self, activity_id: int) -> bool:
        with self._connect() as conn:
            existing = conn.execute(
                "SELECT id FROM activity WHERE id = ?", (int(activity_id),)
            ).fetchone()
            if existing is None:
                return False
            conn.execute("DELETE FROM media WHERE activity_id = ?", (int(activity_id),))
            conn.execute("DELETE FROM activity WHERE id = ?", (int(activity_id),))
            conn.commit()
            return True

    def delete_recent_activity(
        self, ride_codename: str | None = None
    ) -> dict[str, Any] | None:
        with self._connect() as conn:
            if ride_codename is None:
                row = conn.execute(
                    "SELECT * FROM activity ORDER BY start_date DESC LIMIT 1"
                ).fetchone()
            else:
                row = conn.execute(
                    "SELECT * FROM activity WHERE ride_codename = ? ORDER BY start_date DESC LIMIT 1",
                    (ride_codename,),
                ).fetchone()
            if row is None:
                return None
            d = dict(row)
            conn.execute("DELETE FROM media WHERE activity_id = ?", (int(d["id"]),))
            conn.execute("DELETE FROM activity WHERE id = ?", (int(d["id"]),))
            conn.commit()
            return _format_activity(d)

    def get_location(self, ride_codename: str) -> dict[str, Any] | None:
        with self._connect() as conn:
            row = conn.execute(
                "SELECT * FROM location WHERE ride_codename = ? LIMIT 1",
                (ride_codename,),
            ).fetchone()
            if row is None:
                return None
            return {
                "lat": float(row["lat"]),
                "lon": float(row["lon"]),
                "recorded_time": int(row["recorded_time"]),
                "url": row["url"],
                "is_google": bool(row["is_google"]),
                "ride_codename": row["ride_codename"],
            }

    def upsert_location(
        self,
        ride_codename: str,
        lat: float,
        lon: float,
        recorded_time: int,
        url: str,
        is_google: bool,
    ) -> None:
        with self._connect() as conn:
            existing = conn.execute(
                "SELECT id FROM location WHERE ride_codename = ? LIMIT 1",
                (ride_codename,),
            ).fetchone()
            if existing is None:
                conn.execute(
                    """
                    INSERT INTO location (lat, lon, recorded_time, url, is_google, ride_codename)
                    VALUES (?, ?, ?, ?, ?, ?)
                    """,
                    (float(lat), float(lon), int(recorded_time), url, int(bool(is_google)), ride_codename),
                )
            else:
                conn.execute(
                    """
                    UPDATE location
                    SET lat = ?, lon = ?, recorded_time = ?, url = ?, is_google = ?
                    WHERE id = ?
                    """,
                    (float(lat), float(lon), int(recorded_time), url, int(bool(is_google)), existing["id"]),
                )
            conn.commit()

    def get_location_url(self, ride_codename: str) -> dict[str, Any] | None:
        with self._connect() as conn:
            row = conn.execute(
                'SELECT * FROM locationURL WHERE ride_codename = ? LIMIT 1',
                (ride_codename,),
            ).fetchone()
            if row is None:
                return None
            return {
                "google_location_share_link": row["google_location_share_link"],
                "inner_google_location_share_link": row["inner_google_location_share_link"],
                "ride_codename": row["ride_codename"],
            }

    def upsert_location_url(
        self,
        ride_codename: str,
        google_share_link: str,
        inner_link: str | None = None,
    ) -> None:
        with self._connect() as conn:
            existing = conn.execute(
                'SELECT id, inner_google_location_share_link FROM locationURL WHERE ride_codename = ? LIMIT 1',
                (ride_codename,),
            ).fetchone()
            if existing is None:
                conn.execute(
                    """
                    INSERT INTO locationURL (
                        google_location_share_link, inner_google_location_share_link, ride_codename
                    ) VALUES (?, ?, ?)
                    """,
                    (google_share_link, inner_link, ride_codename),
                )
            else:
                new_inner = (
                    inner_link if inner_link is not None else existing["inner_google_location_share_link"]
                )
                conn.execute(
                    """
                    UPDATE locationURL
                    SET google_location_share_link = ?, inner_google_location_share_link = ?
                    WHERE id = ?
                    """,
                    (google_share_link, new_inner, existing["id"]),
                )
            conn.commit()

    def get_strava_tokens(self) -> dict[str, Any]:
        info = load_sensitive_info_file()
        return {
            "access_token": info.get("strava_access_token", ""),
            "refresh_token": info.get("strava_refresh_token", ""),
            "expires_at": int(info.get("strava_expires_at", 0)),
        }

    def save_strava_tokens(
        self, access_token: str, refresh_token: str, expires_at: int
    ) -> None:
        save_sensitive_info_tokens(access_token, refresh_token, int(expires_at))


class DynamoStore:
    def __init__(
        self,
        table_name: str | None = None,
        region_name: str | None = None,
        cache_ttl_seconds: float | None = None,
    ) -> None:
        import boto3  # type: ignore
        from botocore.config import Config  # type: ignore

        self.table_name = table_name or os.environ["DYNAMODB_TABLE_NAME"]
        cfg = Config(retries={"max_attempts": 10, "mode": "adaptive"})
        self._ddb = boto3.resource("dynamodb", region_name=region_name, config=cfg)
        self._table = self._ddb.Table(self.table_name)
        env_ttl = os.environ.get("DDB_CACHE_TTL_SECONDS")
        self._cache_ttl = (
            float(cache_ttl_seconds)
            if cache_ttl_seconds is not None
            else (float(env_ttl) if env_ttl is not None else 300.0)
        )
        self._cache: dict[tuple[Any, ...], tuple[float, Any]] = {}

    def _cache_get(self, key: tuple[Any, ...]) -> tuple[bool, Any]:
        if self._cache_ttl <= 0:
            return False, None
        entry = self._cache.get(key)
        if entry is None:
            return False, None
        ts, value = entry
        if time.monotonic() - ts > self._cache_ttl:
            self._cache.pop(key, None)
            return False, None
        return True, value

    def _cache_set(self, key: tuple[Any, ...], value: Any) -> None:
        if self._cache_ttl > 0:
            self._cache[key] = (time.monotonic(), value)

    def _invalidate_activity_cache(self) -> None:
        self._cache.clear()

    def _retry_ddb(self, fn: Any, *args: Any, **kwargs: Any) -> Any:
        from botocore.exceptions import ClientError  # type: ignore

        delay = 0.4
        for _ in range(10):
            try:
                return fn(*args, **kwargs)
            except ClientError as exc:
                code = exc.response.get("Error", {}).get("Code", "")
                if code in ("ProvisionedThroughputExceededException", "ThrottlingException"):
                    time.sleep(delay)
                    delay = min(delay * 1.5, 6.0)
                    continue
                raise
        raise RuntimeError("Exceeded DynamoDB retries")

    def _put_item_with_retry(self, item: dict[str, Any]) -> None:
        self._retry_ddb(self._table.put_item, Item=_to_ddb(item))

    def _query_with_retry(self, **kwargs: Any) -> dict[str, Any]:
        return self._retry_ddb(self._table.query, **kwargs)

    def _get_item_with_retry(self, **kwargs: Any) -> dict[str, Any]:
        return self._retry_ddb(self._table.get_item, **kwargs)

    def _query_ride_activities(
        self,
        ride_codename: str,
        *,
        polyline: bool = False,
        summary_polyline: bool = False,
        media: bool = False,
    ) -> list[dict[str, Any]]:
        from boto3.dynamodb.conditions import Key  # type: ignore

        base_fields = [
            "id",
            "#nm",
            "description",
            "distance",
            "total_elevation_gain",
            "moving_time",
            "elapsed_time",
            "start_latlng",
            "end_latlng",
            "start_date",
            "ride_codename",
        ]
        if polyline:
            base_fields.append("polyline")
        if summary_polyline:
            base_fields.append("summary_polyline")
        if media:
            base_fields.append("media")

        kwargs: dict[str, Any] = {
            "KeyConditionExpression": Key("PK").eq(f"RIDE#{ride_codename}")
            & Key("SK").begins_with("ACT#"),
            "ProjectionExpression": ", ".join(base_fields),
            "ExpressionAttributeNames": {"#nm": "name"},
            "ScanIndexForward": True,
        }
        items: list[dict[str, Any]] = []
        while True:
            resp = self._query_with_retry(**kwargs)
            items.extend(_from_ddb(resp.get("Items", [])))
            last_key = resp.get("LastEvaluatedKey")
            if not last_key:
                break
            kwargs["ExclusiveStartKey"] = last_key
        return [
            _format_activity(
                item,
                polyline=polyline,
                summary_polyline=summary_polyline,
                media=media,
            )
            for item in items
        ]

    def get_activities(
        self,
        ride_codename: str | None,
        polyline: bool = False,
        summary_polyline: bool = False,
        media: bool = False,
    ) -> list[dict[str, Any]]:
        cache_key = ("activities", ride_codename, bool(polyline), bool(summary_polyline), bool(media))
        hit, cached = self._cache_get(cache_key)
        if hit:
            return cached

        if ride_codename is not None:
            result = self._query_ride_activities(
                ride_codename,
                polyline=polyline,
                summary_polyline=summary_polyline,
                media=media,
            )
            self._cache_set(cache_key, result)
            return result
        all_items: list[dict[str, Any]] = []
        for slug in RIDES:
            all_items.extend(
                self._query_ride_activities(
                    slug,
                    polyline=polyline,
                    summary_polyline=summary_polyline,
                    media=media,
                )
            )
        all_items.sort(key=lambda a: int(a["start_date"]))
        self._cache_set(cache_key, all_items)
        return all_items

    def _find_activity_item_by_id(self, activity_id: int) -> dict[str, Any] | None:
        from boto3.dynamodb.conditions import Key  # type: ignore

        resp = self._query_with_retry(
            IndexName="GSI1",
            KeyConditionExpression=Key("GSI1PK").eq(f"ACT#{int(activity_id)}")
            & Key("GSI1SK").eq("META"),
            Limit=1,
        )
        items = resp.get("Items", [])
        if not items:
            return None
        return _from_ddb(items[0])

    def get_activity(
        self,
        activity_id: int,
        polyline: bool = False,
        summary_polyline: bool = False,
        media: bool = False,
    ) -> dict[str, Any] | None:
        cache_key = ("activity", int(activity_id), bool(polyline), bool(summary_polyline), bool(media))
        hit, cached = self._cache_get(cache_key)
        if hit:
            return cached

        item = self._find_activity_item_by_id(activity_id)
        if item is None:
            return None
        result = _format_activity(
            item,
            polyline=polyline,
            summary_polyline=summary_polyline,
            media=media,
        )
        self._cache_set(cache_key, result)
        return result

    def put_activity(self, activity: dict[str, Any]) -> None:
        ride_codename = activity["ride_codename"]
        activity_id = int(activity["id"])
        start_date = int(activity["start_date"])
        sorted_media = sorted(activity.get("media") or [], key=lambda m: int(m["order_num"]))
        item = {
            "PK": f"RIDE#{ride_codename}",
            "SK": f"ACT#{start_date:010d}#{activity_id}",
            "GSI1PK": f"ACT#{activity_id}",
            "GSI1SK": "META",
            "entity_type": "ACTIVITY",
            "id": activity_id,
            "name": activity["name"],
            "description": activity.get("description"),
            "distance": float(activity["distance"]),
            "total_elevation_gain": float(activity["total_elevation_gain"]),
            "moving_time": str(activity["moving_time"]),
            "elapsed_time": str(activity["elapsed_time"]),
            "start_latlng": str(activity["start_latlng"]),
            "end_latlng": str(activity["end_latlng"]),
            "start_date": start_date,
            "ride_codename": ride_codename,
            "polyline": activity.get("polyline", ""),
            "summary_polyline": activity.get("summary_polyline", ""),
            "media": [
                {
                    "id": str(m["id"]),
                    "order_num": int(m["order_num"]),
                    "activity_id": activity_id,
                    "is_video": bool(m["is_video"]),
                    "default_photo": bool(m["default_photo"]),
                    "video_url": m.get("video_url"),
                    "small_image_url": m["small_image_url"],
                    "large_image_url": m["large_image_url"],
                    "location": m.get("location"),
                }
                for m in sorted_media
            ],
        }
        # Remove old key if start_date changed for an existing activity
        existing = self._find_activity_item_by_id(activity_id)
        if existing and (existing["PK"] != item["PK"] or existing["SK"] != item["SK"]):
            self._table.delete_item(Key={"PK": existing["PK"], "SK": existing["SK"]})
        self._put_item_with_retry(item)
        self._invalidate_activity_cache()

    def delete_activity(self, activity_id: int) -> bool:
        existing = self._find_activity_item_by_id(activity_id)
        if existing is None:
            return False
        self._table.delete_item(Key={"PK": existing["PK"], "SK": existing["SK"]})
        self._invalidate_activity_cache()
        return True

    def delete_recent_activity(
        self, ride_codename: str | None = None
    ) -> dict[str, Any] | None:
        from boto3.dynamodb.conditions import Key  # type: ignore

        candidates: list[dict[str, Any]] = []
        slugs = [ride_codename] if ride_codename is not None else list(RIDES.keys())
        for slug in slugs:
            resp = self._query_with_retry(
                KeyConditionExpression=Key("PK").eq(f"RIDE#{slug}")
                & Key("SK").begins_with("ACT#"),
                ScanIndexForward=False,
                Limit=1,
            )
            items = resp.get("Items", [])
            if items:
                candidates.append(_from_ddb(items[0]))
        if not candidates:
            return None
        latest = max(candidates, key=lambda item: int(item["start_date"]))
        self._table.delete_item(Key={"PK": latest["PK"], "SK": latest["SK"]})
        self._invalidate_activity_cache()
        return _format_activity(latest)

    def get_location(self, ride_codename: str) -> dict[str, Any] | None:
        resp = self._get_item_with_retry(
            Key={"PK": f"RIDE#{ride_codename}", "SK": "LOCATION"}
        )
        item = resp.get("Item")
        if not item:
            return None
        d = _from_ddb(item)
        return {
            "lat": float(d["lat"]),
            "lon": float(d["lon"]),
            "recorded_time": int(d["recorded_time"]),
            "url": d["url"],
            "is_google": bool(d["is_google"]),
            "ride_codename": d["ride_codename"],
        }

    def upsert_location(
        self,
        ride_codename: str,
        lat: float,
        lon: float,
        recorded_time: int,
        url: str,
        is_google: bool,
    ) -> None:
        item = {
            "PK": f"RIDE#{ride_codename}",
            "SK": "LOCATION",
            "entity_type": "LOCATION",
            "lat": float(lat),
            "lon": float(lon),
            "recorded_time": int(recorded_time),
            "url": url,
            "is_google": bool(is_google),
            "ride_codename": ride_codename,
        }
        self._table.put_item(Item=_to_ddb(item))

    def get_location_url(self, ride_codename: str) -> dict[str, Any] | None:
        resp = self._table.get_item(
            Key={"PK": f"RIDE#{ride_codename}", "SK": "LOCATION_URL"}
        )
        item = resp.get("Item")
        if not item:
            return None
        d = _from_ddb(item)
        return {
            "google_location_share_link": d["google_location_share_link"],
            "inner_google_location_share_link": d.get("inner_google_location_share_link"),
            "ride_codename": d["ride_codename"],
        }

    def upsert_location_url(
        self,
        ride_codename: str,
        google_share_link: str,
        inner_link: str | None = None,
    ) -> None:
        existing = self.get_location_url(ride_codename)
        new_inner = (
            inner_link
            if inner_link is not None
            else (existing.get("inner_google_location_share_link") if existing else None)
        )
        item = {
            "PK": f"RIDE#{ride_codename}",
            "SK": "LOCATION_URL",
            "entity_type": "LOCATION_URL",
            "google_location_share_link": google_share_link,
            "inner_google_location_share_link": new_inner,
            "ride_codename": ride_codename,
        }
        self._table.put_item(Item=_to_ddb(item))

    def get_strava_tokens(self) -> dict[str, Any]:
        resp = self._table.get_item(Key={"PK": "CONFIG", "SK": "STRAVA_OAUTH"})
        item = resp.get("Item")
        if not item:
            return {"access_token": "", "refresh_token": "", "expires_at": 0}
        d = _from_ddb(item)
        return {
            "access_token": str(d.get("access_token", "")),
            "refresh_token": str(d.get("refresh_token", "")),
            "expires_at": int(d.get("expires_at", 0)),
        }

    def save_strava_tokens(
        self, access_token: str, refresh_token: str, expires_at: int
    ) -> None:
        item = {
            "PK": "CONFIG",
            "SK": "STRAVA_OAUTH",
            "entity_type": "STRAVA_OAUTH",
            "access_token": access_token,
            "refresh_token": refresh_token,
            "expires_at": int(expires_at),
        }
        self._table.put_item(Item=_to_ddb(item))


def create_default_store() -> DataStore:
    backend = os.environ.get("STORAGE_BACKEND", "").lower()
    table_name = os.environ.get("DYNAMODB_TABLE_NAME")
    if backend == "dynamodb" or (backend != "sqlite" and table_name):
        return DynamoStore(table_name=table_name)
    return SqliteStore()
