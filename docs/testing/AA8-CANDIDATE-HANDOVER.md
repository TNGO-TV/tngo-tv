# AA8 — Academy & Accounts consolidated candidate handover

13 September 2026. Baseline `e425a56`, clean working tree on entry. Documentation/evidence checkpoint only. Fresh Sites metadata reports the existing TNGO Site active, latest version **78**, public URL `https://tngotv.com`. This metadata does not establish v78's source SHA or acceptance of its workflows. No deployment or integration of the external release occurred here.

## Coverage reconciled

[AA8 route matrix](AA8-route-coverage.csv) supersedes the AA1 matrix for current coverage; AA1 remains historical. All **49 owned routes (16 pages, 33 APIs)** match the current source inventory, with no added/missing owned route or API method mismatch. Every row retains historical references and adds a local evidence classification, hosted/human status and named next action. Evidence paths resolve. [Reconciliation evidence](evidence/AA8/reconciliation.json) records counts, hashes and checks.

| Evidence layer | Established evidence | Practical limit |
| --- | --- | --- |
| Source/static contracts | Existing versioned UI/learner/Stripe assertions and route exports | Reading source or finding a route string does not execute a handler or browser journey |
| Local handler/service/SQLite | AA1 focused eight-file run; AA2 seven direct handler cases for four routes; existing lifecycle, pricing, paywall, media, covers and layout tests | Isolated database and substituted identity/provider boundaries; family references do not certify every method |
| Local application browser | AA3: 14 observations, including 12 page visits and two search checks | Isolated SQLite, Clerk disabled, external requests blocked |
| Component browser | AA3: 16; AA4: 45; AA5: 38; AA6: 50; AA7: 22 observations | Actual components/CSS, intercepted APIs and fixture persistence; role visibility is not server authorization |
| Hosted/provider/human | Historical CP6-A anonymous entry observations; current Site metadata | No normal signed-in account, real course/Stripe-test/media or human acceptance established by AA1–AA7 |

The total is **185 historical browser observations**, including repeated states/viewports. They were not rerun in AA8 and are not unique scenario or end-to-end counts. Full-verifier evidence from AA7 reports identity, typecheck, lint, build and **48 test files passed**, with 68 lint warnings and zero errors. No application changes since that checkpoint; no unchanged suite rerun for this documentation-only task. Central Command must validate the exact integrated source after integration.

AA-N07/08 are closed only for AA2's bounded opportunity create/open, lesson edit and scoped session handler cases. AA-N06 is partially covered by AA3–AA7, not globally closed. The production-disabled course-preview path is explicitly unavailable, with local 404 evidence. `/academy/firearms-101`, signup, account inventory, activation and Academy Studio landing do not inherit full browser acceptance from neighboring routes. Library and checkout-return pages do not inherit learner-component or checkout-handler acceptance.

Banner evidence is also bounded: the existing test executes service/SQLite publication and CAS checks, public GET and unauthorized admin POST. AA7 intercepts admin API requests; it does not prove successful admin GET/POST multipart handling or database persistence. The public banner route offers GET only; the old family next-action wording suggesting both GET and POST has been corrected in AA8.

## Candidate fixes for Central Command

| Source checkpoint | Fix / integration note | Status |
| --- | --- | --- |
| Prior CP2/CP3, preserved by AA1 | Academy typography; review audit workspace and awaited error handling; awaited progress replay; `listPublishedAcademyCourseSlugs()` publication gates | AA1 compared these against v77. Reconcile against actual v78 source before integration; do not assume still absent or already released |
| `f19d3ea` / AA2-F01 P1 | Opportunity opening uses existing platform `audit_events`; replay requires matching actor/key; audit failure rolls back opening | Local handler regression passed |
| `f19d3ea` / AA2-F02 P1 | Lesson-version race cannot claim course version or rename episode on a losing request | Local race/rollback regression passed |
| `c7a282a` / AA3-F01 P2 | Explicit dark progress-label text on pale panel | Local contrast improved from 1.015:1 to 16.333:1 |
| `619066b` / AA4-F01 P1 | Course editor form keyed by selected course so switching does not submit the previous course's brief | Browser reproduction and failed-save retention regression passed |
| `37b5c5e`, `12b3ad5`, `e425a56` / AA5–AA7 | Pricing, review and layout acceptance harnesses/evidence | No application fixes required in these bounded checks |

