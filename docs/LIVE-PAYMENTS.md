# Taking live payments on tngo.tv

This checklist is for a future, owner-authorized launch. Today the application accepts Stripe test credentials and test events. A live charge requires a separate reviewed implementation, an approved release and an authorized purchase.

## Decisions and Stripe account setup

- [ ] The owner approves the merchant account, settlement currency, bank account, statement descriptor, support contact, tax treatment, refund policy and products in the launch. Confirm the membership price, currency and billing interval before creating its recurring Price. Keep membership checkout closed while pricing is pending.
- [ ] In the Stripe Dashboard, complete business verification and payouts setup. Check that charges and payouts are enabled for the intended account. For Connect settlements, complete live connected-account onboarding, including transfer capability and payout destination. A test connected-account ID cannot receive a live transfer.
- [ ] In the live product catalogue, create the approved recurring Prices and verify product, unit amount, currency, interval and quantity against the server configuration. Review the customer-facing Checkout branding, payment methods, receipts, tax handling and return destination.
- [ ] In Workbench, register the HTTPS event destination for the correct live account and pin the API version used to validate its objects. The application route is `POST https://tngo.tv/api/webhooks/stripe-academy`. The handler currently rejects live events. Provision a distinct endpoint signing secret and a least-privilege live API key through the authorized secret-management process. Keep every value out of source, backups, reports and browser responses.
- [ ] Subscribe to the events used by the released features. Checkout consumes `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed` and `checkout.session.expired`. Money reversals use `refund.created`, `refund.updated`, `refund.failed`, `charge.refunded`, `charge.dispute.created` and `charge.dispute.closed`. Recurring billing uses `customer.subscription.created`, `.updated`, `.deleted`, `.paused`, `.resumed` and `invoice.paid`, `.payment_failed`, `.finalized`, `.voided`, `.marked_uncollectible`. Settlements use `transfer.created`, `.updated` and `.reversed`. Each abbreviated suffix uses the prefix immediately preceding it.

## Required changes in a future release

| Area                                  | Files and change to review                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Credentials and environment selection | `cloudflare-env.d.ts` and `lib/server/stripe-academy.ts` declare or read `STRIPE_TEST_CHECKOUT_ENABLED`, `STRIPE_TEST_SECRET_KEY`, `STRIPE_TEST_WEBHOOK_SECRET` and `STRIPE_TEST_PUBLISHABLE_KEY`. Add separately named live bindings and an explicit, default-off launch switch. Select the account, signing secret and API key together. Use a live publishable key only for a client integration that needs one. Never put a live value in a test binding.                                                                                                                                                                            |
| Checkout and provider responses       | Review `lib/server/academy-d1-checkout.ts`, `academy-order-source.ts`, `shop-stripe.ts`, `billing-stripe.ts`, `native-billing.ts`, `stripe-creator-subscription.ts`, `creator-subscriptions.ts` and `creator-subscription-evidence.ts`. Make mode checks, session prefixes, provider API versions, price IDs and object retrieval consistent with the selected environment. Keep amount, currency, account and both return URLs server-controlled. For the membership slices, include `membership.ts`, `membership-webhook.ts` and the account and reversal adapters. Map the test membership Price to a separately approved live Price. |
| Webhook, access and accounting        | Review `app/api/webhooks/stripe-academy/route.ts` and any extracted handlers, `lib/server/creator-entitlement.ts`, `commerce-accounting.ts`, `customer-billing.ts` and `billing-settlements.ts`. Verify the raw-body signature before parsing. Isolate event receipts, customer mappings, idempotency keys, order lookups, refunds and transfer reversals by mode and merchant account. Match provider evidence to the correct internal order and entitlement.                                                                                                                                                                           |
| D1 history                            | Audit the constraints and triggers introduced by `0023_academy_stripe_test_commerce`, `0053_creator_subscription_lifecycle`, `0121_academy_d1_checkout`, `0144_shop_d1` and `0150_native_billing`, plus the membership migrations once integrated. Add new journaled migrations for mode-scoped live data. Preserve existing test history and exclude it from live balances, entitlements, refunds and payouts.                                                                                                                                                                                                                          |

## Acceptance and reconciliation

