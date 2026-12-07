---
spike: 002
name: neon-keyset-index-and-plan-check
type: standard
verdict: PARTIAL
related: [001]
tags: [neon, postgresql, explain-analyze, indexes, pg_trgm]
---

# Spike 002: Neon Keyset Index & Query Plan Audit

## What This Validates
Given the `v2.7` SQL queries pushed into `cached_media`, inspect actual PostgreSQL `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)` query plans and extension availability (`pg_trgm`, `btree_gin`) on live Neon.

## How to Run
```bash
node --env-file=.env .planning/spikes/002-neon-keyset-index-and-plan-check/analyze_plans.mjs
```

## What to Expect
Outputs table size, active indexes, available extensions, and per-query `EXPLAIN (ANALYZE, BUFFERS)` scan nodes and timing to stdout and `results.json`.

## Investigation Trail
1. Queried `pg_indexes` on `cached_media` (`2,044` rows, `11 MB` total / `6,696 kB` heap / `528 kB` indexes): found only `cached_media_pkey`, `idx_cached_media_popularity` (ASC, single-column), `idx_cached_media_title`, and `idx_cached_media_type`.
2. Queried `pg_available_extensions`: `pg_trgm` (`1.6`) and `btree_gin` (`1.3`) are both available (`installed_version: null`).
3. Tested `EXPLAIN (ANALYZE, BUFFERS)` on all 4 `v2.7` query shapes plus an un-branched direct `ORDER BY popularity_score DESC NULLS LAST LIMIT 25`: every query ran `Limit -> Sort -> Seq Scan(cached_media)` scanning `837` shared heap blocks in `1.43–3.82 ms` execution time (`~71–86 ms` HTTP round-trip).

## Results
- **Verdict**: `PARTIAL ⚠` — Current `1.4–3.8 ms` execution is healthy at `2,044` rows because the entire heap fits in `837` cached buffers, **but** no `pg_trgm` GIN or composite `DESC NULLS LAST, id ASC` expression indexes are active yet. Revisit composite/GIN indexes when `cached_media` crosses ~10k–20k rows.
