from __future__ import annotations

import datetime
import json
import re
import time
from typing import TYPE_CHECKING, Any
from urllib.parse import quote, unquote

import requests

if TYPE_CHECKING:
    from util.store import DataStore

_GOOGLE_SHARE_TOKEN_RE = re.compile(r"!1s([0-9]+)!2s([^!&/?]+)")


def parse_google_location_response(raw_bytes: bytes) -> tuple[float, float, int]:
    """Parse Google Maps location-sharing RPC payload without eval/ast."""
    text = raw_bytes.decode("utf-8")
    if text.startswith(")]}'"):
        nl = text.find("\n")
        text = text[nl + 1 :] if nl != -1 else text[4:]
    data: Any = json.loads(text)
    lat_lon_raw = data[0][0][1][1][1:]
    # Google stores [lon, lat]; reverse to [lat, lon]
    lon = float(lat_lon_raw[0])
    lat = float(lat_lon_raw[1])
    recorded_time = int(data[0][0][1][2])
    return lat, lon, recorded_time


def update_location_from_response(
    store: DataStore,
    raw_bytes: bytes,
    share_url: str | None,
    ride_codename: str,
) -> bool:
    lat, lon, recorded_time = parse_google_location_response(raw_bytes)
    existing = store.get_location(ride_codename)
    if existing is not None and recorded_time <= int(existing["recorded_time"]):
        return False
    final_url = share_url if share_url is not None else (existing["url"] if existing else "")
    store.upsert_location(
        ride_codename=ride_codename,
        lat=lat,
        lon=lon,
        recorded_time=recorded_time,
        url=final_url,
        is_google=True,
    )
    return True


def refresh_location_using_inner(store: DataStore, ride_codename: str) -> bool:
    url_row = store.get_location_url(ride_codename)
    if not url_row:
        return False
    inner_url = url_row.get("inner_google_location_share_link")
    if not inner_url:
        return False
    resp = requests.get(inner_url, timeout=10)
    resp.raise_for_status()
    return update_location_from_response(
        store=store,
        raw_bytes=resp.content,
        share_url=url_row.get("google_location_share_link"),
        ride_codename=ride_codename,
    )


def parse_zoleo_message(message: str) -> tuple[float, float, str]:
    if not message:
        raise ValueError("no zoleo message supplied")
    if "location is " not in message:
        raise ValueError("no location found")
    if "sms2zoleo.com" not in message:
        raise ValueError("no sms2zoleo.com link found")
    coord_start = message.index("location is ") + len("location is ")
    coord_end = message.index(" Map")
    lat_str, lon_str = message[coord_start:coord_end].split(", ")
    lat, lon = float(lat_str.strip()), float(lon_str.strip())
    url = message[message.index("http") :].strip()
    return lat, lon, url


def update_location_zoleo(
    store: DataStore, message: str, ride_codename: str = "florida-to-alaska"
) -> None:
    lat, lon, url = parse_zoleo_message(message)
    recorded_time = int(datetime.datetime.now().timestamp() * 1000)
    store.upsert_location(
        ride_codename=ride_codename,
        lat=lat,
        lon=lon,
        recorded_time=recorded_time,
        url=url,
        is_google=False,
    )


def normalize_google_share_url(raw_url: str) -> str:
    if not raw_url:
        raise ValueError("no google share link supplied")
    cleaned = raw_url.strip()
    if not cleaned.startswith("https"):
        match = re.search(r"https?://\S+", cleaned)
        if not match:
            raise ValueError("no http url found in google share link")
        cleaned = match.group(0)
    return cleaned


def _extract_rpc_url_and_fetch(redirect_url: str, page_text: str = "") -> tuple[str, bytes]:
    match = _GOOGLE_SHARE_TOKEN_RE.search(redirect_url)
    if not match and page_text:
        match = re.search(r"!1s([0-9]+)!2s([^!&\"'\\/?]+)", page_text)
    if not match:
        raise ValueError("Could not extract Google location share token from redirect response")

    user_id = match.group(1)
    token = unquote(match.group(2))
    inner_url = (
        "https://www.google.com/maps/rpc/locationsharing/read"
        f"?authuser=0&hl=en&gl=us&pb=!1e1!2m2!1s0!7e81!3m2!1s{user_id}!2s{quote(token, safe='')}"
    )
    rpc_resp = requests.get(inner_url, timeout=15, headers={"User-Agent": "Mozilla/5.0"})
    rpc_resp.raise_for_status()
    parse_google_location_response(rpc_resp.content)
    return inner_url, rpc_resp.content


