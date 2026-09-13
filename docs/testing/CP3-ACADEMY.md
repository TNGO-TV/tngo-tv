# CP3 — Academy lifecycle checkpoint

Observed 13 September 2026. Baseline `d4347462bdab9282994a77fdabad48f4c620bcc1`, initially clean. Sites `get_site` confirmed the existing TNGO Site, public domain and latest version 74. The standard preview database was not used or changed. Every integration fixture opens a new in-memory SQLite database, enables foreign keys and applies all checked-in SQL migrations. D1 calls use a transactional local adapter; this is not a hosted D1 test.

## Fixes

- **CP3-F01, P1, fixed locally:** owner approval, requested changes and publication wrote channel audit events against a platform Academy subject. Such subjects cannot have a channel Studio workspace, and the audit trigger rejected the transaction. The handlers now select the course's instructor workspace, matching submission. Free and paid tests create actual courses through the handler, construct curriculum, request changes, resubmit, approve and explicitly release. They assert exactly one publication audit. No migration or weakening of the audit guard was required.
- **CP3-F02, P1, fixed locally:** review helpers and progress replay helpers returned promises from inside a `try` without awaiting them. Rejected promises escaped the route's error handler. They now return controlled errors; repeated publication, blocked paid publication and conflicting progress-event payloads assert `409` responses. Matching progress retries remain idempotent.

## Evidence and provenance

The new tests and existing integration tests collectively exercise the lifecycle in segments. This is **not** one browser/provider journey from upload to payment to decoded video. Authentication helpers and provider boundaries are explicitly substituted; real SQL, database guards and the named application handlers/services execute. The seeded commerce fixture is synthetic, isolated and never published to TNGO.

| Acceptance area | Evidence | What it establishes / limit |
| --- | --- | --- |
| Course creation, details, resources, modules, article lessons | `tests/academy-lifecycle.integration.test.mjs` | Actual create/edit handlers; exact retry identity; incomplete submission blocked; snapshot contains resources and article; draft edits freeze during review. Seeded approved instructor, fixture identity. |
| Editorial changes, approval, paid activation, release and discovery | Same file | Free and paid courses traverse requested changes/resubmission/approval/release; owner-helper denial blocks all review actions; approval alone stays private; exact-price test commerce required; public data omits article body; repeat release fails. Stripe account response is mocked. |
| Exact USD pricing | `tests/academy-pricing.integration.test.mjs` | Actual pricing route, integer cents, invalid input, stale write and scope denial; audit atomicity; pricing alone does not activate checkout. |
| Private cover storage | `tests/academy-covers.integration.test.mjs` | Private immutable storage metadata, dimensions/MIME/rights/byte limits, scope, unpublished cover denial, stale and concurrent cleanup. R2 is mocked; no image or production storage acceptance inferred. |
| Trailer/video transfer, processing, moderation and attachment | `tests/academy-media.integration.test.mjs`, `tests/academy-moderation.integration.test.mjs` | Real services/SQL: idempotent private reservations, provider privacy/identity checks, quarantine, owner decision, original lesson binding, version conflicts, bounded failures/retries. Stream transport and video objects are mocked; technical screening is not automated content approval. |
| Payment, library, protected article and revocation | `tests/academy-paywall.integration.test.mjs` | Actual checkout/webhook/status/learner/progress handlers; local HMAC-signed test events; duplicate/invalid signature/wrong amount, unpaid delay, async success/failure, expiry/retry, full refund/dispute, repurchase, scoped library and private article. Stripe session creation/retrieval are mocked. Return-page polling does not unlock; real cancel-button UX is unverified. |
| Paywall lifecycle | Same file | Owner off/on with version/audit, free enrollment, relock, purchase upgrade, valid purchaser retention and preserved completed progress after repurchase. |
| Progress and resume | Same file; static `app/academy/course-video.tsx` | Partial progress survives API reload, matching replay is idempotent, stale/backward/over-100/conflicting events fail, completion persists. Existing video retry keeps position in component memory; no cross-session video timecode persistence is claimed. |
| Protected video | Media integration plus paywall tests | Enrollment/lesson gates precede token issuance; exact approved media and current provider privacy checked. Token output/provider responses are fixtures. No decoded video, seeking, device or browser playback acceptance in CP3. |
| Test-only commerce/signatures and SQL guards | `tests/version-49-academy-stripe.test.mjs` | Configuration/parser/SQL and static contract checks; live credentials/events rejected. Do not count static assertions as real provider calls. |

Full verifier results and per-test names are saved in `evidence/CP3-validation.json`. CP2 browser screenshots remain historical evidence; no new CP3 browser screenshot or signed-in UI acceptance is claimed.

## Open gates to carry to CP6

| ID | Priority / state | Closure required |
| --- | --- | --- |
| CP3-01 | P1: hosted content/role journey blocked | Testing lead supplies approved real material and named instructor/owner/learner identities under CP1-04. Demonstrate creation, cover/trailer/video transfer, processing, human review and explicitly authorized release with private defaults. No approved hosted course availability is established by CP3. |
| CP3-02 | P1: real Stripe **test-only** acceptance pending | On approved course with hosted test configuration, complete success, cancel, pending/failure/retry and webhook arrival; verify exact amount/account, library, full refund/dispute and denial/repurchase. No real Stripe API calls, credentials, events or money movement occurred here. Fixtures do not close this gate. |
| CP3-03 | P1: real protected playback and browser UAT pending | After authorized test purchase, test desktop/mobile HLS playback, seeking, retry, progress reload/completion and revoked-access denial; recheck from another account. Existing issued tokens can live for two hours; revocation blocks new tokens, not immediate invalidation. Do not promise immediate takedown. |
| CP3-04 | Resume limitation / acceptance decision | Current durable data stores learner-reported percentage, not playback seconds. In-player retry retains position; reopening a page/device does not guarantee exact timecode resume. If exact cross-session video resume is required for invited testing, implement and verify it in a bounded follow-up before sign-off. |
| CP3-05 | P1: release verification pending | CP3 fixes are local until CP6's supported authorized release and smoke checks. Re-run editorial approval/publication and conflicting progress replay against that candidate. |

Carry **CP1-01 through CP1-04** unchanged. Original-master archive verification and infrastructure recovery remain CP5. Automated content classification remains unconnected; owner review is mandatory. CP2 sitemap/robots release checks also remain open. No official-brand data, publication policy, Stripe mode, production bindings or deployment was changed.
