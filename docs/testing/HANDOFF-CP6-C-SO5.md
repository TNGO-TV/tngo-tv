# CP6-C-SO5 — Drive migration status and pause/resume

Completed one bounded Studios & Operations checkpoint from clean `3da25ad` on `codex/tngo-studios-operations`. Resolve this checkpoint commit with `git log -1 --format=%H -- docs/testing/HANDOFF-CP6-C-SO5.md`.

## Release context

The owner reports SO1–SO4 integrated and live, all 292 prior tests passed, and a screenshot showing Drive connected and transfer completed. This task did not inspect that screenshot or independently query production transfer data. A read-only Sites check confirms the existing Site active at latest version 78. Real consent-denial, cookie/session and replay acceptance remains with Central Command. Do not restart the completed import or publish content to test these controls.

## Fixed locally

- **SO5-F01, P2:** `transitionRun` updated status/version before inserting its audit. A forced audit failure returned 503 while leaving the transfer paused. The conditional audit insert and status update now share a D1 batch and the same eligibility predicate. An audit failure leaves the run unchanged; an update failure rolls back the preceding audit. Conflicts write neither.
- **SO5-F02, P2:** the snapshot disabled resume for a disconnected Drive connection or failed items, but direct POST resumed those runs with 200. The same eligibility is now enforced inside both transactional statements, returning the existing `DRIVE_TRANSFER_VERSION_CONFLICT` 409 without changing the paused run or auditing success.
- **SO5-F03, P2:** valid JSON `null` escaped the input handler and threw on `payload.action`. Non-object/array/null action bodies now receive the existing `DRIVE_TRANSFER_ACTION_INVALID` 400.

Source boundary: POST payload validation and `transitionRun` only in `app/api/studio/drive-migration/route.ts`. GET/status rendering and start/advance/retry implementations are unchanged. The new suite, validation JSON, coverage CSV, this handoff and checkpoint register contain the rest of the change. No shared helper, auth, schema, migration, Worker, hosting or package changes. Central Command integrates and owns release. Resume now enforces its already-advertised availability; expected-version optionality and successful response shapes remain unchanged.

## Evidence

Existing `version-37-drive-transfer` and auto-retry tests provided static/SQL and retry-policy evidence, not direct GET/pause/resume handler acceptance. The new actual-handler suite runs all migrations in isolated in-memory SQLite with foreign keys and a transactional D1 adapter. Batches serialize as transactions; [Cloudflare documents sequential transactional batch execution](https://developers.cloudflare.com/d1/worker-api/d1-database/#batch). A synthetic private item uses a migration-seeded permitted channel, without copying or importing media. State totals are deliberately small fixtures and do not represent the production manifest. Real JSON parsing, error normalization and snapshot logic run; identity, configuration and not-started preflight are substituted. Provider/upload functions fail the test if invoked.

After correcting fixture channel setup to match existing migration guards/seeds, the initial ten tests passed six and failed four, reproducing the three defects (two resume cases). The final twelve tests pass, including two additional transaction boundary checks. Covered: owner/same-origin guard invocation, private projection and policy, not-started preview/error sanitization, pause/resume and stale versions, illegal/completed-state transitions, concurrent pause, audit and update rollback, disconnected/failed-item resume denial, connection eligibility change at transaction entry, and malformed/null action bodies.

The required full verifier result and source hashes are in [validation evidence](evidence/CP6-C-SO5-validation.json). Node 22.22.1 Linux; existing locked installation reused; package-lock and Site bindings unchanged. Lint/build warnings are recorded separately from failures.

## Limits and next task

SO5 is local only: no deployment, production writes, account connections, imported bytes, publication or messages. Real owner/session enforcement is not established by the substituted guard. Local SQLite is not hosted D1. A pause does not cancel provider I/O already in flight; this checkpoint establishes persisted controls, not transfer interruption acceptance. Not-started preflight is a fixture; complete canonical preflight remains existing evidence. Hosted OAuth checks remain with Central Command, and prior off-host/retention/alert gates remain with their dependencies.

Next bounded checkpoint **CP6-C-SO6**: reconcile POST `retry` controls in this same owned route with existing retry-policy evidence. Exercise local expected-version conflicts, retryable versus permanent failures, connection and run-state eligibility, audit consistency and concurrent retries with migrated SQL. Keep start/advance and provider transfer execution out of scope. Do not restart imports, connect accounts or publish content. Preserve source exclusions, private defaults, read-only Drive and test-only Stripe. Fix demonstrated defects only, coordinate any shared contract edits, run applicable checks, save one handoff and stop.
