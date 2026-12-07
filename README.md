# OmniWatch

> **Personal Entertainment Hub & Multi-Tenant Watch Tracker**  
> Discover Anime, Movies, and TV/Web Series with multi-provider deduplication, keyset cursor pagination, mirror health checks, and dual SQLite / Neon Serverless PostgreSQL persistence.

---

## ✨ Features

### 1. 🌍 Global Discovery Engine
- **Universal Multi-Provider Search**: Debounced title & character search across **Anime**, **Movies**, and **TV Series** powered by **AniList GraphQL**, **TVMaze**, **Kitsu**, and **TMDB**.
- **Keyset Cursor Pagination & Server Filtering**: `GET /api/global/trending` uses compact `base64url` keyset cursors (`nextCursor`), SQL-pushed filters, and optional server-side `hideInCatalog=true` exclusion against authenticated catalogs.
- **Entity Deduplication & Canonical Mapping**: Merges cross-provider records into canonical entries and separates subsequent seasons.
- **Next Episode Countdowns & Official Streaming**: Live countdowns for airing shows, official JustWatch region availability, and `youtube-nocookie.com` trailers.

### 2. 📚 Personal Catalog & Multi-Tenant Auth
- **Dual Database Support**: Transactional **Neon Serverless PostgreSQL** (`@neondatabase/serverless`) in production/cloud and lazy-loaded **SQLite WAL** (`node:sqlite`, or `USE_SQLITE=1`) for zero-config local development.
- **Account Isolation**: HMAC-SHA256 (`HS256`) JWT authentication with per-user catalogs (`catalog_items`, `catalog_episode_progress`).
- **Granular Tracking**: Statuses (`Want to Watch`, `Watching`, `Completed`, `On Hold`, `Dropped`, `Rewatching`), episode checkmarks, batch season completion, 1–10 ratings, private notes, and JSON backup export/restore.

### 3. ⚡ Mirror Health & Cache Warming
- **Dynamic Mirror Health Registry**: Auto-migrates offline mirror domains and probes candidate domains (`GET|POST /api/mirrors/check`, `/api/mirrors/probe`).
- **Scheduled Cache Warming**: `GET|POST /api/cache/warm` pre-warms core trending feeds (`All`, `Anime`, `Movie`, `Series`) and clears stale in-memory caches.

---

## 🛠️ Tech Stack

- **Frontend**: React, Vite (`apps/client`, port `5170`), Tailwind CSS, Lucide Icons.
- **Backend**: Node.js 22+ ESM, Express (`apps/server`, port `5000`), Vercel serverless wrapper (`api/index.js`).
- **Databases**: Neon Serverless PostgreSQL (`apps/server/src/db_neon.js`) & `node:sqlite` (`apps/server/src/db.js`) with shared helpers (`apps/server/src/dbShared.js`).

---

## 🚀 Quick Start

```bash
npm install
cp .env.example .env
# Edit .env (set DATABASE_URL for Neon, or set USE_SQLITE=1 for local SQLite)
npm run dev
```

- **Frontend UI**: `http://localhost:5170` (Vite proxies `/api` to `http://localhost:5000`)
- **Backend API**: `http://localhost:5000/api/health`
- **Production Build**: `npm run build`
- **Test Suite**: `npm test` (with `USE_SQLITE=1` server running on port `5000`)

---

## 📁 Repository Structure

```text
OmniWatch/
├── api/
│   └── index.js                      # Vercel Serverless Express entry point
├── apps/
│   ├── client/                       # Vite + React SPA (port 5170)
│   │   ├── src/components/           # UI components & media-detail/ panels
│   │   ├── src/services/api.js       # Client REST + authFetch service
│   │   └── src/App.jsx               # Dual workspace state & cursor pagination
│   └── server/
│       ├── src/
│       │   ├── app.js                # Express app, ensureDB middleware, /api/health
│       │   ├── index.js              # Local HTTP server entry point
│       │   ├── auth.js               # Salted scrypt passwords & HS256 JWT
│       │   ├── db.js / db_neon.js    # SQLite & Neon Postgres data layers
│       │   ├── dbShared.js           # Shared cursor codec, filters & hydration
│       │   ├── providers/            # AniList, TVMaze, Kitsu, TMDB, Orchestrator
│       │   ├── routes/               # auth, global, catalog, system, mirrors, cache
│       │   └── services/             # mirrorHealthService.js
│       └── data/                     # Local SQLite database (gitignored)
├── docs/                             # Verified project documentation
├── packages/shared/                  # Shared status/genre/mirror constants & helpers
├── tests/                            # Node test suites (tests/*.test.js)
├── vercel.json                       # Build, SPA/API rewrites & daily Vercel crons
├── .env.example                      # Environment variable template
└── VERCEL_DEPLOYMENT.md              # Step-by-step Vercel + Neon deployment guide
```

---

## 📖 Documentation

- [Architecture](file:///d:/localProjects/OmniWatch/docs/ARCHITECTURE.md) · [API Reference](file:///d:/localProjects/OmniWatch/docs/API.md) · [Getting Started](file:///d:/localProjects/OmniWatch/docs/GETTING-STARTED.md)
- [Development](file:///d:/localProjects/OmniWatch/docs/DEVELOPMENT.md) · [Testing](file:///d:/localProjects/OmniWatch/docs/TESTING.md) · [Configuration](file:///d:/localProjects/OmniWatch/docs/CONFIGURATION.md)
- [Vercel Deployment Guide](file:///d:/localProjects/OmniWatch/VERCEL_DEPLOYMENT.md)
