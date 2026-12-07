# Getting Started with OmniWatch

## Prerequisites
- **Node.js 22+** (required for built-in `node:sqlite` and `--env-file` support) and **npm**.
- Optional: A [Neon](https://console.neon.tech) PostgreSQL database and/or free [TMDB v3 API key](https://www.themoviedb.org/settings/api).

## Setup Steps

1. **Install dependencies from the monorepo root:**
   ```bash
   npm install
   ```

2. **Create environment configuration:**
   ```bash
   cp .env.example .env
   ```
   - For zero-config offline storage using SQLite (`apps/server/data/omniwatch.db`), set `USE_SQLITE=1` (or omit `DATABASE_URL`).
   - For cloud Neon PostgreSQL storage, set `DATABASE_URL` to your pooled Neon connection string.

3. **Start the client & server in development mode:**
   ```bash
   npm run dev
   ```
   - Vite client runs at `http://localhost:5170` (`apps/client/vite.config.js`).
   - Express server runs at `http://localhost:5000` (`apps/server/src/index.js`).
   - Verify health check at `http://localhost:5000/api/health`.
