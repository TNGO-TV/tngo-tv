# CP6-C-SO18 — Already-attached archive reconciliation

Completed from clean `37c9896b4ae9c30cb4ba41c5c46ca83e63000ba9` on `codex/tngo-studios-operations`. Resolve the checkpoint commit with `git log -1 --format=%H -- docs/testing/HANDOFF-CP6-C-SO18.md`. The user authorized multiple checkpoints in this task; each has a separate validated commit and handoff.

## Result and evidence

Fixed SO18-F01 (P2): reconciliation accepted a different attached asset from the verified upload. Fixed SO18-F02 (P2): a changed asset hash could be ignored between read and checkpoint write. markItemArchived now requires the attached/upload asset IDs to match and rechecks the current attached asset/hash in its SQL predicate. Six tests cover rights hold versus private archive, missing/conflicting hashes, wrong attached asset, changed hash, stale lease and DB failure.

Actual POST/markItemArchived with migrated SQLite and synthetic attached-media/processing rows after fixture identity recording. No real attachment, media content or provider calls. Pinned-source helpers are real; head/metadata are synthetic.

Focused evidence: Before fix 90 controls: 88 passed, 2 failed. Final 90 passed; full verifier passed.. Full verifier passed type-check, lint, production build and **382 tests**. Existing lint/build warnings remain. Evidence and source hashes: [validation JSON](evidence/CP6-C-SO18-validation.json).

Source boundary: markItemArchived identity checks and SQL predicate only; tests and checkpoint documents. No shared helpers/auth/schema/migrations/Worker/hosting/package changes. Central Command owns integration and publication.

## Limits and next checkpoint

Local attached-identity acceptance only. Real media integrity, physical devices, hosted sessions and provider rights/processing acceptance remain with Central Command. Private archival status does not authorize publication.

Site identity remains the existing active TNGO Site, latest version 79 at this task's read-only check. Local only: no deployment, production data access or mutation, real provider calls, imports restarted, account connections, content publication or messages. Preserve private defaults, read-only Drive, `01. Strategy` and both excluded Grayboe demand files, and test-only Stripe. Hosted OAuth/session/consent/replay and existing storage/off-host/retention/alert gates remain with Central Command and dependency owners.

Next bounded checkpoint: **CP6-C-SO19 — close the explicitly retained advance preflight-summary gate gap with local eligibility/race tests; validate any demonstrated fix. Then CP6-C-SO20 consolidates the finite Drive series evidence and outstanding hosted/owner gates rather than generating another open-ended sequence.**
