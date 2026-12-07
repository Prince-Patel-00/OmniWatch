---
spike: 004
name: search-and-upcoming-cursor-trgm
type: standard
verdict: PARTIAL
related: [001, 002]
tags: [search, upcoming, cursor-pagination, neon, postgresql]
---

# Spike 004: Search & Upcoming Cursor Scaling

## What This Validates
Measure whether remaining un-cursored endpoints (`/api/global/search` and `/api/global/upcoming` in [globalRoutes.js](file:///d:/localProjects/OmniWatch/apps/server/src/routes/globalRoutes.js)) hit deep-pagination limits like `/api/global/trending` did, and test keyset cursor walks over search result sets.

## How to Run
```bash
node --env-file=.env .planning/spikes/004-search-and-upcoming-cursor-trgm/search_cursor_spike.mjs
```

## Investigation Trail
1. Measured match volumes on `cached_media` via Neon:
   - `q="love"`: `29` matches (`1` page, `228.5 ms`)
   - `q="story"`: `17` matches (`1` page, `73.8 ms`)
   - `q="a"`: **`1,682` matches** — exceeding Spike `001`'s `925`-ID `HTTP 431` ceiling (`wouldExceed925Cliff: true`)!
   - `upcomingEligibleCount`: `515` titles.
2. Executed full keyset cursor walk (`encodeCursor`/`decodeCursor` on `(popularity_score, id)`) across all `1,682` matches for `q="a"`: covered **`1,682 / 1,682`** rows across `34` pages of 50 in `2,893 ms` with `0` gaps.
3. Confirmed `db_neon.searchCachedMedia('a', { limit: 25, page: 12 })` returns `25` items cleanly (post-`7f82891`), though `/api/global/search` and `/api/global/upcoming` routes still accept `?excludeIds=` without `?cursor=` / `nextCursor`.

## Results
- **Verdict**: `PARTIAL ⚠` — Keyset cursor pagination scales search seamlessly across all `1,682` matches, proving the remaining gap is purely wiring `?cursor=` / `nextCursor` into `/api/global/search` and `/api/global/upcoming` (and [App.jsx](file:///d:/localProjects/OmniWatch/apps/client/src/App.jsx)) so broad queries never cross the `925`-ID HTTP cliff.
