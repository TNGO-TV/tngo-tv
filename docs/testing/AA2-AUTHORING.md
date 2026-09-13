# AA2 — Academy authoring handler acceptance and fixes

Baseline `2d6a385`; existing Site checked active at version 77. Owner: Academy & Accounts. No deployment or production/provider writes. This checkpoint closes the bounded local handler-evidence gaps AA-N07/08; hosted UI/provider acceptance remains separate.

## Demonstrated defects and fixes

**AA2-F01 — P1, opening an Academy marketing opportunity failed.** The actual create handler produced a valid private draft on a platform Academy subject, but its open handler returned 500. The transaction attempted a `channel_audit_events` write for that subject, which has no channel Studio workspace; the existing tenant guard rejects it. Earlier static tests only asserted that the helper was called and did not exercise that guard.

The open handler now writes the platform operation to existing append-only `audit_events` in the same D1 batch as the state transition. The payload retains the subject channel, retry key, expected/next version and explicit no-brand/no-reservation/no-activation fields. The channel audit guard remains unchanged. Matching historical channel-ledger records can still establish replay; new events go to the platform ledger. A replay must match the owner and retry key as well as state/version. Another key returns 409 instead of reporting another request's result as its own success.

Regression proves owner-only create/open, private defaults, exact create retry/conflicting payload, one successful open audit, matching replay, different-key conflict, rejected unknown/action/version input, no outbox events, and an injected audit failure rolling the opportunity back to draft before a successful retry. Failure responses remain controlled 500 under the existing generic database error policy; no false success or automatic publication is introduced.

**AA2-F02 — P1, a rejected lesson edit could change saved state.** After the handler read lesson version 1, the fixture interleaved a competing lesson update. The losing request returned 409 but advanced the course to version 2; the episode update could also observe the competing lesson's next version while using the losing request's course claim. The new regression asserts both course version and episode title remain unchanged by the loser.

The initial course mutation claim now also requires the requested lesson's current version and course/organization identity. A request that loses either course or lesson version cannot acquire the claim, so neither later lesson nor episode statement writes. Existing batch rollback on SQL failure is preserved. No migration or audit-trigger relaxation is needed. Lesson edits do not currently create a new audit event; tests verify the existing versioned curriculum transaction rather than inventing an audit guarantee.

## Evidence and exact boundary

`tests/academy-authoring.integration.test.mjs` adds seven direct cases:

1. Opportunity creation/open, private defaults, retry identity, owner denial and one platform audit.
2. Lesson save/reload, stale retry, foreign-course denial and full batch rollback on episode-write failure.
3. Competing lesson-version write: loser returns 409 without advancing course or renaming episode.
4. Session owner versus exact instructor membership, wrong subject ID and revoked membership: private curriculum projection stays scoped.
5. Opportunity input guards and audit-failure rollback/retry.
6. Session shows an instructor open global/own-course opportunities, excluding another course and private drafts.
7. Competing course-version write leaves lesson and episode untouched.

Each fixture creates in-memory SQLite, applies all repository SQL migrations with foreign keys enabled, and seeds labelled synthetic owner/instructor/course/invitation records. Real TypeScript handlers, Academy owner/course permission helpers, JSON parsing, cryptography and SQL execute. Provider identity entry points are supplied by the fixture; no Clerk session is minted. Session projection deliberately receives an injected principal so its SQL scope is tested independently; this is not a normal signed-in session or a substitute for authentication middleware testing. Database failure/race hooks run only in the fixture. No database/provider/secret backup is opened.

Actual handler coverage now exists for POST `/api/academy-studio/opportunities`, PATCH `/api/academy-studio/opportunities/[opportunityId]`, PATCH `/api/academy-studio/lessons/[lessonId]`, and GET `/api/academy-studio/session`. Seven passing cases are bounded evidence, not exhaustive coverage of all possible request combinations or concurrency schedules. The existing marketing static assertion was updated to reference the platform ledger and exact replay identity; the actual regression is authoritative for the defect fixes.

## Integration contract and remaining acceptance

No shared helper, schema, migration, dependency, identity configuration or other owner's checkout changed. Central Command should note the **audit location change**: newly opened Academy opportunities use `audit_events` with action `academy.marketing_opportunity.opened`, entity type `academy_marketing_opportunity`, and subject channel in the JSON payload. Any consolidated audit consumer should read that ledger; legacy channel events remain readable for retry recognition. Existing platform audit storage/append-only guards already support this, so no database change is proposed.

The prior CP3 review/progress fixes and AA1 candidate differences remain preserved. All new fixes are local until Central Command integrates and releases. Account-holder inbox/recovery/sign-out, authentic course media, Stripe test-only provider callbacks and physical playback remain named acceptance dependencies. No account reset, customer export requirement, billing activation or content publication is added.

Next independent Academy checkpoint: AA3 candidate UI acceptance (AA-N06), using isolated fixtures for course discovery/detail/authoring/learner empty/error/denial states and desktop/mobile navigation. Report shared-style or API requests to Central Command; do not publish fixtures. Exact resume and learner self-activation decisions remain separate contracts, not implicit additions to AA3.
