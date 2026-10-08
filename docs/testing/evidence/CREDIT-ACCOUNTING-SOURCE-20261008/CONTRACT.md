# Read-only post-apply credit accounting source

Implemented on Templates, not integrated or deployed at this receipt. This commit adds only source, tests, synthetic native capture and evidence. No shared JSON2, schema, local database, runtime, HTTP, UI or provider mutation. No PDF generation. Task 12 remains unaccepted.

## Frozen API

`createMerchandiseCreditAccountingSource({rpc,stripeRead,providerId,stripeAccountId}).verify(input)`

`RetainedAppliedCredit = {request: NativeCreditRequest, result: NativeCreditResult, review: NativeCreditReview, approvedRefund: {request: NativeRefundRequest, result: NativeRefundResult}}`

`CreditAccountingInput = RetainedAppliedCredit & {priorCredits: RetainedAppliedCredit[]}`

The current bundle and every prior bundle must come from protected immutable application journals. `review` is the exact previously approved native draft snapshot. Do not derive approval from a native paid state, aggregate totals, a browser status or this verifier. At most 19 prior bundles are accepted, plus the current one. Missing retained prior review proof rejects. Constructor clones the fixed provider/account binding; verify clones the whole input before any asynchronous read. Existing request validators verify request hashes and scope. The approved refund request must exactly equal the credit request's refund, and its succeeded result must bind all retained identities. A retained pending native acknowledgement is permitted only because the fresh child independently must be done and postprocessed.

Prior bundles are sorted by native refund transaction ID and must exactly equal the current refund request's `priorRefunds` triples. Every earlier bundle's own prior set must equal its exact preceding prefix. Parent order, invoice, payment, provider, customer, currency and test scope must all agree. Duplicate operation, refund, payment or credit identities reject.

## Native and provider proof

The verifier reads the original invoice, original inbound payment, each exact refund child, its existing outbound customer payment, its exact reversed credit and every accounting line. Native refund claim and applied credit receipt must exactly retain the approved request, original invoice snapshot, credit snapshot and applied state. The live credit snapshot must equal the approved snapshot. Its product lines must independently preserve their reviewed original line product/account/name/discount/taxes/sale-line provenance and requested quantity/price. Empty original invoice names remain valid native data.

Every credit must be posted, paid and have zero residual in company 1/site 1/USD. The child must be done and postprocessed, test-only, and linked to that one credit. The outbound payment must be reconciled and customer/outbound, belong to that child and commercial customer, and name exactly that credit in `reconciled_invoice_ids`. Its original-selection `invoice_ids` must remain empty under this primitive's contract. The original inbound payment independently reconciles exactly to the original paid invoice.

For each payment/credit pair and the original invoice/inbound pair, require one matching receivable account, exact signed amount/currency, zero residual, one partial reconcile with exact debit/credit line IDs and amount, and one full reconcile containing exactly those two lines and that partial record. No reused payment, credit, partial or full reconcile identities. No aggregate-only account.move sums.

The complete native child and reversed-credit sets, order invoice set, and both native receipt maps must exactly match the retained set. Even an extra draft, expired or pending refund intent rejects automatic finalization. This deliberate fail-closed case was observed in the first native capture; its raw log and container are preserved. A second capture starts a new independent synthetic case and stops the reused refund fixture before creating its separate expired third intent. No original records are deleted or rewritten to obtain a pass.

Provider proof comes from fresh GETs against the fixed provider account: account, test balance, exact PaymentIntent and Charge, bounded charge refund history, and each exact current/prior refund. Every refund must independently remain succeeded and match its charge/PI/amount/currency and approved request metadata. History must have `has_more=false` and exactly the retained set. Charge `amount_refunded` must equal the independently proven cumulative amount. Unknown, pending, failed, extra or missing refunds reject. Refund objects do not supply the test-mode proof; that comes from the fixed account, balance, PI and Charge. Native provider fields do not attest that the independent Stripe reader uses the native provider's secret; Command must compose both readers to the fixed intended account.

