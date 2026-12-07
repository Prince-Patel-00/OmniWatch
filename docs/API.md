# OmniWatch API Reference

Base URL: `/api` (proxied to `http://localhost:5000` in dev; handled by `api/index.js` on Vercel).

## System & Health
- `GET /api/health` — Returns `{ status, service, version, environment, database: { engine, status, latencyMs, error }, timestamp }` (`200` when connected, `503` on failure).
- `GET /api/system/status` — Optional `Bearer` auth. Returns provider availability (`anilist`, `tvmaze`, `kitsu`, `tmdb`) and user catalog summary counts.

## Authentication (`/api/auth`)
- `POST /api/auth/login` — Body `{ email, password }` → `{ success, token, user }`.
- `POST /api/auth/register` — Body `{ email, password, displayName }` → creates isolated tenant user & token.
- `GET /api/auth/me` — Requires `Bearer` token → `{ success, user }`.
- `POST /api/auth/logout` — Acknowledges client token clear.

## Global Discovery (`/api/global`)
- `GET /api/global/trending`
  - Query params: `type` (`All|Anime|Movie|Series`), `sort` (`popularity_desc|rating_desc|release_desc|year_desc|title_asc`), `animeFormat`, `format`, `genre`, `character`, `page`, `limit` (`1..100`, default `25`), `cursor` (opaque `base64url`), `excludeIds`, `hideInCatalog` (`true` + optional `Bearer` token).
  - Returns `{ success, data, count, page, limit, hasMore, nextCursor }`.
- `GET /api/global/upcoming` — Upcoming releases (`page`, `limit`, `type`, `sort`, `animeFormat`, `genre`, `cursor`, `excludeIds`, `hideInCatalog`). Returns `nextCursor`.
- `GET|POST /api/global/search` — Multi-provider search (`q`, `character`, `searchMode`, `mainCharOnly`, `type`, `genre`, `year`, `sort`, `animeFormat`, `page`, `limit`, `cursor`, `excludeIds`, `hideInCatalog`). Client switches to `POST` automatically when `excludeIds` exceeds `2000` chars.
- `GET /api/global/characters` — Lead characters list (`type`, `search`, `limit`).
- `GET /api/global/media/:id` — Full canonical title details, episodes, mirrors, trailers, watch providers.
- `POST /api/global/media/:id/refresh` — Force-refreshes cached title details from upstream providers.
- `POST /api/global/media/:id/sources` — Adds custom mirror source (validates `http:`/`https:` URL).
- `DELETE /api/global/media/:id/sources/:sourceId` — Deletes a custom mirror source.

## Personal Catalog (`/api/catalog`)
- `GET /api/catalog` — Scoped to authenticated user (returns empty list when unauthenticated). Supports `status`, `excludeStatus`, `type`, `sort`, `favorite`, `search`, `character`, `genre`, `animeFormat`, `page`, `limit` (max `500`), `excludeIds`.
- `GET /api/catalog/characters`, `GET /api/catalog/stats`, `GET /api/catalog/recommendations`, `GET /api/catalog/check/:canonicalId` — User-scoped insights and membership checks.
- `GET /api/catalog/backup/export` (requires auth) & `POST /api/catalog/backup/import` (requires auth) — JSON catalog snapshot export/restore.
- `GET|POST|PATCH|DELETE /api/catalog/:id`, `POST /api/catalog/:id/progress`, `POST /api/catalog/:id/batch-progress`, `POST /api/catalog/:id/seasons` — Require `Bearer` token (`requireAuth`).

## Mirrors & Cache (`/api/mirrors`, `/api/cache`)
- `GET /api/mirrors`, `GET /api/mirrors/sources-for-episode`, `POST /api/mirrors`, `PATCH /api/mirrors/:id`, `DELETE /api/mirrors/:id`, `POST /api/mirrors/probe`
- `GET|POST /api/mirrors/check` — Runs mirror domain health checks & auto-migration (`GET` enforces `Bearer ${CRON_SECRET}` when `CRON_SECRET` is set).
- `GET|POST /api/cache/warm` — Pre-warms core trending categories (`types`, `limit`, `upstream`). Enforces `Bearer ${CRON_SECRET}` when `CRON_SECRET` is set.
