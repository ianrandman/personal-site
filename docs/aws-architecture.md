# AWS Architecture & Operations Guide

`personal-site` runs on a **$0/month Always-Free** AWS serverless architecture in `us-east-1` (AWS account `473974918485`, CLI profile `dev`).

## Architecture Overview

```mermaid
flowchart LR
  User["Browser (www.ianrandman.com)"] --> Amplify["Amplify Gen 3 Basic ($0/mo)\nCloudFront CDN + Cloudflare Free DNS\nReact SPA + KMLs + Resume PDF"]
  Apex["ianrandman.com"] -->|301 redirect| User
  User -->|HTTPS JSON API (GZip + Cache-Control)| ApiCF["CloudFront API Cache\napi.ianrandman.com (E3SJK1PURT3F8W)"]
  ApiCF -->|origin fetch on miss| FnUrl["Lambda Function URL\n(AuthType: NONE, CORS)"]
  FnUrl --> Lambda["AWS Lambda: personal-site-backend\nFastAPI + Mangum\npython3.14 / arm64 / 512 MB / 300s"]
  Scheduler["EventBridge Scheduler\nrate(5 minutes)"] -->|direct invoke warm-up| Lambda
  Lambda --> DDB["DynamoDB: personal-site-data\n20 RCU / 15 WCU + GSI1 5 RCU / 10 WCU\n(25/25 Always-Free cap)"]
  Lambda -->|on /admin ride add/delete| GHA["GitHub Actions (OIDC)\nrebuild-sitemap.yml"]
  GHA -->|aws amplifygen3 deploy| Amplify
  Lambda -->|pure HTTP| Google["Google Maps Location Share\n& Strava v3 REST API"]
  Lambda --> Logs["CloudWatch Logs\n14-day retention"]
```

## Resource Inventory (`us-east-1`, Account `473974918485`)

| Component | Name / Identifier | Notes |
|---|---|---|
| **Frontend App** | Amplify Gen 3 `personal-site` | `arn:aws:amplifygen3:us-east-1:473974918485:app/personal-site` |
| **Custom Domain** | `www.ianrandman.com` | Active on `production`; `ianrandman.com` → `301` redirect to `www` |
| **Default Prod URL** | `https://personal-site-eyluim.amplify.app` | Auto-deploys from GitHub `main` |
| **Default Preview URL** | `https://preview-bogb--personal-site-eyluim.amplify.app` | Tracks `*, !main` |
| **DNS (Cloudflare Free)** | `ianrandman.com` (zone `bfb9c9cdd9386f3886e0228e82e0067f`) | $0/mo, `active`, 12 DNS-only records (site, apex redirect, `api` CloudFront CNAME, ACM/Amplify validation, Google verification, SPF/DKIM/DMARC anti-spoofing); NS: `adel.ns.cloudflare.com` & `venkat.ns.cloudflare.com` |
| **Domain Registrar** | Route 53 Domains `ianrandman.com` | Registration only (`ACTIVE`, auto-renew on; legacy $0.50/mo hosted zone `Z10001923VSJU3QALG7KO` deleted) |
| **Backend Stack** | CloudFormation `personal-site-backend` | Defined in [server/template.yaml](../server/template.yaml) |
| **Budgets Stack** | CloudFormation `personal-site-budgets` | Defined in [infra/budgets.yaml](../infra/budgets.yaml); `$1/mo` zero-spend (`ACTUAL > $0.01`, `ACTUAL > $1`, `FORECASTED > $1`) + `$20/yr` total (`ACTUAL > $17`, `ACTUAL > $20`, `FORECASTED > $20`) monitoring-only alerts ($0/mo) |
| **Backend Lambda** | `personal-site-backend` | `python3.14`, `arm64`, `512 MB`, `300s` timeout, ~3.99 MB zip (`GZipMiddleware` + `Cache-Control`) |
| **Backend Function URL** | `https://seklmtsivdbuy4m7ne5vl463qa0tqavh.lambda-url.us-east-1.on.aws/` | Origin for CloudFront; CORS scoped to site & local dev origins |
| **API CloudFront CDN** | `https://api.ianrandman.com/` (`E3SJK1PURT3F8W`) | `d2yh8z3m10gzhz.cloudfront.net`, HTTP/2+3, `PriceClass_All`, ACM cert `f327ece3-...`, SSM param `/personal-site/api-distribution-id`, auto-invalidates `/*` on `/admin` writes |
| **Warm-Up Schedule** | `personal-site-backend-warmup` | `rate(5 minutes)`, sends `{"source": "aws.scheduler"}` (~2 ms) |
| **DynamoDB Table** | `personal-site-data` | Provisioned `20 RCU / 15 WCU` + `GSI1` `5 RCU / 10 WCU` (`25/25` total) |
| **Lambda Log Group** | `/aws/lambda/personal-site-backend` | `14`-day retention |
| **GitHub OIDC Role** | `arn:aws:iam::473974918485:role/personal-site-github-actions-role` | Scoped strictly to `repo:ianrandman/personal-site:ref:refs/heads/main` |

