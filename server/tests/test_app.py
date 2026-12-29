from __future__ import annotations

import json
import shutil
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

SERVER_DIR = Path(__file__).resolve().parent.parent
if str(SERVER_DIR) not in sys.path:
    sys.path.insert(0, str(SERVER_DIR))

import app as app_module
import lambda_handler
from util.location_service import parse_google_location_response, parse_zoleo_message
from util.store import SqliteStore


def _make_function_url_event(method: str, path: str, query_string: str = "", headers: dict | None = None):
    return {
        "version": "2.0",
        "routeKey": "$default",
        "rawPath": path,
        "rawQueryString": query_string,
        "headers": headers or {"host": "example.lambda-url.us-east-1.on.aws"},
        "requestContext": {
            "accountId": "473974918485",
            "apiId": "test",
            "domainName": "example.lambda-url.us-east-1.on.aws",
            "domainPrefix": "example",
            "http": {
                "method": method,
                "path": path,
                "protocol": "HTTP/1.1",
                "sourceIp": "127.0.0.1",
                "userAgent": "pytest",
            },
            "requestId": "req-1",
            "routeKey": "$default",
            "stage": "$default",
            "time": "28/Dec/2026:00:00:00 +0000",
            "timeEpoch": 1798500000000,
        },
        "isBase64Encoded": False,
    }


def test_scheduler_warmup_ping():
    resp = lambda_handler.handler({"source": "aws.scheduler"}, None)
    assert resp == {"statusCode": 200, "body": "warm"}


def test_mangum_function_url_routes():
    health = lambda_handler.handler(_make_function_url_event("GET", "/health"), None)
    assert health["statusCode"] == 200
    assert json.loads(health["body"]) == {"status": "ok"}

    rides = lambda_handler.handler(
        _make_function_url_event("GET", "/rides", "ride_codename=florida-to-alaska"),
        None,
    )
    assert rides["statusCode"] == 200
    assert json.loads(rides["body"]) == {"is_current": False}

    strava = lambda_handler.handler(
        _make_function_url_event("GET", "/strava", "get_all=True&ride_codename=tri-state-loop"),
        None,
    )
    assert strava["statusCode"] == 200
    data = json.loads(strava["body"])
    assert isinstance(data, list) and len(data) > 0
    first_id = data[0]["id"]
    assert "polyline" not in data[0]
    assert "media" not in data[0]

    # Verify "False" is properly parsed as False (fixing legacy bool("False") == True bug)
    single = lambda_handler.handler(
        _make_function_url_event(
            "GET",
            "/strava",
            f"id={first_id}&get_polyline=False&get_media=False&get_summary_polyline=False",
        ),
        None,
    )
    assert single["statusCode"] == 200
    single_data = json.loads(single["body"])
    assert single_data["id"] == first_id
    assert "polyline" not in single_data
    assert "media" not in single_data
    assert "summary_polyline" not in single_data

    # Verify polyline + media included when True
    full = lambda_handler.handler(
        _make_function_url_event(
            "GET",
            "/strava",
            f"id={first_id}&get_polyline=True&get_media=True",
        ),
        None,
    )
    full_data = json.loads(full["body"])
    assert "polyline" in full_data
    assert "media" in full_data


def test_location_and_rce_protection():
    client = TestClient(app_module.create_app(SqliteStore()))
    resp = client.get("/location?do_refresh=False&ride_codename=florida-to-alaska")
    assert resp.status_code == 200
    loc = resp.json()
    assert loc["ride_codename"] == "florida-to-alaska"
    assert isinstance(loc["lat"], float)
    assert isinstance(loc["lon"], float)

    # Attempt legacy eval() injection string: must safely evaluate to False
    evil = client.get(
        "/location?do_refresh=__import__('os').system('echo pwned')&ride_codename=florida-to-alaska"
    )
    assert evil.status_code == 200
    assert evil.json()["ride_codename"] == "florida-to-alaska"


