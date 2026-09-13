# CP6-C-SO10 — Upload initialization lease ownership

Completed from clean `05fee8587f8e85dba9bcd92fa2db988e9aa00279` on `codex/tngo-studios-operations`. Resolve the checkpoint commit with `git log -1 --format=%H -- docs/testing/HANDOFF-CP6-C-SO10.md`. The user authorized three checkpoints in this task; each has a separate validated commit and handoff.

## Result and evidence

Fixed SO10-F01 (P2): a losing initialization still changed the returned upload expiry before its item link failed. Upload metadata updates now require the active item lease and no prior linked upload. The initial initializing-state write is also checked before token/metadata/upload work. Seven added tests cover private canonical request data, idempotency header, source drift, replaced leases, adapter errors/missing IDs/invalid JSON, rollback, duplicate advances and initial claim loss.

Actual POST/init handler, source validation/hash helpers, migrated SQLite transactions. Synthetic token, metadata and createMediaUpload adapter responses/rows; no provider, R2 or real media upload. Existing guards and source exclusions remain enabled.

Focused evidence: Initial 44 tests: 43 passed and one expiry race failed. Final 46 controls passed. Full verifier passed.. Full verifier passed type-check, lint, production build and **338 tests**. Existing lint/build warnings remain. Evidence and source hashes: [validation JSON](evidence/CP6-C-SO10-validation.json).

Source boundary: initializeTransferItem lease checks and upload metadata predicate only; control integration tests and checkpoint documents. No shared helpers/auth/schema/migrations/Worker/hosting/package changes. Central Command owns integration and publication.

## Limits and next checkpoint

Adapter fixture does not establish actual multipart initialization, full upload idempotency or hosted D1 acceptance. An adapter may already have created an upload before lease loss; this patch preserves its metadata and does not cancel provider resources.

Site identity remains the existing active TNGO Site, latest version 78 at this task's read-only check. Local only: no deployment, production data access or mutation, real provider calls, imports restarted, account connections, content publication or messages. Preserve private defaults, read-only Drive, `01. Strategy` and both excluded Grayboe demand files, and test-only Stripe. Hosted OAuth/session/consent/replay and existing storage/off-host/retention/alert gates remain with Central Command and dependency owners.

Next bounded checkpoint: **CP6-C-SO11 — validate requireRouteResult handling through the initialization adapter: malformed JSON values and non-string error fields; preserve typed provider error behavior. Use local response fixtures only, fix demonstrated defects, validate and commit separately.**
