# CP6-C-SO2 — manual media reconciliation race fixed locally

Baseline `e523234fdb201bf166a88eef1a738d619e0d4fbf`, clean assigned worktree, branch `codex/tngo-studios-operations`. The commit containing this handoff is the checkpoint commit (`git log -1 --format=%H -- docs/testing/HANDOFF-CP6-C-SO2.md`). One bounded checkpoint completed following the owner's continuation instruction.

## Defect and change

**SO2-F01, P1 — stale manual reconciliation could update the wrong processing attempt.** The manual route omitted the attempt check used by automatic recovery. An isolated provider response with the wrong attempt metadata returned 200; changing the job attempt during the provider read also returned 200 and marked it ready.

`POST /api/studio/media-processing/[jobId]/reconcile` now selects the attempt number, validates provider `tngoAttempt`, and passes `expectedAttempt` to the existing `persistStreamVideoState` guard. A replaced attempt or withdrawn/cancelled upload returns `409 STREAM_STATE_CONFLICT` with refresh guidance. Provider failures remain redacted 503 responses. No shared helper, auth policy, schema or migration edits. Central Command should note the new 409 response and attempt-metadata requirement; automatic recovery already uses the same metadata requirement.

Changed files: owned reconcile route; `tests/media-recovery.integration.test.mjs`; this handoff; `evidence/CP6-C-SO2-validation.json`; one-row coverage supplement `route-coverage-CP6-C-SO2.csv`; appended entry in `CHECKPOINTS.md`. Original SO1 evidence preserved.

## Validation

Fresh Linux Node 22.22.1 worktree installed locked dependencies exactly once with `npm run install:ci`; lockfile retained. Five route tests reuse the existing migrated in-memory SQLite fixture and real state helper. Before the fix: 14 passing / two failing cases. After: all 16 pass. New cases cover role/origin and ineligible job denial, redacted provider failure, safe retry/replay, identity/attempt/policy mismatch, replacement/withdrawal races and delayed status after a provider error. Private/release flags remain unchanged; rejected races create no playback or audit rows. Replay leaves one audit event. These are isolated handlers with substituted identity/provider transport, not hosted acceptance.

`node scripts/cloud-verify.mjs` passed identity, type-check, lint, production build and the complete test suite. Exact totals and source hashes are in [validation evidence](evidence/CP6-C-SO2-validation.json). The D1 adapter's transactional batch behavior follows [Cloudflare's documented batch semantics](https://developers.cloudflare.com/d1/worker-api/d1-database/#batch); local SQLite evidence still does not establish managed D1/provider acceptance.

## Release and next action

Fresh read-only Site check reports active version 77. No deployment, production migration, provider allocation, backup capture, timer change, broadcast, billing activation or messages. The fix is local for Central Command integration and final release validation. Hosted manual reconcile/error-refresh behavior and all SO1 media/off-host/retention/alert gates remain open. No other owner's checkout changed.

Next bounded task **CP6-C-SO3**: map the actual multipart part-upload and upload-detail handlers (`/api/studio/media-uploads/[uploadId]/parts/[partNumber]` and `/api/studio/media-uploads/[uploadId]`) to existing tests; test missing owner/scope, malformed or wrong-size part, retry/duplicate acknowledgement and aborted/replaced upload behavior using isolated storage. Reuse multipart completion evidence; fix only demonstrated defects. Preserve private defaults and no real upload/provider activation. Report any shared-helper contract change, run required validation, save one handoff and stop. Central Command separately verifies SO2 on its authorized integrated candidate.
