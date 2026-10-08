# Creator subscription lifecycle checkpoint — 2026-10-08

Parent checkpoint: 0d3ac731737f6bd7f8b7bd85c43f3d9f9641a572.
Branch: codex/tngo-next15-commerce-odoo-20261008.
Workspace: /srv/ammosync/workspaces/tngo-next15-commerce-odoo-20261008.

## Implemented and tested

The actual recurring lifecycle now extends the existing Stripe-test foundation. It is no longer only a commercial policy declaration.

- A verified Clerk subject with an active, verified Creator channel and active editor/admin membership can start their own USD100/month test plan. Existing accepted-invitation membership rules remain intact. Viewers, Instructor-only accounts, email-only identities and caller-selected prices/company/account fields cannot start it.
- Checkout uses the existing test API key, test-enabled flag and webhook secret. The adapter rejects live keys, fixes the Stripe origin and API version, sends a fixed monthly USD100 price and explicit account/channel/company/website/plan metadata, and validates returned provider IDs. No caller controls price, interval, tax, discount or customer identity.
- The customer explicitly accepts the monthly renewal terms in the billing UI. One nonterminal plan is permitted per verified account. Concurrent starts and retries after a lost checkout response converge on one local record and one Stripe idempotency key.
- The existing /api/webhooks/stripe-academy endpoint verifies signatures and test mode before dispatching supported Creator events. The existing Academy payment path remains in place. No new webhook secret or endpoint registration is required by this code.
- Successful subscription activation requires the correct Checkout binding, exact recurring subscription, matching USD100 invoice and service period, a paid invoice-payment record, matching succeeded PaymentIntent and charge, and the same customer/account/company metadata. An invoice.paid label alone is insufficient.
- Monthly renewal records another invoice while preserving prior periods. Failed payments can recover on current provider proof; delayed failure events cannot reverse a currently paid invoice. Expired checkout records remain retained and allow a separate new attempt.
- Partial and full refunds use the provider charge's cumulative refunded amount. Allocation snapshots retain the common 18% gross policy, exact minor-unit conservation and refund reversals. Full refunds and disputes do not appear as an active paid billing state. Refunds are observed, not initiated by this feature.
- Cancellation is scheduled at period end using a stable account-owned command and provider idempotency key. A lost acknowledgement remains visibly pending until confirmed. Retries are safe; a revoked Creator membership does not prevent that same customer canceling their existing plan. Confirmation does not depend on an unrelated invoice lookup succeeding.
- Immutable events, optimistic versions, current-source checks and paired audit/outbox receipts prevent a skipped write from leaving partial billing evidence. A malformed replay, missing paired receipt, moved service period, altered identity or terminal-state resurrection fails closed. All accounting outbox topics remain inactive.
- /account/billing now displays actual saved subscription and invoice state, cancellation timing, payment/refund amounts, safe checkout resume and provider refresh controls. The former blanket statement that no subscription was active was removed. Instructor monthly fee remains zero and the per-booking data rate remains unset.
- No existing media, course, publishing or workspace entitlement is automatically granted, revoked or replaced by this billing code.

## Migration integration

0053_creator_subscription_lifecycle.sql is reserved for this lane and creates four scoped evidence tables with integrity triggers: creator_subscriptions, creator_subscription_invoices, creator_subscription_events and creator_subscription_commands.

Root owns db/schema.ts and drizzle/meta/_journal.json. Neither was edited here. The exact schema appendix generated from actual migrated SQLite metadata is at docs/architecture/0053-creator-subscriptions-schema-appendix.ts.txt. Append it to the central schema, add the reserved journal entry, verify the complete chain including 0050–0052, and apply the native migration before deployment.

## Odoo ownership and limits

Odoo remains the accounting authority for company1/website1. These native Stripe-test invoice/payment observations are reconciliation evidence, not posted Odoo invoices or balances. The inactive outbox carries complete snapshots and source hashes; downstream posting must reconcile by invoice/source identity and must never sum repeated observation snapshots as new revenue.

No Odoo invoice/partner mapping, journal posting, tax automation or exchange-rate conversion is invented. TNGo Media's South Africa/ZAR fiscal settings remain untouched; USD100 is the approved Creator plan's transaction currency. Odoo records, company scope and existing course order evidence remain preserved.

This checkpoint does not provide a payment-method portal, immediate cancellation, resume/upgrade/proration, discounts, credits, automated taxes or refund initiation. Those flows require separate explicit business/provider integration. A lost checkout creation older than 23 hours is held for reconciliation because repeating a create after Stripe's idempotency retention could create a duplicate subscription.

## Verification

Final source: 69 targeted tests passed, zero failures or skips. These include actual signed webhook execution through the real adapter and service, real migrated SQLite, React component event handlers and rendered UI states, existing combined customer/Academy journeys and previous commerce tests. Final type-check, targeted lint and production build passed.

The broader verifier ran once for this slice: 1,280 total, 1,262 passed, 10 skipped, 8 failed. Every failure asserts the contiguous central migration chain because this isolated checkout lacks the other lanes' reserved 0050–0052 and the central 0053 journal entry. This is not reported as a full-suite pass. It ran before the final period-binding, closed event-selection and cancellation-outage fixes; those changes were followed by passing affected tests, type-check, lint and a fresh production build.

verification.json records the eight exact failures, final file hashes and log hashes. Gzip logs preserve the original verifier, final targeted test and final build output byte-for-byte.

No actual Stripe requests, sessions, invoices or charges were created during validation; provider responses were synthetic fixtures. No live payment flag, provider setting, secret, Odoo tenant record or production data changed. No email was sent. Browser acceptance and real Stripe-test checkout remain pending the integrated deployment.

## Provider-connected acceptance remaining

Audit event selection on the existing verified Stripe webhook endpoint, retaining its existing secret. Supported Creator events are checkout.session.completed/expired and existing async checkout success/failure; customer.subscription.created/updated/deleted/paused/resumed; invoice.paid/payment_failed/finalized/voided/marked_uncollectible; charge.refunded and charge.dispute.created/closed. Preview/upcoming invoices and unrelated billing events do not enter Creator processing.

After central migration and code integration, verify the signed-in Creator billing page, one test checkout, recurring invoice/payment confirmation, cancellation confirmation and an account-isolation check. Native Odoo invoice/partner synchronization remains separate pending integration work.

## Primary API references used

- [Stripe Checkout creation](https://docs.stripe.com/api/checkout/sessions/create?api-version=2025-06-30.basil): recurring Checkout mode and fixed recurring price data.
- [Stripe subscription billing-period change](https://docs.stripe.com/changelog/basil/2025-03-31/deprecate-subscription-current-period-start-and-end): current billing periods are read from the subscription item in Basil.
- [Stripe invoice objects](https://docs.stripe.com/api/invoices/object?api-version=2025-06-30.basil): parent subscription association and line service periods.
- [Stripe invoice payments](https://docs.stripe.com/api/invoice-payment/list?api-version=2025-06-30.basil): payment evidence linked to the invoice.
- [Stripe cancellation](https://docs.stripe.com/billing/subscriptions/cancel): period-end cancellation semantics.
