# TNGO testing checkpoints

User instruction: finish one bounded checkpoint per task, save a handoff, then continue in a new task. Do not extend one task through the entire testing plan.

Target: internal and external invited testing on 14 September 2026. 08:00 SAST is an assumed planning target; the user did not confirm a time. Full scope and acceptance criteria are in `TNGO-TEST-READINESS-PLAN-20260914.md`.

| Checkpoint | Task scope | Required handoff result | Status |
| --- | --- | --- | --- |
| CP0 | Plan and inventory | Full work plan, 42-page/112-API register, current baseline and next-task brief | Complete |
| CP1 | Accounts and testing environment | Current provider/configuration evidence; usable internal/external account paths; role/return-to/session checks; isolated test setup and explicit dependencies | Checks complete; live acceptance gates open |
| CP2 | Sitemap and visitor journeys | Human-readable sitemap, XML sitemap/robots, public-route navigation and indexing checks; broken links/routes fixed | Validated locally; release verification pending |
| CP3 | Academy end-to-end | Creation/media/review/payment/access/progress and paywall lifecycle tested; fixes and exact provider-versus-fixture evidence | Validated locally; hosted/provider acceptance gates open |
| CP4 | Studio and remaining product workflows | Homepage, brands, instructors, partners, enquiries, permissions, account/device/TV and broadcast workflow coverage; defects fixed or explicitly blocked | Validated locally; hosted/device/broadcast gates open |
| CP5 | Infrastructure and recovery | Existing media/storage/scheduler checks, isolated restore rehearsal, monitoring/recovery evidence and bounded performance observations | Locally checked; production recovery/alert/performance gates open |
| CP6 | Final regression and testing handoff | Closed P0/P1 defects for testing scope, frozen candidate, applicable publication approval, successful deployment/smoke, tester pack and go/no-go | Handoff complete; NO-GO, release and live acceptance blocked |
| CP6-A | Accounts and testing coordination | Fresh provider/anonymous checks and normal account-holder acceptance; named lead/roster/time | Prechecks passed; human acceptance and coordination pending |
| CP6-B | Production recovery, storage and alerts | Actual backup/media recovery evidence and owner alert rehearsal | Wiring healthy; recipient confirmed; backup/storage/alert delivery gates open |
| AA1 | Academy & Accounts scoped candidate readiness | Owned route matrix, preserved live/local fixes, focused regression and central integration handoff | 49 routes reconciled; 8 focused files passed; hosted acceptance pending |
| AA2 | Academy authoring handler acceptance | Actual opportunity/lesson/session checks and demonstrated fixes | Two local P1 fixes; 7 new cases and full 48-file verifier passed; central release pending |
| AA3 | Academy/account UI subset | Desktop/mobile public shells and isolated Studio/learner states; demonstrated owned UI fixes | P2 progress-label contrast fixed; 14 page observations, 16 component checks and full 48-file verifier passed; hosted acceptance pending |
| AA4 | Populated Academy authoring and learner progress UI | Failed-save retention, course selection, successful progress and keyboard/zoom-equivalent checks | P1 wrong-course brief fixed; 45 component observations and full 48-file verifier passed; hosted acceptance pending |
| AA5 | Academy Pricing & sales UI | Populated pricing, role/lock/provider-disabled states and save/conflict retention | 38 component observations and full 48-file verifier passed; no application fix required; hosted acceptance pending |
| AA6 | Academy review/readiness UI | Draft readiness, rights, roles and rejected/conflicting review actions | 50 component observations and full 48-file verifier passed; no application fix required; hosted acceptance pending |
| AA7 | Academy layout/banner editor UI | Empty/populated slots, owner/approval states and save/conflict retention | 22 component observations and full 48-file verifier passed; no application fix required; hosted acceptance pending |
| AA8 | Academy & Accounts consolidated candidate/hosted handover | Reconciled route/method inventory, evidence layers, integration notices and prioritized next package | 49 routes reconciled; AA1–AA7 evidence consolidated; AA9 checkout return UI next; hosted gates remain open |
| AA9 | Checkout return UI | Response ordering, malformed data, status/retry/polling and navigation | Two local P2 display fixes; 44 browser observations and full 48-file verifier passed; hosted/provider acceptance pending |
| AA10 | Learner library UI | Empty/error/populated/account-specific composition and navigation | 21 browser observations and 48 test files passed; no application fix; hosted gates open |
| AA11 | Enrollment action UI | Free/test-paid/access/unavailable and retry/navigation controls | 40 browser observations and 48 test files passed; no application fix; hosted gates open |
| AA12 | Academy banner admin handlers | JSON save/read/CAS/input/owner/rate/error cases | Two P2 error-handling fixes; seven direct handler cases and 49 test files passed; hosted gates open |
| AA13 | Covers UI | AA13 cover panel role/rights/error/course-switch fixture acceptance | 34 browser observations and 49 test files passed; hosted gates remain open |
| AA14 | Submission UI | AA14 reservation/form/retry-identity fixtures passed; no transfer | 36 browser observations and 49 test files passed; hosted gates remain open |
| AA15 | Review-Recovery UI | AA15 review/recovery/attachment control fixtures passed; no real decision or recovery | 56 browser observations and 49 test files passed; hosted gates remain open |
| AA16 | Candidate consolidation | AA9–AA15 evidence and integration/hosted gates reconciled | 49 routes verified against source; docs-only reuse of AA15 verifier; AA17/AA18 next |
| AA17 | Accounts UI | AA17 22 inventory UI checks; malformed-response and stale reset-guidance fixes | 22 browser observations and 49 test files passed; hosted gates remain open |
| AA18 | Marketing UI | AA18 28 Marketing role/lifecycle/private-create/opening-retry UI checks | 28 browser observations and 49 test files passed; hosted gates remain open |

## Rules for each task

1. Read `AGENTS.md`, this register and the immediately preceding handoff. Consult specific plan sections/files as needed; do not reread the entire task history or all old evidence.
2. Inspect current commit, working tree and relevant live state. Preserve unrelated changes and existing TNGO identity/resources.
3. Complete only the assigned checkpoint. If its scope grows substantially, define a named sub-checkpoint and hand it off separately rather than growing the task indefinitely.
4. Run focused checks while fixing issues. Run the required full verifier for application changes before calling the checkpoint validated. Do not rerun an unchanged passing suite for documentation-only handoffs.
5. Save evidence with clear provenance: static/local integration/mocked browser/real provider/human test. Never represent a dependency-blocked check as passed.
6. Save `HANDOFF-CP<number>.md`: completed work; commit/working-tree state; tests and evidence; deployed versus local state; unresolved defects/dependencies; exact next task. Keep it concise and exclude credentials or copied logs.
7. Update this register and checkpoint the authorized source/document changes in Git. Preserve source history.
8. End the task after the handoff. Start a fresh task for the next checkpoint when a create-task tool is available; otherwise give the user one copy/paste continuation prompt. Do not claim a task was created when the tool is unavailable.
9. If an external dependency blocks the checkpoint, record what is blocked and why, complete independent work within that checkpoint, and hand off the next independent checkpoint. Carry the blocker into the final readiness gate; never silently drop it.

Publication approval for version 74 is recorded. That does not mean future builds are already published. Follow the applicable authorization and supported Sites release workflow. Test-only Stripe, manual editorial approval and private-by-default content remain mandatory.
