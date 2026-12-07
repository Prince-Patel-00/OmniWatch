# Phase 5 Plan: Keyset Cursor Pagination & Server-Side Catalog Exclusion

## Tasks
1. Create `apps/server/src/dbShared.js` with `encodeCursor`, `decodeCursor`, `parseExcludeIds`, `safeJsonParse`, `isSubsequentSeasonTitle`, and `SUBSEQUENT_SEASON_PG_REGEX`.
2. Add keyset cursor filtering (`cursor`) and `excludeCatalogUserId` SQL filtering to `getCachedTrending` in both `apps/server/src/db_neon.js` and `apps/server/src/db.js`, plus pass through `ProviderOrchestrator.getTrending` (with user/cursor-scoped cache key).
3. Update `GET /api/global/trending` in `apps/server/src/routes/globalRoutes.js` to accept `cursor` and `hideInCatalog`, extract optional `userId`, and return `nextCursor`.
4. Update `getTrendingMedia` in `apps/client/src/services/api.js` and cursor tracking (`cursorMapRef`) in `apps/client/src/App.jsx` so forward Global trending pagination uses constant-size cursors instead of unbounded `excludeIds`.
5. Add automated tests for keyset cursor pagination and verify `npm test` + live Neon cursor walk.
