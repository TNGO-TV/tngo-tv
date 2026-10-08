# Read-only credit source and allocation preview

Implemented on Templates only. No shared JSON2, schema, HTTP, UI, runtime activation or deployment change. Command owns composition. This is synthetic native evidence, not Task 12 customer acceptance.

## Protected composition

`createMerchandiseCreditNativeSource({rpc,stripeRead,providerId,stripeAccountId,lineKeySecret})` requires a stable protected 32-byte HMAC secret, fixed test provider/account, authenticated admin RPC and independent GET-only Stripe read. Clone the exact persisted `NativeRefundRequest` and `NativeRefundResult` into `{request,result}` server-side. Never accept those objects or native IDs from browser input.

`preview(retained)` returns an opaque source fingerprint, USD refund amount, original invoice number/date/total and at most 20 original product allocations with opaque HMAC line keys, description, original quantity, unit price, discount, historical subtotal/tax/total. Odoo may return an empty invoice-line name; its native product display label is then used. It returns no payment, transaction or original line IDs. Both allocation and generated draft review remain required.

`prepare(retained,{sourceFingerprint,date,lines:[{lineKey,quantity,unitPriceMinor}],reviewed:true})` independently rereads all observations, rejects stale source/foreign keys, requires an explicit valid nonfuture date and allocation, bounds each allocation to its original quantity/price, derives payment and original invoice-line IDs server-side, validates and returns `NativeCreditRequest` plus native/provider/allocation evidence digests and observation time. The returned request is server-only. Retain it immutably before subsequent native claim/replay.

No allocation or date is selected automatically. Historical tax figures are explanatory, not a new tax calculation: native claim computes the proposed credit and must match the refund amount. After claim, the exact generated native draft snapshot requires a second explicit review before apply. The `reviewed:true` flag is data validation, not authentication or proof of a human event; the protected caller must retain the authenticated review event and bind it to the exact fingerprint and selections.

This builder prepares a NEW credit intent. Existing native credit receipts or unclaimed deterministic-ref credits reject rebuilding. Resume an existing credit from its exact retained request/review through the existing bridge; never regenerate it from a changed source. Secret rotation preserves source fingerprints but invalidates old opaque keys, requiring another preview/review.

## Independent evidence

Bind retained refund receipt and succeeded provider refund to the exact done, postprocessed native refund child, then its existing outbound customer payment. Verify the original paid invoice and original inbound payment through exact receivable partial/full reconciliation relationships, matching company, currency, commercial customer, accounts and amount. The outbound receivable must remain entirely unconsumed, with no selected or reconciled invoices or partial/full reconcile matches. Its actual native state is `paid` before credit reconciliation; afterward it is `reconciled` and preparation rejects it.

Provider evidence independently reads account, test balance, exact PaymentIntent, Charge and refund, including request metadata. Each selected native/provider observation is reread before return. This detects observed drift but is not a distributed transaction; the existing native claim/apply guards remain authoritative at mutation time. All builder RPC methods are `read` or `search_read`; no payment, credit, posting, reconciliation or provider write occurs here.

## Exact JSON2 additions for Command

Fixed context: `{allowed_company_ids:[1],website_id:1,mail_create_nosubscribe:true,mail_create_nolog:true,tracking_disable:true}`. Read batches contain at most 100 positive IDs. Include `id` in every returned row. Exact read fields follow; they were checked against the pinned native schema and captured using native `.read()`.

