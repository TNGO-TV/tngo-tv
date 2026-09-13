# CP6-C-SO14 — Archive verification adapter acceptance

Completed from clean `474ec459cb03684d5170704499e941214c8b728d` on `codex/tngo-studios-operations`. Resolve the checkpoint commit with `git log -1 --format=%H -- docs/testing/HANDOFF-CP6-C-SO14.md`. The user authorized three checkpoints in this task; each has a separate validated commit and handoff.

## Result and evidence

No application defect demonstrated. Five new handler tests cover private request/context, quarantine and retry classification, malformed responses, stale leases and checkpoint DB failure. Adapter success remains only a verifying checkpoint and does not fabricate hash or attachment evidence.

Actual POST/verifyTransferItem, migrated SQLite and synthetic verifyMediaArchive responses. No Google or R2 verification. Source and provider transport remain substituted or forbidden.

Focused evidence: 66 controls passed; full verifier passed. Full verifier passed type-check, lint, production build and **358 tests**. Existing lint/build warnings remain. Evidence and source hashes: [validation JSON](evidence/CP6-C-SO14-validation.json).

Source boundary: Tests and checkpoint documents only. No shared helpers/auth/schema/migrations/Worker/hosting/package changes. Central Command owns integration and publication.

## Limits and next checkpoint

Does not establish actual R2 rehashing, verified object generation or hosted D1/session acceptance. Real archive verification implementation remains covered by its existing suites.

Site identity remains the existing active TNGO Site, latest version 78 at this task's read-only check. Local only: no deployment, production data access or mutation, real provider calls, imports restarted, account connections, content publication or messages. Preserve private defaults, read-only Drive, `01. Strategy` and both excluded Grayboe demand files, and test-only Stripe. Hosted OAuth/session/consent/replay and existing storage/off-host/retention/alert gates remain with Central Command and dependency owners.

Next bounded checkpoint: **CP6-C-SO15 — recordValidatedArchiveIdentity consistency: local source pins, synthetic R2 head and ordered verified-part ledger, asset/upload eligibility conflicts, audit rollback and stale leases. No real storage/media calls; fix demonstrated defects, validate and commit separately.**
