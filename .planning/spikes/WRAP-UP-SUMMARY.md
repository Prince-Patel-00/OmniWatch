# Spike Wrap-Up Summary

**Date:** 2026-12-07  
**Spikes processed:** 5  
**Feature areas:** Neon Pagination & Indexing, Serverless & Cache Warming, Search & Collation Parity  
**Skill output:** `./.agent/skills/spike-findings-OmniWatch/`

## Processed Spikes

| # | Name | Type | Verdict | Feature Area |
|---|---|---|---|---|
| 001 | cursor-and-exclude-scaling | standard | PARTIAL | Neon Pagination & Indexing |
| 002 | neon-keyset-index-and-plan-check | standard | PARTIAL | Neon Pagination & Indexing |
| 003 | live-vercel-cold-start-and-warm-probe | standard | VALIDATED | Serverless & Cache Warming |
| 004 | search-and-upcoming-cursor-trgm | standard | PARTIAL | Search & Collation Parity |
| 005 | sqlite-to-neon-title-collation-parity | standard | PARTIAL | Search & Collation Parity |

## Key Findings
- **HTTP GET Scaling Limit**: `?excludeIds=` fails with `HTTP 431` at **925 IDs** (`16,375 B` vs Node `16,384 B` header cap). Keyset cursor tokens stay flat at `34–52 B` (server response wrapper URL `136 B`) and walk `1,955/1,955` rows with `0` duplicates.
- **Neon Query Plans & Casting**: Always cast nullable float comparisons (`-1::double precision`). Current `2,044`-row queries execute in `1.4–3.8 ms` via heap buffer scan (`837` blocks); `pg_trgm` (`1.6`) and `btree_gin` (`1.3`) are available for future scaling.
- **Serverless Timing**: Cold `api/index.js` + Neon `/api/health` is `368.3 ms`, Page 2 cursor trending is `204.8 ms`, warm cache hit is `0.4 ms`, `/api/cache/warm` warms all 4 categories in `380.2 ms`.
- **Remaining Gaps for v2.8**: `/api/global/search` (`q="a"` = `1,682` matches) and `/api/global/upcoming` (`515` titles) still lack cursor pagination, and `ORDER BY title ASC` has `81` `localeCompare` mismatches (`26` with `LOWER(title)`).