def test_admin_wrong_password_and_zoleo_temp_db(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    temp_db = tmp_path / "database.db"
    shutil.copy2(SERVER_DIR / "database.db", temp_db)
    monkeypatch.setenv("ADMIN_PASSWORD", "test-secret")
    monkeypatch.delenv("AWS_LAMBDA_FUNCTION_NAME", raising=False)

    client = TestClient(app_module.create_app(SqliteStore(temp_db)))
    bad = client.post("/admin", json={"request_type": "update_location_zoleo", "password": "wrong"})
    assert bad.status_code == 200
    assert bad.json() == {"success": False, "reason": "wrong password"}

    good = client.post(
        "/admin",
        json={
            "request_type": "update_location_zoleo",
            "ride_codename": "florida-to-alaska",
            "update_location_zoleo": "My location is 37.7749, -122.4194 Map: https://sms2zoleo.com/test123",
            "password": "test-secret",
        },
    )
    assert good.status_code == 200
    assert good.json() == {"success": True}

    loc = client.get("/location?do_refresh=False&ride_codename=florida-to-alaska").json()
    assert loc["lat"] == pytest.approx(37.7749)
    assert loc["lon"] == pytest.approx(-122.4194)
    assert loc["is_google"] is False


def test_cors_disabled_in_lambda(monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setenv("AWS_LAMBDA_FUNCTION_NAME", "personal-site-backend")
    test_app = app_module.create_app(SqliteStore())
    client = TestClient(test_app)
    resp = client.get("/health", headers={"Origin": "https://www.ianrandman.com"})
    assert resp.status_code == 200
    assert "access-control-allow-origin" not in {k.lower() for k in resp.headers.keys()}


def test_parsers():
    sample = b")]}'\n[[[null,[null,[null,-122.33,47.60],1700000000000]]]]"
    lat, lon, ts = parse_google_location_response(sample)
    assert lat == pytest.approx(47.60)
    assert lon == pytest.approx(-122.33)
    assert ts == 1700000000000

    lat2, lon2, url = parse_zoleo_message(
        "Ian check-in location is 40.7128, -74.0060 Map: https://sms2zoleo.com/abc"
    )
    assert lat2 == pytest.approx(40.7128)
    assert lon2 == pytest.approx(-74.0060)
    assert url == "https://sms2zoleo.com/abc"


def test_resolve_google_share_link_http_mocked(monkeypatch: pytest.MonkeyPatch):
    from unittest.mock import MagicMock
    import util.location_service as location_service

    redirect_resp = MagicMock()
    redirect_resp.url = (
        "https://www.google.com/maps/@37.0,-122.0,15z/data=!3m1!4b1!4m5!7m4!1m2!1s123456789!2sAbCdEf%3D%3D!2e2"
    )
    redirect_resp.text = ""
    redirect_resp.raise_for_status = lambda: None

    rpc_resp = MagicMock()
    rpc_resp.content = b")]}'\n[[[null,[null,[null,-122.33,47.60],1750000000000]]]]"
    rpc_resp.raise_for_status = lambda: None

    calls = []

    def fake_get(url, **kwargs):
        calls.append(url)
        return redirect_resp if len(calls) == 1 else rpc_resp

    monkeypatch.setattr(location_service.requests, "get", fake_get)
    inner_url, body = location_service.resolve_google_share_link_http("https://maps.app.goo.gl/test")
    assert "maps/rpc/locationsharing/read" in inner_url
    assert "!1s123456789!2sAbCdEf%3D%3D" in inner_url
    assert body == rpc_resp.content


def test_dynamo_store_read_cache_and_invalidation():
    from unittest.mock import MagicMock
    from util.store import DynamoStore

    store = DynamoStore.__new__(DynamoStore)
    store.table_name = "mock-table"
    store._cache_ttl = 300.0
    store._cache = {}
    mock_table = MagicMock()
    mock_table.query.return_value = {
        "Items": [
            {
                "PK": "RIDE#tri-state-loop",
                "SK": "ACT#1596800000#123",
                "GSI1PK": "ACT#123",
                "GSI1SK": "META",
                "id": 123,
                "name": "Day 1",
                "description": "Test",
                "distance": 1000,
                "total_elevation_gain": 50,
                "moving_time": "1:00:00",
                "elapsed_time": "1:10:00",
                "start_latlng": "[40.0, -74.0]",
                "end_latlng": "[40.1, -74.1]",
                "start_date": 1596800000,
                "ride_codename": "tri-state-loop",
            }
        ]
    }
    store._table = mock_table

    first = store.get_activities("tri-state-loop")
    second = store.get_activities("tri-state-loop")
    assert first == second
    assert mock_table.query.call_count == 1  # served from cache

    store.put_activity(
        {
            "id": 123,
            "name": "Day 1",
            "description": "Updated",
            "distance": 1000.0,
            "total_elevation_gain": 50.0,
            "moving_time": "1:00:00",
            "elapsed_time": "1:10:00",
            "start_latlng": "[40.0, -74.0]",
            "end_latlng": "[40.1, -74.1]",
            "start_date": 1596800000,
            "ride_codename": "tri-state-loop",
            "polyline": "",
            "summary_polyline": "",
            "media": [],
        }
    )
    store.get_activities("tri-state-loop")
    # 1 initial query + 1 lookup inside put_activity + 1 post-invalidation query
    assert mock_table.query.call_count == 3


def test_gzip_and_cache_control_headers():
    import base64
    import gzip

    # Large /strava response through Mangum must gzip cleanly
    ev = _make_function_url_event(
        "GET",
        "/strava",
        "get_all=True&ride_codename=florida-to-alaska",
        headers={"host": "example.lambda-url.us-east-1.on.aws", "accept-encoding": "gzip"},
    )
    resp = lambda_handler.handler(ev, None)
    assert resp["statusCode"] == 200
    headers_lower = {k.lower(): v for k, v in resp["headers"].items()}
    assert headers_lower.get("content-encoding") == "gzip"
    assert headers_lower.get("cache-control") == (
        "public, max-age=300, s-maxage=86400, stale-while-revalidate=60"
    )
    raw = base64.b64decode(resp["body"]) if resp.get("isBase64Encoded") else resp["body"].encode()
    decoded = json.loads(gzip.decompress(raw).decode("utf-8"))
    assert isinstance(decoded, list) and len(decoded) > 50

    client = TestClient(app_module.create_app(SqliteStore()))
    assert client.get("/health").headers["cache-control"] == "no-store"
    assert (
        client.get("/rides?ride_codename=florida-to-alaska").headers["cache-control"]
        == "public, max-age=300, s-maxage=3600"
    )
    assert (
        client.get("/location?do_refresh=False&ride_codename=florida-to-alaska").headers[
            "cache-control"
        ]
        == "public, max-age=30, s-maxage=60"
    )
    assert (
        client.get("/location?do_refresh=True&ride_codename=florida-to-alaska").headers[
            "cache-control"
        ]
        == "no-store"
    )
    admin_resp = client.post("/admin", json={"request_type": "unknown", "password": "wrong"})
    assert admin_resp.headers["cache-control"] == "no-store"


