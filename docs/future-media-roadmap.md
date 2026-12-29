# Future Media Self-Hosting & Geolocation Enrichment Roadmap

Design notes and feasibility audit for eventually replacing Strava media URLs with self-hosted, higher-quality originals and filling missing geolocation coordinates on ride photos and videos. *(Reference only — not implemented yet.)*

---

## 1. Current Data Audit (`server/database.db`)

Measured directly from the production SQLite snapshot in `server/database.db`:

- **Activities:** `155`
- **Total media items:** `2,057` (`1,778` photos, `279` videos)
- **Already geotagged:** `1,853` (`90.1%`)
- **Missing geolocation:** **`204` (`9.9%`)** — `196` photos, `8` videos

| Ride Codename | Total | Photos | Videos | Missing Geo | % Missing |
|---|---:|---:|---:|---:|---:|
| `florida-to-alaska` | 1,101 | 933 | 168 | 139 | 12.6% |
| `san-jose-to-los-angeles` | 259 | 205 | 54 | 22 | 8.5% |
| `san-francisco-portland` | 134 | 128 | 6 | 6 | 4.5% |
| `san-jose-labor-day-2023` | 110 | 91 | 19 | 5 | 4.5% |
| `seattle-washington-cascades` | 79 | 76 | 3 | 11 | 13.9% |
| `san-jose-big-sur` | 71 | 71 | 0 | 7 | 9.9% |
| `san-jose-yosemite` | 66 | 55 | 11 | 6 | 9.1% |
| `san-jose-mt-tam` | 60 | 50 | 10 | 1 | 1.7% |
| `santa-cruz-big-basin` | 52 | 45 | 7 | 3 | 5.8% |
| `tri-state-loop` | 45 | 44 | 1 | 0 | 0.0% |
| `rochester-niagara-falls` | 30 | 30 | 0 | 3 | 10.0% |
| `north-bellmore-orient-point` | 29 | 29 | 0 | 0 | 0.0% |
| `rochester-letchworth` | 21 | 21 | 0 | 1 | 4.8% |

### Current Schema Gaps to Close First
1. **No capture timestamp on `media`:** Strava's photo endpoint (`GET /api/v3/activities/{id}/photos?photo_sources=true`) returns `created_at` / `created_at_local`, but our current `media` table/embedded DynamoDB array only stores `id`, `order_num`, `activity_id`, `is_video`, `default_photo`, `video_url`, `small_image_url`, `large_image_url`, and `location`.
2. **No per-point timestamps on `activity`:** Our database stores encoded `polyline` and `summary_polyline` without timestamps. Second-by-second `(lat, lon, time)` streams are available from Strava's streams endpoint (`GET /api/v3/activities/{id}/streams?keys=latlng,time&key_by_type=true`).

---

## 2. Critical Google Photos API Change (Impact on `server/test/get_images.py`)

The legacy exploration script in `server/test/get_images.py` (via `server/test/init_photo_service.py`) uses the `https://www.googleapis.com/auth/photoslibrary.readonly` scope to search the entire Google Photos library by date.

- **Removed March 31, 2025:** Google permanently deprecated and removed `photoslibrary.readonly`, `photoslibrary`, and `photoslibrary.sharing`. Background/scripted library searches now return `403 PERMISSION_DENIED`.
- **What to use instead:**
  - **Historical bulk export (recommended):** **Google Takeout** for the relevant trip albums/years. Produces full-resolution originals plus `.json` sidecar files containing authoritative `photoTakenTime` UTC timestamps.
  - **New trips going forward:** **Google Photos Picker API** (`photospicker.mediaitems.readonly`, interactive session where you select specific items/albums) or direct export from phone/trip album.
- **Why NOT to link directly to Google Photos URLs:**
  - Official API `baseUrl` links expire after **~60 minutes** and cannot be permanently embedded on a public website.
  - Scraped/shared `lh3.googleusercontent.com` links are undocumented, brittle, can break without notice, and do not give you responsive WebP/video streaming control.

---

## 3. Strava ↔ Original Media Matching Feasibility

**Verdict: Highly feasible (~98%+ automatable).**

1. **Primary key — UTC capture timestamp:**
   - Match Strava `created_at` against EXIF `DateTimeOriginal` (photos), QuickTime `creation_time` (videos), or Google Takeout `.json` `photoTakenTime`.
2. **Known timestamp gotchas to handle:**
   - **Integer-hour timezone offsets:** MP4/QuickTime `creation_time` metadata and some older cameras record local time labeled as `Z` (UTC). Match with an offset tolerance check (exact `±5s` first, then `±k hours ± 5s`).
   - **Burst shots & duplicates:** Two photos taken within 1–2 seconds require a visual tie-breaker.
