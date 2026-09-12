# Academy paywalls and end-to-end access

Continues the existing TNGO Site and its D1/R2 bindings. One-time course purchases use the existing USD prices and Stripe test-only checkout. Subscriptions, creator payouts and live charging remain outside the current implementation.

## Learner journey

- Published class pages show the recorded price, a class-access panel and a public outline. The signed-in learner's current access determines whether the action opens checkout or continues learning.
- Locked lessons link to the class-access panel. Enrolled lesson links select the requested lesson in the protected learner page. A signed-in visitor opening a published class's learner URL without access sees the paywall; unpublished classes stay unavailable.
- Free classes enroll through the existing account-bound enrollment endpoint. Paid classes open Stripe only when hosted test configuration and owner-activated commerce match the current course price.
- Payment return pages only read account-scoped state. The signed webhook retrieves the provider object, validates identity and amount, then atomically records the paid order, purchase entitlement, enrollment and audit event. Duplicate events do not duplicate grants.
- The public page's access summary and checkout status use the same entitlement predicate as the library, lesson body and progress routes. Publication/instructor holds also suppress an unlocked display. Playback authorizes through the learner endpoint before requesting a signed video URL.
- Full refunds and disputes remove access. A later eligible purchase restores the enrollment while preserving progress. Existing dispute policy retains the hold even after a won dispute; it does not silently reinstate access.

## Fixed payment blocker

Migration `0033_academy_enrollment_time_guard.sql` replaces only the enrollment-insert guard from migration 0022. That rule compared ISO timestamps from the webhook (`YYYY-MM-DDTHH:MM:SS.sssZ`) lexically with SQLite's `CURRENT_TIMESTAMP` (`YYYY-MM-DD HH:MM:SS`). A same-day verified payment could therefore fail enrollment and roll back its entire transaction. The new guard normalizes start/expiry timestamps with `datetime()` while preserving course, learner, creator and lifecycle restrictions. Earlier migrations are unchanged. This is a trigger-only custom migration; no table schema changed.

## Evidence

`tests/academy-paywall.integration.test.mjs` runs the actual checkout, signed webhook, status, learner and progress handlers against all migrations in isolated SQLite. Only authentication context and Stripe transport are fixtures; signatures, SQL, transactions and route logic are real. It checks locked access, idempotent checkout, forged signature rejection, paid article delivery, progress reload, account separation, duplicate purchase prevention, full refund, repurchase, dispute and withdrawn-course status. Article/locked playback cannot request a video token. Existing media integration tests cover signed-media policy and provider boundaries separately.

`scripts/acceptance/academy-paywall.mjs` runs the real React components in a browser with mocked account/API responses. It checks anonymous sign-in, disabled checkout, retryable checkout failures, returning learners, free enrollment, payment-pending versus verified access, and mobile overflow. Screenshots and results are in `docs/evidence/20260912/academy-paywalls/`. This is not a real authenticated production checkout or video-delivery session.

## Remaining acceptance and architecture work

Hosted environment revision 14 has the existing Stripe test switch enabled and secret entries present. Presence does not prove those credentials or the webhook destination work. Do not claim a real Stripe checkout has passed from these isolated tests.

A read-only check of the live `/academy` catalogue returned `courses: []` with `unavailable: false`; no published class is currently available for this acceptance.

Before end-to-end hosted acceptance: use an owner-approved, published paid class with actual approved lesson media; exercise real sign-in, Stripe test checkout and webhook delivery, library/lesson access, video startup/seeking, progress reload and a test refund. Do not publish fabricated course records or change real course publication as a test side effect.

The broader platform backlog in `architecture-readiness-2026-09-09.md` remains open: production identity cutover, actual media/provider acceptance and delivery measurements, automated content-classification integration, reporting/appeals, creator fee/payout policy, and account reset/cutover. This paywall implementation does not constitute completion of that backlog or authorize live charging.

Validation: `node scripts/cloud-verify.mjs` passed identity, type-check, lint, build and all 43 test files. Existing lint warnings remain; there were no lint errors.
