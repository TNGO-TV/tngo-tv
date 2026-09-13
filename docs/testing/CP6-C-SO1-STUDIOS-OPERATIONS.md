# CP6-C-SO1 — Studios & Operations readiness reconciliation

13 September 2026. Documentation-only candidate-readiness checkpoint on `codex/tngo-studios-operations`, starting clean at `da223023e01f1b6a71fbc1bd8b1fd820846e28d9`. This is the Studios & Operations owner task. No dispatch to another task is claimed.

## Source and live state

Read the ownership assignment, completion plan, repository instructions, checkpoint register, CP6-B handoff and newer Central Command recovery receipt. Read-only Sites `get_site` confirms the original project is active, latest version 77, public URL https://tngotv.com. The manifest still names the original Site, D1 `DB` and R2 `BUCKET`. The recovery receipt identifies live source `b1cd33c0a055d4151eebba8214139a2c32e2dce5`; this checkpoint does not independently certify that deployment's source digest or signed-in behavior.

`git diff --name-only c204f145 HEAD -- app lib drizzle package.json package-lock.json` is empty. CP5's recorded 46-file full-verifier pass is reused for that unchanged application scope. Worker backup code, recovery scripts and a backup test were added after CP5; the old pass does not validate the entire current candidate. No application changes or dependency installation were needed for this document package. Central Command must run the full verifier on its integrated candidate.

## Owned coverage

[Owned route matrix](route-coverage-CP6-C-SO1.csv): 14 pages, 63 application APIs and one Worker API. The original inventory remains 42 pages, 112 application APIs and two metadata routes. The Worker-intercepted `/api/internal/owner-backup` adds one API outside that application inventory and is deliberately disabled. No original route row was overwritten.

The matrix retains historical statuses, exact test-file references where found, evidence limits and a named acceptance check per route. 62 of 78 source files have literal references in existing tests. Literal references can be static assertions; they do not establish execution of all verbs, authorization branches or browser behavior. Rows without references are evidence gaps, not proven defects. Existing service evidence can apply even when a page wrapper has no exact test reference. No owned route is newly declared hosted-verified.

| Workflow | Existing evidence to reuse | Remaining acceptance |
| --- | --- | --- |
| Homepage editor/persistence | `tests/homepage.integration.test.mjs`; CP4 service/SQL cases, owner-route denial and published asset handler | Signed-in preview/save/reload and approved release; public rendering contract coordinated before edits |
| Enquiries and partners | `tests/studio-workflows.integration.test.mjs`; CP4 actual handler/transactional SQL cases | Browser error/retry and hosted scoped roles; enquiry status does not send a message |
| Channel/artwork/editorial | `tests/version-42-channel-studio.test.mjs`, `tests/version-35-media-review.test.mjs`, private playback suites; mixed service/SQL/static evidence | Authentic artwork, private review/playback, publication and cross-channel signed-in acceptance |
| Upload/processing/recovery | `tests/version-30-upload.test.mjs`, `tests/version-43-stream-direct-upload.test.mjs`, `tests/media-recovery.integration.test.mjs`, multipart and Drive suites | Actual interrupted transfer, same-attempt retry, failed processing and callback/recovery lifecycle; no new provider allocation |
| Broadcast/distribution | `tests/broadcast-routes.integration.test.mjs`, `tests/broadcast-studio.test.mjs`, Version 29 suite | Provider/secret fakes are not live ingest or destination delivery; approved material, destination access and explicit distribution authorization needed |
| Backup | `tests/owner-backup.test.mjs` source reviewed; newer real recovery receipt | Preserve disabled export; no new capture, provider restoration or off-host acceptance |

Five API files have neither inherited reconciled evidence nor an exact test-source reference: Drive OAuth start/callback, media-processing reconcile, multipart part upload and upload detail. Prioritize actual-handler mapping for these before claiming coverage. Four page wrappers in that same category are Studio brands, enquiries, homepage and processing; map their rendered components and then test signed-in operation. This search is deliberately conservative and may miss dynamically assembled test paths.

## Recovery subitems reconciled

