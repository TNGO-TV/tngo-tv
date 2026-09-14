# AA16 — Consolidated Academy candidate handover

14 September 2026. Clean baseline `9be99a2`; first of three checkpoints explicitly requested in this task. Existing Site metadata active/latest version **79**. No deployed-source comparison, integration or publication here; Central Command owns those actions.

[Current matrix](AA16-route-coverage.csv) supersedes the AA8 matrix for subsequent updates. All **49 routes (16 pages, 33 APIs)** match the owned source inventory and exported methods. Evidence paths resolve. Renamed historical AA8-specific columns to current evidence/status fields, carried forward closed local gaps and named remaining actions. [Reconciliation](evidence/AA16/reconciliation.json) contains counts and checks. No unexplained new/missing owned route.

| Checkpoint / commit | Added evidence or fix | Limit |
| --- | --- | --- |
| AA9 `9ac0d1b` | 44 checkout UI observations; P2 stale/previous-order responses and malformed payload display fixed | Synthetic API/order responses; real entitlement remains backend authority |
| AA10 `6201368` | 21 library page/grid observations | Injected account/library service; no real auth or database isolation proof |
| AA11 `02f5ea0` | 40 enrollment UI observations | Captured navigation, no Stripe transaction |
| AA12 `5e1ca65` | Seven actual admin banner handler/SQLite cases; P2 GET database-error response and null-JSON handling fixed | Supplied owner identity; JSON-existing-asset contract, not multipart upload |
| AA13 `018e230` | 34 cover panel observations | Existing logo fixture, synthetic save/errors; actual file validation remains handler evidence |
| AA14 `2884af7` | 36 private media submission observations | No upload URL or tus transfer; reservation/retention/retry identity only |
| AA15 `9be99a2` | 56 media review/recovery observations | Rejected decisions/recovery and synthetic private attachment; no real provider review/recovery/publication |

These add **231 historical browser observations** to AA3–AA7's 185, totaling **416**. Counts include repeated viewports and fixture states; they are not unique scenarios, end-to-end acceptance or fresh AA16 execution. AA12's seven handler cases are separate. AA15's unchanged full verifier passed identity/typecheck/lint/build and 49 test files (68 existing warnings). Documentation-only AA16 reuses that evidence without rerunning passing fixtures.

## Integration notices

Exactly two application files differ between AA8 (`20b080c`) and AA15: `app/academy/checkout/[orderId]/status.tsx` (AA9 response validation/order isolation) and `app/api/studio/academy-banners/route.ts` (AA12 controlled GET errors and malformed JSON-object rejection). The latter now returns the existing generic Academy 500 for database-list failure, and 400 for null/scalar/array JSON shape. No shared helper, schema, migration, dependency, hosting file or other-owner checkout changed in this span.

Earlier AA2 lesson/opportunity fixes, AA3 contrast, AA4 course-form isolation, CP2/CP3 review/progress fixes and shared sitemap helper remain part of candidate reconciliation described by AA8; do not assume they are absent from or already in v79. Retain the opportunity platform-audit location notice (`audit_events`, `academy.marketing_opportunity.opened`) and legacy replay support. Central Command must compare actual release source before integrating, preserve all histories, validate the exact combined candidate and manage publication.

## Remaining work, without repeating local fixtures

1. **AA17 next:** account inventory `/studio/accounts` loading/populated/error/refresh UI and current operational guidance. Existing copy refers to a reset/replacement owner; check it against the current mandate to preserve accounts. Inspect API output shape, use synthetic counts and no provider/account mutation.
2. **AA18:** Course Studio Marketing opportunity states, owner-only open control, rejected opening retention and private-draft success. AA4 already covers failed create retention; AA2 executes create/open handlers. Add the missing component interactions without claiming live opportunity publication.
3. Other local gaps remain: signup/activation/Studio landing presentation, complete keyboard/focus/native zoom/assistive technology, real transfer cancellation/resume and media playback. Select one bounded package from concrete evidence needs after AA18.
4. **Hosted P1 acceptance gates remain:** normal signup/inbox/recovery/login/logout/role revocation; authentic approved course through private media/review/free enrollment and Stripe test lifecycle; protected playback/progress/library reload and cross-account denial. These need integrated candidate, approved existing material and eligible participants, not duplicate component runs.
5. **Product/shared decisions:** exact timecode resume (percentage is not saved time); learner versus owner-operated device approval; offered Google path if unresolved. Previously issued playback tokens may last two hours—new-token denial does not prove immediate invalidation. Actual device/network and human acceptance remain distinct.

Verified recovery receipt remains adopted; no new backup capture or blanket Clerk-export/reset prerequisite. Operations/Central Command retain off-host/ongoing alert-recovery and creator-accounting responsibilities. Private imports, test-only Stripe and explicit editorial approval stay intact. No new defect is established by this reconciliation alone and no overall release go/no-go is asserted.