All selected native/provider observations are reread before return. A late failure, altered receipt, changed record or changed provider proof rejects. These sequential reads detect observed drift; they are not a distributed transaction or guarantee against a later native/provider change.

## Returned evidence and atomic application contract

The bounded server-only result contains:

- `schemaVersion:1`, `scope:{companyId:1,websiteId:1,currency:"USD",mode:"test",providerId,stripeAccountId}`.
- `nativeOrderId`, `invoiceId`, `parentTransactionId`, `paymentIntentId`, `chargeId`, current `operationKey`, `refundRequestSha256` and `creditRequestSha256`.
- `priorTotalMinor`, `currentAmountMinor`, `totalMinor`, `parentAmountMinor`; cumulative total is bounded by the original charge. These amounts derive from each separately proven bundle.
- `bindings` of at most 20 entries, sorted prior IDs then current: `{operationKey,refundTransactionId,refundId,paymentId,creditId,amountMinor,refundRequestSha256,creditRequestSha256,reviewSha256,partialReconcileId,fullReconcileId,paymentReceivableLineId,creditReceivableLineId}`.
- `nativeSha256`, `providerSha256`, `inputSha256`, `sourceFingerprint`, and UTC `observedAt`. No raw native receipt, line snapshot, provider payload or secret is returned.

Hashes use SHA-256 over UTF-8 canonical JSON with object keys recursively sorted, preserving array order. `inputSha256` covers the WHOLE normalized `{...currentBundle,priorCredits:sortedPriorBundles}` including all request/result/review/approvedRefund values. `reviewSha256` covers each `{creditId,snapshot}`. Native rows and provider history are sorted before hashing, so transport row order cannot change evidence. `sourceFingerprint` hashes `{schemaVersion:1,nativeSha256,providerSha256,inputSha256}`; time is excluded from that stable fingerprint.

Command should construct the exact input from the captured credit/refund records and approved reviews, run verify immediately before its final transition, and bind `inputSha256` plus all current identities to the captured journal guards. In one application database transaction/CAS, require the same tenant/order/refund/credit identities and immutable requests/reviews/results, current credit applied but not already finalized, every prior credit/refund already finalized with these exact identities, and the order's old refunded amount equal to `priorTotalMinor`. Then set the order refunded amount to `totalMinor`, derive its partial/full refund status against `parentAmountMinor`, mark the exact current refund/credit final, and retain the evidence together. If any condition changes, make no partial update; recapture/reverify. Exact completed replay should return its retained completion without incrementing totals again. The verifier performs none of those writes. Application CAS cannot lock native Odoo and Stripe; don't describe the cross-system observation as atomic.

## Exact fixed JSON2 contract

Context is `{allowed_company_ids:[1],website_id:1,mail_create_nosubscribe:true,mail_create_nolog:true,tracking_disable:true}`. Reads contain at most 100 positive IDs each; return `id` plus every requested field. Compared with the credit preview, account.move adds `amount_untaxed,amount_tax`, and account.full.reconcile is new. Full list:

| Model | Read fields |
| --- | --- |
| `sale.order` | `company_id`, `website_id`, `partner_id`, `partner_invoice_id`, `client_order_ref`, `state`, `currency_id`, `amount_total`, `invoice_ids`, `transaction_ids`, `tngo_merchandise_test_order`, `x_tngo_refund_claims`, `x_tngo_credit_claims`, `write_date` |
| `payment.transaction` | `company_id`, `partner_id`, `sale_order_ids`, `reference`, `amount`, `currency_id`, `state`, `provider_id`, `provider_reference`, `operation`, `source_transaction_id`, `invoice_ids`, `payment_id`, `is_post_processed`, `is_live`, `write_date` |
| `account.payment` | `company_id`, `partner_id`, `partner_type`, `currency_id`, `amount`, `payment_type`, `state`, `payment_transaction_id`, `move_id`, `destination_account_id`, `invoice_ids`, `reconciled_invoice_ids`, `write_date` |
| `account.move` | `company_id`, `partner_id`, `commercial_partner_id`, `currency_id`, `move_type`, `state`, `payment_state`, `amount_total`, `amount_residual`, `reversed_entry_id`, `invoice_line_ids`, `line_ids`, `journal_id`, `invoice_date`, `date`, `ref`, `name`, `reconciled_payment_ids`, `write_date`, `amount_untaxed`, `amount_tax` |
| `account.move.line` | `move_id`, `company_id`, `partner_id`, `currency_id`, `display_type`, `product_id`, `account_id`, `name`, `quantity`, `price_unit`, `discount`, `tax_ids`, `sale_line_ids`, `price_subtotal`, `price_total`, `balance`, `amount_currency`, `amount_residual`, `amount_residual_currency`, `reconciled`, `matched_debit_ids`, `matched_credit_ids`, `full_reconcile_id`, `tax_line_id`, `tax_repartition_line_id`, `write_date` |
| `account.account` | `account_type`, `reconcile`, `company_ids` |
| `account.partial.reconcile` | `debit_move_id`, `credit_move_id`, `amount`, `debit_amount_currency`, `credit_amount_currency`, `company_id`, `write_date` |
| `sale.order.line` | `order_id`, `product_id`, `write_date` |
| `res.partner` | `company_id`, `active`, `commercial_partner_id` |
| `res.currency` | `name`, `decimal_places` |
| `payment.provider` | `company_id`, `active`, `code`, `is_live` |
| `account.full.reconcile` | `reconciled_line_ids`, `partial_reconcile_ids` |

Exactly two searches, both fields `["id"]`, limit `21`, order `"id asc"`:

- `payment.transaction`: `[["company_id","=",1],["source_transaction_id","=",retainedParentId],["operation","=","refund"]]`.
- `account.move`: `[["company_id","=",1],["reversed_entry_id","=",retainedInvoiceId],["move_type","=","out_refund"]]`.

These are configured-credit-only additions; preserve the existing refund reader's separate limit 101 and credit recovery search's limit 2. Adapter field `tngo_merchandise_test_order` maps to canonical `x_tngo_merchandise_test_order`. Native receipt read cap is 2 MiB. Receipt maps cap at 20 entries and refund/credit canonical sizes at 524288/1048576 characters. Other bounded reads: invoice/credit journal 100 rows each, payment journal 20, invoice allocation rows 40, product lines 20. Full reconciliation cap is exactly 2 line IDs and 1 pair. Provider projection cap is 262144 canonical characters. Stripe history path is `/v1/refunds?charge=<retainedChargeId>&limit=21`; all other paths are fixed account/balance or validated exact PI/Charge/refund IDs. No provider POST or native write capability required.

## Verification

Actual pinned Odoo 20 image `sha256:a54b6a68e1816f57c3f22f611e049246ca274ab86bc9fb24fc021a21c850209e`, PostgreSQL 16 `sha256:721873c34ceb9f8d8fc265984940dc982404c105f19ad51be9fdc5970a6080ea`. Capture container `tngo-templates-credit-accounting2-20261008` uses network none and synthetic database `tngo_native_checkout_acceptance`. Native claim/explicit review/apply created two posted paid credits, three full reconciliations including the original invoice, and no PDFs. Every declared field was read from actual native records. Provider responses are simulated; no actual provider request, production configuration or outbound mail change.

548 merchandise tests pass, including 139 new accounting tests. Scoped lint passes. Required cloud verification confirms Site identity and stops only at the inherited missing `lib/server/creator-posting-bridge` import; no full lane build is claimed. First syntax/capture/test diagnostics and successful final logs remain preserved on the VPS with receipt hashes. These tests are native/adapter evidence, not browser or real-customer acceptance.
