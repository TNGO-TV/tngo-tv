# Reviewed private test credit notes

The additive module exposes private unbound administrator-only sale.order actions `claim_test_credit` and `apply_test_credit`. It depends on tngo_merchandise_refund_online and adds administrator-only JSON `x_tngo_credit_claims`. Each immutable refund operation can own one credit claim. No public route, application journal, migration, runtime activation or real-provider mutation is included.

## Protected caller contract

`createOdooOnlineCreditBridge(rpc, {claimActionId, applyActionId, modelId, administratorGroupId}, independentStripeRead, {stripeAccountId})` returns `claim(request)` and `apply(request, review)`. Configure the same optional `onlineCredit` descriptor on the closed JSON-2 transport. All action IDs must be distinct. Fixed XML identity, source hash, model and private/unbound administrator flags are verified twice before dispatch. Current independent Stripe account/test mode/PaymentIntent/Charge/succeeded Refund proof is checked before and after native calls; native code independently repeats the same fixed GET proofs. No Stripe POST is used.

A request is `{refund, expected, requestSha256}`. `refund` is the entire previously persisted NativeRefundRequest, unchanged. `expected` is exactly:

- `refundTransactionId`: the persisted done native refund child from that request.
- `refundId`: its exact saved succeeded Stripe Refund ID.
- `paymentId`: that child's existing postprocessed native outbound payment.
- `date`: the reviewed ISO accounting/invoice date, not in the future.
- `lines`: sorted unique triples `[originalInvoiceLineId, quantity, unitPriceMinor]`, 1–20 entries. Quantities are positive with at most six decimals and cannot exceed the original line quantity. Unit prices use USD minor units and cannot exceed the original line price. Native original accounts, taxes, discount and sale-line relationships are copied. Odoo computes the credit amount, which must exactly equal this refund amount.

The SHA256 covers compact JSON of `{...expected, refundRequestSha256: refund.requestSha256}` with top-level keys sorted lexically. The complete original refund request is separately validated and compared byte-for-value to its persisted native claim. Order, company1/site1, partner, original posted paid invoice, parent payment, native child, provider ID and outbound payment must remain exact. Other later refunds do not change this credit's immutable identity.

## Explicit draft review

Claim locks the order first, then the provider, transactions, original invoice and payment. It creates a native draft reversal through account.move._reverse_moves, copying only reviewed original invoice-line allocations. Draft creation and receipt save are one transaction. The original invoice’s complete accounting snapshot is also saved and must remain unchanged on later calls. A failure rolls back the reversal. An existing unclaimed credit using this refund's deterministic reference is rejected; it is never silently adopted. Duplicate committed claims return the same draft and snapshot.

Claim returns IDs, requestSha256, `requiresReview`, and `reviewedSnapshot`. The snapshot is supplied for review and includes the exact credit, company, partner, USD currency, reversal identity, journal, dates, reference, net/tax/total, every product allocation and every accounting journal line with accounts, partners, currencies, balances and tax identities. The caller must retain the returned credit ID, present the draft for explicit review, and persist that reviewed snapshot with the same durable intent. The primitive checks exact data equality; the caller owns the human review event and authorization. It must not automatically treat a claim response as approval to post.

Apply takes the unchanged request plus `{creditId, snapshot}`. The native claim and draft must already be committed, including when created inside a subtransaction. The reviewed snapshot must match the saved draft and every current accounting line. Changed amounts, accounts, allocations, dates, original invoice, credit ID or externally changed posting state fail closed. Posting must preserve the reviewed accounting snapshot or the transaction rolls back.

Apply then uses the exact existing payment's sole unconsumed receivable line to reconcile the exact credit receivable. It binds the native refund child's invoice_ids to that credit and saves the application receipt atomically. It never creates another payment or initiates another refund. Completion and every apply replay verify posted/paid credit, zero residual, exact refund-child binding, exact reconciled_invoice_ids, matching full reconciliation and the exact debit/credit partial-reconciliation pair and amount. account.payment.invoice_ids is the original selection; actual reconciliation is verified through reconciled_invoice_ids and the journal records.

There is no automatic retry. Lost committed replies can be resolved with the same request and review. Concurrent calls can return native lock/serialization failures; callers must preserve identity and review when retrying. An application failure after posting/reconciliation rolls back all accounting and receipt changes together.

## Private PDF retrieval

PDF generation is a separate explicit native manual send-and-print step after the accounting transaction commits. The primitive does not render inside posting/reconciliation, since native report/asset generation can have separate commit behavior. After native generation, the existing protected merchandise credit-document gateway retrieves only the exact posted credit's private account.move attachment and validates its ownership, scope, binary envelope and PDF content. No public PDF URL or new document route is added here.

The isolated acceptance uses native account.move.send.wizard with sending_methods=['manual'] after commit, then reads the actual private attachment and Odoo20 binary envelope. PDF proof is file/privacy evidence; public browser delivery and visual branding acceptance remain separate.

## Actual native evidence

Pinned Odoo20 Community + PostgreSQL16 with a simulated provider and disabled external network passed native draft creation, explicit snapshot/commit requirements, claim-receipt rollback without orphan credit, concurrent claim and apply locks/replays, lost committed acknowledgement replay, substituted refund/payment/review/draft rejection, unclaimed duplicate rejection, unreviewed posting-state rejection, rollback after native posting/reconciliation, one credit/existing outbound payment, posted-paid-zero-residual credit, exact native accounting bindings and private PDF retrieval. No provider mutation request occurred. Final evidence and source hashes live in docs/testing/evidence/CREDIT-CLAIM-APPLY-20261008.

Command owns any later application journal/schema/HTTP/UI composition. These source and synthetic native proofs do not authorize runtime activation, remove production holds, establish real Stripe behavior or public browser acceptance, or close Task12.
