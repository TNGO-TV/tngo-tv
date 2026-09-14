# AA2 handoff — opportunity opening and lesson race fixed locally

Academy & Accounts; baseline clean `2d6a385`. Containing commit checkpoints this work. Central Command owns integration and release. Live Site confirmed active/version 77 before edits; no deployment performed.

## Changes and demonstrated results

- `app/api/academy-studio/opportunities/[opportunityId]/route.ts`: **AA2-F01/P1** fixed. Platform Academy subjects have no channel Studio workspace, so channel audit insertion made valid opening fail with 500. New opens write existing append-only platform `audit_events` transactionally. Replay requires matching owner/key; legacy channel audit lookup retained. No brand assignment, reservation, automatic activation or outbox message.
- `app/api/academy-studio/lessons/[lessonId]/route.ts`: **AA2-F02/P1** fixed. Course claim now also checks the lesson identity/version. Previously a losing lesson-version race returned 409 but advanced the course and could rename the episode; losing course/lesson races now leave dependent state untouched.
- `tests/academy-authoring.integration.test.mjs`: seven direct handler cases for opportunity create/open/replay/denial/rollback, lesson persistence/stale/scope/rollback/races, and session private curriculum/opportunity projections.
- Existing marketing static assertions updated for the correct audit ledger and exact replay identity.
- `AA2-AUTHORING.md`, `evidence/AA2-validation.json`, the four affected rows in `AA1-route-coverage.csv`, and the checkpoint register record local-versus-hosted status. CSV line endings normalized to LF.

## Validation

New seven cases pass, plus both existing marketing/CAS test files. Full `node scripts/cloud-verify.mjs` passes identity/typecheck/lint/production build and **48 test files**. Lint remains 68 warnings, zero errors. New tests execute real handlers, Academy owner/course helpers, parser/crypto and all migrations in isolated SQLite. Provider identity entry points are fixtures; session projection injects a principal to isolate SQL scope. No live sign-in, provider callback, publication, R2 write or real content acceptance is claimed. Fixture-setup failures were corrected before attributing the two reproducible handler defects.

## Shared integration request

No migration, shared helper, dependency, hosting/identity setting or other owner's checkout changed. **Audit consumer contract:** new `academy.marketing_opportunity.opened` events are in `audit_events`, entity type `academy_marketing_opportunity`, with `academyChannelId` in JSON payload. Consumers expecting only `channel_audit_events` must account for that platform ledger. Existing channel guard remains intact. Central Command should review this contract alongside existing CP3 fixes and the preserved v77 recovery work before release.

AA-N07/08 now have bounded direct local evidence. Hosted signed-in/UI/content/payment/playback acceptance stays open. No new account or backup prerequisite; preserve verified archives and existing Clerk record. Overall go/no-go remains Central Command's responsibility.

## Next bounded task

Continue AA3 from `docs/testing/HANDOFF-AA2.md`: candidate Academy/account UI acceptance (AA-N06). Use isolated migrated fixtures to check discovery/detail/announcement, authoring and learner empty/error/denial states, safe account destinations, desktop/mobile layout and navigation. Prioritize current-source behavior and reuse unchanged evidence; fix only demonstrated owned defects, report shared API/style needs and run required validation for changes. Preserve production/private/provider boundaries. Save a scoped AA3 handoff and commit; do not deploy or publish fixtures. Exact timecode resume and learner self-activation are separate product/API decisions, not silently included.