| Model | Read fields |
| --- | --- |
| `sale.order` | `company_id`, `website_id`, `partner_id`, `partner_invoice_id`, `client_order_ref`, `state`, `currency_id`, `amount_total`, `invoice_ids`, `transaction_ids`, `tngo_merchandise_test_order`, `x_tngo_refund_claims`, `x_tngo_credit_claims`, `write_date` |
| `payment.transaction` | `company_id`, `partner_id`, `sale_order_ids`, `reference`, `amount`, `currency_id`, `state`, `provider_id`, `provider_reference`, `operation`, `source_transaction_id`, `invoice_ids`, `payment_id`, `is_post_processed`, `is_live`, `write_date` |
| `account.payment` | `company_id`, `partner_id`, `partner_type`, `currency_id`, `amount`, `payment_type`, `state`, `payment_transaction_id`, `move_id`, `destination_account_id`, `invoice_ids`, `reconciled_invoice_ids`, `write_date` |
| `account.move` | `company_id`, `partner_id`, `commercial_partner_id`, `currency_id`, `move_type`, `state`, `payment_state`, `amount_total`, `amount_residual`, `reversed_entry_id`, `invoice_line_ids`, `line_ids`, `journal_id`, `invoice_date`, `date`, `ref`, `name`, `reconciled_payment_ids`, `write_date` |
| `account.move.line` | `move_id`, `company_id`, `partner_id`, `currency_id`, `display_type`, `product_id`, `account_id`, `name`, `quantity`, `price_unit`, `discount`, `tax_ids`, `sale_line_ids`, `price_subtotal`, `price_total`, `balance`, `amount_currency`, `amount_residual`, `amount_residual_currency`, `reconciled`, `matched_debit_ids`, `matched_credit_ids`, `full_reconcile_id`, `tax_line_id`, `tax_repartition_line_id`, `write_date` |
| `account.account` | `account_type`, `reconcile`, `company_ids` |
| `account.partial.reconcile` | `debit_move_id`, `credit_move_id`, `amount`, `debit_amount_currency`, `credit_amount_currency`, `company_id`, `write_date` |
| `sale.order.line` | `order_id`, `product_id`, `write_date` |
| `res.partner` | `company_id`, `active`, `commercial_partner_id` |
| `res.currency` | `name`, `decimal_places` |
| `payment.provider` | `company_id`, `active`, `code`, `is_live` |

The sole new search is `account.move.search_read` with domain `[["company_id","=",1],["reversed_entry_id","=",retainedOriginalInvoiceId],["ref","=",refundOperationKey.replace(":refund:",":credit:")]]`, fields `["id"]`, limit `2`, order `"id asc"`. Any result rejects rebuilding. All identifiers and ref derive from the validated retained request.

Map the public adapter field `tngo_merchandise_test_order` to canonical `x_tngo_merchandise_test_order` in the protected native adapter. Do not alias it to an unrelated flag. JSON receipt bounds are 20 entries each, 524288 canonical characters for refund claims and 1048576 for credit claims. Recommend a targeted 2 MiB response cap for these admin receipt reads; keep the ordinary smaller cap elsewhere and fail closed for excessive bytes. Original invoice journal rows cap 100, payment journal rows 20 each, original invoice lines 40, eligible product allocations 20. No further domains or write methods are required.

## Refund-reader reconciliation finding

Integrated `fce8c4ba` did not read `account.payment`; it compared aggregate prior credit totals with prior refunds, so it did not itself misuse `invoice_ids`, but lacked exact payment-to-credit linkage. Native manual reconciliation can leave `account.payment.invoice_ids` empty. `reconciled_invoice_ids`, exact refund-child payment binding, and exact partial/full receivable relationships are authoritative for prior-credit matching. Commerce owns that separate correction; this commit does not edit its reader.

## Verification and boundaries

The committed fixture contains actual synthetic Odoo 20 native `.read()` records after native refund processing, with simulated provider responses and no client secret. Capture script executes the existing isolated native refund acceptance to establish records; the source builder itself only reads them. Odoo image `sha256:a54b6a68e1816f57c3f22f611e049246ca274ab86bc9fb24fc021a21c850209e`, PostgreSQL 16 image `sha256:721873c34ceb9f8d8fc265984940dc982404c105f19ad51be9fdc5970a6080ea`, container `tngo-templates-credit-source1-20261008`, network disabled, synthetic database `tngo_native_checkout_acceptance`. No actual provider request or outbound mail.

409 merchandise tests pass, including 81 new source checks; scoped lint passes. Required `scripts/cloud-verify.mjs` verifies Site identity and stops at the inherited missing `lib/server/creator-posting-bridge` import. No full lane build pass is claimed. Raw logs, including the first failing test run, remain preserved on the VPS; hashes are in the receipt. No production or security configuration changed, no public route was added, and no closure count changes.
