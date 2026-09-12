# Academy owner paywall controls

## Location and behavior

Operations Studio → Academy → Class paywalls → Course Studio → Pricing & sales → choose a class.

Paid classes have **Turn paywall on** and **Turn paywall off** buttons, available to the TNGO owner in draft, review, approved and published states. Archived classes cannot change. Free classes explain that a draft one-time price is needed before enabling a paywall.

- Off: signed-in learners can enroll without payment. The reviewed access model, saved USD price, course content and publication state remain unchanged.
- On: non-purchasers need a valid purchase again. A learner who joined during free access can buy the class later and retain their progress. Existing valid purchasers keep access across both settings.
- Switching off does not issue refunds, delete orders, or cancel previously opened Stripe sessions. Those can still settle through the existing verified webhook. Turning on does not activate suspended checkout or configure Stripe.
- No control publishes content. Stripe remains test-only.

## Backend

Generated migration 0034 adds `academy_courses.paywall_enabled`, default true, and installs owner-only update/default-insert guards. It adapts enrollment/progress guards for owner-disabled paywalls and permits an exact verified purchase to upgrade an existing null-entitlement enrollment. Checkout insert and route filters reject newly initiated checkout while disabled.

The owner-only same-origin PATCH endpoint validates the expected course version, changes the setting and writes an audit event in one D1 batch. Stale writes are rejected. Public course data shows effective free enrollment while disabled; the underlying course price is preserved. The shared learner predicate applies the setting to the library, lessons, progress and playback authorization. Publication and instructor restrictions still apply.

## Verification and release

The integration suite exercises the actual owner handler, enrollment, checkout, signed payment webhook, lesson/library/progress and database triggers: off → free enrollment and progress → on → access denied → purchase upgrade → progress retained → off/on with purchaser access preserved. It also rejects non-owner, malformed and stale updates. Browser tests exercise both real control buttons and disabled non-owner controls at desktop/mobile sizes, using isolated API fixtures.

Evidence: `docs/evidence/20260913/academy-paywall-controls/`.

This update is not published. Previous automatic review rejected publication because explicit owner approval is required. Do not retry deployment or work around that decision until approval is provided. Saved version 73 predates these controls and must not be presented as containing them.
