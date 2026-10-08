# Credit source transport and atomic checkout receipt checks

The captured native credit allocation preview and preparation now run through the fixed Odoo JSON-2 and Stripe GET transports using synthetic HTTP responses. Credit-only accounting models, receipt fields and recovery searches require the configured credit descriptor. Recovery searches bind company 1, the original invoice and the deterministic credit reference. The private receipt budget is bounded at 2 MiB; ordinary reads retain the lower limit. Ten transport checks pass; type checking and focused lint pass.

Five checkout predecessor-receipt race cases failed before correction: receipt removal before lease, dispatch, result save, replay, and the caller's paid transition. Exact paired audit/outbox receipt guards now run in the same atomic batches as state transitions and payment completion. The native result-save race retains the uncertain lease. All 22 focused checkout tests pass. Both failing and passing logs are preserved.

Eight independent SQLite credit schema checks pass, covering exact parent binding, succeeded/no-lease prerequisite, paid source version, phase/review retention, immutable intent, bounded JSON/hash pairs, and later provider failure retention. Reapplying migration 0068 after removing only its empty fixture table leaves all 35 original refund columns and the exact paired refund receipts unchanged.

These are source and isolated acceptance checks. No native tenant action or production deployment occurred. Original acceptance remains 8/15; no acceptance criteria were changed.
