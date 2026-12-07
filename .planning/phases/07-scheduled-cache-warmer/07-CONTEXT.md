# Phase 7 Context: Scheduled Cache Warmer & Cold-Latency Elimination

**Decisions:**
- Add `clearResponseCache()` and `warmTrendingCache()` to [ProviderOrchestrator.js](file:///d:/localProjects/OmniWatch/apps/server/src/providers/ProviderOrchestrator.js) so primary trending feeds (`All`, `Anime`, `Movie`, `Series`) stay warm in both DB and in-memory orchestrator caches.
- Expose `GET|POST /api/cache/warm` under `/api/cache` in [cacheRoutes.js](file:///d:/localProjects/OmniWatch/apps/server/src/routes/cacheRoutes.js), respecting `process.env.CRON_SECRET` identically to `/api/mirrors/check`.
- Register `/api/cache/warm` as `crons[1]` (`0 5 * * *`) in [vercel.json](file:///d:/localProjects/OmniWatch/vercel.json) so `crons[0]` (`/api/mirrors/check`) preserves full compatibility with existing tests.
