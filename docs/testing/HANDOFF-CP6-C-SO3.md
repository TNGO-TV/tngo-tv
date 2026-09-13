# CP6-C-SO3 — multipart finalization guards

Completed one bounded Studios & Operations checkpoint from clean `0be1db355c19b881df17d178e0191ddbe60efe00` on `codex/tngo-studios-operations`. The commit containing this handoff is the checkpoint commit: `git log -1 --format=%H -- docs/testing/HANDOFF-CP6-C-SO3.md`.

## Fixed locally

**SO3-F01, P1:** part upload renewed its claim before the finalization batch but inserted accepted-part evidence unconditionally inside it. Replacing the claim just before that batch returned 201. The INSERT and upload-totals update now both check organization, upload state, claim and part number within the transaction. Lost claims return existing `UPLOAD_PART_BUSY` 409 without part evidence or totals changes.

**SO3-F02, P1:** cancellation checked its lease before the batch, then unconditionally changed the asset and wrote events even if the upload status update lost its claim. The route threw only after the batch. All asset/event/audit/outbox writes now check the cancellation claim within the transaction, and the upload releases its claim last. Losing the claim returns existing `UPLOAD_ABORT_BUSY` 409 without those writes.

Changed files: the two owned upload routes; new `tests/multipart-routes.integration.test.mjs`; this handoff; `evidence/CP6-C-SO3-validation.json`; two-row `route-coverage-CP6-C-SO3.csv`; appended checkpoint entry. GET projection code did not change. No shared helper, schema, migration, auth policy, Worker, manifest or package changes. Central Command integrates these commits and owns release; existing 409 codes now cover the finalization race too.

## Evidence

Initial seven-case actual-handler suite: five pass, two fail on claim-loss finalization. Final suite: ten pass, zero fail. Coverage includes role/origin and organization denials with a substituted guard, malformed/out-of-range parts, declared/actual byte mismatch, expiry/aborted state, checksum replay versus conflicting bytes, private upload-detail projection, provider failure/retry, lease loss during transfer and before finalization, missing multipart cancellation and transactional rollback on part/audit failure. Six unchanged multipart-completion cases also pass.

All migrations run in isolated in-memory SQLite with foreign keys and a transactional D1 adapter; routes execute real SQL with substituted identity and R2 transport. Test data is synthetic and not published. These tests do not establish hosted R2 or real account acceptance. As documented by [Cloudflare D1](https://developers.cloudflare.com/d1/worker-api/d1-database/#batch), batch statements run sequentially as a transaction; claims are now tested inside that boundary rather than solely before it.

The required `node scripts/cloud-verify.mjs` passed Site identity, type-check, lint, production build and all tests. [Validation evidence](evidence/CP6-C-SO3-validation.json) records totals and source hashes. Node 22.22.1 Linux; reuse of SO2's locked installation; package-lock unchanged. JSON/CSV references, source hashes and whitespace checked before commit.

## Limits and next task

Read-only Site check remains active version 77. No deployment, production writes, provider activation, messages, timer changes or real upload. Both defects remain pending hosted verification on Central Command's candidate. Local batch guards cannot undo R2 I/O already performed before a lost claim. Existing provider/DB exception behavior is unchanged; an abort database failure retains its aborting lease until the existing timeout, so immediate retry is not promised. Existing private defaults, publication approvals and test-only Stripe preserved.

Next bounded checkpoint **CP6-C-SO4**: reconcile Drive OAuth start/callback route coverage. Use isolated state/token/provider fixtures to test owner/same-origin initiation, state expiry/consumption, denial/error callbacks and replay. Preserve read-only Drive scopes and mandated source exclusions; do not connect accounts, import content or touch live credentials. Coordinate any shared account/auth contract with Academy/Central Command before edits. Fix demonstrated defects only, run applicable checks, save one handoff and stop. All prior off-host/retention/alert/hosted-media gates remain with their named dependencies.