3. **Secondary verification — perceptual similarity:**
   - **Photos:** Compute `pHash` / `dHash` (e.g. Python `imagehash`) comparing Strava's `large_image_url` against the candidate original. Handles Strava's JPEG compression and resizing cleanly (Hamming distance threshold catches mismatches and burst-shot swaps).
   - **Videos:** Compare duration (`±2 s`) and `pHash` on a middle frame (extracted via `ffmpeg`).
4. **Human review queue:**
   - Write an HTML/CSV side-by-side contact sheet for any low-confidence matches (typically <2% of items) instead of guessing silently.

---

## 4. Self-Hosting & Multi-Resolution Serving ($0/mo Architecture)

- **Storage & CDN:** **Cloudflare R2** behind a custom domain (`https://media.ianrandman.com`, using the existing Cloudflare DNS zone).
  - **Always Free allowance:** `10 GB` storage/month, `10M` Class B reads/month, **$0 egress fees** (unlike S3, which charges outbound data transfer after Free Tier).
- **Recommended variant pipeline (on ingest, keyed by Strava `unique_id`):**
  - `thumb` (`~400 px` WebP) — gallery thumbnails & map preview pins
  - `display` (`~1600 px` WebP) — default blog carousel view
  - `full` (`~2400 px` WebP or original) — fullscreen lightbox zoom
  - **Videos (`279` items):** web-optimized H.264/MP4 (or HLS if long clips) for fast start; keep raw multi-GB camera originals archived locally / in Google Photos if needed to stay comfortably inside R2's 10 GB free cap.
- **Estimated footprint:** `1,778` photos (3 WebP variants ≈ `1.5–3 GB`) + `279` web-encoded videos (`≈ 3–6 GB`) → **`~4.5–9 GB` total**, fitting within R2's free tier.
- **Short-term insurance:** Even before committing to the full migration, consider running a one-time backup script to archive the current `2,057` Strava media URLs locally in case Strava tightens video URL expiry or CDN policy before you migrate.

---

## 5. Geolocation Enrichment via Route Timestamps

**Verdict: Very feasible — and the existing `1,853` geotagged items give you a built-in accuracy benchmark.**

### Do NOT Reupload Fixed Media to Strava
- Reuploading `204` items manually is tedious and error-prone.
- Reuploading risks losing photo ordering, captions, and activity kudos — and Strava assigns **new `unique_id`s**, which breaks any mapping table keyed on Strava IDs.

### Recommended Approach: Overlay Enrichment in DynamoDB
Keep Strava as the ground truth for activity text, order, and initial pulls, and store enriched fields directly in DynamoDB as **preserved overrides** keyed by Strava `unique_id` (update `update_strava_activity` so re-pulls never overwrite enriched fields):

```json
{
  "captured_at": "2022-07-14T21:33:12Z",
  "location": [61.2181, -149.9003],
  "location_source": "track_interpolated",
  "location_confidence_m": 28,
  "media_host": "r2",
  "thumb_url": "https://media.ianrandman.com/...",
  "display_url": "https://media.ianrandman.com/...",
  "full_url": "https://media.ianrandman.com/..."
}
```

### Interpolation Algorithm & Validation
1. Fetch `latlng` and `time` streams for each ride activity from Strava (`GET /api/v3/activities/{id}/streams?keys=latlng,time&key_by_type=true`).
2. Compute `offset = captured_at_utc - activity.start_date_utc` (in seconds).
3. Find the two bracketing stream samples `(t0, lat0, lon0)` and `(t1, lat1, lon1)` and linearly interpolate:
   - If the gap `t1 - t0 > 600 s` (long stop / GPS pause), snap to the nearer point and flag for review instead of drawing a straight line through nowhere.
   - If `offset` is outside `[0, elapsed_time]` (e.g., camp photo after finishing ride), snap to start/end only when within a short margin (e.g. `±15 min`).
4. **Validate first against the `1,853` already-geotagged items:** measure median and p95 Haversine error (typically ~15–50 m on bike speeds) and auto-detect any systemic camera clock/timezone offset before trusting the interpolator on the `204` missing items.

---

## 6. Suggested Phased Execution Plan (When Ready)

1. **Insurance backup (low effort):** Fetch and persist Strava `created_at` + download a local archive of all `2,057` current Strava media files (especially the `279` videos).
2. **Geo-enrichment dry run:** Fetch Strava `latlng,time` streams for the 11 rides with missing coordinates, validate interpolation error on the `1,853` geotagged items, and apply overlay locations to the `204` missing items (zero UI changes needed if stored in `location`).
3. **Google Takeout + matcher:** Export trip albums via Google Takeout, match by timestamp + `pHash`, and resolve the tiny low-confidence review queue manually.
4. **R2 upload + progressive frontend:** Generate `thumb`/`display`/`full` variants, upload to Cloudflare R2 (`media.ianrandman.com`), update DynamoDB overlay fields (preserving them during Strava re-pulls), and update `MediaGallery.tsx` to load `display` by default and `full` in fullscreen lightbox.