AA2–AA7 change exactly four application files relative to AA1 commit `2d6a385`: `app/api/academy-studio/opportunities/[opportunityId]/route.ts`, `app/api/academy-studio/lessons/[lessonId]/route.ts`, `app/academy/academy.css`, and `app/course-studio/course-studio.tsx`. Their tests, harnesses and evidence accompany their commits. No schema, migration, dependency or hosting file changes in that range. Preserve prior candidate history; this is not an instruction to cherry-pick all commits blindly onto v78.

Shared integration notice: new Academy opportunity-open events use action `academy.marketing_opportunity.opened`, entity type `academy_marketing_opportunity`, and the subject channel in the JSON payload of `audit_events`. Legacy channel-ledger replay remains readable. Central audit consumers must account for that location. Existing shared sitemap helper, identity/worker integration, device authorization versus TV presentation, and Stripe payment events versus creator accounting remain Central Command contract surfaces. AA8 proposes no new shared contract or migration.

## Remaining work and acceptance gates

Priorities below describe readiness gaps, not newly demonstrated defects. No new application defect was established by AA8.

| ID / owner | Status and concrete next action | Dependency / evidence required |
| --- | --- | --- |
| AA-N09 / Academy, next independent package | Checkout return component: loading/pending, verified access, paid-but-unavailable, failed/expired/refunded/disputed, malformed/error response and retry, bounded polling/cleanup, correct learner/course links | Local current-component browser fixtures; no provider activation or content prerequisite |
| AA-N06 / Academy, later local packages | Signed-in library populated/empty/error UI; account/signup/inventory/activation and Studio landing UI; media/marketing states; successful banner admin handler reads/writes; broader keyboard/focus/native zoom/accessibility | One bounded package per task; select exact route/method and inspect existing tests first |
| AA-N01 / Academy + participants, hosted P1 gate | Normal signup/verification inbox/recovery/login/return-to/logout/expiry; owner/instructor/learner and cross-account/revoked access | Integrated candidate, small named roster with normal inbox participation; privately classify existing provider record; decide offered Google path if unresolved |
| AA-N02 / Academy + owner/content/provider participants, hosted P1 gate | Authentic instructor draft, private media upload/processing/retry, rights/review/owner approval, free enrolment and Stripe test-only checkout/webhook/cancel/delay/replay/refund/dispute/repurchase | Inventory already-held approved outline/media/artwork/pricing first; eligible participants and test provider setup; successful publication requires applicable approval |
| AA-N03 / Academy + learners, hosted P1 gate | Protected article/video, seek/startup/retry, library/progress reload/completion, cross-account denial and revoked access | Ready approved course and entitled test learner; physical mobile Safari/Chrome and agreed network observations |
| AA-N04 / Central Command + Academy | Exact cross-session timecode resume decision remains open; current durable progress is percentage | If selected, agree seconds/duration/version API and migration before implementation; percentage is not saved playback time |
| AA-N05 / Central Command + Academy + Public Experience | Owner-only device approval versus learner self-activation remains open; then create/poll/approve/expiry/revocation and physical playback | Shared policy decision and actual device acceptance; do not silently broaden permissions |
| Release / Central Command | Reconcile v78 source and all owner histories/migrations, integrate compatible fixes, run exact-candidate verifier, apply publication authorization and hosted smoke/UAT | AA8 is prepared evidence, not release approval or overall go/no-go |

Previously issued playback tokens can last two hours (AA1 finding); denying new tokens does not instantly invalidate existing ones. Measure this in AA-N03 and obtain an explicit acceptance decision or change. Browser viewport/reflow fixtures do not establish physical-device, native zoom or assistive-technology acceptance.

The newer verified recovery receipt supersedes CP6-B's historical unavailable-backup finding; AA8 did not repeat captures. Off-host copies, ongoing backup/alert operations and identity password-preserving restore remain Operations/Central Command matters, not a fresh blanket Academy prerequisite. Preserve the existing account record; no customer reset/export dependency is introduced. Stripe stays test-only, imports private, and rights/editorial publication manual.

## Exact next checkpoint — AA9

On a fresh task, read `HANDOFF-AA8.md`, ownership and current source/live metadata. Exercise `AcademyCheckoutStatus` in `app/academy/checkout/[orderId]/status.tsx` with isolated API fixtures at desktop/mobile widths. Cover the AA-N09 states above, keyboard retry and absence of access links without entitlement; inspect delayed/out-of-order responses and unmount cleanup without assuming a defect. Use bounded simulated polling time. Keep API authorization, signed Stripe events and human/provider checks distinct. Fix only demonstrated owned defects, run the required full verifier for application changes, save evidence/handoff, update coverage/register and commit. Stop after AA9. Do not activate providers, deploy, publish fixtures or edit another owner's checkout.
