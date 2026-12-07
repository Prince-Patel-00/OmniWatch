# REQUIREMENTS.md — v2.7 Performance, Keyset Scalability & Architecture Hardening

**Milestone:** v2.7 Performance, Keyset Scalability & Architecture Hardening  
**Status:** COMPLETE (100% Verified)  
**Date:** 2026-12-07

---

## Functional & Technical Requirements

### Cursor & Catalog Exclusion (Phase 5)
- [x] **REQ-SCALE-01**: Global trending endpoint (`GET /api/global/trending`) accepts opaque `cursor` (`base64url`) keyset pagination across `popularity_desc`, `rating_desc`, `release_desc`/`year_desc`, and `title_asc`, returning `nextCursor` and `hasMore` while staying backward-compatible with `page`/`excludeIds`.
- [x] **REQ-SCALE-02**: `GET /api/global/trending` (and `ProviderOrchestrator.getTrending`) supports optional authenticated `hideInCatalog=true` server-side filtering against `catalog_items` (`NOT EXISTS` / `NOT IN`) so hidden saved titles never shrink page counts below `limit`.
- [x] **REQ-SCALE-03**: [App.jsx](file:///d:/localProjects/OmniWatch/apps/client/src/App.jsx) switches infinite/page-by-page Global Discovery navigation from linear `excludeIds` lists to `cursor` + `hideInCatalog` so URL length stays flat (`<500B`) past 1,000+ titles.

### Dual-DB Parity (Phase 6)
- [x] **REQ-DB-01**: Shared helpers in `apps/server/src/dbShared.js` centralize `isSubsequentSeasonTitle`, `safeJsonParse`, `parseExcludeIds`, `encodeCursor`/`decodeCursor`, `hydrateSummaryRow`, and normalization across both `db.js` and `db_neon.js`.
- [x] **REQ-DB-02**: Cross-driver contract tests verify identical filtering, cursor continuity (`::double precision` safe on Neon), and `title_asc` stability across SQLite and shared helpers.

### Cache Warming & Latency (Phase 7)
- [x] **REQ-CACHE-01**: Authenticated/cron endpoint `GET|POST /api/cache/warm` pre-populates trending media across primary types (`All`, `Anime`, `Movie`, `Series`) and clears stale in-memory caches cleanly.
- [x] **REQ-CACHE-02**: Scheduled cron job added to `vercel.json` (respecting `CRON_SECRET` when configured, reusing safe cron pattern from `/api/mirrors/check`), plus automated tests covering cache warm responses.

### Modular UI & Verification (Phase 8)
- [x] **REQ-UI-01**: Split [MediaDetailModal.jsx](file:///d:/localProjects/OmniWatch/apps/client/src/components/MediaDetailModal.jsx) (>80 KB) into cohesive subcomponents (`MediaFranchiseAndWatchBanner.jsx`, `MediaSourcesTab.jsx`, `MediaOverviewTab.jsx`, `MediaWatchAndTrailersTabs.jsx`) while preserving every prop, keyboard handler, toast/error state, and watch-progress interaction.
- [x] **REQ-QA-01**: Production `npm run build` succeeds cleanly and the full regression suite passes (`120/120`, `0` failures, `0` skipped), plus live Neon checks pass for cursor pagination, catalog exclusion, and cache warming.

---

## Traceability

| Req ID | Phase | Status |
|---|---|---|
| REQ-SCALE-01, REQ-SCALE-02, REQ-SCALE-03 | Phase 5 | Complete |
| REQ-DB-01, REQ-DB-02 | Phase 6 | Complete |
| REQ-CACHE-01, REQ-CACHE-02 | Phase 7 | Complete |
| REQ-UI-01, REQ-QA-01 | Phase 8 | Complete |
