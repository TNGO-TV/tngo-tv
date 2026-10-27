# THREAD 3 — night-run evidence

Status: **Blocked / draft. Not validated for release.**

The branches form a stack, with one draft PR per package into `claude/integrate-lanes-20261009`. The reviewer rejected the draft submissions for the timed beta release. The final acceptance branch contains additional corrections to earlier packages; review the complete stack before integration. No deploy/release/cleanup workflow, production data, secrets, Odoo customization or server configuration was changed.

## Verified locally

- Node 22.23.4; isolated Boston worktree `/home/ammosync/tngo-tv-t3`.
- Locked `npm run install:ci` completed.
- TypeScript passed after the D1 migration implementation.
- Scoped ESLint passed with no errors; existing warnings remain.
- 15 D1 acceptance tests passed, zero skipped: complete migration chain, explicit legacy mapping, intro duration and free rules, free enrolment, paid enrolment via a cryptographically signed Stripe test webhook with provider-interface mocks, progress, quiz pass/fail/attempt limit, completion/certificate guards, PDF offsets/escaping, note privacy, instructor isolation, resume CAS/revision, lead persistence/email retry/rate limit and disabled Odoo transport.
- Nine migration-order/schema tests and the complete fresh/upgrade migration rehearsal passed after the reviewer-requested numbering fix; the rehearsal retains schema, replay/application and data-preservation assertions.
- A local production build completed; full final Verify remains unaccepted.
- `acceptance.log` is the detailed test output. No live Stripe, Mux, SES or Odoo call is part of these tests.

## Full verification limitations

`node scripts/cloud-verify.mjs` did not pass. The initial workspace run reached tests but failed legacy contracts and exceeded the suite timeout. A subsequent run passed type-check but exceeded the script's fixed 120-second whole-repository lint timeout (`full-verify.log`). This is not a green build or a release receipt.

Legacy Academy route tests still model Odoo/native-D1 DTOs and need migration to the new contracts while preserving their security assertions. Existing native-D1 Studio API implementations remain in place rather than being discarded; their compatibility with the new canonical tables remains unresolved. No test suite was deleted, disabled or weakened to produce a green result.

## Screenshots

- `studio-390.png`, `studio-1440.png`: actual existing Studio React component rendered locally against an in-memory API interface containing neutral Title / Lesson title labels. These are component snapshots, not authenticated test-site screenshots and not evidence of production data or working provider credentials.
- Target: [Course Studio master 138:4347](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC?node-id=138-4347). Design context and screenshot were inspected.
- **Visual acceptance fails**: the retained Studio lacks the master’s full interactive timeline/inspector and composed slide-builder layout. The screenshots do not establish section-for-section parity. Learner, checkout and TV screenshots/live journeys remain outstanding.

## Exact remaining work / owner actions

1. Implementation: finish Figma parity and native-D1 API compatibility, migrate legacy route tests, run full verify successfully, then authenticate on the test site and capture actual 390/1440 journeys. All PRs stay draft until then.
2. Owner/Dot: provide an approved export/mapping of any real Academy records that must move from Odoo. No live export or inferred entitlement migration was attempted. Existing private notes are preserved and rekey only through explicit mappings.
3. Owner/Dot: bind the existing test-site Stripe/Mux configuration and verify one actual payment/upload/caption journey. Never enable live Stripe.
4. Owner/Dot: connect the existing SES identity to `AcademyLeadEmail`, using `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_REGION`, `SES_FROM_EMAIL`, `SES_OWNER_EMAIL` and optionally `AWS_SESSION_TOKEN`, or replace that transport with the shared sender. No values belong in a PR.
5. Owner: execute Odoo removal/downgrade only after backup, isolated restore verification and business-record reconciliation per `docs/odoo-removal.md`.

## Decisions made

- Stable Clerk account ID owns learner state; email is not an enrolment lookup key.
- Public/private readers use TNGO D1 and signed Mux; Odoo-shaped URLs remain compatibility aliases where needed.
- Paid access is granted only by the verified webhook; browser returns are display-only.
- Owner publication approval is retained; instructors may author but cannot directly publish through the new D1 mutation service.
- Anonymous view events contain no account identity. Views and Studio figures are computed from D1 records.
- Stripe refund/dispute evidence revokes the new paid enrolment; no automatic regrant after a dispute.

## Needs from other threads

- Thread 6: preserve the `OdooAvailabilityProvider` and header visibility condition when merging its root-layout/header work; use the Academy empty slots in its edit-mode/content pass.
- Thread 1/shared email replacement: adapt the `AcademyLeadEmail` interface to the shared SES sender if that implementation is restored or merged.

## OWNER TO CONFIRM wording

Create course; Upload file; Saved; Save review; Academy enquiry; Academy leads; Please try later; Payment processing. Check again shortly.

## Migrations

0120 `academy_d1` — canonical Academy and private additions.
0121 `academy_d1_checkout` — immutable Stripe quote/payment events.
0122 `academy_d1_lead_intake` — applications and rate limits.
0123 `academy_d1_resume_revision` — media-bound resume.
0124 `academy_d1_view_events` — anonymous lesson views.

These migrations were exercised only against local SQLite. They were not applied to hosted D1.
