# Personal Website

Live at [www.ianrandman.com](https://www.ianrandman.com).

## Architecture ($0/mo Always-Free)

- **Frontend:** React + Vite (`frontend-v2/`) hosted on **AWS Amplify Gen 3** (Basic plan), serving static assets (`public/`, route KMLs, resume PDF) globally via CloudFront.
- **Backend API:** FastAPI + Mangum (`server/app.py`, `server/api/`, `server/util/`) on **AWS Lambda** (`python3.14`, `arm64`) + **DynamoDB** (`25 RCU / 25 WCU` provisioned) behind **Amazon CloudFront** at `https://api.ianrandman.com` (GZip, `Cache-Control`, auto-invalidation on `/admin` writes).
- **DNS & Monitoring:** **Cloudflare Free DNS** (`ianrandman.com`), **Route 53 Domains** registration only (`$16/yr`), and **AWS Budgets** monitoring alerts (`infra/budgets.yaml`).

Full architecture, resource IDs, GA4 tracking setup, CI workflows, and operations runbook: **[docs/aws-architecture.md](docs/aws-architecture.md)**.
Future self-hosted media & geolocation enrichment plan: **[docs/future-media-roadmap.md](docs/future-media-roadmap.md)**.

## Local Development

```powershell
# Frontend (http://127.0.0.1:5173/v2/)
cd frontend-v2
npm ci
npm run dev

# Backend (http://127.0.0.1:5000, uses server/database.db)
cd server
uv run --no-project --python 3.11 --with-requirements requirements-local.txt uvicorn app:app --reload --port 5000
```
