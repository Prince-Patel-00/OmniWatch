# OmniWatch Project

**Status:** ACTIVE  
**Current Milestone:** v2.7 Performance, Keyset Scalability & Architecture Hardening  
**Last Updated:** 2026-12-07

## Vision
Scale OmniWatch's Global Discovery, database layer, and frontend architecture so large Neon PostgreSQL catalogs (2,000+ titles and growing) paginate smoothly without URL/offset bottlenecks, stay consistent across SQLite and PostgreSQL, avoid cold-query provider stalls, and maintain clean modular UI components.

## Current State (Post v2.6)
- Deployed on Vercel with Neon Serverless PostgreSQL and local SQLite parity (`113/113` tests passing).
- Post-v2.6 fixes & Spike 001 uncovered key next-wave improvements:
  - `excludeIds` GET query strings hit `HTTP 431` at `925` IDs (`16,375` B), and client-side `hideInCatalog` leaves sparse/empty pages when a full page matches catalog items.
  - `db.js` and `db_neon.js` query divergence causes subtle drift (e.g., `title_asc` collation, `LIMIT` filtering).
  - Cold trending/search queries incur 1.5–3s multi-provider stalls when cache runs short.
  - `MediaDetailModal.jsx` (>80 KB) combines unrelated UI sub-concerns in a single monolith.

## Milestone History
- **v2.5 OmniWatch Core Rebuild:** Multi-tenant authentication, personal catalogs, Watchlist view.
- **v2.6 Vercel Cloud Deployment & Serverless Production:** Shipped ([v2.6-ROADMAP.md](./milestones/v2.6-ROADMAP.md)).
- **v2.7 Performance, Keyset Scalability & Architecture Hardening (Active):** Cursor pagination + server-side catalog exclusion, dual-DB shared query/filter helpers, cache warming + cron sync, and `MediaDetailModal.jsx` decomposition.

## Evolution
This document evolves at phase transitions and milestone boundaries.
