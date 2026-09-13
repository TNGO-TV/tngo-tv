# CP6-C-SO6 — Drive retry controls

Completed one bounded Studios & Operations checkpoint from clean `568bbfc` on `codex/tngo-studios-operations`. Resolve the checkpoint commit with `git log -1 --format=%H -- docs/testing/HANDOFF-CP6-C-SO6.md`.

## Fixed locally

- **SO6-F01, P2:** a concurrent losing retry returned 409 but inserted a second success audit by observing the winner's running/version state. Retry now conditionally inserts its own unique audit before changing items or the run, and gates both updates on that audit inside the same D1 batch. A loser writes neither state nor audit.
- **SO6-F02, P2:** direct retry restarted runs with no retryable failures, although GET disabled that action. The transactional gate now requires at least one retryable failed item.
- **SO6-F03, P2:** retry did not recheck connection eligibility at transaction entry, and its run update could ignore a changed run status. The same gate now checks connected Drive, eligible run status and the version read by this request before any write. Tests also cover retryability changes at transaction entry.

Source change is confined to `retryFailedItems` in `app/api/studio/drive-migration/route.ts`. Success response shapes, optional expectedVersion, token validation and item checkpoint selection are preserved. Unavailable retries return the existing `DRIVE_TRANSFER_VERSION_CONFLICT` 409. No shared helper, auth, schema, migration, Worker, hosting or package changes. Central Command owns integration and publication.

## Evidence

SO5 supplied the actual-handler harness; existing automatic-retry tests establish browser-side selection/backoff policy. SO6 extends the harness with an explicit synthetic token-check substitute while provider/media operations remain forbidden. All migrations run in in-memory SQLite with foreign keys and serialized transactional batches. Owner/configuration/preflight remain substituted. This is local handler/SQL evidence, not hosted D1, real session or Google acceptance.

After correcting fixture source identity/hash constraints and restoring an accidentally broadened SO5 assertion, the 19-test control suite passed 16 and failed 3 before the source fix. The final focused run passes 23 tests: 21 controls plus 2 existing automatic-retry policy checks. Nine added control tests cover stale/missing/ineligible runs, empty/permanent-only failure sets, concurrent retry audits, transaction-entry eligibility changes, audit/item/run rollback, mixed permanent/retryable failures, optional version, preserved counters/bytes, cleared leases/errors, token failure, disconnected status and preflight-conflict reset. Existing upload checkpoint branch evidence is retained; SO6 does not establish real multipart resumption.

The first full verifier passed type-check/lint/build and 312 of 313 tests. One legacy assertion required the old post-update audit SQL text, which caused the duplicate audit. That assertion was removed in favor of the actual-handler concurrency regression; the remaining source/exclusion checks remain. Final full validation passed all 313 tests, type-check, lint and production build; hashes are recorded in [validation evidence](evidence/CP6-C-SO6-validation.json). Lint reports 68 warnings and no errors; existing build warnings remain.

[Cloudflare's D1 batch documentation](https://developers.cloudflare.com/d1/worker-api/d1-database/#batch) establishes sequential transactional execution and rollback on statement failure; the SQLite adapter models that contract.

## Release status, limitations and next checkpoint

A read-only Sites check confirms the same existing Site active at latest version 78, public URL https://tngotv.com. SO6 is local only. No production queries/writes, deployment, account connections, imports restarted, media copied, content published or messages sent. Private defaults, read-only Drive, `01. Strategy` and both excluded Grayboe demand files, test-only Stripe and provider boundaries are preserved. Token checks may perform existing refresh behavior in production; those calls are substituted here. Hosted OAuth consent-denial/cookie/session/replay acceptance and all publication remain with Central Command. Existing off-host, retention, storage and alert dependencies remain open.

Next bounded checkpoint **CP6-C-SO7**: reconcile POST `start` ledger initialization only with existing version-37 tests. Exercise local configuration/token/preflight rejection, first initialization, duplicate/concurrent initialization and audit/item rollback using isolated migrated SQL and synthetic preflight/token fixtures. Keep existing-run start-to-resume behavior within its current contract. Fix demonstrated defects only; do not execute advance, provider transfer or a real import. Preserve all publication/source exclusions, coordinate any shared changes, run applicable checks, save one handoff and stop.
