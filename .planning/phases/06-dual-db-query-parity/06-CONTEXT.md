# Phase 6 Context: Dual-DB Query Parity & Shared Filter Helpers

**Decisions:**
- Remove duplicate implementations of `safeJsonParse`, `isSubsequentSeasonTitle`, `SUBSEQUENT_SEASON_PG_REGEX`, and `parseExcludeIds` from [db.js](file:///d:/localProjects/OmniWatch/apps/server/src/db.js) and [db_neon.js](file:///d:/localProjects/OmniWatch/apps/server/src/db_neon.js), re-exporting `isSubsequentSeasonTitle` from [dbShared.js](file:///d:/localProjects/OmniWatch/apps/server/src/dbShared.js) so external callers remain unaffected.
- Use `hydrateSummaryRow` from `dbShared.js` inside `db.js`'s `hydrateCanonicalSummaryBatch` (extending with SQLite's extra cached summary metadata) and inside `db_neon.js`'s `getCachedTrending`.
- Add dedicated cross-driver parity + cursor codec unit tests in `tests/cursor_and_parity.test.js`.
