# Protected native test payment processing — 8 October 2026

Implemented optional private claim/process native actions, fixed JSON-2 capabilities and a protected adapter with independent Stripe proof. No real tenant installation, actual provider request, browser activation or deployment has occurred.

## Composition contract

Factory: createOdooOnlineProcessingBridge(rpc, {claimActionId, processActionId, modelId, administratorGroupId}, independentStripeRead, {stripeAccountId, publishableKey}). The fourth argument is protected reviewed configuration, not browser input. Native provider row, immutable claim, configured account/public-key pair and returned key must agree. Native key prefixes/test flag are necessary checks; independent account/balance/PI reads establish observed test-provider identity. Actual validity of the public-key/account configuration still needs real provider/browser acceptance.

Input to claim and process: {preparation: exact NativeCheckoutPreparation, transactionId, stripeAccountId, stripeCustomerId}. Persist this accepted input before use. Claim commits {transactionId, account, customer, configured publishable key, preparation SHA} into a private native order field without provider access. Only after claim succeeds may process dispatch. An ambiguous claim is recovered by exact replay. Neither adapter method automatically retries native execution.

Process returns {nativeOrderId, transactionId, paymentIntentId, mode:'test', clientSecret, publishableKey, status, returnUrl}. The clientSecret is transient sensitive payment data: never persist it in D1, order receipts, logs, browser local storage or a durable public DTO. Only the currently authorized owning account may receive it after current authority and immutable-request checks. Native receipt stores request + PaymentIntent ID, without clientSecret.

Provider dispatch uses the native provider's fixed GET account/balance/customer proof and POST payment_intents with the already-mapped customer, exact native amount/USD/reference, automatic capture, card, and stable preparation-SHA/transaction-ID idempotency key. No native Stripe helper that creates a fresh customer is used. The native transaction and claim predate external effects. Provider-reference write uses Odoo20 payment_safe_write=True only after verifying rollback-safe idempotent processing. Lost provider/native replies reuse the fixed key/parameters within 20 hours of immutable UTC native transaction create_date. After that, missing receipt requires manual reconciliation; no new creation key is generated. Stored PaymentIntent replays use GET without that creation window.

The protected adapter independently verifies Stripe test account/balance before native dispatch and exact PI/customer/amount/reference/test status afterward, including matching clientSecret/status. Native source/descriptor/group/private/unbound identity is checked twice. Return URL must be exactly the actual Odoo callback origin/path with the exact reference: https://tngo-tv.odoo.com/payment/stripe/return?reference=<checkout reference>. It is NOT a hosted checkout URL.

## Native completion boundary

No landing_route is set. Pinned Odoo20 StripeController.stripe_return fetches PI, checks reference, calls tx._record(data), then redirects /payment/status. That page requires session['__payment_monitored_tx_id__'], which stripe_return does not establish for this server-created transaction. Merely writing landing_route does not prove browser completion. A separately validated appReturnUrl derived from the immutable local order requires a protected native completion/recording path before the public flow can use it. Browser return status never proves success; local state stays pending until verified native settlement/accounting and independent Stripe evidence. No global native processing call or public native action is installed here.

## Validation and limits

- Final changed processing/preparation/JSON-2 scope: 68 tests pass, zero fail/skip, including 12 Python fault/replay cases.
- Scoped ESLint passes. Typecheck has only the inherited missing creator-posting-bridge in the Creator invoice route; whole-lane build not claimed.
- Actual pinned Odoo20 module installation, ORM and safe_eval executed with PostgreSQL16 in network-disabled containers. Provider method was explicitly replaced in memory with a synthetic ledger. Native immutable claim, reply-loss rollback, one simulated PI across retries, GET-only replay, exact identity rejection and secret-free receipt passed (native-second.log).
- native-first.log preserves the discovered Odoo20 direct payment-write rejection; final code uses its explicit rollback-safe context.
- This does not prove real Stripe/browser acceptance, real Online installation, native final payment accounting, invoice/refund/fulfilment or all of Task12.

Source basis: pinned Odoo20 image sha256:a54b6a68e1816f57c3f22f611e049246ca274ab86bc9fb24fc021a21c850209e; native payment/Stripe methods and controllers inspected locally. Stripe idempotency retention and create-PI contract verified on 8 October 2026 at https://docs.stripe.com/api/idempotent_requests and https://docs.stripe.com/api/payment_intents/create. Stripe retains keys for at least 24 hours; same key with changed parameters errors, and a pruned key can create another request. The 20-hour native creation window conservatively avoids this retry boundary.

The subsequent tngo_merchandise_completion_online candidate supplies protected native read-and-record completion. See its README for the exact contract and remaining accounting/provider/browser acceptance limits. Native primary-card guards now permit only same-provider card-brand refinement after native processing.
