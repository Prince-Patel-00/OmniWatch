# Phase 5 Context: Keyset Cursor Pagination & Server-Side Catalog Exclusion

**Decisions:**
- Keep `?page=` & `?excludeIds=` backward compatible for existing API callers and tests while adding `cursor` (`base64url`) + `nextCursor` in `GET /api/global/trending`.
- Cast cursor score comparisons explicitly with `::double precision` in Neon PostgreSQL (`db_neon.js`) per Spike 001 findings (`22P02` fix).
- Pass optional `hideInCatalog=true` when authenticated so `NOT EXISTS (... catalog_items)` filters saved items in SQL before slicing `LIMIT` (avoiding sparse/empty client pages).
- Parse optional Bearer token gently in `globalRoutes.js` so expired tokens fall back to public global browsing without throwing `401`.
