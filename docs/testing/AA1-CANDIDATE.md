# AA1 — Academy & Accounts candidate-readiness checkpoint

13 September 2026. Owner: Academy & Accounts; Central Command owns integration, migration ordering and publication. Baseline: clean `da22302`. **This is an owner-scoped candidate-readiness package, not a release or overall go/no-go decision.**

## Updated baseline

Fresh Sites read confirms active version 77. Central Command's verified recovery receipt identifies its source as `b1cd33c0a055d4151eebba8214139a2c32e2dce5`. The local checkout preserves CP2–CP4 improvements and later recovery work; none was reset or replaced.

The newer Central Command recovery receipt supersedes CP6-B's unavailable-backup finding: actual encrypted extraction/restore verified 85 application tables and 1,913 rows, 42 R2 objects, runtime configuration and provider recovery records. All 41 playable Stream entries have backup coverage; two use decoded playback copies rather than original uploads. These are adopted receipts, not captures repeated by AA1. Off-host storage, ongoing operations and identity password-preserving restore remain distinct limitations owned by Operations/Central Command.

The owner states there are no customer users. Preserve the single observed Clerk record; its current role requires private classification and is not assumed to be a customer. A Clerk password-hash CSV is not an Academy development prerequisite. No account reset, provider mutation or new roster request was made here.

## Route/evidence reconciliation

[AA1 route matrix](AA1-route-coverage.csv) covers **49 owned routes: 16 pages and 33 APIs**, including account inventory, learner device authorization, Academy banners and the Stripe Academy webhook. Nineteen were labelled Needs coverage reconciliation in the historical register. Every owned row now has a role/journey family, supported methods, existing evidence and a named next action. Central Command can merge this scoped matrix into the consolidated register; AA1 does not rewrite another owner's route rows.

Evidence mapping is not full coverage certification. Exact source references are listed as a navigation aid; absence may mean composed paths (the lifecycle test does this), while presence may only mean a static assertion. Family tests are not proof that every route method executes. API handler integration, static/SQL contracts, historical browser observations and missing hosted acceptance remain distinct. All routes are classified as implemented locally with named further verification; no remaining row is an unexplained inventory placeholder.

| Family | Existing evidence and limit | Next work |
| --- | --- | --- |
| Account and roles | Actual local identity/SQL/JWT tests; CP6-A anonymous UI/redirect/401 observations on v74 | AA-N01: normal hosted signup/inbox/recovery/login/logout and role scopes on integrated candidate; classify existing provider record privately |
| Course authoring/review | Actual isolated lifecycle, resource edit/CAS, owner approval and instructor review tests; UI contracts are static | AA-N02: authentic instructor-to-owner hosted journey; AA-N08: actual lesson-edit/session projection tests |
| Commerce/pricing | Actual test-fixture checkout/webhook/refund/dispute/paywall routes and exact-cent pricing; provider boundaries mocked | AA-N02: real Stripe test-only checkout/callback/cancel/pending/refund/dispute/repurchase |
| Protected learning | Actual entitlement/content/progress/replay tests and gated token issuance; UI source checks | AA-N03: decoded video/article/progress reload across real browsers and revoked/cross-account access |
| Private course media | Actual services/SQL for reserve/process/review/attach/private covers with provider/R2 fixtures | AA-N02: authentic upload/resume/provider processing and explicit human approval |
| Discovery/layout | Static UI contracts, CP2 local crawl and typography, banner service/SQL checks | AA-N06: integrated candidate catalogue/detail/announcement/empty states, layout save/reload and public assets; development preview remains unavailable in production |
| Marketing opportunities | Static route/UI assertions and SQL lifecycle guards | AA-N07: direct handler create/replay/open/conflict/denial tests; do not call these complete handler coverage |
| Learner device | Actual local create/poll/owner approval/expiry/revocation and Clerk boundary tests | AA-N05: decide learner versus owner-operated activation; physical device acceptance remains separate |

## Existing fixes to include in integration

Comparison of owned source against live v77 confirms four differing files:

- `app/api/academy-studio/courses/[courseId]/review/route.ts`: CP3-F01 uses instructor workspace for channel audit; CP3-F02 awaits async transitions so failures reach controlled route handling. Both remain local relative to v77.
- `app/api/academy/learner/courses/[courseId]/progress/route.ts`: CP3-F02 awaits progress-event replay so conflict responses are controlled. Local relative to v77.
- `app/academy/academy.css`: CP2 typography/mobile-grid changes remain local relative to v77.
- `lib/server/academy-public.ts`: `listPublishedAcademyCourseSlugs()` shares catalogue publication/rights/instructor gates without the UI limit. Coordinate this shared sitemap contract with Central Command/Public Experience.

AA1 introduces no new application changes. No new confirmed P0/P1 defect was established by this bounded review; that is not an exhaustive absence claim. Existing P1 fixes have fresh local regression evidence and remain release-pending. Git comparison shows no `drizzle/` difference between v77 source and this baseline; Central Command must still verify the full integrated migration state before release.

## Executable next work and dependency split

| ID | Type / priority | Exact next action | Dependency |
| --- | --- | --- | --- |
| AA-N01 | Hosted acceptance / P1 for account UAT | Normal inbox/signup/recovery/login/logout and role allow/deny scripts | Real participant/inbox; not a reset or CSV export |
| AA-N02 | Hosted acceptance / P1 for course UAT | Approved authentic course through authoring/private upload/review/free and Stripe-test purchase | Content rights, instructor/owner/learner participation and existing provider test setup |
| AA-N03 | Hosted acceptance / P1 for learning UAT | Real video playback/retry/reload/completion and access denial after revocation | Approved ready course and entitled test learner |
| AA-N04 | Product behavior decision | Durable progress stores percentage, not exact playback time. Propose seconds/duration/version API and migration contract to Central Command if exact resume is selected | Scope decision; no silent migration or claim of exact resume |
| AA-N05 | Product behavior decision | Current device approval is owner-only; agree learner self-activation policy before changes; then device UAT | Shared auth/device contract with Central Command and Public Experience |
| AA-N06 | Candidate UI acceptance | Run current candidate account/Academy desktop/mobile/deep-link/error and layout checks using isolated fixtures | Candidate preview; no need to wait for production content |
| AA-N07 | Local evidence gap | Direct tests of opportunity POST/PATCH retry identity, stale transitions, owner denial and no automatic activation | Independent local work, no external prerequisite |
| AA-N08 | Local evidence gap | Direct tests of lesson PATCH optimistic course/lesson versions, audit/rollback and signed-in session projection scope | Independent local work, no external prerequisite |

Real billing activation remains a separate package after approved commercial terms and provider acceptance. Existing issued playback tokens can last two hours; new-token denial is not immediate invalidation. Keep that limitation explicit during AA-N03. Automated classification does not replace real owner review. No advertised behavior or access policy was changed by this reconciliation.

## Verification and shared contracts

Fresh focused regression passed **8 test files**, zero failures: lifecycle, paywall, Clerk customer integration, media, covers, pricing, layout templates and Studio workflow integration. The last file was executed for its existing instructor/device cases; non-Academy tests were not modified. All use local fixtures or isolated SQL with substituted provider/auth boundaries as documented in their sources. This run tests the current source after Central Command's intervening recovery changes; it does not establish hosted acceptance.

No full verifier rerun for this documentation-only checkpoint. Historical CP5 full-verifier results are preserved as historical, not asserted to validate the entire newer combined candidate. Central Command must run its required full verifier on the exact integrated release. JSON, matrix counts/evidence paths, diff whitespace and unchanged application source were checked for AA1.

No new API/schema/migration request. Report existing shared integration surfaces: `listPublishedAcademyCourseSlugs` for sitemap, identity middleware/`worker/index.ts` and shared auth helpers, learner-device versus TV presentation contract, and Stripe payment-event versus creator-ledger boundary. No other owner's checkout edited; no deployment, credential reads, messages, broadcast, media capture or billing activation.