## $0/Month Always-Free Guardrails

| Service | Configuration | Free-Tier Allowance | Hard Cap / Surprise-Bill Risk |
|---|---|---|---|
| **Amplify Gen 3** | Basic plan | 100 GB transfer, 1M CDN req/mo | Hard cap — pauses instead of billing overages |
| **Lambda** | `arm64`, 512 MB, no VPC | 1M req + 400,000 GB-s/mo | Warm-up uses ~8,640 req/mo (~0.9%) & ~43 GB-s/mo (~0.01%) |
| **CloudFront (API)** | `PriceClass_All`, HTTP/2+3 | 1 TB transfer + 10M req + 1,000 invalidation paths/mo | Pay-as-you-go above Free Tier (guarded by `$1/mo` budget alert) |
| **DynamoDB** | Provisioned `25 RCU / 25 WCU` total | 25 GB + 25 RCU + 25 WCU Always Free | Hard-capped at 25/25; retries throttle gracefully instead of billing |
| **EventBridge Scheduler** | `rate(5 minutes)` | 14M invocations/mo | Uses ~8,640/mo (~0.06%) |
| **CloudWatch Logs** | 14-day retention | 5 GB ingestion + 5 GB storage | Keeps <10 MB stored |

> **Why provisioned 25/25 instead of On-Demand:** Provisioned mode is strictly covered by the Always-Free tier and acts as a hard ceiling against unexpected traffic bills. `DynamoStore` includes adaptive retries, exponential backoff, and a 5-minute in-memory TTL cache (`DDB_CACHE_TTL_SECONDS=300`) so warm repeat `/strava` reads consume **0 RCU**.

## DynamoDB Single-Table Schema (`personal-site-data`)

| Entity | `PK` | `SK` | `GSI1PK` / `GSI1SK` | Notes |
|---|---|---|---|---|
| **Activity** (+ embedded `media[]`) | `RIDE#<codename>` | `ACT#<start_date:010d>#<id>` | `ACT#<id>` / `META` | 155 activities, 2,057 media; max item 44.2 KB (<400 KB limit) |
| **Location** | `RIDE#<codename>` | `LOCATION` | — | Latest `lat`, `lon`, `recorded_time`, `url`, `is_google` |
| **Location URL** | `RIDE#<codename>` | `LOCATION_URL` | — | Public `google_location_share_link` + `inner_google_location_share_link` |
| **Strava OAuth** | `CONFIG` | `STRAVA_OAUTH` | — | Persists refreshed `access_token`, `refresh_token`, `expires_at` |

### Measured RCU Consumption (Live)
DynamoDB bills RCUs based on **full stored item size before `ProjectionExpression`**.
- `florida-to-alaska` `Query` (100 items, largest ride): **163.5 RCU** (with 20 RCU provisioned + 5-min burst bucket of 6,000 RCU, easily handles ~36 back-to-back uncached reads per 5 min; cached warm reads cost **0 RCU**).
- Single activity `GSI1` `Query`: **1.0 RCU**.
- Single `Location` `GetItem`: **0.5 RCU**.

## Key Configuration Files

