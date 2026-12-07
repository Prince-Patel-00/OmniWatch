# Spike Conventions

Patterns and stack choices established across spike sessions. New spikes follow these unless the question requires otherwise.

## Stack
- **Runtime**: Node.js v22+ ESM (`--env-file=.env` for Neon connection testing).
- **Database**: Neon PostgreSQL (`@neondatabase/serverless`) + SQLite (`node:sqlite`).
- **Interactive UI**: Standalone HTML/CSS/JS viewer (`visualizer.html`) with embedded fallback JSON + `results.json` fetch.

## Structure
- Each spike lives under `.planning/spikes/NNN-name/` with `README.md`, runnable script(s), `results.json`, and `visualizer.html`.

## Patterns
- Always cast nullable float/real literals in Neon SQL parameterized comparisons (e.g., `COALESCE(popularity_score, -1::double precision)` and `${val}::double precision`) to prevent `22P02` integer inference errors.
- Always log forensic events with ISO timestamps (`ts`), `category`, and `message` for reproducible analysis.
