# Phase 7 Plan: Scheduled Cache Warmer & Cold-Latency Elimination

## Tasks
1. Add `clearResponseCache()` and `warmTrendingCache()` to `apps/server/src/providers/ProviderOrchestrator.js`.
2. Create `apps/server/src/routes/cacheRoutes.js` implementing `GET /warm` and `POST /warm` with optional `CRON_SECRET` verification.
3. Mount `/api/cache` in `apps/server/src/app.js` and add daily cron schedule for `/api/cache/warm` in `vercel.json`.
4. Write `tests/cache_warmer.test.js` covering cache warm execution, second-pass speed, `CRON_SECRET` guard, and `vercel.json` cron config.
