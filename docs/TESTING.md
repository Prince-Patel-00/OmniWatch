# Testing & Verification

OmniWatch uses the native Node.js test runner (`node:test`) executed sequentially (`--test-concurrency=1`) so SQLite WAL writes and integration state stay isolated.

## Running the Full Test Suite
API integration suites target `http://localhost:5000/api`. Start a local server (recommended with `USE_SQLITE=1` so live Neon production records are untouched), then run `npm test`:

```powershell
# PowerShell (local SQLite server + test runner)
$env:USE_SQLITE = '1'; $env:PORT = '5000'
$proc = Start-Process -FilePath 'node' -ArgumentList 'apps/server/src/index.js' -PassThru -WindowStyle Hidden
try { npm test } finally { Stop-Process -Id $proc.Id -Force }
```

## Suite Breakdown (`tests/*.test.js` — 19 test files, 120 test cases)
- **Cursor, DB & Driver Parity**: `cursor_and_parity.test.js`, `database.test.js`, `pagination.test.js`, `serverless_db_driver.test.js`
- **API, Cache & Vercel Routing**: `api_routes.test.js`, `cache_warmer.test.js`, `vercel_routing.test.js`, `user_auth_catalog.test.js`
- **Providers, Deduplication & Mirrored Domains**: `provider_adapters.test.js`, `orchestrator_dedup.test.js`, `mirror_registry.test.js`, `unified_seasons_mirrors.test.js`, `peachify_streaming.test.js`
- **Search, Filters & End-to-End Flows**: `character_search.test.js`, `filters_and_sorting.test.js`, `seasons_completion.test.js`, `seasons_multi_count.test.js`, `modern_insights_recommendations.test.js`, `end_to_end_scenarios.test.js`

> **Note:** Integration tests in `api_routes.test.js`, `character_search.test.js`, and `end_to_end_scenarios.test.js` make live requests to public metadata providers (AniList/TVMaze/Kitsu) when cache entries are missing and require internet access.
