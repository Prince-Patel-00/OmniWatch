# Spike Manifest

## Idea
Explore high-scale data delivery, database dialect parity, serverless performance, and cold-latency elimination for OmniWatch across Neon PostgreSQL + Vercel serverless deployments.

## Requirements
- Must preserve compatibility across local SQLite (`db.js`) and cloud Neon PostgreSQL (`db_neon.js`).
- Deep pagination on `2,000+` cached titles must not truncate records or hit proxy/HTTP URL limits (`HTTP 431`/`414`).
- Must cast nullable float/real literals (`::double precision`) explicitly in Neon SQL parameterized comparisons to prevent Postgres `22P02` integer inference errors.
- Serverless API invocations (`api/index.js`) should isolate boot logs cleanly and keep warm cache paths under `~300ms`.

## Spikes

| # | Name | Type | Validates | Verdict | Tags |
|---|---|---|---|---|---|
| 001 | cursor-and-exclude-scaling | standard | Deep scroll URL cliff (`excludeIds`) vs keyset cursor pagination across 1,955 Neon rows | PARTIAL | pagination, neon, keyset-cursor, excludeIds |
| 002 | neon-keyset-index-and-plan-check | standard | Neon `EXPLAIN (ANALYZE, BUFFERS)` query plans & extension availability (`pg_trgm`, `btree_gin`) | PARTIAL | neon, postgresql, explain-analyze, indexes, pg_trgm |
| 003 | live-vercel-cold-start-and-warm-probe | standard | Cold vs warm `api/index.js` + Neon latency, keyset Page 2, `hideInCatalog`, and `/api/cache/warm` | VALIDATED | vercel, serverless, cold-start, neon, cache-warm |
| 004 | search-and-upcoming-cursor-trgm | standard | Search & upcoming pagination scale past 925 matches + keyset search cursor feasibility | PARTIAL | search, upcoming, cursor-pagination, neon, postgresql |
| 005 | sqlite-to-neon-title-collation-parity | standard | SQL `ORDER BY title ASC` vs JS `localeCompare` mismatches across 1,951 Neon rows | PARTIAL | collation, sorting, sqlite, postgresql, title_asc |
