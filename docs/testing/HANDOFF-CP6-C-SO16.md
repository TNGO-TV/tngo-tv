# CP6-C-SO16 — Attachment adapter and rights-hold acceptance

Completed from clean `c7d92c3caf23c0be4d348027130bca85945a8924` on `codex/tngo-studios-operations`. Resolve the checkpoint commit with `git log -1 --format=%H -- docs/testing/HANDOFF-CP6-C-SO16.md`. The user authorized multiple checkpoints in this task; each has a separate validated commit and handoff.

## Result and evidence

No application defect demonstrated. Five new handler tests cover scoped attachment request, rights-hold success with private policy intact, adapter errors/malformed responses, superseded leases, missing verified-byte evidence and checkpoint DB failure. Existing identity is preserved for retry/recovery.

Actual POST/attachTransferItem after local identity recording, migrated SQLite, synthetic attachment adapter. No real media attachment, provider calls or publication. R2 head and verified-part evidence are synthetic.

Focused evidence: 78 controls passed; full verifier passed. Full verifier passed type-check, lint, production build and **370 tests**. Existing lint/build warnings remain. Evidence and source hashes: [validation JSON](evidence/CP6-C-SO16-validation.json).

Source boundary: Tests and checkpoint documents only. No shared helpers/auth/schema/migrations/Worker/hosting/package changes. Central Command owns integration and publication.

## Limits and next checkpoint

Adapter fixture does not establish actual attachment or rights adjudication. Missing evidence is rejected at the local checkpoint; real attachment handler has its own validation. No hosted acceptance.

Site identity remains the existing active TNGO Site, latest version 78 at this task's read-only check. Local only: no deployment, production data access or mutation, real provider calls, imports restarted, account connections, content publication or messages. Preserve private defaults, read-only Drive, `01. Strategy` and both excluded Grayboe demand files, and test-only Stripe. Hosted OAuth/session/consent/replay and existing storage/off-host/retention/alert gates remain with Central Command and dependency owners.

Next bounded checkpoint: **CP6-C-SO17 — finalizeRunStatus acceptance: canonical-count completion, incomplete ledger, failed totals, stale-count races and terminal state preservation. Use migrated local fixtures only; fix demonstrated defects, validate, commit and stop after the fifth requested checkpoint.**
