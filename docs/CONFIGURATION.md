# OmniWatch Configuration

Environment variables are configured via `.env` locally (see [.env.example](file:///d:/localProjects/OmniWatch/.env.example)) or Vercel Project Settings in production.

| Variable | Required | Default | Purpose |
|---|---|---|---|
| `NODE_ENV` | Recommended | `development` | Set to `production` on Vercel; enforces `JWT_SECRET` when `production`. |
| `PORT` | No | `5000` | Express server listen port for local execution (`apps/server/src/index.js`). |
| `DATABASE_URL` | Cloud / Neon | — | Neon Serverless PostgreSQL pooled connection string (`sslmode=require`). Enables Neon engine automatically unless `USE_SQLITE=1`. |
| `DATABASE_URL_UNPOOLED` | Optional | — | Direct Neon connection string for manual SQL tools. |
| `USE_SQLITE` | Optional | `0` | Set to `1` or `true` to force local SQLite (`apps/server/data/omniwatch.db`) even when `DATABASE_URL` is present in `.env`. |
| `OMNIWATCH_DB_PATH` | Optional | `apps/server/data/omniwatch.db` | Custom SQLite database file path. |
| `JWT_SECRET` | **Yes (prod)** | Dev fallback in non-prod | HMAC-SHA256 signing secret (`HS256`) for auth tokens. (`AUTH_JWT_SECRET` also accepted.) |
| `CRON_SECRET` | Recommended | — | Shared secret checked as `Authorization: Bearer <CRON_SECRET>` on `GET /api/mirrors/check` and `/api/cache/warm`. |
| `TMDB_API_KEY` | Recommended | — | TMDB v3 key enabling Movie discovery and regional JustWatch availability. |
| `DEFAULT_STREAMING_REGION` | No | `US` | Default country code for official streaming providers. |