[Sanitized receipt projection](evidence/CP6-C-SO1-recovery.json) pins the original receipt name, timestamp and SHA-256. It contains aggregate evidence, no credentials, personal identity or media keys. This is reuse of Central Command's actual recovery evidence, not a fresh capture or restore.

| Gate | Satisfied subitems from newer receipt | Still open |
| --- | --- | --- |
| CP5-01 | Actual encrypted archive extraction; isolated restored database: 85 application tables, 1,913 rows, matching schema/cells/storage classes, integrity and foreign keys OK; 18 configuration values captured; decrypted source bundle clone/fsck passed | Integrated live migration ledger comparison, repeatable backup schedule/retention, independent off-host destination and separately recoverable key, named executor/custodian and agreed loss/outage limits; managed provider recovery not exercised |
| CP5-02 | 42 R2 objects / 5,007,112,923 bytes; no missing ready objects or media hash mismatches; inventory stable during capture; all 41 ready Stream entries covered, 39 by R2 originals and two by decoded playback copies | The two copies are transcodes, not original masters; three pending-upload reservations have no media; ongoing retention and real private upload/resume/processing/recovery/playback acceptance remain open |
| CP5-03 | Existing owner recipient confirmation and historical healthy dedicated timer evidence retained | Channel/address, outside-VPS monitor, controlled authorized delivery and actual receipt/host-loss rehearsal; no messages sent and no timers changed |
| CP5-04 | Prior bounded observations retained | Browser/video/upload performance and physical devices under agreed conditions; no new performance claims |

The old CP6-B statement that actual backup access/restore evidence was unavailable is superseded for the satisfied subitems above. CP5-01/02 are not fully closed. The one retained Clerk identity belongs to Academy/account review; its password-export limitation does not become a blanket customer recovery blocker. External provider records were decrypted and checked, not recreated. Backup endpoint revocation (404) is recorded in the original receipt, not freshly probed here.

## Integration contracts and unresolved work

[Boundary requests](route-boundaries-CP6-C-SO1.csv) lists 22 routes held outside the owner matrix for allocation or confirmation. Explicit Academy account/access policy stays with Academy. Public projection/player helpers need named backend/public responsibility before edits. This does not request that Central Command reassign already explicit ownership; it requests confirmation of mixed API responsibilities.

No API, schema, migration, shared auth, global UI, worker or hosting contract changes were made. Preserve these integration boundaries:

- Homepage: Studios owns editor, persistence and publish; Public Experience owns rendering. Agree document fields/version and asset projection before either changes.
- Enquiries: Studios owns creation/status processing; Public Experience owns the public form. Preserve consent, retry/version and response error semantics.
- Media: Studios owns reusable ingest/Stream/R2 mechanisms; Academy owns course adapters/access decisions. Shared helpers require function-level allocation before edits.
- Accounting: Academy owns payment/entitlement authority; Studios owns creator ledger adjustments. Event identity, refund/dispute semantics and allocation rules remain an agreed contract, not duplicated payment authority.
- Worker: Central Command integrates the existing `ownerBackup(request, env)` interception and migration ordering. Do not enable export to exercise route coverage.

No new confirmed code defect was established. Missing evidence is not assigned defect severity. Existing enquiry atomicity fix remains locally covered and requires hosted verification. Product reporting/appeals, creator ledger/payout and automated moderation remain completion-plan package 11 work; this bounded route reconciliation does not certify their implementation or invent financial/provider rules.

## Exact next task

CP6-C-SO2: map and exercise the actual `/api/studio/media-processing/[jobId]/reconcile` handler and its dependencies in isolated tests. Cover owner/same-origin rejection, stale/replaced attempt, duplicate provider result, provider failure and private/no-publication behavior. Reuse existing recovery tests where they already execute the branch. Fix only a demonstrated defect, report shared helper boundaries before cross-owner edits, install locked dependencies once if development begins in this fresh worktree, and run `node scripts/cloud-verify.mjs` for application changes. Save one bounded handoff and stop. Hosted acceptance remains a later authorized candidate exercise.
