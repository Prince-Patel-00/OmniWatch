# OmniWatch Architecture

OmniWatch is an npm workspaces monorepo (`apps/*`, `packages/*`) structured to run seamlessly both locally (Node + Vite) and in serverless production (Vercel + Neon PostgreSQL).

## High-Level Data Flow

```text
React SPA (apps/client, Vite 6)
  │  fetch / authFetch (/api/*)
  ▼
Express Router (apps/server/src/app.js) ◄── api/index.js (Vercel wrapper)
  ├── /api/auth/*     (authRoutes.js   -> auth.js scrypt + HS256 JWT)
  ├── /api/global/*   (globalRoutes.js -> ProviderOrchestrator.js)
  ├── /api/catalog/*  (catalogRoutes.js -> user-scoped SQL queries)
  ├── /api/mirrors/*  (mirrorRoutes.js -> mirrorHealthService.js)
  ├── /api/cache/*    (cacheRoutes.js  -> warmTrendingCache cron)
  └── /api/system/*   (systemRoutes.js) + /api/health
        │
        ├──► Database Layer (isNeon() switch in db.js)
        │      ├── Local SQLite (USE_SQLITE=1 / no DATABASE_URL) -> node:sqlite WAL
        │      ├── Cloud Neon (DATABASE_URL set) -> db_neon.js (@neondatabase/serverless)
        │      └── Shared Helpers -> dbShared.js (cursors, filters, hydration)
        │
        └──► ProviderOrchestrator (90s response cache + multi-provider dedup)
               ├── AniListProvider
               ├── TVMazeProvider
               ├── KitsuProvider
               └── TMDBProvider (optional via TMDB_API_KEY)
```

## Key Architectural Decisions

1. **Dual Database Parity (`db.js`, `db_neon.js`, `dbShared.js`)**:
   - `db.js` lazily loads `node:sqlite` only when running in local SQLite mode so Vercel serverless environments never fail on native bindings.
   - `dbShared.js` centralizes keyset cursor encoding/decoding (`base64url` of `{ sort, v, id }`), subsequent-season regex exclusion, `excludeIds` parsing, and summary card hydration across both SQLite and PostgreSQL.
2. **Scalable Global Pagination**:
   - `GET /api/global/trending` pushes `type`, `format`, `genre`, `excludeIds`, server-side `hideInCatalog` (`NOT EXISTS`), and keyset cursor comparisons directly into SQL before `LIMIT`.
   - `ProviderOrchestrator.getTrending` keys its 90s response cache by query parameters including `cursor` and `excludeCatalogUserId` to keep multi-tenant filtering isolated.
3. **Modular UI (`apps/client/src/components/media-detail/`)**:
   - `MediaDetailModal.jsx` delegates tab & banner rendering to `MediaFranchiseAndWatchBanner.jsx`, `MediaSourcesTab.jsx`, `MediaOverviewTab.jsx`, and `MediaWatchAndTrailersTabs.jsx`.
