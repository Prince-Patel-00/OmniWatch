# Development Guide

## Workspace Commands
From the repository root ([package.json](file:///d:/localProjects/OmniWatch/package.json)):

- `npm run dev` — Runs Express server (`apps/server`) and Vite client (`apps/client`) concurrently.
- `npm run dev:server` — Runs backend server only.
- `npm run dev:client` — Runs Vite dev server only (`http://localhost:5170`, proxying `/api` to `http://localhost:5000`).
- `npm run build` — Compiles the Vite SPA production bundle into `apps/client/dist`.
- `npm test` — Runs `node --test --test-concurrency=1 tests/*.test.js`.

## Key Modules & Conventions

- **Dual-Database Parity**: Query/filter helpers (`encodeCursor`, `decodeCursor`, `parseExcludeIds`, `safeJsonParse`, `isSubsequentSeasonTitle`, `hydrateSummaryRow`) live in [dbShared.js](file:///d:/localProjects/OmniWatch/apps/server/src/dbShared.js) so SQLite ([db.js](file:///d:/localProjects/OmniWatch/apps/server/src/db.js)) and Neon PostgreSQL ([db_neon.js](file:///d:/localProjects/OmniWatch/apps/server/src/db_neon.js)) stay aligned.
- **PostgreSQL Typed Parameters**: When writing parameterized numeric comparisons in Neon tagged templates, cast literal fallbacks (e.g. `-1::double precision` and `${val}::double precision`) to prevent Postgres `22P02` integer type inference errors.
- **Shared Package (`packages/shared`)**: Constants, mirror defaults, watch statuses, and title normalizers shared between client and server live in `@omniwatch/shared`.
- **Detail Modal Subcomponents**: Keep modal sub-panels modular under `apps/client/src/components/media-detail/`.
