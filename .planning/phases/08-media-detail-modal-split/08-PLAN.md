# Phase 8 Plan: MediaDetailModal Modular Decomposition & Final Verification

## Tasks
1. Create `MediaFranchiseAndWatchBanner.jsx`, `MediaSourcesTab.jsx`, `MediaOverviewTab.jsx`, and `MediaWatchAndTrailersTabs.jsx` under `apps/client/src/components/media-detail/`.
2. Refactor `MediaDetailModal.jsx` to compose the extracted panels cleanly with zero prop/handler regressions.
3. Update `ROADMAP.md`, `REQUIREMENTS.md`, and `STATE.md` to mark Phases 5–8 complete.
4. Run `npm run build`, full `npm test` (against temp `USE_SQLITE=1` server), and live Neon cursor/cache verification.
