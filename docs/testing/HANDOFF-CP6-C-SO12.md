# CP6-C-SO12 — Part-transfer adapter and progress checkpoints

Completed from clean `c21a2db141e27b778f954262b5e29bb25f3fdc2d` on `codex/tngo-studios-operations`. Resolve the checkpoint commit with `git log -1 --format=%H -- docs/testing/HANDOFF-CP6-C-SO12.md`. The user authorized three checkpoints in this task; each has a separate validated commit and handoff.

## Result and evidence

Fixed SO12-F01 (P2): a successful part response could report zero, fractional or coerced progress and persist an inconsistent transfer checkpoint; out-of-range values instead caused a generic SQL failure. Supplied progress must now be a safe integer equal to the accepted contiguous range end, otherwise the item receives retryable DRIVE_PIPELINE_RESPONSE_INVALID without changing its byte checkpoint. Existing absent/null progress fallback is preserved. Seven tests cover exact pinned range/binary request, next-part offset/final short range, partial progress, malformed totals, lease replacement, source drift/noncontiguous manifests and adapter rejection.

Actual POST/transferOnePart and migrated local SQLite; real source/hash/range-length helpers. Synthetic 100-byte buffers, metadata and acceptMediaPart responses. No Google/R2/Stream calls or real media. Existing multipart handler suites remain in full verification; this is adapter boundary evidence, not storage delivery acceptance.

Focused evidence: Before fix 56 controls: 55 passed, one failed. The zero-progress case demonstrated accepted inconsistent state; an earlier out-of-range first case demonstrated generic SQL-error handling. After fix all 56 passed. Full verifier passed.. Full verifier passed type-check, lint, production build and **348 tests**. Existing lint/build warnings remain. Evidence and source hashes: [validation JSON](evidence/CP6-C-SO12-validation.json).

Source boundary: transferOnePart response-progress validation only; control integration tests and checkpoint documents. Successful valid response/request shapes unchanged; malformed or inconsistent adapter totals now fail with the existing pipeline-invalid code.. No shared helpers/auth/schema/migrations/Worker/hosting/package changes. Central Command owns integration and publication.

## Limits and next checkpoint

No hosted D1/session/provider acceptance, real media hashes or real range delivery. An accepted provider part may already exist when checkpoint validation or lease ownership fails; reconciliation/retry uses existing manifest behavior. Completion, archive verification and attachment retain prior evidence and were not executed here.

Site identity remains the existing active TNGO Site, latest version 78 at this task's read-only check. Local only: no deployment, production data access or mutation, real provider calls, imports restarted, account connections, content publication or messages. Preserve private defaults, read-only Drive, `01. Strategy` and both excluded Grayboe demand files, and test-only Stripe. Hosted OAuth/session/consent/replay and existing storage/off-host/retention/alert gates remain with Central Command and dependency owners.

Next bounded checkpoint: **CP6-C-SO13 — completeTransferItem adapter and transition to verifying: pinned source recheck, completion success/error/invalid response, stale lease and checkpoint write failure with local SQL and synthetic adapter responses. No real upload completion, Google/R2/Stream calls, imports or publication. Validate, save one handoff and commit. Central Command owns SO10-SO12 integration and hosted acceptance.**
