# Native refund and credit-note acceptance

## Verified in the isolated native environment

Pinned Odoo20 Community actual ORM methods, native Stripe request mapping, payment.data queue, exact transaction processor, native refund wizard and accounting were exercised against synthetic PostgreSQL16. Provider responses were simulated in memory; no real Stripe or tenant action occurred. No global processor ran.

The native payment.refund.wizard action submitted a $10 refund against the previously paid $50 synthetic order. Its native negative child transaction reached done from the queued provider response and created an outbound account.payment. Reprocessing that same event and native postprocessing did not duplicate its transaction, payment or credit note.

Credit notes are separate native operator work: account.move.reversal.refund_moves produced a draft credit tied to the original invoice and sale lines, its amount was set to $10, and action_post posted it. The native js_assign_outstanding_line operator reconciliation linked its receivable to the refund payment. The credit ended paid with zero residual, and the original invoice remained paid with zero residual. This test does not imply refund initiation automatically creates, links or reconciles a credit note.

Manual send-and-print generated a private account.move PDF attachment. Actual Odoo20 binary readback decoded to the same PDF bytes. Final PDF: 35038 bytes, SHA256 cef60515ed73074c691c13cc26453cd566566c5447da941ca4c0ecb3f7ce27c9. Report assets used the preserved synthetic filestore and existing loopback-only server with no external networking or published ports. The helper was stopped afterward. Visual branding and browser download acceptance are not claimed.

## Initiation replay is unsafe in this native path

Pinned source: payment/models/payment_transaction.py action_refund/_refund creates a new refund child for each invocation. payment_stripe/models/payment_transaction.py _send_refund_request sends POST refunds without an idempotency_key. payment_stripe/models/payment_provider.py _build_request_headers only sets Idempotency-Key when one is supplied.

A deliberate lost-response probe accepted a simulated refund and then raised before native recording; the savepoint rolled back the child transaction while the external-style simulated ledger retained the refund. Repeating initiation created a second simulated refund. Both probe database mutations were rolled back. This confirms that an uncertain refund initiation must not be blindly retried. Existing-event accounting replay and refund-initiation replay have different outcomes. No automated initiation wrapper was introduced or activated.

## Evidence boundaries

native-first.log preserves the initial missing reversal-journal fixture failure. native-second.log passes actual refund/credit/replay and the lost-response probe. native-third.log adds successful private native PDF generation with no report-asset errors. This is synthetic native evidence, not real-provider or public-browser acceptance. Task12 closure criteria and production holds remain unchanged. No production configuration, real refund, email or deployment occurred.
