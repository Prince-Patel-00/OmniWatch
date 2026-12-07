---
spike: 003
name: live-vercel-cold-start-and-warm-probe
type: standard
verdict: VALIDATED
related: [001, 002]
tags: [vercel, serverless, cold-start, neon, cache-warm]
---

# Spike 003: Serverless Cold-Start & Warm Probe (`api/index.js` -> Neon)

## What This Validates
Measure cold ESM boot + `ensureDB()` + Neon latency versus warm handler reuse, keyset cursor `GET /api/global/trending`, server-side `hideInCatalog=true`, and `/api/cache/warm` through `api/index.js`.

## How to Run
```bash
node --env-file=.env .planning/spikes/003-live-vercel-cold-start-and-warm-probe/probe_serverless.mjs
```

## What to Expect
Runs a cold child-process serverless invocation (`GET /api/health` in `NODE_ENV=production` checking Neon) followed by warm sequential handler checks and writes telemetry to `results.json`.

## Investigation Trail
1. Tested cold subprocess startup with `api/index.js`: hit a stdout JSON parsing collision with `[DB] Initializing...` and `morgan('dev')`; isolated subprocess telemetry via explicit `COLD_JSON:` prefix cleanly.
2. Recorded cold subprocess `/api/health`: **`368.3 ms`** inside handler (`869.4 ms` including Node process spawn), returning `"status": "ok"` and `"engine": "Neon Serverless PostgreSQL"`.
3. Warm sequential invocations inside the same handler:
   - `GET /api/health`: `294.1 ms`
   - `GET /api/global/trending?limit=25&hideInCatalog=true`: `421.2 ms` (first hit, `nextCursor` = `80 B`) -> `0.4 ms` on warm in-memory hit
   - Page 2 `?cursor=...&hideInCatalog=true`: `204.8 ms` with total URL length `136 B`
   - `GET /api/cache/warm?types=All,Anime,Movie,Series&limit=15`: `380.2 ms` total across all 4 categories.

## Results
- **Verdict**: `VALIDATED ✓` — Serverless cold-start bootstrap completes under ~370 ms handler time, warm trending cache responds in `0.4 ms`, keyset cursor Page 2 completes in `204.8 ms` (`136 B` URL), and `/api/cache/warm` populates all 4 core categories in `380.2 ms`. *(Note: measured via direct `api/index.js` invocation against live Neon; live edge proxy probes require a deployed `.vercel.app` host URL.)*
