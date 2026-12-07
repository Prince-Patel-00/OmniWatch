# Spike Manifest

## Idea
Explore high-scale data delivery, database dialect parity, and cold-latency elimination for OmniWatch across Neon PostgreSQL + Vercel serverless deployments.

## Requirements
- Must preserve compatibility across local SQLite (`db.js`) and cloud Neon PostgreSQL (`db_neon.js`).
- Deep pagination on `2,000+` cached titles must not truncate records or hit proxy/HTTP URL limits (`HTTP 431`/`414`).
- Must surface `popularity_score` tie-handling (`::double precision` in Postgres) without runtime type errors.

## Spikes

| # | Name | Type | Validates | Verdict | Tags |
|---|---|---|---|---|---|
| 001 | cursor-and-exclude-scaling | standard | Deep scroll URL cliff (`excludeIds`) vs keyset cursor pagination across 1,955 Neon rows | PARTIAL | pagination, neon, keyset-cursor, excludeIds |