- **Frontend Hosting:** [amplify.jsonc](../amplify.jsonc) (`cd frontend-v2 && npm ci`, `cd frontend-v2 && npm run sitemap && npm run build`, output `frontend-v2/dist`, top-level `"spa_fallback": "/index.html"`).
- **Upload Exclusions:** [.amplifyignore](../.amplifyignore) (paths anchored with leading `/` so `/src/` does not exclude `frontend-v2/src/`).
- **Static Assets on CDN:** All 13 route KMLs live in `public/kmls/` and resume PDF lives in `public/ian_randman_resume.pdf` (served via `assetUrl(...)` from Amplify CloudFront CDN instead of Lambda).
- **Backend Code:** `server/app.py` (FastAPI app factory), `server/lambda_handler.py` (Mangum + warm-up short-circuit), `server/api/` (`rides.py`, `strava.py`, `maps.py`, `admin.py` APIRouters), and `server/util/` (`common.py`, `rides_config.py`, `store.py`, `strava_client.py`, `location_service.py`, `selenium_utils.py`, `github_dispatch.py`).
- **IaC & Deploy:** [server/template.yaml](../server/template.yaml) & [server/deploy.ps1](../server/deploy.ps1).
- **Sitemap Auto-Rebuild:** [.github/workflows/rebuild-sitemap.yml](../.github/workflows/rebuild-sitemap.yml) (`workflow_dispatch`, assumes `personal-site-github-actions-role` via GitHub OIDC, runs `aws amplifygen3 deploy -e production --yes`).

## Operations Runbook

### Deploy Frontend Changes
Push to `main` — Amplify Gen 3 builds and deploys automatically (running `npm run sitemap && npm run build` against `https://api.ianrandman.com`; `VITE_BACKEND_API_BASE_URL` is set to `https://api.ianrandman.com` in both `preview` and `production`).

```powershell
# Check Amplify env vars
aws amplifygen3 var list -e production --region us-east-1 --profile dev
```

### Deploy Backend Changes
Packages Linux `arm64` Python 3.14 wheels using `uv`, deploys `server/template.yaml`, and updates Lambda code (reads secrets from `server/sensitive_info.yml` in memory without printing them):

```powershell
powershell -ExecutionPolicy Bypass -File server\deploy.ps1
```

### Re-run SQLite → DynamoDB Migration (If Needed)
```powershell
uv run --no-project --python 3.11 --with boto3 --with "botocore[crt]" --with pyyaml python server/scripts/migrate_sqlite_to_dynamodb.py --table personal-site-data --region us-east-1 --profile dev
```

### Run Backend Locally (Uses `server/database.db` + `server/sensitive_info.yml`)
When `DYNAMODB_TABLE_NAME` / `STORAGE_BACKEND=dynamodb` is not set, FastAPI automatically uses `SqliteStore` and enables local `CORSMiddleware`. (Static assets live solely in `public/` and are served by Vite locally / Amplify CloudFront CDN in production.)

```powershell
cd server
uv run --no-project --python 3.11 --with-requirements requirements-local.txt uvicorn app:app --reload --port 5000
```

### Required Keys in `server/sensitive_info.yml` (Gitignored — Never Commit)
- `password` (admin endpoint password)
- `strava_client_id`, `strava_client_secret`, `strava_access_token`, `strava_refresh_token`, `strava_expires_at`
- `github_actions_token` (fine-grained PAT scoped to `ianrandman/personal-site`, `Actions: Read and write`)

### Toggle Warm-Up Ping Schedule
```powershell
# Disable to test cold starts (~1.5-2.0s init vs ~2 ms warm)
aws scheduler update-schedule --name personal-site-backend-warmup --state DISABLED --schedule-expression "rate(5 minutes)" --flexible-time-window Mode=OFF --target file://... --region us-east-1 --profile dev
```

### Run Local Backend Tests
```powershell
uv run --no-project --python 3.11 --with fastapi --with mangum --with requests --with tzdata --with httpx --with pytest pytest server/tests/test_app.py -v
```

## Important Design Notes & Gotchas