1. Run `node scripts/cloud-verify.mjs` on the release candidate. Extend the signed webhook, Academy checkout/refund, shop, billing/payout, creator subscription and membership tests for mode isolation. Cover a wrong account or secret, stale signature, mismatched amount/currency, duplicate deliveries, a refund and a transfer reversal. Use fixtures for these cases.
2. After separate owner authorization, make one genuine, approved purchase with a real card through the relevant public checkout. Use a consenting purchaser and the approved amount. Keep card data within Stripe Checkout. Confirm price, currency, merchant and return URL before paying. Never use real card information for simulated transactions. [Stripe testing guidance](https://docs.stripe.com/testing)
3. Match Checkout Session, PaymentIntent, charge, order, receipt and signed event in Stripe and D1. Verify exactly one fulfilment, invoice and ledger posting. Check that opening the return page alone grants no access. Resend the same event through the Dashboard and confirm counts, inventory and balances stay stable.
4. Issue the authorized real refund for that charge, verify the signed event, receipt, refund amount and currency, resulting access, stock policy and ledger reversal. Where Connect applies, reconcile the transfer reversal and recipient balance. Verify the refund reaches the purchaser and reconcile fees and net settlement to the Stripe balance transaction. Record redacted outcomes only.
5. Confirm the customer can see their own invoice and refund without access to another account's records. For recurring billing, check cancellation, continued access through period end and resumption against signed provider evidence. Check delivery failures and retries in Workbench before closing acceptance.
6. If reconciliation fails, the release owner disables new live checkout and retains signed webhook processing for already-created payments, refunds and disputes until receipts and balances agree.

## Membership payment methods

In Stripe Billing Portal settings, configure the default portal for payment-method updates only. Disable subscription changes, cancellations, invoice history and customer profile changes there. Use the Stripe-hosted billing domain and set the return URL to `https://tngo.tv/account/billing`. Configure the test account for the current application and repeat this configuration only for a separately authorized live launch.

## Draft mode-scoped persistence foundation (not activated)

Migration `0243_payment_mode_readiness.sql` adds unused `payment_*_v2` tables. Every customer, order, idempotency key, event receipt and posting is keyed by **mode and merchant account**. Foreign keys reject cross-mode/account references; append-only receipts preserve evidence. No production adapter reads or writes these tables. Existing test tables, history, constraints and `STRIPE_LIVE_KEY_FORBIDDEN` are unchanged. There are no live credentials, new bindings, provider calls or backfills in this draft.

Before using the schema, implement and independently review the adapter described above, including signature/account/mode validation before every receipt, amount reconciliation, cumulative refund bounds, entitlements, transfer reversals and replay handling. The draft schema alone does not authorize or prove a live charge. Do not copy test rows into live contexts or derive live balances from legacy tables. Resolve the migration journal index against the account-hardening slice before merge; both originate from the same base.

## Counsel-approved legal publication command

The current candidate remains unpublished. After counsel approves the **exact document hashes** and the owner approves publication, the release owner can prepare the manifest on a feature branch:

```sh
node scripts/prepare-legal-publication.mjs --revision=review-20261223-v3 --published-at=YYYY-MM-DDTHH:mm:ss.sssZ --approval-reference=COUNSEL-APPROVAL-REFERENCE --out=/tmp/tngo-approved-legal-manifest.json
```

Replace the timestamp and approval reference with the actual approved values. The command validates every immutable Markdown SHA-256 and refuses to overwrite the active manifest or an existing output. Review its diff, then the exact source-publication operation is:

```sh
cp /tmp/tngo-approved-legal-manifest.json app/legal/release-manifest.json
npm run format -- app/legal/release-manifest.json
node scripts/cloud-verify.mjs
npm run build && node scripts/acceptance/rendered-pages-check.mjs
```

A single document can take effect before the rest of its set. On 23 December 2026 the owner approved the Privacy & Cookies Policy (version 1.1); the manifest records that as `publishedAt` and an `approval` of kind `owner` on that document. It is not a counsel approval, it leaves `activePublishedRevision` null, and it switches on no acceptance requirement.

Submit that feature branch for owner review and the normal release process. Do not edit archived document bytes or treat a supplied reference as verification of counsel's authority. This task has not run the publication command, changed `activePublishedRevision`, enabled acceptance requirements, or activated payments.
