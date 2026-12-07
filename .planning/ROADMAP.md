# ROADMAP.md — OmniWatch v2.7 Performance, Keyset Scalability & Architecture Hardening

## Milestones
- ✅ **v2.6 Vercel Cloud Deployment & Serverless Production** — Shipped & Archived ([v2.6-ROADMAP.md](./milestones/v2.6-ROADMAP.md))
- 🚧 **v2.7 Performance, Keyset Scalability & Architecture Hardening** — Active

---

## Phases (v2.7)

- [ ] **Phase 5: Keyset Cursor Pagination & Server-Side Catalog Exclusion** — Replace unbounded `excludeIds` GET query lists with constant-size keyset cursors and server-side catalog filtering.
- [ ] **Phase 6: Dual-DB Query Parity & Shared Filter Helpers** — Unify shared pagination/cursor/filter/hydration helpers across `db.js` and `db_neon.js` with parity unit tests.
- [ ] **Phase 7: Scheduled Cache Warmer & Cold-Latency Elimination** — Add `/api/cache/warm` cron + orchestrator warm-up across core media types with endpoint tests.
- [ ] **Phase 8: MediaDetailModal Modular Decomposition & Final Verification** — Split `MediaDetailModal.jsx` into clean subcomponents and verify full build + test suite.

---

### Phase 5: Keyset Cursor Pagination & Server-Side Catalog Exclusion
**Goal:** Eliminate the `HTTP 431` cliff at 925+ `excludeIds` (proven in Spike 001) and prevent empty/sparse pages when `hideInCatalog` is enabled.
**Requirements:** `REQ-SCALE-01`, `REQ-SCALE-02`, `REQ-SCALE-03`
**Depends on:** None (builds on Spike 001 + `7f82891`)
**Success Criteria:**
  1. `GET /api/global/trending` returns `nextCursor` (`base64url`) and accepts `?cursor=...` for sequential next/prev traversal without duplicate rows or skipped items.
  2. Authenticated callers passing `hideInCatalog=true` filter out `catalog_items` in SQL before slicing `limit` so every full page still returns `limit` unowned items.
  3. Frontend [App.jsx](file:///d:/localProjects/OmniWatch/apps/client/src/App.jsx) & [api.js](file:///d:/localProjects/OmniWatch/apps/client/src/services/api.js) use cursor tokens for forward page progression while preserving backwards-compatible numeric `page` support.

### Phase 6: Dual-DB Query Parity & Shared Filter Helpers
**Goal:** Prevent divergence between `db.js` (SQLite) and `db_neon.js` (Neon PostgreSQL) by consolidating shared normalization, filter parsing, cursor codecs, and summary hydration logic.
**Requirements:** `REQ-DB-01`, `REQ-DB-02`
**Depends on:** Phase 5
**Success Criteria:**
  1. Shared `apps/server/src/dbShared.js` provides tested cursor encode/decode, `isSubsequentSeasonTitle`, `parseExcludeIds`, `safeJsonParse`, and row hydration mappers used by both `db.js` and `db_neon.js`.
  2. Automated unit + parity tests validate cursor encoding/decoding, nullable numeric score ties (`::double precision` safety), and `title_asc` sorting parity.

### Phase 7: Scheduled Cache Warmer & Cold-Latency Elimination
**Goal:** Keep trending categories cache-hot in Neon/SQLite via a dedicated cron-ready cache warming pipeline so cold requests avoid upstream provider latency spikes.
**Requirements:** `REQ-CACHE-01`, `REQ-CACHE-02`
**Depends on:** Phase 6
**Success Criteria:**
  1. `GET|POST /api/cache/warm` warms core categories (`All`, `Anime`, `Movie`, `Series`) safely with idempotency and optional `CRON_SECRET` bearer verification.
  2. `vercel.json` configures scheduled cache warming alongside `/api/mirrors/check` without breaking existing Vercel routing tests.

### Phase 8: MediaDetailModal Modular Decomposition & Final Verification
**Goal:** Decompose the >80 KB `MediaDetailModal.jsx` monolith into clean, maintainable React components without changing UI/UX behavior, and run full end-to-end verification.
**Requirements:** `REQ-UI-01`, `REQ-QA-01`
**Depends on:** Phase 7
**Success Criteria:**
  1. `MediaDetailModal.jsx` delegates hero/metadata, episodes checklist, streaming mirrors grid, and franchise timeline rendering to modular child files under `apps/client/src/components/media-detail/`.
  2. `npm run build` compiles with zero errors and the full test suite (`npm test`) passes with zero failures/skips, plus live Neon checks pass for cursor + keyset pagination.
