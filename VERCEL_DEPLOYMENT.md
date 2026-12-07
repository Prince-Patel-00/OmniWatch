# OmniWatch — Vercel Production Deployment Guide

This guide provides end-to-end instructions for hosting **OmniWatch** on **Vercel** with **Neon Serverless PostgreSQL**, automated GitHub CI/CD deployments, and scheduled Vercel Cron jobs.

---

## Architecture Overview

- **Frontend SPA:** Built with React + Vite (`apps/client`), compiled to `apps/client/dist` and distributed via Vercel Edge Network.
- **Serverless API:** Powered by Express (`apps/server/src/app.js`), wrapped via `api/index.js` for `/api/(.*)` serverless invocations.
- **Database:** Neon Serverless PostgreSQL with connection pooling (`@neondatabase/serverless`) and cached `initDB()` schema bootstrap.
- **Scheduled Cron Jobs (`vercel.json`):**
  - `GET /api/mirrors/check` (`0 4 * * *` — Daily at 04:00 UTC)
  - `GET /api/cache/warm` (`0 5 * * *` — Daily at 05:00 UTC)

---

## Pre-Requisites

1. **GitHub Repository:** Code pushed to `main` (e.g., `https://github.com/Prince-Patel-00/OmniWatch`).
2. **Neon PostgreSQL Database:** Pooled connection string (`postgresql://...-pooler....neon.tech/neondb?sslmode=require`) from [Neon Console](https://console.neon.tech).
3. **TMDB API Key:** Free API v3 key from [The Movie Database](https://www.themoviedb.org/settings/api) (optional for Anime/TVMaze, required for Movies & JustWatch).

---

## Step-by-Step Vercel Setup

### Step 1: Import Project in Vercel Dashboard
1. Log into [vercel.com](https://vercel.com) → **Add New...** → **Project**.
2. Import **`Prince-Patel-00/OmniWatch`**.

### Step 2: Build Settings (Auto-configured by `vercel.json`)
- **Framework Preset:** `vite`
- **Root Directory:** `./`
- **Build Command:** `npm run build --workspace=apps/client`
- **Output Directory:** `apps/client/dist`

### Step 3: Environment Variables
Configure in Vercel **Project Settings → Environment Variables**:

| Variable Name | Required | Example / Description |
|---|---|---|
| `DATABASE_URL` | **Yes** | Pooled Neon connection string (`...-pooler...neon.tech/neondb?sslmode=require`) |
| `DATABASE_URL_UNPOOLED` | Optional | Direct unpooled Neon connection string |
| `TMDB_API_KEY` | Recommended | TMDB v3 API Key |
| `JWT_SECRET` | **Yes** | Random 32+ character string (`openssl rand -hex 32`); enforced in `NODE_ENV=production` |
| `NODE_ENV` | **Yes** | `production` |
| `CRON_SECRET` | Recommended | Bearer secret verified by `/api/mirrors/check` and `/api/cache/warm` crons |
| `DEFAULT_STREAMING_REGION` | No | Default region code (e.g. `US`) |

### Step 4: Deploy & Smoke Verify
After deployment completes:
1. Check `https://<your-project>.vercel.app/api/health` → expects HTTP `200` with `"status": "ok"` and `"engine": "Neon Serverless PostgreSQL"`.
2. Open the root URL, verify Global Discovery pagination (`>200` records, smooth page/cursor progression), and sign in to verify your personal catalog.
3. Verify Vercel **Settings → Cron Jobs** shows `/api/mirrors/check` (`0 4 * * *`) and `/api/cache/warm` (`0 5 * * *`).

---

## Local Development vs Production

| Feature | Local (`npm run dev`) | Production (Vercel) |
|---|---|---|
| **Database** | SQLite (`USE_SQLITE=1`) or Neon (`DATABASE_URL`) | Neon Serverless PostgreSQL |
| **API Server** | Express (`apps/server/src/index.js`) on port `5000` | Vercel Serverless Function (`api/index.js`) |
| **Client** | Vite dev server on port `5170` (`/api` proxied to `5000`) | Static bundle in `apps/client/dist` |
| **Rewrites** | Vite dev proxy | `vercel.json` (`/api/(.*)` → `/api`, `/(.*)` → `/index.html`) |
| **Cron Tasks** | On-demand via API | Vercel Cron (`0 4 * * *` mirrors, `0 5 * * *` cache warm) |

---

## Troubleshooting

- **`JWT_SECRET` 500 error in production:** Ensure `JWT_SECRET` (or `AUTH_JWT_SECRET`) is configured in Vercel Environment Variables (`apps/server/src/auth.js` refuses dev fallback secrets when `NODE_ENV=production`).
- **Database 500/503 errors:** Confirm `DATABASE_URL` includes `sslmode=require` and uses the pooled `-pooler` Neon hostname.
- **SPA refresh 404s:** Handled by the `/(.*) -> /index.html` rewrite in `vercel.json`.
