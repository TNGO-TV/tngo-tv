# CP6-C-SO9 — Source-preflight metadata persistence

Completed from clean `0c09738f1c68b069b96726b9eec4036794f0d512` on `codex/tngo-studios-operations`. Resolve the checkpoint commit with `git log -1 --format=%H -- docs/testing/HANDOFF-CP6-C-SO9.md`. The user authorized three checkpoints in this task; each has a separate validated commit and handoff.

## Result and evidence

Fixed SO9-F01 (P2): source preflight updated official media dimensions/orientation even when its item update was rejected because a lease had been replaced or a pinned snapshot conflicted. The media update now requires the same lease, preflighted state, no upload and matching accepted source snapshot/revision/hash. Added six actual-handler tests: valid pins/dimensions/private policy; invalid identity/checksum/excluded metadata; conflicting pins; replaced lease; audit rollback; absent dimensions preserve existing portrait labels.

Actual POST and preflight persistence with all migrations in SQLite and serialized transactional D1 batches. Real assertDriveMetadataMatches, exclusion/video acceptance, SHA-256 source snapshot and orientation helpers. Synthetic metadata and token responses; no HTTP, Google, storage or media calls. Identity/configuration/canonical preflight remain substituted. Dimensions belong only to the synthetic fixture.

Focused evidence: Before fix 39 tests: 37 passed, 2 failed. After fix all 39 passed.. Full verifier passed type-check, lint, production build and **331 tests**. Existing lint/build warnings remain. Evidence and source hashes: [validation JSON](evidence/CP6-C-SO9-validation.json).

Source boundary: preflightTransferItem official_channel_media UPDATE eligibility and bindings only; tests/drive-migration-controls.integration.test.mjs and checkpoint documents. No shared helpers/auth/schema/migrations/Worker/hosting/package changes. Central Command owns integration and publication.

## Limits and next checkpoint

Hosted D1/session/provider acceptance remains open. This checkpoint verifies local metadata pinning and persistence, not real media bytes, multipart initialization/resumption, full archive hashing or publication. Existing successful transfer and finalization branches retain prior evidence. Existing SO8 limits on connection reauthorization helper and in-flight cancellation remain.

Site identity remains the existing active TNGO Site, latest version 78 at this task's read-only check. Local only: no deployment, production data access or mutation, real provider calls, imports restarted, account connections, content publication or messages. Preserve private defaults, read-only Drive, `01. Strategy` and both excluded Grayboe demand files, and test-only Stripe. Hosted OAuth/session/consent/replay and existing storage/off-host/retention/alert gates remain with Central Command and dependency owners.

Next bounded checkpoint: **CP6-C-SO10 — reconcile initializeTransferItem and createMediaUpload adapter only with existing upload tests: pinned evidence requirements, duplicate initialization, losing lease and failed upload-adapter responses using isolated migrated SQL and synthetic adapter responses. Do not contact Google/R2/Stream, execute real uploads, restart imports or publish. Coordinate shared contracts, fix demonstrated defects, validate, save one handoff and commit. Central Command may integrate SO7-SO9 independently of this next checkpoint.**
