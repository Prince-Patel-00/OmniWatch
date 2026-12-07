# Milestones

## v2.7 — Performance, Keyset Scalability & Architecture Hardening
- **Status:** Shipped & Archived (2026-12-07)
- **Phases:** 5–8 (`phases/05-*`–`phases/08-*`)
- **Highlights:** Keyset cursor pagination (`trending`, `upcoming`, `search`) + `POST /api/global/search` overflow guard, server-side `hideInCatalog`, Neon composite & `pg_trgm` GIN indexes, `dbShared.js` dual-DB parity, daily `/api/cache/warm` cron, modular `MediaDetailModal.jsx` panels, `122/122` tests passing.
- **Archives:** [v2.7-ROADMAP.md](./milestones/v2.7-ROADMAP.md) · [v2.7-REQUIREMENTS.md](./milestones/v2.7-REQUIREMENTS.md)

## v2.6 — Vercel Cloud Deployment & Serverless Production
- **Status:** Shipped & Archived (2026-10-09)
- **Phases:** 1–4 (`phases/1`–`phases/4`)
- **Highlights:** Neon Serverless PostgreSQL + SQLite dual-driver isolation, `vercel.json` SPA/serverless routing, `/api/health`, JWT/SSRF security hardening, `113/113` tests passing.
- **Archives:** [v2.6-ROADMAP.md](./milestones/v2.6-ROADMAP.md) · [v2.6-REQUIREMENTS.md](./milestones/v2.6-REQUIREMENTS.md)

## v2.5 — OmniWatch Core Rebuild
- **Status:** Shipped
- **Highlights:** Multi-tenant user authentication, personal catalog isolation, dedicated Watchlist view, pagination, and character search.
