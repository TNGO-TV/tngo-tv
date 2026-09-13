# CP6-C-SO17 — Run finalization and stale-count protection

Completed from clean `30f4e9c1343ed574b6a29193a6bd6c9133e3abfb` on `codex/tngo-studios-operations`. Resolve the checkpoint commit with `git log -1 --format=%H -- docs/testing/HANDOFF-CP6-C-SO17.md`. The user authorized multiple checkpoints in this task; each has a separate validated commit and handoff.

## Result and evidence

Fixed SO17-F01 (P2): finalization could mark completed from stale archived totals after an item failed. Fixed SO17-F02 (P2): stale failure totals could mark completed-with-errors after an item became active again. Terminal SQL updates now recheck current canonical-count/archive or failed/no-active eligibility while retaining the running-state guard. Six new tests cover exact-count completion/idempotency, undersized ledgers, failure completion, both stale-count races and a concurrent pause.

Actual POST/finalizeRunStatus with all migrations in local SQLite. Completion fixtures clone synthetic private rows to the real pending-count constant; they do not copy the actual canonical manifest or media and use synthetic byte totals. State changes are injected between count selection and terminal writes. Token/metadata/head/identity prerequisites use existing synthetic fixtures; no provider or storage calls.

Focused evidence: Before fix 84 controls: 82 passed, 2 failed. Final 84 passed; full verifier passed.. Full verifier passed type-check, lint, production build and **376 tests**. Existing lint/build warnings remain. Evidence and source hashes: [validation JSON](evidence/CP6-C-SO17-validation.json).

Source boundary: finalizeRunStatus terminal SQL eligibility/bindings only; tests and checkpoint documents. No shared helpers/auth/schema/migrations/Worker/hosting/package changes. Central Command owns integration and publication.

## Limits and next checkpoint

Does not establish real full-library completion, media integrity or hosted D1/session acceptance. A changed ledger can leave the run running until the next operation reevaluates it; it is no longer prematurely finalized. Earlier advance preflight summary checks and already-attached reconciliation retain prior coverage.

Site identity remains the existing active TNGO Site, latest version 78 at this task's read-only check. Local only: no deployment, production data access or mutation, real provider calls, imports restarted, account connections, content publication or messages. Preserve private defaults, read-only Drive, `01. Strategy` and both excluded Grayboe demand files, and test-only Stripe. Hosted OAuth/session/consent/replay and existing storage/off-host/retention/alert gates remain with Central Command and dependency owners.

Next bounded checkpoint: **CP6-C-SO18 — markItemArchived already-attached reconciliation: matching source/asset/archive identity, blocked-rights versus archived-private state, missing/conflicting evidence and stale lease with local migrated fixtures. No actual attachment, media import, publication or provider calls. Validate and save a separate checkpoint; Central Command owns integration of SO13-SO17 and hosted acceptance.**
