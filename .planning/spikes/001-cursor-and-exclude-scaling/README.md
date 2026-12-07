---
spike: 001
name: cursor-and-exclude-scaling
type: standard
verdict: PARTIAL
related: []
tags: [pagination, neon, postgresql, keyset-cursor, excludeIds, scalability]
---

# Spike 001: Cursor Pagination vs. `excludeIds` Scaling

## What This Validates
Given deep Global Discovery pagination across 2,000+ `cached_media` rows in Neon PostgreSQL where the client accumulates seen IDs into `?excludeIds=...`, when paginating past 500–1,000 items, measure the exact HTTP GET URL failure cliff and verify whether PostgreSQL keyset `(sortKey, id)` cursor pagination eliminates URL bloat, latency growth, and duplicates.

## Research

| Approach | Query Mechanism | URL Growth | DB Scaling | Gotchas |
|---|---|---|---|---|
| Client `excludeIds` GET query | `NOT (id = ANY($exclude::text[]))` | `O(N)` (~18.7 B/ID) | Scans + filters larger exclude sets | Hits Node `16,384 B` header cap (`HTTP 431`) at **925 IDs** |
| Pure SQL `OFFSET` | `LIMIT 25 OFFSET N` | Constant | Scans & discards `N` rows | Unstable if rows insert/update mid-scroll |
| Keyset `(sortKey, id)` Cursor | `(COALESCE(popularity_score, -1::double precision), id) < (...)` | Constant (**34–52 B** base64url) | Constant **~71–75 ms** | Requires explicit `::double precision` cast in Neon HTTP SQL |

**Chosen approach:** Keyset cursor tokens (`base64url` of `{ s, i }`) + deterministic tie-breaker `id ASC` (and optional server-side `catalog_items` exclusion via `NOT EXISTS` when `hideInCatalog` is enabled).

## How to Run
```bash
node --env-file=.env .planning/spikes/001-cursor-and-exclude-scaling/benchmark.mjs
```
Open [visualizer.html](./visualizer.html) in a browser (via local static server or directly) to explore the interactive Page Simulator, Neon benchmark table, and forensic event log export.

## What to Expect
- Prints empirical Neon scan counts, HTTP `431` cliff count/byte size, sequential full-walk duplicate count, and per-page latency comparisons.
- Writes full structured metrics and forensic events to `results.json`.

## Observability
Forensic events are logged with ISO timestamps and category tags (`neon-scan`, `page-benchmark`, `keyset-full-walk`, `http-url-cliff`) in `results.json` and inspectable/exportable inside `visualizer.html`.

## Investigation Trail
1. **Initial Keyset Query Attempt**: Ran `(COALESCE(popularity_score, -1) < COALESCE(${cScore}, -1) ...)` against live Neon.
   - **Surprise / Failure**: PostgreSQL threw `NeonDbError: invalid input syntax for type integer: "18.1752"` (`22P02`) because `-1` caused Postgres parameter inference to treat `${cScore}` as `INTEGER` instead of `DOUBLE PRECISION`.
2. **Fix & Re-run**: Added explicit `-1::double precision` and `${cScore}::double precision` casts.
   - Query succeeded across all 1,955 non-subsequent-season `cached_media` rows.
3. **HTTP Header Cliff Measurement**: Sent real HTTP GET requests with real `omni_*` IDs (avg `15.74` chars + `%2C` = ~18.74 encoded bytes/ID) against Node `http.createServer`.
   - `900` IDs (`16,021` bytes) -> `HTTP 200`
   - `925` IDs (`16,375` bytes) -> **Failed with `HTTP 431`** (`nodeMaxHeaderSize: 16384`). That means GET `?excludeIds=` breaks around **Page 38** (at 25/page) on Node alone, and sooner (~Page 17 / 400 IDs = `~7.5 KB`) behind strict 8 KB reverse proxies.
4. **Full Sequential Keyset Walk**: Walked all `1,955` rows in 20 batches of 100 using `(popularity_score, id)` keyset cursor.
   - Covered **1,955 / 1,955** rows in **1,520.7 ms**, **0 duplicates**, and matched `OFFSET` first items identically on Pages `1`, `10`, `25`, `40`, `60`, and `75`.

## Results
- **Verdict**: `PARTIAL ⚠` — Passing `excludeIds` works safely below ~400–900 items (which unblocks the ~100–200 record issue fixed in `7f82891`), **but** is invalidated for full-catalog deep scrolling (crashes with `HTTP 431` at **925 IDs**). Keyset cursor pagination (`34–52 B`, **~71–75 ms** flat, **1,955/1,955** coverage, **0 dupes**) is **VALIDATED** as the production replacement when migrating beyond `excludeIds`.
- **Additional Build Signal**: When `sort = 'title_asc'`, server SQL collation must align with client/test `localeCompare` expectations, and `hideInCatalog` filtering belongs server-side (`NOT EXISTS` against `catalog_items` for authenticated users) so `pageSize = 25` doesn't render sparse/empty pages in [App.jsx](file:///d:/localProjects/OmniWatch/apps/client/src/App.jsx).
