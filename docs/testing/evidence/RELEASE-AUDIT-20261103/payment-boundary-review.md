Source inspected: `87c193bd2c8d4d99dfe5433cbd1e29b7128c8bc1`.

This is a source review, not a real Stripe transaction or an independently rerun test result. No payment, refund, dispute, transfer, credential or production setting was changed.

| Boundary | Inspected evidence | Limit |
|---|---|---|
| Test credentials | `lib/server/stripe-academy.ts:98` rejects live keys and requires the existing test-key predicate before returning credentials. | Hosted key values were not inspected or copied. |
| Booking price | `lib/server/native-billing.ts:16` reads the active availability row and copies its database amount into the order. | No hosted booking was created. |
| Payment webhook authority | `app/api/webhooks/stripe-academy/route.ts:185` verifies the signature over the bounded raw body before dispatch; invalid signatures return 401. | No live webhook was submitted. |
| Test event and amount checks | `lib/server/native-billing.ts:77` rejects non-test events/objects; the checkout branch compares session, account, order, amount and currency against the stored order. | Source inspection does not prove provider lifecycle acceptance. |
| Provider payment confirmation | `lib/server/native-billing.ts:104` retrieves the payment intent and charge and validates test status, amount, currency and charge relationship before accepting payment. | Provider requests were not made by this audit. |
| Refund/dispute path | `lib/server/native-billing.ts:98` handles signed reversal events; payment-intent relationship is checked before applying the order state. | Real Stripe TEST refund/dispute acceptance remains open. |
| Settlements | `lib/server/billing-settlements.ts` checks test intent/charge state and holds refunded/disputed payments. | No payout or transfer was initiated. |

Relevant existing regression suites include `native-billing.integration`, `native-billing-boundary.integration`, `native-billing-payouts.integration`, `commerce-accounting.integration`, and `academy-d1-checkout.integration`. Their current full-suite result is recorded separately after verification completes. These observations do not mark C-017, C-018 or C-019 complete for every customer journey.
