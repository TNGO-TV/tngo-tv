# Creator commercial controls

Course Studio → Pricing & sales provides scoped creators/editors with draft free access or a one-time USD course price, a price preview, and exact saved-price test-checkout status. The dedicated PATCH pricing endpoint uses verified course scope, same-origin enforcement, strict integer minor units, draft/version checks, and atomic audit evidence of before/after values and account identity. Course creation and the existing full brief API still accept initial/draft commercial terms; the new audit action specifically records dedicated pricing saves.

Reviewed prices remain frozen through existing database guards and course snapshots. Checkout activation/suspension remains owner-only and exact-price matched. Changing a draft price does not create Stripe objects, activate checkout, modify existing orders, charge cards or enable payouts. Existing paid test enrollments retain their existing backend entitlement rules.

USD and test mode reflect the current checkout implementation. Additional currencies, subscriptions, coupons, bundles, revenue shares, creator onboarding fees, tax calculation, refunds and payouts are not introduced by these controls. Do not display an invented earnings estimate or substitute the proposed $10 creator application fee for a course purchase.

Tests execute actual migrated SQL for exact cents, before/after audit evidence, stale-write protection, invalid/free/paid terms, and permission/lifecycle denial. Real signed-in acceptance remains pending alongside Clerk cutover. No production changes are required to develop these controls.
