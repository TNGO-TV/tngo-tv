# CP6-C-SO7 — Start-ledger initialization acceptance

Completed from clean `6b04cbf42eedcc099df5c932226b082f3043dc97` on `codex/tngo-studios-operations`. Resolve the checkpoint commit with `git log -1 --format=%H -- docs/testing/HANDOFF-CP6-C-SO7.md`. The user authorized three checkpoints in this task; each has a separate validated commit and handoff.

## Result and evidence

No application defect demonstrated. Added six actual-handler tests: first private initialization and idempotent repeats; concurrent initialization; configuration/token/preflight rejection; item/audit rollback; existing ready/paused resume gates; terminal-run no-op. Existing version-37 set-based SQL and canonical exclusion tests remain intact.

Actual POST handler, JSON and snapshot logic; all migrations in in-memory SQLite with foreign keys and serialized transactional D1 batches. The preflight returns one synthetic matching private media row, not the full production manifest; run totals continue using production constants. Identity/configuration/token/preflight are substituted. Provider/media transfer calls forbidden. Concurrency produces expected duplicate-insert diagnostic output while both callers observe the single committed ledger.

Focused evidence: 27 control tests passed; full verifier 319 passed. Full verifier passed type-check, lint, production build and **319 tests**. Existing lint/build warnings remain. Evidence and source hashes: [validation JSON](evidence/CP6-C-SO7-validation.json).

Source boundary: Tests only: tests/drive-migration-controls.integration.test.mjs plus checkpoint documents. No shared helpers/auth/schema/migrations/Worker/hosting/package changes. Central Command owns integration and publication.

## Limits and next checkpoint

Local SQL acceptance only; canonical preflight itself, real token refresh, hosted D1/session acceptance and full production-size initialization are not established. Start does not execute advance or transfer bytes.

Site identity remains the existing active TNGO Site, latest version 78 at this task's read-only check. Local only: no deployment, production data access or mutation, real provider calls, imports restarted, account connections, content publication or messages. Preserve private defaults, read-only Drive, `01. Strategy` and both excluded Grayboe demand files, and test-only Stripe. Hosted OAuth/session/consent/replay and existing storage/off-host/retention/alert gates remain with Central Command and dependency owners.

Next bounded checkpoint: **CP6-C-SO8 — advance lease and failure controls only: missing/non-running states, active/stale leases, claim races, failure persistence and rollback with synthetic token failures. Fix demonstrated defects, keep provider/media calls forbidden, validate and commit separately.**
