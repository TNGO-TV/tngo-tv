# CP6-C-SO15 — Archive identity transaction consistency

Completed from clean `c949cf9373f3b3271cccdb1ff00de819711a6fcb` on `codex/tngo-studios-operations`. Resolve the checkpoint commit with `git log -1 --format=%H -- docs/testing/HANDOFF-CP6-C-SO15.md`. The user authorized three checkpoints in this task; each has a separate validated commit and handoff.

## Result and evidence

Fixed SO15-F01 (P2): asset/upload eligibility conflicts allowed the item hash, other target hashes and a success audit to commit before the handler reported mismatch. The first transactional item update now requires all asset/upload identity targets to be eligible; downstream writes/audit depend on that accepted item pin. Seven tests cover successful identity recording, object-generation mismatch, ordered part evidence, asset conflicts, upload eligibility changes, audit rollback and stale leases.

Actual POST/recordValidatedArchiveIdentity, real source/hash helpers, migrated SQLite, synthetic R2 head and preverified part ledger. No object download, R2 access or actual rehash. The initial ledger test tried to mutate immutable evidence; corrected to seed invalid fixtures at insertion without disabling guards.

Focused evidence: After fixture correction: 73 controls, 71 passed and 2 failed before fix. Final 73 passed; full verifier passed.. Full verifier passed type-check, lint, production build and **365 tests**. Existing lint/build warnings remain. Evidence and source hashes: [validation JSON](evidence/CP6-C-SO15-validation.json).

Source boundary: recordValidatedArchiveIdentity first item-update eligibility/bindings only; tests and checkpoint documents. No shared helpers/auth/schema/migrations/Worker/hosting/package changes. Central Command owns integration and publication.

## Limits and next checkpoint

Synthetic head/verified-part evidence does not establish real R2 content integrity or hosted D1 atomicity. A mismatch remains a failed item; the fix prevents partial identity and success-audit evidence. No publication or storage calls.

Site identity remains the existing active TNGO Site, latest version 78 at this task's read-only check. Local only: no deployment, production data access or mutation, real provider calls, imports restarted, account connections, content publication or messages. Preserve private defaults, read-only Drive, `01. Strategy` and both excluded Grayboe demand files, and test-only Stripe. Hosted OAuth/session/consent/replay and existing storage/off-host/retention/alert gates remain with Central Command and dependency owners.

Next bounded checkpoint: **CP6-C-SO16 — attachTransferItem adapter and rights-hold checkpoint: success, errors, missing evidence, stale lease and checkpoint-write failure using synthetic attachment responses. No actual attachment or publication; validate and commit separately.**
