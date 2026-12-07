# ROADMAP.md — OmniWatch v2.7 Performance, Keyset Scalability & Architecture Hardening

## Milestones
- ✅ **v2.6 Vercel Cloud Deployment & Serverless Production** — Shipped & Archived ([v2.6-ROADMAP.md](./milestones/v2.6-ROADMAP.md))
- ✅ **v2.7 Performance, Keyset Scalability & Architecture Hardening** — Complete & Verified

---

## Phases (v2.7)

- [x] **Phase 5: Keyset Cursor Pagination & Server-Side Catalog Exclusion** — Replace unbounded `excludeIds` GET query lists with constant-size keyset cursors and server-side catalog filtering.
- [x] **Phase 6: Dual-DB Query Parity & Shared Filter Helpers** — Unify shared pagination/cursor/filter/hydration helpers across `db.js` and `db_neon.js` with parity unit tests.
- [x] **Phase 7: Scheduled Cache Warmer & Cold-Latency Elimination** — Add `/api/cache/warm` cron + orchestrator warm-up across core media types with endpoint tests.
- [x] **Phase 8: MediaDetailModal Modular Decomposition & Final Verification** — Split `MediaDetailModal.jsx` into clean subcomponents and verify full build + test suite.

---

### Phase 5: Keyset Cursor Pagination & Server-Side Catalog Exclusion
**Goal:** Eliminate the `HTTP 431` cliff at 925+ `excludeIds` (proven in Spike 001) and prevent empty/sparse pages when `hideInCatalog` is enabled.
**Requirements:** `REQ-SCALE-01`, `REQ-SCALE-02`, `REQ-SCALE-03`
**Depends on:** None (builds on Spike 001 + `7f82891`)

### Phase 6: Dual-DB Query Parity & Shared Filter Helpers
**Goal:** Prevent divergence between `db.js` (SQLite) and `db_neon.js` (Neon PostgreSQL) by consolidating shared normalization, filter parsing, cursor codecs, and summary hydration logic.
**Requirements:** `REQ-DB-01`, `REQ-DB-02`
**Depends on:** Phase 5

### Phase 7: Scheduled Cache Warmer & Cold-Latency Elimination
**Goal:** Keep trending categories cache-hot in Neon/SQLite via a dedicated cron-ready cache warming pipeline so cold requests avoid upstream provider latency spikes.
**Requirements:** `REQ-CACHE-01`, `REQ-CACHE-02`
**Depends on:** Phase 6

### Phase 8: MediaDetailModal Modular Decomposition & Final Verification
**Goal:** Decompose the >80 KB `MediaDetailModal.jsx` monolith into clean, maintainable React components without changing UI/UX behavior, and run full end-to-end verification.
**Requirements:** `REQ-UI-01`, `REQ-QA-01`
**Depends on:** Phase 7
