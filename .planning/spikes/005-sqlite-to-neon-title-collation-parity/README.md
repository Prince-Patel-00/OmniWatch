---
spike: 005
name: sqlite-to-neon-title-collation-parity
type: standard
verdict: PARTIAL
related: [001]
tags: [collation, sorting, sqlite, postgresql, title_asc]
---

# Spike 005: SQLite-to-Neon `title_asc` Collation Parity

## What This Validates
Measure exact drift between SQL `ORDER BY title ASC` and JavaScript `String.prototype.localeCompare` across all non-subsequent titles in Neon (`cached_media`) and evaluate normalization alternatives (`LOWER(title)`).

## How to Run
```bash
node --env-file=.env .planning/spikes/005-sqlite-to-neon-title-collation-parity/collation_parity.mjs
```

## Investigation Trail
1. Pulled all `1,951` eligible titles ordered by Postgres `ORDER BY title ASC, id ASC` and checked every adjacent pair with JS `.localeCompare()`: found **`81` mismatches** (including `"! EXCLAMATION" > "! [ai-ou]"`, `"BREACH" > "Backrooms"`, `"Attack on Titan Picture Drama" > "Attack on Titan ~Chronicle~"`). Page 1 (`25` items) alone had **`3`** localeCompare violations before `ProviderOrchestrator.applySorting()` re-sorted it.
2. Tested `ORDER BY LOWER(title) ASC, id ASC`: reduced mismatches by **68%** (from **`81` -> `26`**), eliminating case sensitivity gaps (`"BREACH"` vs `"Backrooms"`), leaving only punctuation weighting differences (`'~'`, `' '`, `'['`).

## Results
- **Verdict**: `PARTIAL ⚠` — `ORDER BY title ASC` disagrees with JS `localeCompare` at `81` positions across `1,951` rows (`26` even with `LOWER(title)`). Keep `popularity_desc` as default cursor mode, and for true cross-page `title_asc` stability add a dedicated `sort_title` column or align SQL/JS sort comparison cleanly using stripped lowercase keys.