def resolve_google_share_link_http(share_url: str) -> tuple[str, bytes]:
    """Resolve a Google Location Share URL to its internal RPC URL and payload over plain HTTP.

    Google Maps redirects `maps.app.goo.gl/...` to a URL containing `!1s<user_id>!2s<token>`,
    which directly constructs the `maps/rpc/locationsharing/read` endpoint without a browser.
    """
    headers = {"User-Agent": "Mozilla/5.0"}
    resp = requests.get(share_url, allow_redirects=True, timeout=15, headers=headers)
    resp.raise_for_status()
    return _extract_rpc_url_and_fetch(resp.url, resp.text)


def resolve_google_share_link_with_browser(share_url: str) -> tuple[str, bytes]:
    """Resolve Google Location Share link to its internal RPC URL and payload.

    Uses Playwright Chromium (preferred local fallback) and falls back to legacy
    selenium-wire if Playwright is not installed. Also extracts `!1s...!2s...` from
    the redirected URL if Google Maps does not trigger an immediate RPC XHR.
    """
    try:
        from playwright.sync_api import sync_playwright  # type: ignore

        captured_url: str | None = None
        captured_body: bytes | None = None
        final_url = ""

        with sync_playwright() as p:
            try:
                browser = p.chromium.launch(headless=True)
            except Exception:
                browser = p.chromium.launch(channel="chrome", headless=True)
            try:
                page = browser.new_page()

                def on_response(response: Any) -> None:
                    nonlocal captured_url, captured_body
                    if "maps/rpc/locationsharing" in response.url and captured_body is None:
                        try:
                            body = response.body()
                            if body:
                                captured_url = response.url
                                captured_body = body
                        except Exception:
                            pass

                page.on("response", on_response)
                page.goto(share_url, wait_until="domcontentloaded", timeout=20000)

                deadline = time.monotonic() + 12.0
                redirect_matched_at: float | None = None
                while captured_body is None and time.monotonic() < deadline:
                    if redirect_matched_at is None and _GOOGLE_SHARE_TOKEN_RE.search(page.url):
                        redirect_matched_at = time.monotonic()
                    if redirect_matched_at is not None and (time.monotonic() - redirect_matched_at) >= 3.0:
                        break
                    page.wait_for_timeout(250)
                final_url = page.url
            finally:
                browser.close()

        if captured_url and captured_body is not None:
            try:
                parse_google_location_response(captured_body)
                return captured_url, captured_body
            except Exception:
                pass
        return _extract_rpc_url_and_fetch(final_url)
    except ImportError:
        from seleniumwire.utils import decode  # type: ignore
        from util.selenium_utils import get_driver  # type: ignore

        driver = get_driver()
        try:
            driver.get(share_url)
            deadline = time.monotonic() + 15.0
            redirect_matched_at: float | None = None
            captured_req = None
            while time.monotonic() < deadline:
                rpc_reqs = [r for r in driver.requests if "maps/rpc/locationsharing" in r.url and r.response]
                if rpc_reqs:
                    captured_req = rpc_reqs[-1]
                    break
                if redirect_matched_at is None and _GOOGLE_SHARE_TOKEN_RE.search(driver.current_url):
                    redirect_matched_at = time.monotonic()
                if redirect_matched_at is not None and (time.monotonic() - redirect_matched_at) >= 3.0:
                    break
                time.sleep(0.25)

            if captured_req is not None:
                body = decode(
                    captured_req.response.body,
                    captured_req.response.headers.get("Content-Encoding", "identity"),
                )
                try:
                    parse_google_location_response(body)
                    return captured_req.url, body
                except Exception:
                    pass
            return _extract_rpc_url_and_fetch(driver.current_url)
        finally:
            driver.quit()
