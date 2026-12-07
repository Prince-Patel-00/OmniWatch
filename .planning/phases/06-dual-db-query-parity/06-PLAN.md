# Phase 6 Plan: Dual-DB Query Parity & Shared Filter Helpers

## Tasks
1. Consolidate `safeJsonParse`, `isSubsequentSeasonTitle`, `SUBSEQUENT_SEASON_PG_REGEX`, and `parseExcludeIds` in `apps/server/src/dbShared.js`, and import them into `apps/server/src/db_neon.js` and `apps/server/src/db.js`.
2. Reuse `hydrateSummaryRow` inside `db.js` (`hydrateCanonicalSummaryBatch`) while preserving optional SQLite fields (`runtimeMinutes`, `voteCount`, `studios`, `networks`, `providers`).
3. Create `tests/cursor_and_parity.test.js` verifying `dbShared.js` codecs/filters, keyset cursor pagination across `GET /api/global/trending`, invalid/cross-sort cursor safety, and server-side `hideInCatalog=true` exclusion.
