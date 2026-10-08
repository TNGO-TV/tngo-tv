# Task 10 — verified Enterprise copy, execution preparation

Target: `https://tngo-tv-qa-20261008.odoo.com/odoo`. Parent reports CREATED, version20.0+e, Free label, Appointments/Subscriptions visible and live neutralization banner. Parent account task owns activation and the neutralization audit. The observed pending-activation expiry was 3 hours, not a verified 15-day lifetime. This plan has not accessed the copy.

## Exact remaining connection requirement

There are two distinct acceptance paths:

1. Native create/renew/cancel through the existing authenticated browser/account. After the parent confirms audit and scope, that existing session can be assessed for the actual synthetic-record actions. No new API key or licence should be presumed necessary for a UI lifecycle test. The exact remaining requirement is confirmation that this existing account/session may operate the new synthetic partner, recurring product/plan/pricelist, order, invoices and approved cancellation action in company1/site1. Actual available controls must be read from this copy; action names and permissions are not inferred from app icons.
2. The application's protected native observation roundtrip. `creator-native-subscription-transport.ts` currently fixes `https://tngo-tv.odoo.com`, POSTs `/json/2/<model>/read`, sends an injected Bearer credential and sets `credentials: omit`. `creator-native-subscription-runtime.ts` accepts only database/getApiKey/fetch/timeout options. The browser session is therefore not a drop-in authentication path for this code. The remaining requirements are a separately reviewed, exact-copy server target binding and confirmation that an existing authorized credential already supports those reads. Do not create a key, copy a secret into evidence, silently rewrite fetch URLs, weaken the allowlist or repoint production. If no compatible existing credential is available, report the app roundtrip as unexecuted while separately reporting any successful native UI lifecycle evidence.

No credential values, account-access changes or duplicated environment audit are requested by this preparation. Parent should relay audit completion, current activation/expiry, permitted existing-session scope and whether an already-authorized server credential is available through secure injection. A missing licence is not the remaining requirement.

## Fixture and evidence setup after the parent handoff

- Confirm the supplied exact hostname remains the test copy and that the parent-provided neutralization/access evidence still applies. Stop if it expired or redirects to production; do not repair account/activation state from this lane.
- Use a fresh Task10 synthetic namespace, for example `TNGO QA Task10 20261008 <run-id>`, on every created partner/product/plan/pricelist/order. Record returned native IDs, never select a copied customer, subscription, invoice or payment as the subject. Use company1/site1 only if their exact identity/scope is verified. Their IDs are scope configuration, not permission to use copied transactional data.
- Retain one synthetic Clerk-style application subject and an isolated local committed provider/source fixture. Compute the application subscription ID/reference through the existing source helpers; do not hand-type an unbound native customer reference. Provider data in this local fixture remains synthetic and is labeled separately.
- Verify native field and action semantics against this actual Enterprise copy. Existing code assumes a service product, recurring monthly plan, one line/quantity1, USD100 total with zero tax, matching USD pricelist, no payment token and a customer bound to the synthetic account. Do not change price, tax policy, frequency, company or account to accommodate a mismatch. Record it and adapt only through the approved build process.
- Establish one billing authority before lifecycle action: the synthetic test must not make Stripe and Enterprise independently collect USD100. Keep all payment/email/scheduled integrations neutralized. Do not enable a cron to make renewal happen.

## Create and first-invoice steps

1. Through actual supported UI controls, create the separately named synthetic recurring product/plan/pricelist and partner if their creation is within the parent-confirmed existing scope. Do not add a card/token, real bank details, routable customer email or an external payment method. Record the IDs and effective monthly/close/tax policy.
2. Create one native recurring quotation/order for that synthetic partner, company1/site1, one USD100 monthly service line, exact approved reference and no token. Save and reload. Capture native ID, line ID, partner/plan/product/currency/pricelist IDs, state, subscription state and dates before any confirmation.
3. Invoke the copy's verified supported confirmation action once. Record the exact UI action and before/after states; do not infer completion from installed modules or a manually changed state label. Reload the same order to establish its persisted identity.
4. Use the actual supported invoice action if within scope, without payment capture or email delivery. Record one first-period invoice, its subscription/order line linkage, total/tax/currency, dates, number, posting state and residual. An unpaid invoice is an expected possible outcome while external payments remain off; it must not be reported as paid.
5. Reload or repeat only a demonstrably idempotent read/recovery path. A lost response does not authorize a second order or invoice. Retain exact observed IDs and inspect the first action's result before any further lifecycle action.

## Renew and invoice/payment-observation steps

1. On the same synthetic subscription, inspect its actual next-invoice and renewal policy. Select the copy's supported controlled renewal/invoice-cycle action only after verifying its semantics. Do not guess an RPC method, run scheduled jobs, change global time or enable automatic charging.
2. Execute one authorized next-cycle action. Observe a distinct next-period invoice/event with the correct USD100 policy and service-period boundary. Preserve the first invoice unchanged. Whether the genuine action retains the same order or creates a linked renewal order must be recorded, not guessed.
3. Check that reload/recovery produces the same cycle's invoice rather than a duplicate. Record native linkage and both periods. A `next_invoice_date` or `subscription_state` update alone is not execution proof.
4. For payment observation, read native invoice payment state/residual and existing synthetic payment linkage. Do not forge a paid flag or initiate a real charge. A native internal test payment may be used only if the supplied scope explicitly includes a separate synthetic journal/payment; never use copied customer payments or real bank/journal payment credentials. Otherwise record native unpaid status and keep paid-provider observation evidence strictly synthetic.
5. After each verified stage, the app observation path—if its existing access requirements are met—uses the committed source and a new approved mapping revision for the current source hash. The mapping pins the entire source; a renewal changes period/version, so the previous mapping cannot be reused as current. Run only the closed read models/fields/context and retain paired native-observation audit/outbox. `requires_lifecycle_reconciliation` remains the reader's truthful disposition, not a renewal or access grant.

## Cancel and recovery steps

1. Read the actual native plan close policy and effective date before invoking cancellation. The application's current provider behavior is cancel-at-period-end; do not substitute an immediate native closure or invented plan policy.
2. Invoke the verified supported cancellation action once for the same synthetic subscription and account. Record requested/confirmed state, effective date and scheduled versus final closure. Preserve both historical invoices and all monetary amounts; no refund is implied by cancellation.
3. Reload the exact subscription and inspect whether the next-cycle obligation is stopped at the intended boundary. Do not claim final period-end closure unless actually observed through a supported controlled test path; report a scheduled cancellation separately.
4. For a lost reply, inspect the same subscription and cancellation result before retry. Synthetic tests can model delayed paid events and invoice outages; these models do not prove actual native behavior.
5. Where app observation is permitted, refresh the approved source-bound mapping after the committed cancellation source changes, then persist the exact read-only observation. Do not grant channel, publication, Academy or billing access from native metadata.

## Result recording

For each of create, first invoice, renewal, cancellation and observation, distinguish planned, attempted, action acknowledged, persisted native result, app paired receipt and customer-visible outcome. Retain exact synthetic IDs, scoped source hashes, before/after states, periods, amounts, current mapping revision and errors. Redact copied business/customer information and all secrets. No bulk copied-record export, database deletion, new keys/users or integration activation belongs to closeout. Command schedules any later browser/D1/full verification batch. All steps here remain unexecuted.
