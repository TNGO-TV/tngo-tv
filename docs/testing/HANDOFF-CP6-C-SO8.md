# CP6-C-SO8 — Advance lease and failure ownership

Completed from clean `d302108403f20f3e94a9e399da348ce3f8781fd9` on `codex/tngo-studios-operations`. Resolve the checkpoint commit with `git log -1 --format=%H -- docs/testing/HANDOFF-CP6-C-SO8.md`. The user authorized three checkpoints in this task; each has a separate validated commit and handoff.

## Result and evidence

Fixed SO8-F01 (P2): a failure from an operation whose lease was replaced still paused/versioned the run. Fixed SO8-F02 (P2): a late failure overwrote a cancelled run as paused. The failure batch now updates the run before clearing the item claim, requiring both the current lease and running run status. Item failure and finally-cleanup remain lease-scoped. Added six tests for missing/non-running states, fresh/stale leases, replaced claims, terminal-state races, DB rollback and exclusive claims during a pending operation.

Actual POST handler and migrated SQLite with serialized transactional D1 batches. Synthetic token failures exercise preflight entry and failure persistence; no metadata/media/provider calls. Existing identity/configuration/preflight substitutes retained. Lease replacement and cancellation are injected during the pending token step to model a late result.

Focused evidence: Before fix 33 tests: 31 passed, 2 failed. After fix all 33 passed; full verifier 325 passed.. Full verifier passed type-check, lint, production build and **325 tests**. Existing lint/build warnings remain. Evidence and source hashes: [validation JSON](evidence/CP6-C-SO8-validation.json).

Source boundary: advanceMigration failure persistence batch only in app/api/studio/drive-migration/route.ts; control integration tests and checkpoint documents. No shared helpers/auth/schema/migrations/Worker/hosting/package changes. Central Command owns integration and publication.

## Limits and next checkpoint

Does not establish hosted D1 or real provider in-flight cancellation. A current claim can still record its item failure after a run is cancelled; it cannot change the terminal run decision. Connection reauthorization helper behavior and successful transfer branches are outside this checkpoint. No audit event type added.

Site identity remains the existing active TNGO Site, latest version 78 at this task's read-only check. Local only: no deployment, production data access or mutation, real provider calls, imports restarted, account connections, content publication or messages. Preserve private defaults, read-only Drive, `01. Strategy` and both excluded Grayboe demand files, and test-only Stripe. Hosted OAuth/session/consent/replay and existing storage/off-host/retention/alert gates remain with Central Command and dependency owners.

Next bounded checkpoint: **CP6-C-SO9 — source-preflight persistence only: valid metadata pinning and orientation; invalid identity/checksum/exclusions; stale lease or conflicting pins; atomic audit rollback using synthetic metadata and real validation/hash helpers. No media transfer or provider calls. Fix demonstrated defects, validate, save handoff and commit.**
