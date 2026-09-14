# CP6-C-SO11 — Pipeline response validation

Completed from clean `847c2da673d270d03802d1f8c50de0b80f62f7e3` on `codex/tngo-studios-operations`. Resolve the checkpoint commit with `git log -1 --format=%H -- docs/testing/HANDOFF-CP6-C-SO11.md`. The user authorized three checkpoints in this task; each has a separate validated commit and handoff.

## Result and evidence

Fixed SO11-F01 (P2): non-object JSON responses produced inconsistent generic/initialization errors instead of DRIVE_PIPELINE_RESPONSE_INVALID. Fixed SO11-F02 (P2): non-string error codes could interrupt failure persistence, leaving the item initializing and returning 503. requireRouteResult now accepts only object payloads and validates error/message string types before constructing pipeline errors. Typed error codes and status-based retry policy are preserved.

Three new actual-handler tests exercise null/array/boolean/number/string response bodies, non-string error/message fields, and typed 400/403/409/429/500 errors through synthetic createMediaUpload responses. Migrated local SQLite, real source validation/hash helpers, synthetic metadata/token/identity; no provider calls.

Focused evidence: Before fix 49 controls: 47 passed, 2 failed. After fix all 49 passed. Full verifier passed.. Full verifier passed type-check, lint, production build and **341 tests**. Existing lint/build warnings remain. Evidence and source hashes: [validation JSON](evidence/CP6-C-SO11-validation.json).

Source boundary: requireRouteResult private helper in the owned Drive migration route; test suite and checkpoint documents. Helper is used by internal transfer stages, so normalization applies to those stages too; no cross-owner API implementation changed.. No shared helpers/auth/schema/migrations/Worker/hosting/package changes. Central Command owns integration and publication.

## Limits and next checkpoint

No hosted/provider acceptance or real upload. Only top-level response shape and error-field types are validated; stage-specific successful fields remain each adapter caller's responsibility.

Site identity remains the existing active TNGO Site, latest version 78 at this task's read-only check. Local only: no deployment, production data access or mutation, real provider calls, imports restarted, account connections, content publication or messages. Preserve private defaults, read-only Drive, `01. Strategy` and both excluded Grayboe demand files, and test-only Stripe. Hosted OAuth/session/consent/replay and existing storage/off-host/retention/alert gates remain with Central Command and dependency owners.

Next bounded checkpoint: **CP6-C-SO12 — transferOnePart adapter and checkpoint persistence: exact revision/range/request bytes, partial/final progress, source drift, malformed progress, stale lease and adapter rejection, plus noncontiguous part manifest refusal. Use synthetic buffers and local adapter/SQL fixtures only. No Google/R2/Stream calls, imports or publication. Validate and commit separately, then stop after the third requested checkpoint.**