1. **Root `amplify.jsonc` required for `spa_fallback`:** Using `--filter frontend-v2` placed `amplify.jsonc` in the subdirectory, where Amplify Gen 3 ignored `"spa_fallback": "/index.html"`. Placing `amplify.jsonc` at the repo root fixed deep-link SPA routing.
2. **Anchored `.amplifyignore` entries:** Unanchored `src/` matched `frontend-v2/src/` and broke builds. Always prefix root-level excludes with `/`.
3. **Sequential sitemap fetches:** `frontend-v2/scripts/generate-sitemap.mjs` fetches rides sequentially (with 429/5xx retry) rather than `Promise.all` (13 parallel requests triggered burst HTTP 429 on cold Lambda scaling).
4. **Single-place CORS:** `server/app.py` enables FastAPI `CORSMiddleware` only when `AWS_LAMBDA_FUNCTION_NAME` is unset. In Lambda, Function URL owns CORS headers exclusively so browsers never see duplicate `Access-Control-Allow-Origin` headers.
5. **Pure-HTTP Google Location Share resolution:** `maps.app.goo.gl/...` redirects directly to a URL containing `!1s<user_id>!2s<token>`, which constructs `maps/rpc/locationsharing/read` over plain HTTP in <1s without Playwright, Selenium, or Chrome. Browser fallback remains in `server/util/location_service.py` for local dev only.
6. **Bulk Strava imports:** `POST /admin` (`fetch_new_strava_activities`) writes all new rides using DynamoDB throttling backoff (`Timeout: 300s`), then dispatches `rebuild-sitemap.yml` **once** after the full batch completes (and skips if `added == 0`).
7. **Security fixes vs legacy Flask backend:** Removed `eval()` RCE on `/location?do_refresh=`, fixed `bool("False") == True` on `/strava`, and switched admin password checks to `hmac.compare_digest`.
8. **Warm-up ping uses direct invoke:** EventBridge Scheduler invokes Lambda directly with `{"source": "aws.scheduler"}` (~2 ms short-circuit before FastAPI) — no dedicated public ping endpoint needed (`GET /health` exists for manual HTTP checks).
9. **API caching & compression:** `GZipMiddleware(minimum_size=500)` compresses `/strava` list responses (~337 KB → ~119 KB). `Cache-Control` headers set `s-maxage=86400` on `/strava`, `s-maxage=3600` on `/rides`, `s-maxage=60` on `/location?do_refresh=False`, and `no-store` on `/health`, `/location?do_refresh=True`, and `POST /admin`. CloudFront (`api.ianrandman.com`) caches `GET`/`HEAD` responses per query string using `AllViewerExceptHostHeader` (`b689b0a8-53d0-40ab-baf2-68738e2966ac`), overrides CORS cleanly via `ApiResponseHeadersPolicy`, and auto-invalidates `/*` on `/admin` writes via `server/util/cloudfront_invalidator.py`.

## Google Analytics (GA4)

- **Measurement ID:** `G-NJFR5D08XE` (via `VITE_GA_TRACKING_ID`).
- **Implementation:** [frontend-v2/src/lib/analytics.ts](../frontend-v2/src/lib/analytics.ts) & [frontend-v2/src/components/Analytics.tsx](../frontend-v2/src/components/Analytics.tsx).
- **Production-only gating:** Restricted to `window.location.hostname === 'www.ianrandman.com'` in production builds so Amplify preview URLs and local dev never pollute analytics.
- **Excluded routes:** `/admin`, `/routeMap`, `/blog`, `/blog/*`, exact `/rides/<codename>`, and exact `/rides/<codename>/blog` (redirect-only routes) are skipped so redirects never double-count views.
- **Per-trip aggregation & per-day tracking:**
  - `/rides/<codename>/blog/<activity_id>` sends `content_group: <codename>`, `trip_codename`, `trip_section: 'blog'`, and `activity_id` (and waits up to 2.5 s via `MutationObserver` for `document.title` to include the day's name before firing `page_view`).
  - `/rides/<codename>/route-map` sends `content_group: <codename>`, `trip_codename`, and `trip_section: 'route-map'`.
  - All other pages send `content_group: 'site'`.
  - In GA4 **Reports → Engagement → Pages and screens**, switch the primary dimension to **Content group** to see total views aggregated per trip; use **Page path** or **Page title and screen class** for per-day views.
- **Custom events:** `resume_download` fires from [ResumePage.tsx](../frontend-v2/src/pages/ResumePage.tsx) when visitors download `ian_randman_resume.pdf`.
- **Required GA4 Admin setting:** Enhanced Measurement → Page views → **"Page changes based on browser history events"** is turned **OFF** so GA4 doesn't double-count SPA route transitions alongside `Analytics.tsx`.

## GitHub Actions Workflows

- **[.github/workflows/node.js.yml](../.github/workflows/node.js.yml):** CI for `frontend-v2/` on Node 22 (`npm ci`, `lint`, `type-check`, `build`).
- **[.github/workflows/rebuild-sitemap.yml](../.github/workflows/rebuild-sitemap.yml):** `workflow_dispatch` workflow triggered by `/admin` ride additions/deletions; assumes `personal-site-github-actions-role` via GitHub OIDC and runs `aws amplifygen3 deploy -e production --yes`.
- **[.github/workflows/codeql-analysis.yml](../.github/workflows/codeql-analysis.yml):** CodeQL security scanning.
