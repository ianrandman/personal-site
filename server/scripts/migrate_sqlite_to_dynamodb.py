from __future__ import annotations

import argparse
import sys
import time
from collections import Counter
from pathlib import Path

SERVER_DIR = Path(__file__).resolve().parent.parent
if str(SERVER_DIR) not in sys.path:
    sys.path.insert(0, str(SERVER_DIR))

import boto3  # type: ignore
from botocore.config import Config  # type: ignore
from botocore.exceptions import ClientError  # type: ignore
from util.store import DynamoStore, SqliteStore, _to_ddb, load_sensitive_info_file


def _put_with_retry(table, item: dict) -> None:
    ddb_item = _to_ddb(item)
    delay = 0.5
    for attempt in range(12):
        try:
            table.put_item(Item=ddb_item)
            return
        except ClientError as exc:
            code = exc.response.get("Error", {}).get("Code", "")
            if code in ("ProvisionedThroughputExceededException", "ThrottlingException"):
                time.sleep(delay)
                delay = min(delay * 1.5, 8.0)
                continue
            raise
    raise RuntimeError("Exceeded retries writing item to DynamoDB")


def migrate(table_name: str, region: str, profile: str | None) -> None:
    cfg = Config(retries={"max_attempts": 10, "mode": "adaptive"})
    session = boto3.Session(profile_name=profile, region_name=region) if profile else boto3.Session(region_name=region)
    ddb = session.resource("dynamodb", region_name=region, config=cfg)
    table = ddb.Table(table_name)

    sqlite_store = SqliteStore()
    activities = sqlite_store.get_activities(
        ride_codename=None,
        polyline=True,
        summary_polyline=True,
        media=True,
    )

    total_media = 0
    for idx, a in enumerate(activities, start=1):
        activity_id = int(a["id"])
        start_date = int(a["start_date"])
        ride_codename = a["ride_codename"]
        media_list = a.get("media") or []
        total_media += len(media_list)
        item = {
            "PK": f"RIDE#{ride_codename}",
            "SK": f"ACT#{start_date:010d}#{activity_id}",
            "GSI1PK": f"ACT#{activity_id}",
            "GSI1SK": "META",
            "entity_type": "ACTIVITY",
            "id": activity_id,
            "name": a["name"],
            "description": a.get("description"),
            "distance": float(a["distance"]),
            "total_elevation_gain": float(a["total_elevation_gain"]),
            "moving_time": str(a["moving_time"]),
            "elapsed_time": str(a["elapsed_time"]),
            "start_latlng": str(a["start_latlng"]),
            "end_latlng": str(a["end_latlng"]),
            "start_date": start_date,
            "ride_codename": ride_codename,
            "polyline": a.get("polyline", ""),
            "summary_polyline": a.get("summary_polyline", ""),
            "media": media_list,
        }
        _put_with_retry(table, item)
        if idx % 25 == 0:
            print(f"  migrated {idx}/{len(activities)} activities...")
        time.sleep(0.2)

    # Migrate locations & locationURL rows directly from SQLite
    import sqlite3

    conn = sqlite3.connect(str(sqlite_store.db_path))
    conn.row_factory = sqlite3.Row
    locations = [dict(r) for r in conn.execute("SELECT * FROM location").fetchall()]
    location_urls = [dict(r) for r in conn.execute('SELECT * FROM locationURL').fetchall()]
    conn.close()

    for loc in locations:
        item = {
            "PK": f"RIDE#{loc['ride_codename']}",
            "SK": "LOCATION",
            "entity_type": "LOCATION",
            "lat": float(loc["lat"]),
            "lon": float(loc["lon"]),
            "recorded_time": int(loc["recorded_time"]),
            "url": loc["url"],
            "is_google": bool(loc["is_google"]),
            "ride_codename": loc["ride_codename"],
        }
        _put_with_retry(table, item)

    for lu in location_urls:
        item = {
            "PK": f"RIDE#{lu['ride_codename']}",
            "SK": "LOCATION_URL",
            "entity_type": "LOCATION_URL",
            "google_location_share_link": lu["google_location_share_link"],
            "inner_google_location_share_link": lu.get("inner_google_location_share_link"),
            "ride_codename": lu["ride_codename"],
        }
        _put_with_retry(table, item)

    # Migrate Strava OAuth tokens (never log token values)
    info = load_sensitive_info_file()
    if info.get("strava_refresh_token"):
        token_item = {
            "PK": "CONFIG",
            "SK": "STRAVA_OAUTH",
            "entity_type": "STRAVA_OAUTH",
            "access_token": str(info.get("strava_access_token", "")),
            "refresh_token": str(info.get("strava_refresh_token", "")),
            "expires_at": int(info.get("strava_expires_at", 0)),
        }
        table.put_item(Item=_to_ddb(token_item))
        tokens_migrated = 1
    else:
        tokens_migrated = 0

    print(
        f"Uploaded: activities={len(activities)} (embedded_media={total_media}), "
        f"locations={len(locations)}, location_urls={len(location_urls)}, strava_oauth={tokens_migrated}"
    )

    # Verify via scan counting entity_type (small table ~162 items)
    counts: Counter[str] = Counter()
    scan_kwargs = {"ProjectionExpression": "entity_type"}
    while True:
        resp = table.scan(**scan_kwargs)
        for item in resp.get("Items", []):
            counts[item.get("entity_type", "UNKNOWN")] += 1
        last = resp.get("LastEvaluatedKey")
        if not last:
            break
        scan_kwargs["ExclusiveStartKey"] = last
    print("Verified DynamoDB counts:", dict(counts))


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--table", default="personal-site-data")
    parser.add_argument("--region", default="us-east-1")
    parser.add_argument("--profile", default=None)
    args = parser.parse_args()
    migrate(args.table, args.region, args.profile)


if __name__ == "__main__":
    main()
